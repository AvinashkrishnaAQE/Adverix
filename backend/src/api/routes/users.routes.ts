import { Router } from 'express';

import createUser from '../../controllers/users/createUser.js';
import getUsers from '../../controllers/users/getUsers.js';
import resetUserPassword from '../../controllers/users/resetUserPassword.js';
import updateUser from '../../controllers/users/updateUser.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

// Mounted at /api/v1/users. Admins only.
const router = Router();
router.use(authenticate, requireRole('admin'));

router.get('/', asyncHandler(getUsers));
router.post('/', asyncHandler(createUser));
router.patch('/:userId', asyncHandler(updateUser));
router.post('/:userId/reset-password', asyncHandler(resetUserPassword));

export default router;
