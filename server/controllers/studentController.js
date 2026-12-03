import mongoose from 'mongoose';
import Student from '../models/Student.js';
import User from '../models/User.js';

function validId(id) {
  return mongoose.isValidObjectId(id);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validateStudentInput(body) {
  const { studentId, name, department, year, phone } = body;
  if (!studentId || !name || !department || !year) return 'Student ID, name, department and year are required';
  if (typeof studentId !== 'string' || !studentId.trim()) return 'Student ID is required';
  if (typeof name !== 'string' || !name.trim()) return 'Name is required';
  if (name.trim().length < 2) return 'Name must contain at least 2 characters';
  if (typeof department !== 'string' || !department.trim()) return 'Department is required';
  if (typeof year !== 'string' || !year.trim()) return 'Year is required';
  if (phone !== undefined && typeof phone !== 'string') return 'Phone must be text';
  return null;
}

function safeUser(user) {
  if (!user || typeof user !== 'object') return null;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  };
}

function safeStudent(student) {
  const user = student.userId && typeof student.userId === 'object' && !Array.isArray(student.userId)
    && ('email' in student.userId || 'role' in student.userId || 'isActive' in student.userId)
    ? student.userId
    : null;
  return {
    _id: student._id,
    userId: user?._id || student.userId,
    studentId: student.studentId,
    name: student.name,
    department: student.department,
    year: student.year,
    phone: student.phone,
    user: safeUser(user),
  };
}

function duplicateError(error) {
  return error?.code === 11000;
}

function populatedStudentQuery(query) {
  return query.populate('userId', 'name email role isActive');
}

export async function listStudents(request, response) {
  try {
    const search = request.query.search?.trim();
    const filter = search
      ? { $or: [{ name: { $regex: escapeRegex(search), $options: 'i' } }, { studentId: { $regex: escapeRegex(search), $options: 'i' } }] }
      : {};
    const students = await populatedStudentQuery(Student.find(filter).sort({ name: 1 }));
    return response.json({ students: students.map(safeStudent) });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load students' });
  }
}

export async function getStudent(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid student ID' });
  try {
    const student = await populatedStudentQuery(Student.findById(request.params.id));
    if (!student) return response.status(404).json({ message: 'Student not found' });
    return response.json({ student: safeStudent(student) });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load student' });
  }
}

export async function updateStudent(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid student ID' });
  const validationError = validateStudentInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });

  try {
    const student = await Student.findById(request.params.id);
    if (!student) return response.status(404).json({ message: 'Student not found' });
    const user = await User.findById(student.userId);
    if (!user || user.role !== 'student') return response.status(409).json({ message: 'Student account link is invalid' });

    const profile = {
      studentId: request.body.studentId.trim(),
      name: request.body.name.trim(),
      department: request.body.department.trim(),
      year: request.body.year.trim(),
      phone: request.body.phone !== undefined ? request.body.phone.trim() : undefined,
    };
    const previousStudent = {
      studentId: student.studentId,
      name: student.name,
      department: student.department,
      year: student.year,
      phone: student.phone,
    };
    Object.assign(student, profile);
    await student.save();
    user.name = profile.name;
    try {
      await user.save();
    } catch (userError) {
      Object.assign(student, previousStudent);
      await student.save().catch(() => {});
      throw userError;
    }

    const updated = await populatedStudentQuery(Student.findById(student._id));
    return response.json({ student: safeStudent(updated) });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Student ID already exists' });
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to update student' });
  }
}

export async function updateStudentStatus(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid student ID' });
  if (typeof request.body.isActive !== 'boolean') return response.status(400).json({ message: 'isActive must be boolean' });

  try {
    const student = await Student.findById(request.params.id);
    if (!student) return response.status(404).json({ message: 'Student not found' });
    const user = await User.findById(student.userId);
    if (!user || user.role !== 'student') return response.status(409).json({ message: 'Student account link is invalid' });
    user.isActive = request.body.isActive;
    await user.save();
    const updated = await populatedStudentQuery(Student.findById(student._id));
    return response.json({ student: safeStudent(updated) });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to update student status' });
  }
}

export { escapeRegex, safeStudent, validateStudentInput };
