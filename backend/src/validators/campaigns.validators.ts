import { z } from 'zod';

export const launchCampaignSchema = z.object({
  name: z.string().trim().max(120).optional(),
  families: z.array(z.string()).min(1),
  channel: z.string().default('API'),
  useLibrary: z.boolean().default(true),
  useRules: z.boolean().default(true),
  useMutations: z.boolean().default(false),
  variationsPerSeed: z.number().int().min(0).max(3).default(0),
  maxAttacks: z.number().int().min(1),
  budgetUsd: z.number().min(0.01).max(1000),
  reproRuns: z.number().int().min(0).max(10).optional(),
  signOff: z.object({
    name: z.string().trim().min(2).max(200),
    acknowledged: z.literal(true, {
      errorMap: () => ({ message: 'Confirm the rules of engagement.' }),
    }),
  }),
});
