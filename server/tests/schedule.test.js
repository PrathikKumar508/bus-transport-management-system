import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { authorize } from '../middleware/auth.js';
import Allocation from '../models/Allocation.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import {
  conflictFor,
  createSchedule,
  deleteSchedule,
  getSchedule,
  listSchedules,
  updateSchedule,
  validateScheduleInput,
} from '../controllers/scheduleController.js';

const originals = new Map();
const models = { Allocation, Bus, Driver, Route, Schedule };

function mock(model, method, implementation) {
  const key = `${model.modelName}.${method}`;
  if (!originals.has(key)) originals.set(key, model[method]);
  model[method] = implementation;
}

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function query(value) {
  return {
    populate() { return this; },
    sort() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function id() {
  return new mongoose.Types.ObjectId();
}

afterEach(() => {
  for (const [key, implementation] of originals) {
    const [modelName, method] = key.split('.');
    models[modelName][method] = implementation;
  }
  originals.clear();
});

describe('schedule validation and conflicts', { concurrency: false }, () => {
  it('rejects invalid IDs, invalid weekdays, invalid times, and reversed times', () => {
    assert.equal(validateScheduleInput(null), 'Bus, driver, route, departure time, arrival time and weekdays are required');
    assert.equal(validateScheduleInput({ busId: 'bad', driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'] }), 'Bus, driver or route ID is invalid');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '25:00', arrivalTime: '09:00', daysOfWeek: ['monday'] }), 'Times must use HH:mm format');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '09:00', arrivalTime: '08:00', daysOfWeek: ['monday'] }), 'Arrival time must be later than departure time');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '08:00', daysOfWeek: ['monday'] }), 'Arrival time must be later than departure time');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday', 'monday'] }), 'Weekdays must be valid, non-duplicate weekday names');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['funday'] }), 'Weekdays must be valid, non-duplicate weekday names');
    assert.equal(validateScheduleInput({ busId: id(), driverId: id(), routeId: id(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'], isActive: 'true' }), 'isActive must be boolean');
  });

  it('enforces unique non-empty weekdays at the Mongoose schema level', () => {
    const duplicateDays = new Schedule({
      busId: id(),
      driverId: id(),
      routeId: id(),
      departureTime: '08:00',
      arrivalTime: '09:00',
      daysOfWeek: ['monday', 'monday'],
    });
    const validation = duplicateDays.validateSync();
    assert.ok(validation?.errors?.daysOfWeek);
  });

  it('allows different weekdays, back-to-back times, and self-exclusion on update', async () => {
    const busId = id();
    const driverId = id();
    const scheduleId = id();
    mock(Schedule, 'find', async () => [
      { _id: scheduleId, busId, driverId, daysOfWeek: ['monday'], departureTime: '08:00', arrivalTime: '09:00' },
    ]);
    assert.equal(await conflictFor({ busId, driverId, daysOfWeek: ['tuesday'], departureTime: '08:30', arrivalTime: '09:30' }), null);
    assert.equal(await conflictFor({ busId, driverId, daysOfWeek: ['monday'], departureTime: '09:00', arrivalTime: '10:00' }), null);
    assert.equal(await conflictFor({ busId, driverId, daysOfWeek: ['monday'], departureTime: '08:15', arrivalTime: '09:15' }, scheduleId), null);
  });

  it('reports bus and driver conflicts on common weekdays', async () => {
    const busId = id();
    const driverId = id();
    mock(Schedule, 'find', async () => [{ _id: id(), busId, driverId: id(), daysOfWeek: ['friday'], departureTime: '08:00', arrivalTime: '10:00' }]);
    assert.match(await conflictFor({ busId, driverId, daysOfWeek: ['friday'], departureTime: '09:00', arrivalTime: '11:00' }), /Bus/);
    mock(Schedule, 'find', async () => [{ _id: id(), busId: id(), driverId, daysOfWeek: ['friday'], departureTime: '08:00', arrivalTime: '10:00' }]);
    assert.match(await conflictFor({ busId, driverId, daysOfWeek: ['friday'], departureTime: '09:00', arrivalTime: '11:00' }), /Driver/);
  });

  it('lists and retrieves schedules and rejects invalid filter or ID params', async () => {
    const badFilterRes = response();
    await listSchedules({ query: { routeId: 'bad-id' } }, badFilterRes);
    assert.equal(badFilterRes.statusCode, 400);

    const badActiveRes = response();
    await listSchedules({ query: { isActive: 'invalid' } }, badActiveRes);
    assert.equal(badActiveRes.statusCode, 400);

    let seenFilter;
    mock(Schedule, 'find', (filter) => {
      seenFilter = filter;
      return query([{ _id: id(), isActive: true }]);
    });
    const listRes = response();
    await listSchedules({ query: { isActive: 'true' } }, listRes);
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.body.schedules.length, 1);
    assert.deepEqual(seenFilter, { isActive: true });

    const invalidGetRes = response();
    await getSchedule({ params: { id: 'bad-id' } }, invalidGetRes);
    assert.equal(invalidGetRes.statusCode, 400);

    mock(Schedule, 'findById', () => query(null));
    const missingGetRes = response();
    await getSchedule({ params: { id: id().toString() } }, missingGetRes);
    assert.equal(missingGetRes.statusCode, 404);
  });

  it('creates, updates and deactivates a schedule with named responses', async () => {
    const busId = id();
    const driverId = id();
    const routeId = id();
    const scheduleId = id();
    mock(Bus, 'findById', async () => ({ _id: busId, status: 'available' }));
    mock(Driver, 'findById', async () => ({ _id: driverId, status: 'available' }));
    mock(Route, 'findById', async () => ({ _id: routeId, isActive: true }));
    mock(Schedule, 'find', async () => []);
    mock(Schedule, 'create', async (body) => ({ _id: scheduleId, ...body }));
    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId, driverId, routeId, isActive: true }));
    mock(Schedule, 'findByIdAndUpdate', async (_id, update) => ({ _id: scheduleId, ...update }));

    const body = {
      busId: busId.toString(),
      driverId: driverId.toString(),
      routeId: routeId.toString(),
      departureTime: '08:00',
      arrivalTime: '09:00',
      daysOfWeek: ['monday'],
    };

    const createResponse = response();
    await createSchedule({ body }, createResponse);
    assert.equal(createResponse.statusCode, 201);
    assert.equal(createResponse.body.schedule._id, scheduleId);

    const updateResponse = response();
    await updateSchedule({ params: { id: scheduleId.toString() }, body: { ...body, isActive: true } }, updateResponse);
    assert.equal(updateResponse.statusCode, 200);
    assert.equal(updateResponse.body.schedule.isActive, true);

    mock(Allocation, 'countDocuments', async () => 0);
    const deleteResponse = response();
    await deleteSchedule({ params: { id: scheduleId.toString() } }, deleteResponse);
    assert.equal(deleteResponse.statusCode, 200);
    assert.equal(deleteResponse.body.schedule.isActive, false);
  });

  it('skips conflict checks for inactive schedules and blocks route changes with active allocations', async () => {
    const busId = id();
    const driverId = id();
    const routeA = id();
    const routeB = id();
    const scheduleId = id();

    mock(Bus, 'findById', async () => ({ _id: busId, status: 'active' }));
    mock(Driver, 'findById', async () => ({ _id: driverId, status: 'assigned' }));
    mock(Route, 'findById', async () => ({ _id: routeA, isActive: true }));
    mock(Schedule, 'find', async () => [{ _id: id(), busId, driverId, daysOfWeek: ['monday'], departureTime: '08:00', arrivalTime: '09:00' }]);
    mock(Schedule, 'create', async (payload) => ({ _id: scheduleId, ...payload }));
    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId, driverId, routeId: routeA, isActive: false }));

    const inactiveCreateRes = response();
    await createSchedule({
      body: {
        busId: busId.toString(),
        driverId: driverId.toString(),
        routeId: routeA.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: false,
      },
    }, inactiveCreateRes);
    assert.equal(inactiveCreateRes.statusCode, 201);

    mock(Allocation, 'countDocuments', async () => 1);
    const routeChangeRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busId.toString(),
        driverId: driverId.toString(),
        routeId: routeB.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: true,
      },
    }, routeChangeRes);
    assert.equal(routeChangeRes.statusCode, 409);
    assert.match(routeChangeRes.body.message, /Cannot change route/);
  });

  it('rejects inactive references and non-admin access', async () => {
    mock(Bus, 'findById', async () => ({ status: 'maintenance' }));
    mock(Driver, 'findById', async () => ({ status: 'available' }));
    mock(Route, 'findById', async () => ({ isActive: true }));
    const busRes = response();
    const body = { busId: id().toString(), driverId: id().toString(), routeId: id().toString(), departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'] };
    await createSchedule({ body }, busRes);
    assert.equal(busRes.statusCode, 400);
    assert.match(busRes.body.message, /Bus is not available/);

    mock(Bus, 'findById', async () => ({ status: 'available' }));
    mock(Driver, 'findById', async () => ({ status: 'inactive' }));
    const driverRes = response();
    await createSchedule({ body }, driverRes);
    assert.equal(driverRes.statusCode, 400);
    assert.match(driverRes.body.message, /Driver is inactive/);

    mock(Driver, 'findById', async () => ({ status: 'available' }));
    mock(Route, 'findById', async () => ({ isActive: false }));
    const routeRes = response();
    await createSchedule({ body }, routeRes);
    assert.equal(routeRes.statusCode, 400);
    assert.match(routeRes.body.message, /Route is inactive/);

    const authResponse = response();
    let called = false;
    authorize('admin')({ user: { role: 'student' } }, authResponse, () => { called = true; });
    assert.equal(authResponse.statusCode, 403);
    assert.equal(called, false);
  });

  it('blocks changing busId or deactivating a schedule with active allocations', async () => {
    const busA = id();
    const busB = id();
    const driverId = id();
    const routeId = id();
    const scheduleId = id();

    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId: busA, driverId, routeId, isActive: true }));
    mock(Allocation, 'countDocuments', async () => 2);

    const busChangeRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busB.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: true,
      },
    }, busChangeRes);
    assert.equal(busChangeRes.statusCode, 409);
    assert.match(busChangeRes.body.message, /Cannot change bus/);

    const putDeactivateRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busA.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: false,
      },
    }, putDeactivateRes);
    assert.equal(putDeactivateRes.statusCode, 409);
    assert.match(putDeactivateRes.body.message, /Cannot deactivate schedule|Cannot deactivate a schedule/);

    const deleteDeactivateRes = response();
    await deleteSchedule({ params: { id: scheduleId.toString() } }, deleteDeactivateRes);
    assert.equal(deleteDeactivateRes.statusCode, 409);
    assert.match(deleteDeactivateRes.body.message, /Cannot deactivate a schedule/);

    mock(Allocation, 'countDocuments', async () => 0);
    mock(Bus, 'findById', async () => ({ _id: busB, status: 'available' }));
    mock(Driver, 'findById', async () => ({ _id: driverId, status: 'available' }));
    mock(Route, 'findById', async () => ({ _id: routeId, isActive: true }));
    mock(Schedule, 'find', async () => []);
    mock(Schedule, 'findByIdAndUpdate', async (_id, update) => ({ _id: scheduleId, ...update }));
    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId: busA, driverId, routeId, isActive: true }));

    const busChangeAllowedRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busB.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: true,
      },
    }, busChangeAllowedRes);
    assert.equal(busChangeAllowedRes.statusCode, 200);

    const badDeleteRes = response();
    await deleteSchedule({ params: { id: 'bad-id' } }, badDeleteRes);
    assert.equal(badDeleteRes.statusCode, 400);

    mock(Schedule, 'findByIdAndUpdate', async () => null);
    const missingDeleteRes = response();
    await deleteSchedule({ params: { id: scheduleId.toString() } }, missingDeleteRes);
    assert.equal(missingDeleteRes.statusCode, 404);
  });

  it('allows editing or deactivating inactive schedules with unavailable references while enforcing remaining validations', async () => {
    const busA = id();
    const busB = id();
    const driverId = id();
    const routeId = id();
    const scheduleId = id();

    mock(Allocation, 'countDocuments', async () => 0);
    mock(Bus, 'findById', async (targetId) => (
      targetId.toString() === busA.toString()
        ? { _id: busA, status: 'maintenance' }
        : { _id: busB, status: 'maintenance' }
    ));
    mock(Driver, 'findById', async () => ({ _id: driverId, status: 'inactive' }));
    mock(Route, 'findById', async () => ({ _id: routeId, isActive: false }));
    mock(Schedule, 'findByIdAndUpdate', async (_id, update) => ({ _id: scheduleId, ...update }));
    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId: busA, driverId, routeId, isActive: false }));

    const editInactiveRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busA.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:30',
        arrivalTime: '09:30',
        daysOfWeek: ['tuesday'],
        isActive: false,
      },
    }, editInactiveRes);
    assert.equal(editInactiveRes.statusCode, 200);

    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId: busA, driverId, routeId, isActive: true }));
    const deactivateUnavailableRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busA.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: false,
      },
    }, deactivateUnavailableRes);
    assert.equal(deactivateUnavailableRes.statusCode, 200);

    const switchUnavailableBusRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busB.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: false,
      },
    }, switchUnavailableBusRes);
    assert.equal(switchUnavailableBusRes.statusCode, 400);
    assert.match(switchUnavailableBusRes.body.message, /Bus is not available/);

    const reactivateUnavailableRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busA.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: true,
      },
    }, reactivateUnavailableRes);
    assert.equal(reactivateUnavailableRes.statusCode, 400);
    assert.match(reactivateUnavailableRes.body.message, /Bus is not available/);

    mock(Bus, 'findById', async () => null);
    const missingBusRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busA.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: false,
      },
    }, missingBusRes);
    assert.equal(missingBusRes.statusCode, 400);
    assert.equal(missingBusRes.body.message, 'Bus not found');

    const badTimeRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busA.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '10:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: false,
      },
    }, badTimeRes);
    assert.equal(badTimeRes.statusCode, 400);
    assert.equal(badTimeRes.body.message, 'Arrival time must be later than departure time');
  });

  it('returns 409 on schedule conflicts and handles missing references and list/get paths', async () => {
    const busId = id();
    const driverId = id();
    const routeId = id();
    const scheduleId = id();

    mock(Bus, 'findById', async () => ({ _id: busId, status: 'available' }));
    mock(Driver, 'findById', async () => ({ _id: driverId, status: 'available' }));
    mock(Route, 'findById', async () => ({ _id: routeId, isActive: true }));
    mock(Schedule, 'find', async () => [
      { _id: id(), busId, driverId: id(), daysOfWeek: ['monday'], departureTime: '08:00', arrivalTime: '09:00' },
    ]);

    const conflictCreateRes = response();
    await createSchedule({
      body: {
        busId: busId.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:30',
        arrivalTime: '09:30',
        daysOfWeek: ['monday'],
      },
    }, conflictCreateRes);
    assert.equal(conflictCreateRes.statusCode, 409);

    mock(Schedule, 'findById', () => query({ _id: scheduleId, busId, driverId, routeId, isActive: true }));
    const conflictUpdateRes = response();
    await updateSchedule({
      params: { id: scheduleId.toString() },
      body: {
        busId: busId.toString(),
        driverId: driverId.toString(),
        routeId: routeId.toString(),
        departureTime: '08:30',
        arrivalTime: '09:30',
        daysOfWeek: ['monday'],
        isActive: true,
      },
    }, conflictUpdateRes);
    assert.equal(conflictUpdateRes.statusCode, 409);

    const getOkRes = response();
    await getSchedule({ params: { id: scheduleId.toString() } }, getOkRes);
    assert.equal(getOkRes.statusCode, 200);
    assert.equal(getOkRes.body.schedule._id, scheduleId);
  });
});
