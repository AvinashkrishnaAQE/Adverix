import { Router } from 'express';

import getConfig from '../../controllers/meta/getConfig.js';
import getLibrary from '../../controllers/meta/getLibrary.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

const router = Router();
router.use(authenticate);

router.get('/config', asyncHandler(getConfig));
router.get('/library', asyncHandler(getLibrary));

export default router;
