import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import Driver from '../models/Driver.js';
import User from '../models/User.js';

function validateDriverInput(body, { requirePassword = false } = {}) {
  const { name, licenseNumber, phone, email, password, status } = body;
  if (!name || !licenseNumber || !phone || !email || (requirePassword && !password)) return 'Name, license number, phone and email are required';
  if (!/^\S+@\S+\.\S+$/.test(email)) return 'Enter a valid email address';
  if (password !== undefined && password !== '' && (typeof password !== 'string' || password.length < 8)) return 'Password must contain at least 8 characters';
  if (status && !['available', 'assigned', 'inactive'].includes(status)) return 'Invalid driver status';
  return null;
}

async function resolveDriverUser(driver, { email, name, password, status }) {
  if (driver.userId && mongoose.isValidObjectId(driver.userId)) {
    const user = await User.findOne({ _id: driver.userId, role: 'driver' }).select('_id role');
    if (!user) return { message: 'Linked Driver account not found' };
    return { user, shouldLink: false };
  }

  const normalizedEmail = email.trim().toLowerCase();
  const users = await User.find({ email: normalizedEmail }).select('_id role');
  const conflictingUser = users.find((user) => user.role !== 'driver');
  if (conflictingUser) return { message: 'A User with this email already exists under another role; Driver linkage was not changed', status: 409 };
  if (users.length > 1) return { message: 'Multiple Driver accounts match this email; linkage requires manual review', status: 409 };
  if (users.length === 1) return { user: users[0], shouldLink: true };
  if (!password) return { message: 'Enter an initial password to create the Driver login account', status: 400 };

  const user = await User.create({
    name,
    email: normalizedEmail,
    password: await bcrypt.hash(password, 12),
    role: 'driver',
    isActive: status !== 'inactive',
  });
  return { user, shouldLink: true, created: true };
}

export async function listDrivers(_request, response) {
  const drivers = await Driver.find().sort({ name: 1 });
  return response.json({ drivers });
}

export async function getDriver(request, response) {
  const driver = await Driver.findById(request.params.id);
  if (!driver) return response.status(404).json({ message: 'Driver not found' });
  return response.json({ driver });
}

export async function createDriver(request, response) {
  const validationError = validateDriverInput(request.body, { requirePassword: true });
  if (validationError) return response.status(400).json({ message: validationError });

  try {
    const { name, licenseNumber, phone, email, password, status } = request.body;
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) return response.status(409).json({ message: 'An account with this email already exists' });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), role: 'driver' });
    try {
      const driver = await Driver.create({ userId: user._id, name, licenseNumber, phone, email, status });
      return response.status(201).json({ driver });
    } catch (error) {
      await User.findByIdAndDelete(user._id);
      if (error.code === 11000) return response.status(409).json({ message: 'License number already exists' });
      return response.status(500).json({ message: 'Unable to create driver profile' });
    }
  } catch (error) {
    if (error.code === 11000) return response.status(409).json({ message: 'License number already exists' });
    return response.status(500).json({ message: 'Unable to create driver' });
  }
}

export async function updateDriver(request, response) {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(400).json({ message: 'Invalid driver ID' });
  const validationError = validateDriverInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });

  try {
    const { password, ...profile } = request.body;
    const existingDriver = await Driver.findById(request.params.id);
    if (!existingDriver) return response.status(404).json({ message: 'Driver not found' });
    let linkedUser;
    let shouldLink = false;
    if (password || !existingDriver.userId) {
      const resolved = await resolveDriverUser(existingDriver, { ...profile, password });
      if (resolved.message) return response.status(resolved.status || 404).json({ message: resolved.message });
      linkedUser = resolved.user;
      shouldLink = resolved.shouldLink;
      const changes = { isActive: profile.status !== 'inactive' };
      if (password && !resolved.created) changes.password = await bcrypt.hash(password, 12);
      await User.updateOne({ _id: linkedUser._id, role: 'driver' }, { $set: changes });
    } else if (existingDriver.userId && mongoose.isValidObjectId(existingDriver.userId)) {
      await User.updateOne({ _id: existingDriver.userId, role: 'driver' }, { $set: { isActive: profile.status !== 'inactive' } });
    }
    const driver = await Driver.findByIdAndUpdate(request.params.id, shouldLink ? { ...profile, userId: linkedUser._id } : profile, { new: true, runValidators: true });
    if (!driver) return response.status(404).json({ message: 'Driver not found' });
    return response.json({ driver });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) return response.status(409).json({ message: 'A User with this email already exists' });
    if (error.code === 11000) return response.status(409).json({ message: 'License number already exists' });
    return response.status(500).json({ message: 'Unable to update driver' });
  }
}

export async function deleteDriver(request, response) {
  const driver = await Driver.findByIdAndDelete(request.params.id);
  if (!driver) return response.status(404).json({ message: 'Driver not found' });
  if (driver.userId) await User.findByIdAndDelete(driver.userId);
  return response.json({ message: 'Driver deleted successfully' });
}
