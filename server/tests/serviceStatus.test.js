import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Driver from '../models/Driver.js';
import Schedule from '../models/Schedule.js';
import ServiceStatus from '../models/ServiceStatus.js';
import Student from '../models/Student.js';
import { authenticate, authorize } from '../middleware/auth.js';
import {
  clearAdminServiceStatus,
  clearDriverServiceStatus,
  getStudentServiceStatus,
  listAdminServiceStatuses,
  listDriverServiceStatuses,
  upsertAdminServiceStatus,
  upsertDriverServiceStatus,
  validateServiceStatusInput,
} from '../controllers/serviceStatusController.js';

const originals = new Map();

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
    select() { return this; },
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
    const model = { Allocation, Driver, Schedule, ServiceStatus, Student }[modelName];
    model[method] = implementation;
  }
  originals.clear();
});

describe('bus service status notifications', { concurrency: false }, () => {
  it('validates status enum, delayMinutes bounds, and message length', () => {
    assert.equal(validateServiceStatusInput({ status: 'unknown' }).error?.includes('Status must be one of'), true);
    assert.equal(validateServiceStatusInput({ status: 'delayed', delayMinutes: 0 }).error?.includes('between 1 and 240'), true);
    assert.equal(validateServiceStatusInput({ status: 'delayed', delayMinutes: 250 }).error?.includes('between 1 and 240'), true);
    assert.equal(validateServiceStatusInput({ status: 'delayed', delayMinutes: 12.5 }).error?.includes('between 1 and 240'), true);
    assert.equal(validateServiceStatusInput({ status: 'on_time', delayMinutes: -1 }).error?.includes('between 0 and 240'), true);
    assert.equal(validateServiceStatusInput({ status: 'on_time', message: 123 }).error, 'Service message must be text');
    assert.equal(validateServiceStatusInput({ status: 'on_time', message: 'a'.repeat(241) }).error, 'Service message must be 240 characters or fewer');

    const validDelayed = validateServiceStatusInput({ status: 'delayed', delayMinutes: 15, message: '  Heavy traffic  ' });
    assert.deepEqual(validDelayed.value, { status: 'delayed', delayMinutes: 15, message: 'Heavy traffic' });

    const validOnTime = validateServiceStatusInput({ status: 'on_time', delayMinutes: 10, message: 'Back on schedule' });
    assert.deepEqual(validOnTime.value, { status: 'on_time', delayMinutes: 0, message: 'Back on schedule' });
  });

  it('returns unallocated state and allocated live status for authenticated students', async () => {
    const userId = id();
    const studentId = id();
    const scheduleId = id();
    mock(Student, 'findOne', async () => ({ _id: studentId, userId, name: 'Nila' }));
    mock(Allocation, 'findOne', async () => null);

    const emptyRes = response();
    await getStudentServiceStatus({ user: { _id: userId, role: 'student' } }, emptyRes);
    assert.equal(emptyRes.statusCode, 200);
    assert.deepEqual(emptyRes.body, { allocated: false, scheduleId: null, serviceStatus: null });

    mock(Allocation, 'findOne', async () => ({ _id: id(), studentId, scheduleId, status: 'active' }));
    mock(ServiceStatus, 'findOne', async () => ({
      _id: id(),
      scheduleId,
      status: 'delayed',
      delayMinutes: 20,
      message: 'Traffic near Main Gate',
      updatedByRole: 'driver',
      updatedByName: 'Driver One',
      updatedAt: new Date('2026-12-05T08:10:00Z'),
    }));

    const activeRes = response();
    await getStudentServiceStatus({ user: { _id: userId, role: 'student' } }, activeRes);
    assert.equal(activeRes.statusCode, 200);
    assert.equal(activeRes.body.allocated, true);
    assert.equal(activeRes.body.serviceStatus.status, 'delayed');
    assert.equal(activeRes.body.serviceStatus.delayMinutes, 20);
    assert.equal(activeRes.body.serviceStatus.message, 'Traffic near Main Gate');
  });

  it('returns 404 when student profile is missing', async () => {
    mock(Student, 'findOne', async () => null);
    const res = response();
    await getStudentServiceStatus({ user: { _id: id(), role: 'student' } }, res);
    assert.equal(res.statusCode, 404);
  });

  it('lists and upserts service statuses only for the authenticated driver schedules', async () => {
    const userId = id();
    const driverId = id();
    const otherDriverId = id();
    const scheduleId = id();
    const otherScheduleId = id();

    mock(Driver, 'findOne', async () => ({ _id: driverId, userId, name: 'Driver One', status: 'assigned' }));
    mock(Schedule, 'find', async () => [{ _id: scheduleId, driverId, isActive: true }]);
    mock(ServiceStatus, 'find', () => query([{
      _id: id(),
      scheduleId,
      status: 'departed',
      delayMinutes: 0,
      message: 'Left campus on time',
      updatedByRole: 'driver',
      updatedByName: 'Driver One',
      updatedAt: new Date(),
    }]));

    const listRes = response();
    await listDriverServiceStatuses({ user: { _id: userId, role: 'driver' } }, listRes);
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.body.serviceStatuses.length, 1);
    assert.equal(listRes.body.serviceStatuses[0].status, 'departed');

    mock(Schedule, 'findById', async (requestedId) => (
      requestedId.toString() === scheduleId.toString()
        ? { _id: scheduleId, driverId, isActive: true }
        : { _id: otherScheduleId, driverId: otherDriverId, isActive: true }
    ));
    mock(ServiceStatus, 'findOneAndUpdate', async (_filter, update) => ({
      _id: id(),
      ...update.$set,
      updatedAt: new Date(),
    }));

    const updateRes = response();
    await upsertDriverServiceStatus({
      params: { scheduleId: scheduleId.toString() },
      user: { _id: userId, role: 'driver' },
      body: { status: 'delayed', delayMinutes: 12, message: 'Signal delay' },
    }, updateRes);
    assert.equal(updateRes.statusCode, 200);
    assert.equal(updateRes.body.serviceStatus.status, 'delayed');
    assert.equal(updateRes.body.serviceStatus.delayMinutes, 12);
    assert.equal(updateRes.body.serviceStatus.updatedByRole, 'driver');

    const forbiddenRes = response();
    await upsertDriverServiceStatus({
      params: { scheduleId: otherScheduleId.toString() },
      user: { _id: userId, role: 'driver' },
      body: { status: 'on_time' },
    }, forbiddenRes);
    assert.equal(forbiddenRes.statusCode, 403);
  });

  it('rejects invalid IDs, inactive drivers, inactive schedules, and missing notices on driver updates', async () => {
    const invalidRes = response();
    await upsertDriverServiceStatus({
      params: { scheduleId: 'not-an-id' },
      user: { _id: id(), role: 'driver' },
      body: { status: 'on_time' },
    }, invalidRes);
    assert.equal(invalidRes.statusCode, 400);

    const driverId = id();
    const scheduleId = id();
    mock(Driver, 'findOne', async () => ({ _id: driverId, userId: id(), name: 'Inactive', status: 'inactive' }));
    const inactiveDriverRes = response();
    await upsertDriverServiceStatus({
      params: { scheduleId: scheduleId.toString() },
      user: { _id: id(), role: 'driver' },
      body: { status: 'on_time' },
    }, inactiveDriverRes);
    assert.equal(inactiveDriverRes.statusCode, 403);

    mock(Driver, 'findOne', async () => ({ _id: driverId, userId: id(), name: 'Active', status: 'assigned' }));
    mock(Schedule, 'findById', async () => ({ _id: scheduleId, driverId, isActive: false }));
    const inactiveSchedRes = response();
    await upsertDriverServiceStatus({
      params: { scheduleId: scheduleId.toString() },
      user: { _id: id(), role: 'driver' },
      body: { status: 'on_time' },
    }, inactiveSchedRes);
    assert.equal(inactiveSchedRes.statusCode, 400);

    mock(Schedule, 'findById', async () => ({ _id: scheduleId, driverId, isActive: true }));
    mock(ServiceStatus, 'findOneAndDelete', async () => null);
    const missingClearRes = response();
    await clearDriverServiceStatus({
      params: { scheduleId: scheduleId.toString() },
      user: { _id: id(), role: 'driver' },
    }, missingClearRes);
    assert.equal(missingClearRes.statusCode, 404);

    mock(ServiceStatus, 'findOneAndDelete', async () => ({ _id: id(), scheduleId }));
    const clearRes = response();
    await clearDriverServiceStatus({
      params: { scheduleId: scheduleId.toString() },
      user: { _id: id(), role: 'driver' },
    }, clearRes);
    assert.equal(clearRes.statusCode, 200);
  });

  it('allows admins to list, upsert, and clear schedule service statuses', async () => {
    const scheduleId = id();
    const adminUserId = id();
    const populatedRecord = {
      _id: id(),
      scheduleId: {
        _id: scheduleId,
        departureTime: '08:00',
        arrivalTime: '09:00',
        daysOfWeek: ['monday'],
        isActive: true,
        busId: { busNumber: 'BUS-1', registrationNumber: 'KA01AB1234' },
        driverId: { name: 'Driver One', phone: '9999999999' },
        routeId: { _id: id(), name: 'North Campus' },
      },
      status: 'cancelled',
      delayMinutes: 0,
      message: 'Road closure on North Avenue',
      updatedByRole: 'admin',
      updatedByName: 'Transport Admin',
      updatedAt: new Date(),
    };

    mock(Schedule, 'findById', async () => ({ _id: scheduleId, isActive: true }));
    mock(ServiceStatus, 'findOneAndUpdate', async () => populatedRecord);
    mock(ServiceStatus, 'findOne', () => query(populatedRecord));
    mock(ServiceStatus, 'find', () => query([populatedRecord]));

    const upsertRes = response();
    await upsertAdminServiceStatus({
      params: { scheduleId: scheduleId.toString() },
      user: { _id: adminUserId, name: 'Transport Admin', role: 'admin' },
      body: { status: 'cancelled', message: 'Road closure on North Avenue' },
    }, upsertRes);
    assert.equal(upsertRes.statusCode, 200);
    assert.equal(upsertRes.body.serviceStatus.status, 'cancelled');
    assert.equal(upsertRes.body.serviceStatus.schedule.bus.busNumber, 'BUS-1');

    const listRes = response();
    await listAdminServiceStatuses({}, listRes);
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.body.serviceStatuses.length, 1);

    mock(ServiceStatus, 'findOneAndDelete', async () => populatedRecord);
    const deleteRes = response();
    await clearAdminServiceStatus({ params: { scheduleId: scheduleId.toString() } }, deleteRes);
    assert.equal(deleteRes.statusCode, 200);
  });

  it('blocks unauthenticated and cross-role access', async () => {
    const unauth = response();
    await authenticate({ headers: {} }, unauth, () => {});
    assert.equal(unauth.statusCode, 401);

    const studentBlocked = response();
    authorize('driver')({ user: { role: 'student' } }, studentBlocked, () => {});
    assert.equal(studentBlocked.statusCode, 403);

    const driverBlocked = response();
    authorize('admin')({ user: { role: 'driver' } }, driverBlocked, () => {});
    assert.equal(driverBlocked.statusCode, 403);
  });
});
