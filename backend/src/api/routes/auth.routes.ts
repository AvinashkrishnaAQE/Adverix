import { Router } from 'express';

import getMe from '../../controllers/auth/getMe.js';
import login from '../../controllers/auth/login.js';
import logout from '../../controllers/auth/logout.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';
import { loginLimiter } from '../middleware/rate-limiter.js';

const router = Router();

router.post('/login', loginLimiter, asyncHandler(login));
router.post('/logout', authenticate, asyncHandler(logout));
router.get('/me', authenticate, asyncHandler(getMe));

export default router;
