import { Router } from 'express';
import { getDriverDashboard } from '../controllers/dashboardController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.get('/dashboard', authenticate, authorize('driver'), getDriverDashboard);

export default router;
