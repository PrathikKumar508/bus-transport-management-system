import { Router } from 'express';
import { getAdminStats } from '../controllers/dashboardController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/ping', authenticate, authorize('admin'), (_request, response) => {
  response.json({ message: 'Admin access confirmed' });
});
router.get('/stats', authenticate, authorize('admin'), getAdminStats);

export default router;
