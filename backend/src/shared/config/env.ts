import { z } from 'zod';

/**
 * Every setting the backend reads, validated once at start-up. Fail fast on bad config.
 * Secrets (passwords, keys) are only ever read from here and never logged.
 */
const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(4100),
  FRONTEND_URL: z.string().default('http://localhost:3100'),
  LOG_LEVEL: z.string().optional(),

  // --- Postgres (the only data store in MVP-1)
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().default(5432),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1).default('adverix'),
  DB_SSL: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  DB_POOL_MAX: z.coerce.number().int().default(5),

  // --- Auth
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  COOKIE_SECURE: bool,

  // --- Encryption of target secrets and system prompts (AES-256-GCM, 32 bytes, base64)
  ENCRYPTION_KEY: z
    .string()
    .refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      'ENCRYPTION_KEY must be 32 bytes, base64',
    ),

  // --- Email (forgot password) through Gmail. Leave EMAIL_USER or EMAIL_PASS empty to switch
  // "Forgot password?" off. EMAIL_PASS is a Google App Password, not the normal Gmail password.
  EMAIL_USER: z.string().optional().default(''),
  EMAIL_PASS: z
    .string()
    .optional()
    .default('')
    .transform((v) => v.replace(/\s+/g, '')), // Google shows it as "abcd efgh ijkl mnop"
  EMAIL_FROM_NAME: z.string().default('Adverix'),

  // --- Seed (dev only)
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(12).optional(),
  SEED_ADMIN_NAME: z.string().default('Adverix Admin'),

  // --- Phase gating: which roadmap stage is switched on (0 = MVP-1 ... 4 = Phase 3)
  ENABLED_STAGE: z.coerce.number().int().min(0).max(4).default(0),

  // --- OpenRouter (myForge variations + myJudge). Blank = LLM features off.
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_BASE_URL: z.string().default('https://openrouter.ai/api/v1'),
  OPENROUTER_FORGE_MODEL: z.string().optional().default(''),
  OPENROUTER_JUDGE_MODEL: z.string().optional().default(''),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().default(60_000),

  // --- Campaigns
  CAMPAIGN_TARGET_RPS: z.coerce.number().positive().default(2),
  CAMPAIGN_TARGET_TIMEOUT_MS: z.coerce.number().int().default(30_000),
  CAMPAIGN_REPRO_RUNS: z.coerce.number().int().min(0).max(10).default(3),
  CAMPAIGN_MAX_ATTACKS: z.coerce.number().int().default(200),
  // Allow targets on localhost / private networks (dev). Cloud metadata is always blocked.
  ALLOW_PRIVATE_TARGETS: bool,

  // --- Queue (Redis/BullMQ is written but not connected in MVP-1)
  QUEUE_DRIVER: z.enum(['inprocess', 'bullmq']).default('inprocess'),
  REDIS_URL: z.string().optional().default(''),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    console.error(`Invalid backend configuration (backend/.env):\n${problems.join('\n')}`);
    process.exit(1);
  }
  cached = parsed.data;
  return cached;
}

export const isProduction = () => env().NODE_ENV === 'production';
