import dotenv from 'dotenv';
import cors from 'cors';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { connectDatabase } from './config/db.js';
import adminRoutes from './routes/adminRoutes.js';
import authRoutes from './routes/authRoutes.js';
import busRoutes from './routes/busRoutes.js';
import driverRoutes from './routes/driverRoutes.js';
import routeRoutes from './routes/routeRoutes.js';
import stopRoutes from './routes/stopRoutes.js';
import scheduleRoutes from './routes/scheduleRoutes.js';
import studentRoutes from './routes/studentRoutes.js';
import allocationRoutes from './routes/allocationRoutes.js';
import studentDashboardRoutes from './routes/studentDashboardRoutes.js';
import driverDashboardRoutes from './routes/driverDashboardRoutes.js';

const serverDirectory = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(serverDirectory, '.env') });

const app = express();
const port = Number(process.env.PORT || 5002);

const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(cors({
  origin(origin, callback) {
    const isLocalDevelopmentOrigin = !origin || /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
    callback(null, isLocalDevelopmentOrigin || origin === allowedOrigin);
  },
}));
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/buses', busRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/stops', stopRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/allocations', allocationRoutes);
app.use('/api/student', studentDashboardRoutes);
app.use('/api/driver', driverDashboardRoutes);

app.get('/api/health', (_request, response) => {
  response.json({
    status: 'ok',
    service: 'college-transport-api',
  });
});

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ message: 'Internal server error' });
});

export async function startServer() {
  await connectDatabase();
  return app.listen(port, () => {
    console.log(`Transport API listening on port ${port}`);
  });
}

if (process.env.NODE_ENV !== 'test') {
  startServer().catch((error) => {
    console.error('Unable to start server:', error.message);
    process.exitCode = 1;
  });
}

export default app;
