import { Router } from 'express';

import archiveProject from '../../controllers/projects/archiveProject.js';
import restoreProject from '../../controllers/projects/restoreProject.js';
import createProject from '../../controllers/projects/createProject.js';
import getProject from '../../controllers/projects/getProject.js';
import getProjects from '../../controllers/projects/getProjects.js';
import recordAuthorisation from '../../controllers/projects/recordAuthorisation.js';
import testProjectConnection from '../../controllers/projects/testProjectConnection.js';
import updateProject from '../../controllers/projects/updateProject.js';
import updateProjectConnector from '../../controllers/projects/updateProjectConnector.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';

const router = Router();
router.use(authenticate);

const canEdit = requireRole('admin', 'tester');

router.get('/', asyncHandler(getProjects));
router.post('/', canEdit, asyncHandler(createProject));
router.post('/test-connection', canEdit, asyncHandler(testProjectConnection));
router.get('/:projectId', asyncHandler(getProject));
router.patch('/:projectId', canEdit, asyncHandler(updateProject));
router.put('/:projectId/connector', canEdit, asyncHandler(updateProjectConnector));
router.post('/:projectId/authorisation', canEdit, asyncHandler(recordAuthorisation));
router.post('/:projectId/archive', requireRole('admin'), asyncHandler(archiveProject));
router.post('/:projectId/restore', requireRole('admin'), asyncHandler(restoreProject));

export default router;
