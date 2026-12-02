import { Router } from 'express';
import { cancelAllocation, createAllocation, getAllocation, listAllocations } from '../controllers/allocationController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listAllocations);
router.get('/:id', getAllocation);
router.post('/', createAllocation);
router.patch('/:id/cancel', cancelAllocation);

export default router;
