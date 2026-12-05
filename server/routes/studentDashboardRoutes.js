import { Router } from 'express';
import { getStudentDashboard } from '../controllers/dashboardController.js';
import { getStudentServiceStatus } from '../controllers/serviceStatusController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.get('/dashboard', authenticate, authorize('student'), getStudentDashboard);
router.get('/service-status', authenticate, authorize('student'), getStudentServiceStatus);

export default router;
