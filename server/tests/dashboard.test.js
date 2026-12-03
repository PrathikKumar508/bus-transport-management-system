import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';
import Student from '../models/Student.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { getAdminStats, getDriverDashboard, getStudentDashboard } from '../controllers/dashboardController.js';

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

afterEach(() => {
  for (const [key, implementation] of originals) {
    const [modelName, method] = key.split('.');
    const model = { Allocation, Bus, Driver, Schedule, Stop, Student }[modelName];
    model[method] = implementation;
  }
  originals.clear();
});

describe('role dashboards', { concurrency: false }, () => {
  it('returns live Admin collection counts and excludes cancelled allocations', async () => {
    mock(Bus, 'countDocuments', async () => 2);
    mock(Driver, 'countDocuments', async () => 2);
    mock(Student, 'countDocuments', async () => 3);
    let allocationFilter;
    mock(Allocation, 'countDocuments', async (filter) => { allocationFilter = filter; return 1; });
    const res = response();
    await getAdminStats({}, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { stats: { totalBuses: 2, totalDrivers: 2, totalStudents: 3, activeAllocations: 1 } });
    assert.deepEqual(allocationFilter, { status: 'active' });
  });

  it('returns only the authenticated student profile and active allocation', async () => {
    const userId = id(); const studentId = id(); const routeId = id(); const stopId = id(); const scheduleId = id();
    let studentFilter;
    const student = { _id: studentId, userId, studentId: 'ST-100', name: 'Nila', department: 'CSE', year: '3', phone: '123' };
    mock(Student, 'findOne', async (filter) => { studentFilter = filter; return student; });
    mock(Allocation, 'findOne', () => query({ _id: id(), studentId, status: 'active', allocatedAt: new Date(), scheduleId: { departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'], busId: { busNumber: 'B1', registrationNumber: 'REG1' }, driverId: { name: 'Driver One', phone: '999' } }, routeId: { _id: routeId, name: 'North', description: 'North route' }, stopId: { _id: stopId, name: 'Gate', sequence: 1, pickupTime: '07:30' } }));
    const res = response(); await getStudentDashboard({ user: { _id: userId, email: 'nila@example.test', isActive: true, role: 'student', password: 'not-returned' } }, res);
    assert.equal(res.statusCode, 200); assert.equal(studentFilter.userId, userId); assert.equal(res.body.student.studentId, 'ST-100'); assert.equal(res.body.allocation.stop.name, 'Gate'); assert.equal('password' in res.body.student, false);
  });

  it('returns a valid empty state when a student has no active allocation', async () => {
    const student = { _id: id(), userId: id(), studentId: 'ST-101', name: 'No Bus', department: 'IT', year: '1' };
    mock(Student, 'findOne', async () => student); mock(Allocation, 'findOne', () => query(null));
    const res = response(); await getStudentDashboard({ user: { _id: student.userId, email: 'nobus@example.test', isActive: true } }, res);
    assert.equal(res.statusCode, 200); assert.equal(res.body.allocation, null);
  });

  it('returns only schedules for the authenticated driver with ordered stops and students', async () => {
    const userId = id(); const driverId = id(); const routeId = id(); const scheduleId = id();
    let driverFilter; const driver = { _id: driverId, userId, name: 'Driver One', email: 'driver@example.test', licenseNumber: 'L1', phone: '999', status: 'available' };
    const schedule = { _id: scheduleId, driverId, busId: { busNumber: 'B1', registrationNumber: 'REG1' }, routeId: { _id: routeId, name: 'North', description: '' }, departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: ['monday'], isActive: true };
    mock(Driver, 'findOne', async (filter) => { driverFilter = filter; return driver; }); mock(Schedule, 'find', () => query([schedule]));
    mock(Stop, 'find', () => query([{ _id: id(), name: 'First', sequence: 1, pickupTime: '07:30' }, { _id: id(), name: 'Second', sequence: 2, pickupTime: '07:45' }]));
    mock(Allocation, 'find', () => query([{ studentId: { _id: id(), studentId: 'ST-200', name: 'Allocated', department: 'ECE' }, stopId: { name: 'First', sequence: 1, pickupTime: '07:30' } }]));
    const res = response(); await getDriverDashboard({ user: { _id: userId, email: driver.email, role: 'driver' } }, res);
    assert.equal(res.statusCode, 200); assert.equal(driverFilter.userId, userId); assert.equal(res.body.schedules.length, 1); assert.equal(res.body.schedules[0].stops[0].sequence, 1); assert.equal(res.body.schedules[0].students[0].studentId, 'ST-200');
  });

  it('handles a driver with no active schedules', async () => {
    const driver = { _id: id(), userId: id(), name: 'No Trips', email: 'empty@example.test', licenseNumber: 'L2', phone: '000', status: 'available' };
    mock(Driver, 'findOne', async () => driver); mock(Schedule, 'find', () => query([]));
    const res = response(); await getDriverDashboard({ user: { _id: driver.userId, email: driver.email, role: 'driver' } }, res);
    assert.equal(res.statusCode, 200); assert.deepEqual(res.body.schedules, []);
  });

  it('handles missing student and driver profiles with 404', async () => {
    mock(Student, 'findOne', async () => null);
    const studentRes = response();
    await getStudentDashboard({ user: { _id: id(), email: 'missing@example.test', isActive: true } }, studentRes);
    assert.equal(studentRes.statusCode, 404);

    mock(Driver, 'findOne', async () => null);
    const driverRes = response();
    await getDriverDashboard({ user: { _id: id(), email: 'missing@example.test', role: 'driver' } }, driverRes);
    assert.equal(driverRes.statusCode, 404);
  });

  it('handles missing nested references in student and driver dashboards safely', async () => {
    const student = { _id: id(), userId: id(), studentId: 'ST-300', name: 'Safe Student', department: 'CSE', year: '2' };
    mock(Student, 'findOne', async () => student);
    mock(Allocation, 'findOne', () => query({ _id: id(), studentId: student._id, status: 'active', allocatedAt: new Date(), scheduleId: null, routeId: null, stopId: null }));
    const studentRes = response();
    await getStudentDashboard({ user: { _id: student.userId, email: 'safe@example.test', isActive: true } }, studentRes);
    assert.equal(studentRes.statusCode, 200);
    assert.equal(studentRes.body.allocation.bus, null);
    assert.equal(studentRes.body.allocation.schedule, null);

    const driver = { _id: id(), userId: id(), name: 'Safe Driver', email: 'drv@example.test', licenseNumber: 'L3', phone: '111', status: 'available' };
    const schedule = { _id: id(), driverId: driver._id, busId: null, routeId: null, departureTime: '08:00', arrivalTime: '09:00', daysOfWeek: undefined, isActive: true };
    mock(Driver, 'findOne', async () => driver);
    mock(Schedule, 'find', () => query([schedule]));
    mock(Allocation, 'find', () => query([
      { studentId: null, stopId: null },
      { studentId: { _id: id(), studentId: 'ST-INACTIVE', name: 'Inactive', department: 'CSE', userId: { isActive: false } }, stopId: null },
      { studentId: { _id: id(), studentId: 'ST-ACTIVE', name: 'Active', department: 'IT', userId: { isActive: true } }, stopId: null },
    ]));
    const driverRes = response();
    await getDriverDashboard({ user: { _id: driver.userId, email: driver.email, role: 'driver' } }, driverRes);
    assert.equal(driverRes.statusCode, 200);
    assert.deepEqual(driverRes.body.schedules[0].stops, []);
    assert.deepEqual(driverRes.body.schedules[0].daysOfWeek, []);
    assert.equal(driverRes.body.schedules[0].students.length, 1);
    assert.equal(driverRes.body.schedules[0].students[0].studentId, 'ST-ACTIVE');
  });

  it('returns no schedules for an inactive driver', async () => {
    const driver = { _id: id(), userId: id(), name: 'Inactive Driver', email: 'inactive@example.test', licenseNumber: 'L4', phone: '222', status: 'inactive' };
    mock(Driver, 'findOne', async () => driver);
    const res = response();
    await getDriverDashboard({ user: { _id: driver.userId, email: driver.email, role: 'driver' } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.schedules, []);
  });

  it('rejects unauthenticated and cross-role dashboard access', async () => {
    const unauthRes = response();
    await authenticate({ headers: {} }, unauthRes, () => {});
    assert.equal(unauthRes.statusCode, 401);
    const studentRes = response(); const driverRes = response();
    authorize('student')({ user: { role: 'driver' } }, studentRes, () => {});
    authorize('driver')({ user: { role: 'student' } }, driverRes, () => {});
    assert.equal(studentRes.statusCode, 403); assert.equal(driverRes.statusCode, 403);
  });
});
