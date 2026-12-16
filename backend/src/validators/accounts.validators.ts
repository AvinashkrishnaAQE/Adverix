import { z } from 'zod';

/** Own password: at least 12 characters (long beats complex). */
export const newPasswordSchema = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .max(200, 'Use at most 200 characters.');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(200),
    newPassword: newPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'The new password must be different from the current one.',
    path: ['newPassword'],
  });

/** Workspace role: admins see and manage every project; members only the projects they're on. */
export const roleSchema = z.enum(['admin', 'member']);
/** Role inside one project. */
export const projectRoleSchema = z.enum(['admin', 'tester', 'viewer']);

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const nameSchema = z.string().trim().min(2, 'Enter their name.').max(120);

export const createUserSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  role: roleSchema,
  /** Optional: projects to put them on straight away, with their role in each. */
  projects: z
    .array(z.object({ projectId: z.string().uuid(), role: projectRoleSchema }))
    .max(100)
    .default([]),
});

/** Add someone to a project: an existing person by email, or a new one (then a name is needed). */
export const addMemberSchema = z.object({
  email: emailSchema,
  name: nameSchema.optional(),
  role: projectRoleSchema,
});

export const updateMemberSchema = z.object({ role: projectRoleSchema });

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    role: roleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

/** Audit log filter; page and pageSize are read by parsePagination(). */
export const auditQuerySchema = z.object({
  action: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z_.]*$/)
    .optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
});

/** Reset tokens are 32 random bytes, base64url (43 characters). */
const resetTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'This reset link is not valid.');

export const checkResetSchema = z.object({ token: resetTokenSchema });

export const resetPasswordSchema = z.object({
  token: resetTokenSchema,
  newPassword: newPasswordSchema,
});
