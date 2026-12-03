import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import { authorize } from '../middleware/auth.js';
import { cancelAllocation, createAllocation, getAllocation, listAllocations, reserveBusCapacity, validateAllocationInput } from '../controllers/allocationController.js';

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
  return { populate() { return this; }, sort() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } };
}

function id() { return new mongoose.Types.ObjectId(); }

function referenceSet(overrides = {}) {
  const references = { studentId: id(), scheduleId: id(), routeId: id(), stopId: id(), busId: id(), driverId: id() };
  const values = { ...references, ...overrides };
  const student = { _id: values.studentId, userId: id() };
  const schedule = { _id: values.scheduleId, busId: values.busId, driverId: values.driverId, routeId: values.routeId, isActive: true };
  const route = { _id: values.routeId, isActive: true };
  const stop = { _id: values.stopId, routeId: values.routeId };
  const bus = { _id: values.busId, capacity: 2, status: 'active' };
  const driver = { _id: values.driverId, status: 'available' };
  const user = { _id: student.userId, role: 'student', isActive: true };
  return { values, student, schedule, route, stop, bus, driver, user };
}

function mockReferences(set) {
  mock(Student, 'findById', async () => set.student);
  mock(Schedule, 'findById', async () => set.schedule);
  mock(Route, 'findById', async () => set.route);
  mock(Stop, 'findById', async () => set.stop);
  mock(User, 'findById', async () => set.user);
  mock(Bus, 'findById', async () => set.bus);
  mock(Driver, 'findById', async () => set.driver);
  mock(Allocation, 'exists', async () => null);
}

afterEach(() => {
  for (const [key, implementation] of originals) {
    const [modelName, method] = key.split('.');
    const model = { Allocation, Bus, Driver, Route, Schedule, Stop, Student, User }[modelName];
    model[method] = implementation;
  }
  originals.clear();
});

describe('allocation rules', { concurrency: false }, () => {
  it('rejects invalid MongoDB references', () => {
    assert.equal(validateAllocationInput({ studentId: 'bad', scheduleId: id(), routeId: id(), stopId: id() }), 'Student, schedule, route or stop ID is invalid');
  });

  it('creates a valid allocation and never returns a password field', async () => {
    const set = referenceSet(); mockReferences(set); mock(Bus, 'updateOne', async () => ({ modifiedCount: 1 }));
    const allocation = { _id: id(), studentId: set.values.studentId, scheduleId: set.values.scheduleId, routeId: set.values.routeId, stopId: set.values.stopId, status: 'active' };
    mock(Allocation, 'create', async () => allocation); mock(Allocation, 'findById', () => query({ ...allocation, studentId: { studentId: 'ST-1', name: 'Student' } }));
    const res = response();
    await createAllocation({ body: { studentId: set.values.studentId.toString(), scheduleId: set.values.scheduleId.toString(), routeId: set.values.routeId.toString(), stopId: set.values.stopId.toString() } }, res);
    assert.equal(res.statusCode, 201); assert.equal(res.body.allocation.status, 'active'); assert.equal('password' in res.body.allocation, false);
  });

  it('rejects duplicate active allocations and releases the reserved capacity', async () => {
    const set = referenceSet(); mockReferences(set); let updateCalls = 0;
    mock(Bus, 'updateOne', async () => { updateCalls += 1; return { modifiedCount: 1 }; });
    const error = new Error('duplicate'); error.code = 11000; mock(Allocation, 'create', async () => { throw error; });
    const res = response();
    await createAllocation({ body: { studentId: set.values.studentId.toString(), scheduleId: set.values.scheduleId.toString(), routeId: set.values.routeId.toString(), stopId: set.values.stopId.toString() } }, res);
    assert.equal(res.statusCode, 409); assert.equal(updateCalls, 2);
  });

  it('allows reallocation after a previous allocation is cancelled', async () => {
    const set = referenceSet(); mockReferences(set); mock(Bus, 'updateOne', async () => ({ modifiedCount: 1 }));
    mock(Allocation, 'create', async (body) => ({ _id: id(), ...body })); mock(Allocation, 'findById', () => query({ status: 'active' }));
    const res = response();
    await createAllocation({ body: { studentId: set.values.studentId.toString(), scheduleId: set.values.scheduleId.toString(), routeId: set.values.routeId.toString(), stopId: set.values.stopId.toString() } }, res);
    assert.equal(res.statusCode, 201);
  });

  it('enforces capacity atomically and excludes cancelled allocations by reserving only below capacity', async () => {
    let filter;
    mock(Bus, 'updateOne', async (queryFilter) => { filter = queryFilter; return { modifiedCount: 0 }; });
    const available = await reserveBusCapacity({ _id: id() });
    assert.equal(available, false); assert.equal(filter.$expr.$lt[0].$ifNull[0], '$activeAllocationCount'); assert.equal(filter.$expr.$lt[0].$ifNull[1], 0);
  });

  it('rejects inactive or mismatched references', async () => {
    const inactiveStudent = referenceSet(); inactiveStudent.user.isActive = false; mockReferences(inactiveStudent); const first = response();
    await createAllocation({ body: { studentId: inactiveStudent.values.studentId.toString(), scheduleId: inactiveStudent.values.scheduleId.toString(), routeId: inactiveStudent.values.routeId.toString(), stopId: inactiveStudent.values.stopId.toString() } }, first);
    assert.equal(first.statusCode, 400); assert.match(first.body.message, /inactive/);
    const mismatch = referenceSet(); mismatch.schedule.routeId = id(); mockReferences(mismatch); const second = response();
    await createAllocation({ body: { studentId: mismatch.values.studentId.toString(), scheduleId: mismatch.values.scheduleId.toString(), routeId: mismatch.values.routeId.toString(), stopId: mismatch.values.stopId.toString() } }, second);
    assert.equal(second.statusCode, 400); assert.match(second.body.message, /does not match/);
  });

  it('rejects duplicate active allocation before reserving bus capacity', async () => {
    const set = referenceSet(); mockReferences(set); let updateCalls = 0;
    mock(Allocation, 'exists', async () => ({ _id: id() }));
    mock(Bus, 'updateOne', async () => { updateCalls += 1; return { modifiedCount: 1 }; });
    const res = response();
    await createAllocation({ body: { studentId: set.values.studentId.toString(), scheduleId: set.values.scheduleId.toString(), routeId: set.values.routeId.toString(), stopId: set.values.stopId.toString() } }, res);
    assert.equal(res.statusCode, 409); assert.equal(updateCalls, 0);
    assert.match(res.body.message, /already has an active allocation/);
  });

  it('returns 409 when bus capacity has been reached', async () => {
    const set = referenceSet(); mockReferences(set);
    mock(Bus, 'updateOne', async () => ({ modifiedCount: 0 }));
    const res = response();
    await createAllocation({ body: { studentId: set.values.studentId.toString(), scheduleId: set.values.scheduleId.toString(), routeId: set.values.routeId.toString(), stopId: set.values.stopId.toString() } }, res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /Bus capacity/);
  });

  it('rejects stops that do not belong to the selected route and inactive references', async () => {
    const wrongStop = referenceSet(); wrongStop.stop.routeId = id(); mockReferences(wrongStop); const stopRes = response();
    await createAllocation({ body: { studentId: wrongStop.values.studentId.toString(), scheduleId: wrongStop.values.scheduleId.toString(), routeId: wrongStop.values.routeId.toString(), stopId: wrongStop.values.stopId.toString() } }, stopRes);
    assert.equal(stopRes.statusCode, 400); assert.match(stopRes.body.message, /Stop does not belong/);
    const maintenanceBus = referenceSet(); maintenanceBus.bus.status = 'maintenance'; mockReferences(maintenanceBus); const busRes = response();
    await createAllocation({ body: { studentId: maintenanceBus.values.studentId.toString(), scheduleId: maintenanceBus.values.scheduleId.toString(), routeId: maintenanceBus.values.routeId.toString(), stopId: maintenanceBus.values.stopId.toString() } }, busRes);
    assert.equal(busRes.statusCode, 400); assert.match(busRes.body.message, /bus is not active/i);
    const inactiveDriver = referenceSet(); inactiveDriver.driver.status = 'inactive'; mockReferences(inactiveDriver); const driverRes = response();
    await createAllocation({ body: { studentId: inactiveDriver.values.studentId.toString(), scheduleId: inactiveDriver.values.scheduleId.toString(), routeId: inactiveDriver.values.routeId.toString(), stopId: inactiveDriver.values.stopId.toString() } }, driverRes);
    assert.equal(driverRes.statusCode, 400); assert.match(driverRes.body.message, /driver is inactive/i);
  });

  it('cancels an active allocation, releases its bus reservation, and returns populated allocation', async () => {
    const allocation = { _id: id(), scheduleId: id(), status: 'cancelled' }; const populated = { ...allocation, studentId: { studentId: 'ST-1', name: 'Student' } }; const schedule = { busId: id() }; let released = false;
    mock(Allocation, 'findOneAndUpdate', async () => allocation); mock(Schedule, 'findById', async () => schedule); mock(Bus, 'updateOne', async () => { released = true; return { modifiedCount: 1 }; });
    mock(Allocation, 'findById', () => query(populated));
    const res = response(); await cancelAllocation({ params: { id: allocation._id.toString() } }, res);
    assert.equal(res.statusCode, 200); assert.equal(released, true); assert.equal(res.body.allocation.studentId.studentId, 'ST-1');
  });

  it('handles cancel not found and list/get validation errors', async () => {
    mock(Allocation, 'findOneAndUpdate', async () => null);
    const notFoundCancel = response();
    await cancelAllocation({ params: { id: id().toString() } }, notFoundCancel);
    assert.equal(notFoundCancel.statusCode, 404);
    const badList = response();
    await listAllocations({ query: { status: 'pending' } }, badList);
    assert.equal(badList.statusCode, 400);
    mock(Allocation, 'findById', () => query(null));
    const notFoundGet = response();
    await getAllocation({ params: { id: id().toString() } }, notFoundGet);
    assert.equal(notFoundGet.statusCode, 404);
  });

  it('blocks non-admin access', () => {
    const res = response(); let called = false; authorize('admin')({ user: { role: 'student' } }, res, () => { called = true; });
    assert.equal(res.statusCode, 403); assert.equal(called, false);
  });
});
