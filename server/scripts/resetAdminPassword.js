import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { connectDatabase } from '../config/db.js';
import User from '../models/User.js';

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), '..', '.env') });

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const output = process.stdout;
    const readline = createInterface({ input, output });
    let password = '';
    const wasRaw = Boolean(input.isRaw);

    output.write(question);
    input.setRawMode?.(true);
    input.resume();
    input.on('data', function onData(chunk) {
      const character = chunk.toString('utf8');
      if (character === '\r' || character === '\n') {
        input.setRawMode?.(wasRaw);
        input.removeListener('data', onData);
        readline.close();
        output.write('\n');
        resolve(password);
      } else if (character === '\u0003') {
        input.setRawMode?.(wasRaw);
        input.removeListener('data', onData);
        readline.close();
        reject(new Error('Password reset cancelled'));
      } else if (character === '\u007f') {
        password = password.slice(0, -1);
      } else if (character.length === 1) {
        password += character;
      }
    });
  });
}

let databaseConnected = false;

try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error('ADMIN_EMAIL is not configured in server/.env');

  const password = await promptHidden('Enter the new Admin password (hidden): ');
  if (password.length < 8) throw new Error('Password must contain at least 8 characters');
  const confirmation = await promptHidden('Re-enter the new Admin password (hidden): ');
  if (password !== confirmation) throw new Error('Passwords do not match');

  await connectDatabase();
  databaseConnected = true;

  const admin = await User.findOne({ email, role: 'admin' }).select('_id email role');
  if (!admin) throw new Error('No existing Admin account matches ADMIN_EMAIL');

  const passwordHash = await bcrypt.hash(password, 12);
  await User.updateOne({ _id: admin._id, role: 'admin' }, { $set: { password: passwordHash } });
  console.log('Admin password reset successfully. Existing account details were unchanged.');
} catch (error) {
  console.error(`Unable to reset Admin password: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (databaseConnected) await mongoose.disconnect();
}
