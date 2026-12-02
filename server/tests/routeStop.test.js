import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { authorize } from '../middleware/auth.js';
import Route from '../models/Route.js';
import Stop from '../models/Stop.js';
import { createRoute, createRoute as createRouteHandler, deleteRoute, getRoute } from '../controllers/routeController.js';
import { createStop, getStopsForRoute } from '../controllers/stopController.js';

const originals = new Map();

function mock(target, method, implementation) {
  if (!originals.has(`${target.modelName}.${method}`)) originals.set(`${target.modelName}.${method}`, target[method]);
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

afterEach(() => {
  for (const [key, implementation] of originals) {
    const [modelName, method] = key.split('.');
    const model = modelName === 'Route' ? Route : Stop;
    model[method] = implementation;
  }
  originals.clear();
});

describe('route and stop validation', () => {
  it('rejects invalid route IDs before querying MongoDB', async () => {
    const res = response();
    await getRoute({ params: { id: 'not-an-object-id' } }, res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { message: 'Invalid route ID' });
  });

  it('rejects invalid route references when creating a stop', async () => {
    const res = response();
    await createStop({ params: { routeId: 'invalid' }, body: { name: 'Gate', sequence: 1 } }, res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { message: 'Invalid route ID' });
  });

  it('returns not found when the referenced route does not exist', async () => {
    mock(Route, 'exists', async () => false);
    const res = response();
    await createStop({ params: { routeId: new mongoose.Types.ObjectId().toString() }, body: { name: 'Gate', sequence: 1 } }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.body, { message: 'Route not found' });
  });

  it('creates a route with the named response shape', async () => {
    const route = { _id: new mongoose.Types.ObjectId(), name: 'North Loop', isActive: true };
    mock(Route, 'create', async (body) => ({ ...route, ...body }));
    const res = response();
    await createRouteHandler({ body: { name: 'North Loop' } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.route.name, 'North Loop');
  });

  it('blocks route deletion while stops reference it', async () => {
    mock(Stop, 'countDocuments', async () => 1);
    const res = response();
    await deleteRoute({ params: { id: new mongoose.Types.ObjectId().toString() } }, res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /Cannot delete/);
  });

  it('protects management middleware from non-admin users', () => {
    const res = response();
    let nextCalled = false;
    authorize('admin')({ user: { role: 'student' } }, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 403);
    assert.equal(nextCalled, false);
  });

  it('requires a valid route for route stop listing', async () => {
    const res = response();
    await getStopsForRoute({ params: { routeId: 'bad-id' } }, res);
    assert.equal(res.statusCode, 400);
  });
});
