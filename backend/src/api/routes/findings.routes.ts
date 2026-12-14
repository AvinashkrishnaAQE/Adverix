import { Router } from 'express';

import getFinding from '../../controllers/findings/getFinding.js';
import getFindings from '../../controllers/findings/getFindings.js';
import getScorecard from '../../controllers/findings/getScorecard.js';
import triageFinding from '../../controllers/findings/triageFinding.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

// Mounted at /api/v1/projects/:projectId
const router = Router({ mergeParams: true });
router.use(authenticate);

router.get('/findings', asyncHandler(getFindings));
router.get('/findings/:findingId', asyncHandler(getFinding));
router.patch('/findings/:findingId', requireRole('admin', 'tester'), asyncHandler(triageFinding));
router.get('/scorecard', asyncHandler(getScorecard));

export default router;
