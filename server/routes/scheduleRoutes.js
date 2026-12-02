import { Router } from 'express';
import { createSchedule, deleteSchedule, getSchedule, listSchedules, updateSchedule } from '../controllers/scheduleController.js';
import { getStopsForSchedule } from '../controllers/stopController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listSchedules);
router.get('/:scheduleId/stops', getStopsForSchedule);
router.get('/:id', getSchedule);
router.post('/', createSchedule);
router.put('/:id', updateSchedule);
router.delete('/:id', deleteSchedule);

export default router;
