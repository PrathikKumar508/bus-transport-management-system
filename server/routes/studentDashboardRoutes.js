import { Router } from 'express';
import { getStudentDashboard } from '../controllers/dashboardController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.get('/dashboard', authenticate, authorize('student'), getStudentDashboard);

export default router;
