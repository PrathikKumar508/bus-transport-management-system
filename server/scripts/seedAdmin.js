import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { connectDatabase } from '../config/db.js';
import User from '../models/User.js';

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), '..', '.env') });

const name = process.env.ADMIN_NAME;
const email = process.env.ADMIN_EMAIL?.toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!name || !email || !password) {
  console.error('Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in server/.env first.');
  process.exit(1);
}

if (password.length < 8) {
  console.error('ADMIN_PASSWORD must contain at least 8 characters.');
  process.exit(1);
}

try {
  await connectDatabase();
  const existingUser = await User.findOne({ email }).select('_id email role isActive');

  if (existingUser) {
    if (existingUser.role !== 'admin') {
      throw new Error(`The configured Admin email is already used by a ${existingUser.role} account`);
    }

    console.log(`Admin account already exists; leaving it unchanged: ${existingUser.email}`);
  } else {
    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await User.create({
      name,
      email,
      password: passwordHash,
      role: 'admin',
      isActive: true,
    });
    console.log(`Admin account created: ${admin.email}`);
  }
} catch (error) {
  console.error('Unable to create Admin account:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
