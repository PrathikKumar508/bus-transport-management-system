import { Router } from 'express';
import { createStop, deleteStop, listStops, updateStop } from '../controllers/stopController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listStops);
router.post('/:routeId', createStop);
router.put('/:id', updateStop);
router.delete('/:id', deleteStop);

export default router;
