import { Router } from 'express';

import getHealth from '../../controllers/health/getHealth.js';
import { asyncHandler } from '../middleware/error-handler.js';

const router = Router();

router.get('/health', asyncHandler(getHealth));

export default router;
