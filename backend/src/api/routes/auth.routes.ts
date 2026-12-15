import { Router } from 'express';

import changePassword from '../../controllers/auth/changePassword.js';
import checkResetLink from '../../controllers/auth/checkResetLink.js';
import forgotPassword from '../../controllers/auth/forgotPassword.js';
import getResetAvailability from '../../controllers/auth/getResetAvailability.js';
import getMe from '../../controllers/auth/getMe.js';
import getSessions from '../../controllers/auth/getSessions.js';
import login from '../../controllers/auth/login.js';
import logout from '../../controllers/auth/logout.js';
import revokeOtherSessions from '../../controllers/auth/revokeOtherSessions.js';
import resetPassword from '../../controllers/auth/resetPassword.js';
import revokeSession from '../../controllers/auth/revokeSession.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';
import { loginLimiter, resetLimiter } from '../middleware/rate-limiter.js';

const router = Router();

router.post('/login', loginLimiter, asyncHandler(login));
router.post('/logout', authenticate, asyncHandler(logout));
router.get('/me', authenticate, asyncHandler(getMe));
router.post('/password', authenticate, loginLimiter, asyncHandler(changePassword));
router.get('/sessions', authenticate, asyncHandler(getSessions));
router.post('/sessions/revoke-others', authenticate, asyncHandler(revokeOtherSessions));
router.delete('/sessions/:sessionId', authenticate, asyncHandler(revokeSession));

// Forgot password (public, no session).
router.get('/reset/available', asyncHandler(getResetAvailability));
router.post('/forgot', resetLimiter, asyncHandler(forgotPassword));
router.post('/reset/check', resetLimiter, asyncHandler(checkResetLink));
router.post('/reset', resetLimiter, asyncHandler(resetPassword));

export default router;
