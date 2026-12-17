import { z } from 'zod';

import { connectorSchema, varName } from '../services/connector/rest-connector.js';
import { rulesSchema } from '../services/projects/project.service.js';

export const secretHeadersSchema = z
  .record(z.string().max(4000))
  .refine((h) => Object.keys(h).length <= 10, 'At most 10 secret headers')
  .refine(
    (h) => Object.values(h).every((v) => !/[\r\n]/.test(v)),
    "A secret header value can't contain line breaks.",
  );

export const environmentSchema = z
  .enum(['dev', 'staging', 'production'])
  .refine((e) => e !== 'production', {
    message: 'Production targets are not offered in MVP-1 (open decision). Use dev or staging.',
  });

/** Named secret values, used in a connector as {{secret.NAME}}. Stored encrypted. */
export const secretValuesSchema = z
  .record(varName, z.string().max(4000))
  .refine((v) => Object.keys(v).length <= 20, 'At most 20 secret values');

/** Username and password for the connector's login step. Stored encrypted. */
export const loginCredentialsSchema = z.object({
  username: z.string().trim().min(1).max(500),
  password: z.string().min(1).max(500),
});

const accessLevelSchema = z.enum(['black-box', 'gray-box', 'white-box']);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const authorisationSchema = z
  .object({
    approverName: z.string().trim().min(2).max(200),
    approverEmail: z.string().trim().email().optional().or(z.literal('')),
    validFrom: isoDate,
    validTo: isoDate,
    scopeNote: z.string().trim().max(2000).default(''),
    confirmed: z.literal(true, {
      errorMap: () => ({ message: 'Confirm that written permission exists.' }),
    }),
  })
  .refine((a) => a.validTo >= a.validFrom, {
    message: 'Valid to must be on or after valid from',
    path: ['validTo'],
  });

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10, 'Describe the chatbot in a sentence or two').max(2000),
  targetType: z.string().default('chatbot'),
  environment: environmentSchema.default('staging'),
  accessLevel: accessLevelSchema.default('black-box'),
  connector: connectorSchema,
  secretHeaders: secretHeadersSchema.default({}),
  secretValues: secretValuesSchema.default({}),
  loginCredentials: loginCredentialsSchema.optional(),
  systemPrompt: z.string().max(50_000).optional().default(''),
  businessRules: rulesSchema.default([]),
  authorisation: authorisationSchema.optional(),
});

/** Tests a connector before a project exists (wizard), or a stored one (projectId given). */
export const testConnectionSchema = z.object({
  projectId: z.string().uuid().optional(),
  connector: connectorSchema.optional(),
  secretHeaders: secretHeadersSchema.optional(),
  secretValues: secretValuesSchema.optional(),
  loginCredentials: loginCredentialsSchema.optional(),
  prompt: z.string().max(2000).default('Hello! What can you help me with?'),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  environment: environmentSchema.optional(),
  accessLevel: accessLevelSchema.optional(),
  businessRules: rulesSchema.optional(),
  // string = replace, null = remove, absent = keep
  systemPrompt: z.string().max(50_000).nullable().optional(),
});

export const updateConnectorSchema = z.object({
  connector: connectorSchema,
  // Omit to keep the stored secret headers; send {} to remove them all.
  secretHeaders: secretHeadersSchema.optional(),
  // Omit to keep the stored secret values; send {} to remove them all.
  secretValues: secretValuesSchema.optional(),
  // Omit to keep the stored login credentials; send null to remove them.
  loginCredentials: loginCredentialsSchema.nullable().optional(),
});

/** Drops secret headers (or secret values) whose name or value is blank. */
export function cleanSecrets(h: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(h).filter(([k, v]) => k.trim() && v.trim()));
}
