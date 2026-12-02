import { Router } from 'express';
import { getStudent, listStudents, updateStudent, updateStudentStatus } from '../controllers/studentController.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listStudents);
router.get('/:id', getStudent);
router.put('/:id', updateStudent);
router.patch('/:id/status', updateStudentStatus);

export default router;
