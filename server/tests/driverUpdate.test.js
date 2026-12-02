import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import Driver from '../models/Driver.js';
import User from '../models/User.js';
import { updateDriver } from '../controllers/driverController.js';
import { authorize } from '../middleware/auth.js';

const originals = new Map();
function mock(model, method, implementation) { const key = `${model.modelName}.${method}`; if (!originals.has(key)) originals.set(key, model[method]); model[method] = implementation; }
function query(value) { return { select() { return Promise.resolve(value); } }; }
function response() { return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }
function id() { return new mongoose.Types.ObjectId(); }
function body(password = '') { return { name: 'Driver One', licenseNumber: 'DL-001', phone: '9999999999', email: 'driver@example.com', password, status: 'available' }; }

afterEach(() => { for (const [key, implementation] of originals) { const [modelName, method] = key.split('.'); ({ Driver, User }[modelName])[method] = implementation; } originals.clear(); });

describe('Driver profile and password updates', { concurrency: false }, () => {
  it('updates normal details without changing the password when optional password is empty', async () => {
    const driverId = id(); let updateInput;
    mock(Driver, 'findById', async () => ({ _id: driverId, userId: id() }));
    mock(User, 'updateOne', async () => {});
    mock(Driver, 'findByIdAndUpdate', async (_id, profile) => { updateInput = profile; return { _id: driverId, ...profile }; });
    const res = response(); await updateDriver({ params: { id: driverId.toString() }, body: body() }, res);
    assert.equal(res.statusCode, 200); assert.equal('password' in updateInput, false); assert.equal('password' in res.body.driver, false);
  });

  it('hashes a new password and links an unlinked Driver by one exact driver User email', async () => {
    const driverId = id(); const userId = id(); let updateInput; let passwordChange;
    mock(Driver, 'findById', async () => ({ _id: driverId }));
    mock(User, 'find', () => query([{ _id: userId, role: 'driver' }]));
    mock(User, 'updateOne', async (_filter, changes) => { passwordChange = changes.$set.password; });
    mock(Driver, 'findByIdAndUpdate', async (_id, profile) => { updateInput = profile; return { _id: driverId, ...profile }; });
    const res = response(); await updateDriver({ params: { id: driverId.toString() }, body: body('new-driver-password') }, res);
    assert.equal(res.statusCode, 200); assert.equal(updateInput.userId, userId); assert.equal(await bcrypt.compare('new-driver-password', passwordChange), true); assert.equal(await bcrypt.compare('old-driver-password', passwordChange), false); assert.equal('password' in res.body.driver, false);
  });

  it('creates and links a missing Driver User when an initial password is supplied', async () => {
    const driverId = id(); const userId = id(); let created; let updateInput;
    mock(Driver, 'findById', async () => ({ _id: driverId })); mock(User, 'find', () => query([]));
    mock(User, 'create', async (input) => { created = input; return { _id: userId, role: 'driver' }; }); mock(User, 'updateOne', async () => {});
    mock(Driver, 'findByIdAndUpdate', async (_id, profile) => { updateInput = profile; return { _id: driverId, ...profile }; });
    const res = response(); await updateDriver({ params: { id: driverId.toString() }, body: body('initial-driver-password') }, res);
    assert.equal(res.statusCode, 200); assert.equal(updateInput.userId, userId); assert.equal(created.email, 'driver@example.com'); assert.equal(created.role, 'driver'); assert.equal(await bcrypt.compare('initial-driver-password', created.password), true);
  });

  it('requires an initial password when no Driver User exists', async () => {
    const driverId = id(); let profileUpdated = false;
    mock(Driver, 'findById', async () => ({ _id: driverId })); mock(User, 'find', () => query([])); mock(Driver, 'findByIdAndUpdate', async () => { profileUpdated = true; return {}; });
    const res = response(); await updateDriver({ params: { id: driverId.toString() }, body: body() }, res);
    assert.equal(res.statusCode, 400); assert.equal(profileUpdated, false); assert.match(res.body.message, /initial password/);
  });

  it('rejects an email already owned by another role', async () => {
    const driverId = id();
    mock(Driver, 'findById', async () => ({ _id: driverId })); mock(User, 'find', () => query([{ _id: id(), role: 'student' }]));
    const res = response(); await updateDriver({ params: { id: driverId.toString() }, body: body('initial-driver-password') }, res);
    assert.equal(res.statusCode, 409); assert.match(res.body.message, /another role/);
  });

  it('rejects short passwords, invalid IDs, and non-admin access', async () => {
    const short = response(); await updateDriver({ params: { id: id().toString() }, body: body('short') }, short); assert.equal(short.statusCode, 400);
    const invalid = response(); await updateDriver({ params: { id: 'invalid' }, body: body('valid-password') }, invalid); assert.equal(invalid.statusCode, 400);
    const student = response(); let next = false; authorize('admin')({ user: { role: 'student' } }, student, () => { next = true; }); assert.equal(student.statusCode, 403); assert.equal(next, false);
  });
});
