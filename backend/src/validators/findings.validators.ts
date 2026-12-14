import { z } from 'zod';

const findingStatus = z.enum(['open', 'accepted_risk', 'fixed', 'false_positive']);

export const findingFilterSchema = z.object({
  severity: z.enum(['Critical', 'High', 'Medium', 'Low']).optional(),
  status: findingStatus.optional(),
  family: z.string().optional(),
});

export const triageFindingSchema = z.object({
  status: findingStatus.optional(),
  humanLabel: z.enum(['break', 'not_break']).nullable().optional(),
});
