import { Router } from 'express';

import getAccuracy from '../../controllers/judge/getAccuracy.js';
import getLabelQueue from '../../controllers/judge/getLabelQueue.js';
import labelAttack from '../../controllers/judge/labelAttack.js';
import startAccuracyRun from '../../controllers/judge/startAccuracyRun.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

// Mounted at /api/v1/projects/:projectId/judge
const router = Router({ mergeParams: true });
router.use(authenticate);

const canEdit = requireRole('admin', 'tester');

router.get('/', asyncHandler(getAccuracy));
router.get('/attacks', asyncHandler(getLabelQueue));
router.put('/attacks/:attackId/label', canEdit, asyncHandler(labelAttack));
router.post('/runs', canEdit, asyncHandler(startAccuracyRun));

export default router;
