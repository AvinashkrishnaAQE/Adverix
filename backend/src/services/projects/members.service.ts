import type { MemberRow } from '../../queries/project-members.queries.js';

export type { MemberRow };
export {
  countOtherRedTeamAdmins as otherRedTeamAdmins,
  findMemberRole as memberRole,
  listProjectMembers as listMembers,
} from '../../queries/project-members.queries.js';

export function publicMember(m: MemberRow) {
  return {
    userId: m.user_id,
    name: m.name,
    email: m.email,
    role: m.role,
    isActive: m.is_active,
    invitePending: m.invite_pending,
    lastLoginAt: m.last_login_at,
    addedAt: m.created_at,
    addedByName: m.added_by_name,
  };
}
