import { Router } from 'express';

import getProjectAuditLog from '../../controllers/audit/getProjectAuditLog.js';
import addMember from '../../controllers/members/addMember.js';
import getMembers from '../../controllers/members/getMembers.js';
import removeMember from '../../controllers/members/removeMember.js';
import resendMemberInvite from '../../controllers/members/resendMemberInvite.js';
import updateMember from '../../controllers/members/updateMember.js';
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

// Mounted at /api/v1/projects. Who may do what is decided per project, by the person's role there
// (see assertEditable, assertCanWork and assertRedTeamAdmin in project.service).
const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(getProjects));
// Only Red team admins create projects (and test a connection before one exists).
router.post('/', requireRole('red_team_admin'), asyncHandler(createProject));
router.post('/test-connection', asyncHandler(testProjectConnection));
router.get('/:projectId', asyncHandler(getProject));
router.patch('/:projectId', asyncHandler(updateProject));
router.put('/:projectId/connector', asyncHandler(updateProjectConnector));
router.post('/:projectId/authorisation', asyncHandler(recordAuthorisation));
router.post('/:projectId/archive', asyncHandler(archiveProject));
router.post('/:projectId/restore', asyncHandler(restoreProject));
router.get('/:projectId/members', asyncHandler(getMembers));
router.post('/:projectId/members', asyncHandler(addMember));
router.patch('/:projectId/members/:userId', asyncHandler(updateMember));
router.delete('/:projectId/members/:userId', asyncHandler(removeMember));
router.post('/:projectId/members/:userId/invite', asyncHandler(resendMemberInvite));
router.get('/:projectId/audit', asyncHandler(getProjectAuditLog));

export default router;
