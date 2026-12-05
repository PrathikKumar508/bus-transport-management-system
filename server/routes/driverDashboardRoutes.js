import { Router } from 'express';
import { getDriverDashboard } from '../controllers/dashboardController.js';
import {
  clearDriverServiceStatus,
  listDriverServiceStatuses,
  upsertDriverServiceStatus,
} from '../controllers/serviceStatusController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.get('/dashboard', authenticate, authorize('driver'), getDriverDashboard);
router.get('/service-statuses', authenticate, authorize('driver'), listDriverServiceStatuses);
router.put('/schedules/:scheduleId/service-status', authenticate, authorize('driver'), upsertDriverServiceStatus);
router.delete('/schedules/:scheduleId/service-status', authenticate, authorize('driver'), clearDriverServiceStatus);

export default router;
