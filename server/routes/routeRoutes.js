import { Router } from 'express';
import { createRoute, deleteRoute, getRoute, listRoutes, updateRoute } from '../controllers/routeController.js';
import { createStop, getStopsForRoute } from '../controllers/stopController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listRoutes);
router.post('/', createRoute);
router.get('/:routeId/stops', getStopsForRoute);
router.post('/:routeId/stops', createStop);
router.get('/:id', getRoute);
router.put('/:id', updateRoute);
router.delete('/:id', deleteRoute);

export default router;
