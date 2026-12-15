import { Router } from 'express';

import changePassword from '../../controllers/auth/changePassword.js';
import getMe from '../../controllers/auth/getMe.js';
import getSessions from '../../controllers/auth/getSessions.js';
import login from '../../controllers/auth/login.js';
import logout from '../../controllers/auth/logout.js';
import revokeOtherSessions from '../../controllers/auth/revokeOtherSessions.js';
import revokeSession from '../../controllers/auth/revokeSession.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';
import { loginLimiter } from '../middleware/rate-limiter.js';

const router = Router();

router.post('/login', loginLimiter, asyncHandler(login));
router.post('/logout', authenticate, asyncHandler(logout));
router.get('/me', authenticate, asyncHandler(getMe));
router.post('/password', authenticate, loginLimiter, asyncHandler(changePassword));
router.get('/sessions', authenticate, asyncHandler(getSessions));
router.post('/sessions/revoke-others', authenticate, asyncHandler(revokeOtherSessions));
router.delete('/sessions/:sessionId', authenticate, asyncHandler(revokeSession));

export default router;
