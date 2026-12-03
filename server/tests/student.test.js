import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import Student from '../models/Student.js';
import User from '../models/User.js';
import { authorize } from '../middleware/auth.js';
import { getStudent, listStudents, updateStudent, updateStudentStatus, validateStudentInput } from '../controllers/studentController.js';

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
    const model = modelName === 'Student' ? Student : User;
    model[method] = implementation;
  }
  originals.clear();
});

describe('student management', { concurrency: false }, () => {
  it('lists safe student fields without exposing a password hash', async () => {
    const student = { _id: id(), userId: { _id: id(), name: 'Asha Rao', email: 'asha@example.test', role: 'student', isActive: true, password: 'hash-must-not-escape' }, studentId: 'ST-001', name: 'Asha Rao', department: 'CSE', year: '3', phone: '123' };
    mock(Student, 'find', () => query([student]));
    const res = response();
    await listStudents({ query: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.students[0].studentId, 'ST-001');
    assert.equal('password' in res.body.students[0], false);
    assert.equal('password' in res.body.students[0].user, false);
  });

  it('retrieves a student and rejects invalid MongoDB IDs', async () => {
    const invalid = response();
    await getStudent({ params: { id: 'not-an-id' } }, invalid);
    assert.equal(invalid.statusCode, 400);
    const student = { _id: id(), userId: { _id: id(), name: 'Dev Shah', email: 'dev@example.test', role: 'student', isActive: true }, studentId: 'ST-002', name: 'Dev Shah', department: 'ECE', year: '2' };
    mock(Student, 'findById', () => query(student));
    const valid = response();
    await getStudent({ params: { id: student._id.toString() } }, valid);
    assert.equal(valid.statusCode, 200); assert.equal(valid.body.student.name, 'Dev Shah');
  });

  it('updates student profile and synchronizes the linked User name', async () => {
    const student = { _id: id(), userId: id(), studentId: 'OLD', name: 'Old Name', department: 'CSE', year: '1', save: async function save() { return this; } };
    const user = { _id: student.userId, role: 'student', name: 'Old Name', save: async function save() { return this; } };
    mock(Student, 'findById', ((calls) => () => { calls.count += 1; return calls.count === 1 ? student : query({ ...student, userId: { _id: user._id, name: user.name, email: 'student@example.test', role: 'student', isActive: true } }); })({ count: 0 }));
    mock(User, 'findById', async () => user);
    const res = response();
    await updateStudent({ params: { id: student._id.toString() }, body: { studentId: 'NEW-001', name: 'New Name', department: 'IT', year: '2', phone: '999' } }, res);
    assert.equal(res.statusCode, 200); assert.equal(user.name, 'New Name'); assert.equal(res.body.student.studentId, 'NEW-001');
  });

  it('rejects duplicate student IDs and changes only account activation state', async () => {
    const student = { _id: id(), userId: id(), studentId: 'ST-003', name: 'Ravi', department: 'ME', year: '4', save: async () => { const error = new Error('duplicate'); error.code = 11000; throw error; } };
    const user = { _id: student.userId, role: 'student', isActive: true, save: async function save() { return this; } };
    mock(Student, 'findById', async () => student);
    mock(User, 'findById', async () => user);
    const duplicate = response();
    await updateStudent({ params: { id: student._id.toString() }, body: { studentId: 'DUPLICATE', name: 'Ravi', department: 'ME', year: '4' } }, duplicate);
    assert.equal(duplicate.statusCode, 409);
    mock(Student, 'findById', (() => { let calls = 0; return () => { calls += 1; return calls === 1 ? student : query({ ...student, userId: { _id: user._id, role: 'student', isActive: false } }); }; })());
    const status = response();
    await updateStudentStatus({ params: { id: student._id.toString() }, body: { isActive: false } }, status);
    assert.equal(status.statusCode, 200); assert.equal(user.isActive, false);
  });

  it('validates student name length and required fields', () => {
    assert.equal(validateStudentInput({ studentId: 'ST-1', name: 'A', department: 'CSE', year: '1' }), 'Name must contain at least 2 characters');
    assert.equal(validateStudentInput({ studentId: 'ST-1', name: '  A  ', department: 'CSE', year: '1' }), 'Name must contain at least 2 characters');
    assert.equal(validateStudentInput({ studentId: 'ST-1', name: '   ', department: 'CSE', year: '1' }), 'Name is required');
    assert.equal(validateStudentInput({ studentId: 'ST-1', name: 'Asha', department: 'CSE', year: '1', phone: 12345 }), 'Phone must be text');
    assert.equal(validateStudentInput({ studentId: 'ST-1', name: 'Asha', department: 'CSE', year: '1' }), null);
  });

  it('escapes search filters when listing students', async () => {
    let capturedFilter;
    mock(Student, 'find', (filter) => { capturedFilter = filter; return query([]); });
    const res = response();
    await listStudents({ query: { search: 'ST.(01)' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(capturedFilter.$or[0].name.$regex, 'ST\\.\\(01\\)');
    assert.equal(capturedFilter.$or[1].studentId.$regex, 'ST\\.\\(01\\)');
  });

  it('rolls back student changes if saving the linked User fails', async () => {
    const student = {
      _id: id(),
      userId: id(),
      studentId: 'OLD-01',
      name: 'Old Name',
      department: 'CSE',
      year: '1',
      phone: '111',
      saveCalls: 0,
      async save() {
        this.saveCalls += 1;
        return this;
      },
    };
    const user = {
      _id: student.userId,
      role: 'student',
      name: 'Old Name',
      async save() {
        throw new Error('User save failed');
      },
    };
    mock(Student, 'findById', async () => student);
    mock(User, 'findById', async () => user);
    const res = response();
    await updateStudent({ params: { id: student._id.toString() }, body: { studentId: 'NEW-01', name: 'New Name', department: 'ECE', year: '2', phone: '999' } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(student.saveCalls, 2);
    assert.equal(student.studentId, 'OLD-01');
    assert.equal(student.name, 'Old Name');
    assert.equal(student.department, 'CSE');
  });

  it('rejects missing students and non-boolean status updates', async () => {
    mock(Student, 'findById', () => query(null));
    const missingGet = response();
    await getStudent({ params: { id: id().toString() } }, missingGet);
    assert.equal(missingGet.statusCode, 404);
    const badStatus = response();
    await updateStudentStatus({ params: { id: id().toString() }, body: { isActive: 'false' } }, badStatus);
    assert.equal(badStatus.statusCode, 400);
  });

  it('blocks non-admin student management access', () => {
    const res = response(); let nextCalled = false;
    authorize('admin')({ user: { role: 'student' } }, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 403); assert.equal(nextCalled, false);
  });
});
