import { Router } from 'express';

import getAuditLog from '../../controllers/audit/getAuditLog.js';
import search from '../../controllers/search/search.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

// Mounted at /api/v1: workspace-wide reads that belong to no single project.
const router = Router();

router.get('/search', authenticate, asyncHandler(search));
router.get('/audit', authenticate, requireRole('admin'), asyncHandler(getAuditLog));

export default router;
