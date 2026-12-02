import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { authorize } from '../middleware/auth.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import { conflictFor, createSchedule, deleteSchedule, updateSchedule, validateScheduleInput } from '../controllers/scheduleController.js';

const originals = new Map();

function mock(model, method, implementation) {
  const key = `${model.modelName}.${method}`;
  if (!originals.has(key)) originals.set(key, model[method]);
  model[method] = implementation;
}

function response() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

function query(value) {
  return { populate() { return this; }, sort() { return Promise.resolve(value); }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } };
}

function id() { return new mongoose.Types.ObjectId(); }

afterEach(() => {
  for (const [key, implementation] of originals) {
    const [modelName, method] = key.split('.');
    const model = { Bus, Driver, Route, Schedule }[modelName];
    model[method] = implementation;
  }
  originals.clear();
});

describe('schedule validation and conflicts', () => {
  it('rejects invalid IDs, invalid weekdays, and reversed times', () => {
    assert.equal(validateScheduleInput({ busId: 'bad', driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'] }), 'Bus, driver or route ID is invalid');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '09:00', arrivalTime: '08:00', daysOfWeek: ['monday'] }), 'Arrival time must be later than departure time');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday', 'monday'] }), 'Weekdays must be valid, non-duplicate weekday names');
  });

  it('allows different weekdays and non-overlapping schedules', async () => {
    const busId = id(); const driverId = id();
    mock(Schedule, 'find', async () => [
      { _id: id(), busId, driverId, daysOfWeek: ['monday'], departureTime: '08:00', arrivalTime: '09:00' },
    ]);
    assert.equal(await conflictFor({ busId, driverId, daysOfWeek: ['tuesday'], departureTime: '08:30', arrivalTime: '09:30' }), null);
    assert.equal(await conflictFor({ busId, driverId, daysOfWeek: ['monday'], departureTime: '09:00', arrivalTime: '10:00' }), null);
  });

  it('reports bus and driver conflicts on common weekdays', async () => {
    const busId = id(); const driverId = id();
    mock(Schedule, 'find', async () => [{ _id: id(), busId, driverId: id(), daysOfWeek: ['friday'], departureTime: '08:00', arrivalTime: '10:00' }]);
    assert.match(await conflictFor({ busId, driverId, daysOfWeek: ['friday'], departureTime: '09:00', arrivalTime: '11:00' }), /Bus/);
    mock(Schedule, 'find', async () => [{ _id: id(), busId: id(), driverId, daysOfWeek: ['friday'], departureTime: '08:00', arrivalTime: '10:00' }]);
    assert.match(await conflictFor({ busId: id(), driverId, daysOfWeek: ['friday'], departureTime: '09:00', arrivalTime: '11:00' }), /Driver/);
  });

  it('creates, updates and deactivates a schedule with named responses', async () => {
    const busId = id(); const driverId = id(); const routeId = id(); const scheduleId = id();
    mock(Bus, 'findById', async () => ({ _id: busId, status: 'available' }));
    mock(Driver, 'findById', async () => ({ _id: driverId, status: 'available' }));
    mock(Route, 'findById', async () => ({ _id: routeId, isActive: true }));
    mock(Schedule, 'find', async () => []);
    mock(Schedule, 'create', async (body) => ({ _id: scheduleId, ...body }));
    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId, driverId, routeId, isActive: true }));
    mock(Schedule, 'findByIdAndUpdate', async (_id, update) => ({ _id: scheduleId, ...update }));
    const body = { busId: busId.toString(), driverId: driverId.toString(), routeId: routeId.toString(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'] };
    const createResponse = response(); await createSchedule({ body }, createResponse);
    assert.equal(createResponse.statusCode, 201); assert.equal(createResponse.body.schedule._id, scheduleId);
    const updateResponse = response(); await updateSchedule({ params: { id: scheduleId.toString() }, body: { ...body, isActive: true } }, updateResponse);
    assert.equal(updateResponse.statusCode, 200); assert.equal(updateResponse.body.schedule.isActive, true);
    const deleteResponse = response(); await deleteSchedule({ params: { id: scheduleId.toString() } }, deleteResponse);
    assert.equal(deleteResponse.statusCode, 200); assert.equal(deleteResponse.body.schedule.isActive, false);
  });

  it('rejects inactive references and non-admin access', async () => {
    mock(Bus, 'findById', async () => ({ status: 'maintenance' }));
    mock(Driver, 'findById', async () => ({ status: 'available' }));
    mock(Route, 'findById', async () => ({ isActive: true }));
    const res = response();
    const body = { busId: id().toString(), driverId: id().toString(), routeId: id().toString(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'] };
    await createSchedule({ body }, res);
    assert.equal(res.statusCode, 400); assert.match(res.body.message, /Bus is not available/);
    const authResponse = response(); let called = false;
    authorize('admin')({ user: { role: 'student' } }, authResponse, () => { called = true; });
    assert.equal(authResponse.statusCode, 403); assert.equal(called, false);
  });
});
