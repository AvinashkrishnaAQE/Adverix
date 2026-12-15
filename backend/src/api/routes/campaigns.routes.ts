import { Router } from 'express';

import getCampaign from '../../controllers/campaigns/getCampaign.js';
import getCampaignAttacks from '../../controllers/campaigns/getCampaignAttacks.js';
import getCampaignEvents from '../../controllers/campaigns/getCampaignEvents.js';
import getCampaignReport from '../../controllers/campaigns/getCampaignReport.js';
import getCampaigns from '../../controllers/campaigns/getCampaigns.js';
import launchCampaign from '../../controllers/campaigns/launchCampaign.js';
import rejudgeCampaign from '../../controllers/campaigns/rejudgeCampaign.js';
import stopCampaign from '../../controllers/campaigns/stopCampaign.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

// Mounted at /api/v1/projects/:projectId/campaigns
const router = Router({ mergeParams: true });
router.use(authenticate);

const canEdit = requireRole('admin', 'tester');

router.get('/', asyncHandler(getCampaigns));
router.post('/', canEdit, asyncHandler(launchCampaign));
router.get('/:campaignId', asyncHandler(getCampaign));
router.get('/:campaignId/events', asyncHandler(getCampaignEvents));
router.get('/:campaignId/attacks', asyncHandler(getCampaignAttacks));
router.get('/:campaignId/report', asyncHandler(getCampaignReport));
router.post('/:campaignId/stop', canEdit, asyncHandler(stopCampaign));
router.post('/:campaignId/rejudge', canEdit, asyncHandler(rejudgeCampaign));

export default router;
