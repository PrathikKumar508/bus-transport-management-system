import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { authorize } from '../middleware/auth.js';
import Allocation from '../models/Allocation.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';
import {
  createRoute,
  deleteRoute,
  getRoute,
  listRoutes,
  updateRoute,
  validateRouteInput,
} from '../controllers/routeController.js';
import {
  createStop,
  deleteStop,
  getStop,
  getStopsForRoute,
  getStopsForSchedule,
  listStops,
  updateStop,
  validateStopInput,
} from '../controllers/stopController.js';

const originals = new Map();
const models = { Allocation, Route, Schedule, Stop };

function mock(target, method, implementation) {
  const key = `${target.modelName}.${method}`;
  if (!originals.has(key)) originals.set(key, target[method]);
  target[method] = implementation;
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
    models[modelName][method] = implementation;
  }
  originals.clear();
});

describe('route and stop validation', { concurrency: false }, () => {
  it('validates route input fields cleanly', () => {
    assert.equal(validateRouteInput(null), 'Route details are required');
    assert.equal(validateRouteInput({ name: '   ' }), 'Route name is required');
    assert.equal(validateRouteInput({ name: 'A' }), 'Route name must be at least 2 characters');
    assert.equal(validateRouteInput({ name: 'North', description: 123 }), 'Description must be text');
    assert.equal(validateRouteInput({ name: 'North', isActive: 'yes' }), 'isActive must be boolean');
    assert.equal(validateRouteInput({ name: 'North Loop', description: 'Campus loop', isActive: false }), null);
  });

  it('rejects invalid route IDs before querying MongoDB and handles missing routes', async () => {
    const invalidRes = response();
    await getRoute({ params: { id: 'not-an-object-id' } }, invalidRes);
    assert.equal(invalidRes.statusCode, 400);
    assert.deepEqual(invalidRes.body, { message: 'Invalid route ID' });

    mock(Route, 'findById', async () => null);
    const missingRes = response();
    await getRoute({ params: { id: id().toString() } }, missingRes);
    assert.equal(missingRes.statusCode, 404);
    assert.deepEqual(missingRes.body, { message: 'Route not found' });
  });

  it('lists routes and validates optional isActive filter', async () => {
    let seenFilter;
    mock(Route, 'find', (filter) => {
      seenFilter = filter;
      return query([{ _id: id(), name: 'North Loop', isActive: true }]);
    });
    const listRes = response();
    await listRoutes({ query: { isActive: 'true' } }, listRes);
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.body.routes.length, 1);
    assert.deepEqual(seenFilter, { isActive: { $ne: false } });

    const invalidFilterRes = response();
    await listRoutes({ query: { isActive: 'maybe' } }, invalidFilterRes);
    assert.equal(invalidFilterRes.statusCode, 400);
  });

  it('creates, updates, deactivates, and handles duplicate route names', async () => {
    const routeId = id();
    mock(Route, 'create', async (body) => ({ _id: routeId, isActive: true, ...body }));
    const createRes = response();
    await createRoute({ body: { name: '  North Loop  ', description: '  Main gate  ' } }, createRes);
    assert.equal(createRes.statusCode, 201);
    assert.equal(createRes.body.route.name, 'North Loop');
    assert.equal(createRes.body.route.description, 'Main gate');

    const dupError = new Error('duplicate');
    dupError.code = 11000;
    mock(Route, 'create', async () => { throw dupError; });
    const dupRes = response();
    await createRoute({ body: { name: 'North Loop' } }, dupRes);
    assert.equal(dupRes.statusCode, 409);

    mock(Schedule, 'countDocuments', async () => 0);
    mock(Allocation, 'countDocuments', async () => 0);
    mock(Route, 'findByIdAndUpdate', async (_id, payload) => ({ _id: routeId, ...payload }));
    const updateRes = response();
    await updateRoute({ params: { id: routeId.toString() }, body: { name: 'North Loop', isActive: false } }, updateRes);
    assert.equal(updateRes.statusCode, 200);
    assert.equal(updateRes.body.route.isActive, false);
  });

  it('blocks deactivating a route with active schedules or allocations and validates update errors', async () => {
    const routeId = id();

    const invalidUpdateRes = response();
    await updateRoute({ params: { id: 'bad-id' }, body: { name: 'North Loop', isActive: true } }, invalidUpdateRes);
    assert.equal(invalidUpdateRes.statusCode, 400);

    mock(Schedule, 'countDocuments', async () => 1);
    mock(Allocation, 'countDocuments', async () => 0);
    const activeScheduleRes = response();
    await updateRoute({ params: { id: routeId.toString() }, body: { name: 'North Loop', isActive: false } }, activeScheduleRes);
    assert.equal(activeScheduleRes.statusCode, 409);
    assert.match(activeScheduleRes.body.message, /Cannot deactivate a route/);

    mock(Schedule, 'countDocuments', async () => 0);
    mock(Allocation, 'countDocuments', async () => 2);
    const activeAllocRes = response();
    await updateRoute({ params: { id: routeId.toString() }, body: { name: 'North Loop', isActive: false } }, activeAllocRes);
    assert.equal(activeAllocRes.statusCode, 409);
    assert.match(activeAllocRes.body.message, /Cannot deactivate a route/);

    mock(Schedule, 'countDocuments', async () => 1);
    mock(Allocation, 'countDocuments', async () => 1);
    mock(Route, 'findByIdAndUpdate', async (_id, payload) => ({ _id: routeId, ...payload }));
    const renameActiveRes = response();
    await updateRoute({ params: { id: routeId.toString() }, body: { name: 'North Express', isActive: true } }, renameActiveRes);
    assert.equal(renameActiveRes.statusCode, 200);
    assert.equal(renameActiveRes.body.route.name, 'North Express');

    mock(Route, 'findByIdAndUpdate', async () => null);
    const missingRes = response();
    await updateRoute({ params: { id: routeId.toString() }, body: { name: 'North Express', isActive: true } }, missingRes);
    assert.equal(missingRes.statusCode, 404);

    const dupError = new Error('duplicate');
    dupError.code = 11000;
    mock(Route, 'findByIdAndUpdate', async () => { throw dupError; });
    const dupUpdateRes = response();
    await updateRoute({ params: { id: routeId.toString() }, body: { name: 'Existing Loop', isActive: true } }, dupUpdateRes);
    assert.equal(dupUpdateRes.statusCode, 409);
  });

  it('blocks route deletion while stops, schedules, or active allocations reference it', async () => {
    mock(Stop, 'countDocuments', async () => 1);
    const stopRes = response();
    await deleteRoute({ params: { id: id().toString() } }, stopRes);
    assert.equal(stopRes.statusCode, 409);
    assert.match(stopRes.body.message, /Cannot delete/);

    mock(Stop, 'countDocuments', async () => 0);
    mock(Schedule, 'countDocuments', async () => 1);
    mock(Allocation, 'countDocuments', async () => 0);
    const scheduleRes = response();
    await deleteRoute({ params: { id: id().toString() } }, scheduleRes);
    assert.equal(scheduleRes.statusCode, 409);
    assert.match(scheduleRes.body.message, /schedules or allocations/);

    mock(Schedule, 'countDocuments', async () => 0);
    mock(Allocation, 'countDocuments', async () => 1);
    const allocRes = response();
    await deleteRoute({ params: { id: id().toString() } }, allocRes);
    assert.equal(allocRes.statusCode, 409);
    assert.match(allocRes.body.message, /schedules or allocations/);

    mock(Allocation, 'countDocuments', async () => 0);
    mock(Route, 'findByIdAndDelete', async () => null);
    const missingDeleteRes = response();
    await deleteRoute({ params: { id: id().toString() } }, missingDeleteRes);
    assert.equal(missingDeleteRes.statusCode, 404);

    mock(Route, 'findByIdAndDelete', async (routeId) => ({ _id: routeId, name: 'Unused' }));
    const okRes = response();
    await deleteRoute({ params: { id: id().toString() } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.match(okRes.body.message, /deleted successfully/);
  });

  it('validates optional stop pickupTime at controller and Mongoose schema levels', async () => {
    const validRouteId = id().toString();
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: '' }), null);
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: '   ' }), null);
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: ' 07:30 ' }), null);
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: 730 }), 'Pickup time must be text');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: '7:30' }), 'Pickup time must use HH:mm format');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: '24:00' }), 'Pickup time must use HH:mm format');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: '12:60' }), 'Pickup time must use HH:mm format');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1, pickupTime: 'morning' }), 'Pickup time must use HH:mm format');

    const validStop = new Stop({ routeId: id(), name: 'Main Gate', sequence: 1, pickupTime: '07:30' });
    assert.equal(validStop.validateSync(), undefined);

    const clearedStop = new Stop({ routeId: id(), name: 'Main Gate', sequence: 1, pickupTime: '   ' });
    assert.equal(clearedStop.validateSync(), undefined);
    assert.equal(clearedStop.pickupTime, '');

    const badSchemaStop = new Stop({ routeId: id(), name: 'Main Gate', sequence: 1, pickupTime: '25:00' });
    assert.ok(badSchemaStop.validateSync()?.errors?.pickupTime);

    const badCreateRes = response();
    await createStop({ params: { routeId: validRouteId }, body: { name: 'Main Gate', sequence: 1, pickupTime: '7:30 AM' } }, badCreateRes);
    assert.equal(badCreateRes.statusCode, 400);
    assert.equal(badCreateRes.body.message, 'Pickup time must use HH:mm format');

    const stopId = id();
    mock(Route, 'exists', async () => true);
    mock(Stop, 'findById', async () => ({ _id: stopId, routeId: validRouteId, name: 'Main Gate', sequence: 1, pickupTime: '07:30' }));
    mock(Stop, 'findByIdAndUpdate', async (_id, payload) => ({ _id: stopId, ...payload }));
    const clearRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: validRouteId, name: 'Main Gate', sequence: 1, pickupTime: '   ' } }, clearRes);
    assert.equal(clearRes.statusCode, 200);
    assert.equal(clearRes.body.stop.pickupTime, '');
  });

  it('validates stop input including sequence edge cases and short names', () => {
    const validRouteId = id().toString();
    assert.equal(validateStopInput({ routeId: 'invalid', name: 'Gate', sequence: 1 }), 'Invalid route ID');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'A', sequence: 1 }), 'Stop name must be at least 2 characters');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: true }), 'Sequence must be a positive whole number');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 0 }), 'Sequence must be a positive whole number');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Gate', sequence: 1.5 }), 'Sequence must be a positive whole number');
    assert.equal(validateStopInput({ routeId: validRouteId, name: 'Main Gate', sequence: 1, pickupTime: '07:30' }), null);
  });

  it('rejects invalid route references and missing routes when creating a stop', async () => {
    const invalidRes = response();
    await createStop({ params: { routeId: 'invalid' }, body: { name: 'Gate', sequence: 1 } }, invalidRes);
    assert.equal(invalidRes.statusCode, 400);
    assert.deepEqual(invalidRes.body, { message: 'Invalid route ID' });

    mock(Route, 'exists', async () => false);
    const missingRes = response();
    await createStop({ params: { routeId: id().toString() }, body: { name: 'Gate', sequence: 1 } }, missingRes);
    assert.equal(missingRes.statusCode, 404);
    assert.deepEqual(missingRes.body, { message: 'Route not found' });
  });

  it('creates stops and rejects duplicate sequence or name on a route', async () => {
    const routeId = id();
    const stopId = id();
    mock(Route, 'exists', async () => true);
    mock(Stop, 'create', async (payload) => ({ _id: stopId, ...payload }));
    const okRes = response();
    await createStop({ params: { routeId: routeId.toString() }, body: { name: '  Main Gate ', sequence: '2', pickupTime: ' 07:30 ' } }, okRes);
    assert.equal(okRes.statusCode, 201);
    assert.equal(okRes.body.stop.name, 'Main Gate');
    assert.equal(okRes.body.stop.sequence, 2);
    assert.equal(okRes.body.stop.pickupTime, '07:30');

    const dupError = new Error('duplicate');
    dupError.code = 11000;
    mock(Stop, 'create', async () => { throw dupError; });
    const dupRes = response();
    await createStop({ params: { routeId: routeId.toString() }, body: { name: 'Main Gate', sequence: 2 } }, dupRes);
    assert.equal(dupRes.statusCode, 409);
  });

  it('lists and gets stops by route or schedule and validates IDs', async () => {
    const badRouteRes = response();
    await getStopsForRoute({ params: { routeId: 'bad-id' } }, badRouteRes);
    assert.equal(badRouteRes.statusCode, 400);

    const routeId = id();
    mock(Route, 'exists', async () => true);
    mock(Stop, 'find', () => query([{ _id: id(), routeId, name: 'Stop 1', sequence: 1 }]));
    const byIdParamRes = response();
    await getStopsForRoute({ params: { id: routeId.toString() } }, byIdParamRes);
    assert.equal(byIdParamRes.statusCode, 200);
    assert.equal(byIdParamRes.body.stops.length, 1);

    mock(Schedule, 'findById', () => query({ _id: id(), routeId }));
    const byScheduleRes = response();
    await getStopsForSchedule({ params: { scheduleId: id().toString() } }, byScheduleRes);
    assert.equal(byScheduleRes.statusCode, 200);
    assert.equal(byScheduleRes.body.stops.length, 1);

    const badListRes = response();
    await listStops({ query: { routeId: 'bad' } }, badListRes);
    assert.equal(badListRes.statusCode, 400);

    mock(Stop, 'findById', () => query(null));
    const missingStopRes = response();
    await getStop({ params: { id: id().toString() } }, missingStopRes);
    assert.equal(missingStopRes.statusCode, 404);
  });

  it('updates and deletes stops while protecting active allocations', async () => {
    const routeA = id();
    const routeB = id();
    const stopId = id();
    mock(Route, 'exists', async () => true);
    mock(Stop, 'findById', async () => ({ _id: stopId, routeId: routeA, name: 'Gate', sequence: 1 }));
    mock(Allocation, 'countDocuments', async () => 2);

    const moveRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: routeB.toString(), name: 'Gate', sequence: 1 } }, moveRes);
    assert.equal(moveRes.statusCode, 409);
    assert.match(moveRes.body.message, /Cannot change route/);

    mock(Stop, 'findByIdAndUpdate', async (_id, payload) => ({ _id: stopId, ...payload }));
    const updateSameRouteRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: routeA.toString(), name: 'North Gate', sequence: 2 } }, updateSameRouteRes);
    assert.equal(updateSameRouteRes.statusCode, 200);
    assert.equal(updateSameRouteRes.body.stop.name, 'North Gate');

    const blockedDeleteRes = response();
    await deleteStop({ params: { id: stopId.toString() } }, blockedDeleteRes);
    assert.equal(blockedDeleteRes.statusCode, 409);

    mock(Allocation, 'countDocuments', async () => 0);
    mock(Stop, 'findByIdAndDelete', async () => ({ _id: stopId }));
    const deleteRes = response();
    await deleteStop({ params: { id: stopId.toString() } }, deleteRes);
    assert.equal(deleteRes.statusCode, 200);
  });

  it('handles updateStop, deleteStop, and getStopsForSchedule edge cases', async () => {
    const routeA = id();
    const routeB = id();
    const stopId = id();

    const badUpdateIdRes = response();
    await updateStop({ params: { id: 'bad-id' }, body: { routeId: routeA.toString(), name: 'Gate', sequence: 1 } }, badUpdateIdRes);
    assert.equal(badUpdateIdRes.statusCode, 400);

    mock(Route, 'exists', async () => false);
    const missingRouteRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: routeA.toString(), name: 'Gate', sequence: 1 } }, missingRouteRes);
    assert.equal(missingRouteRes.statusCode, 404);

    mock(Route, 'exists', async () => true);
    mock(Stop, 'findById', async () => null);
    const missingStopRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: routeA.toString(), name: 'Gate', sequence: 1 } }, missingStopRes);
    assert.equal(missingStopRes.statusCode, 404);

    mock(Stop, 'findById', async () => ({ _id: stopId, routeId: routeA, name: 'Gate', sequence: 1 }));
    mock(Allocation, 'countDocuments', async () => 0);
    mock(Stop, 'findByIdAndUpdate', async (_id, payload) => ({ _id: stopId, ...payload }));
    const moveAllowedRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: routeB.toString(), name: 'Gate', sequence: 1 } }, moveAllowedRes);
    assert.equal(moveAllowedRes.statusCode, 200);
    assert.equal(moveAllowedRes.body.stop.routeId, routeB.toString());

    const dupError = new Error('duplicate');
    dupError.code = 11000;
    mock(Stop, 'findByIdAndUpdate', async () => { throw dupError; });
    const dupUpdateRes = response();
    await updateStop({ params: { id: stopId.toString() }, body: { routeId: routeB.toString(), name: 'Gate', sequence: 1 } }, dupUpdateRes);
    assert.equal(dupUpdateRes.statusCode, 409);

    const badDeleteRes = response();
    await deleteStop({ params: { id: 'bad-id' } }, badDeleteRes);
    assert.equal(badDeleteRes.statusCode, 400);

    mock(Stop, 'findByIdAndDelete', async () => null);
    const missingDeleteRes = response();
    await deleteStop({ params: { id: stopId.toString() } }, missingDeleteRes);
    assert.equal(missingDeleteRes.statusCode, 404);

    const badSchedRes = response();
    await getStopsForSchedule({ params: { scheduleId: 'bad-id' } }, badSchedRes);
    assert.equal(badSchedRes.statusCode, 400);

    mock(Schedule, 'findById', () => query(null));
    const missingSchedRes = response();
    await getStopsForSchedule({ params: { scheduleId: id().toString() } }, missingSchedRes);
    assert.equal(missingSchedRes.statusCode, 404);
  });

  it('protects management middleware from non-admin users', () => {
    const res = response();
    let nextCalled = false;
    authorize('admin')({ user: { role: 'student' } }, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 403);
    assert.equal(nextCalled, false);
  });
});
