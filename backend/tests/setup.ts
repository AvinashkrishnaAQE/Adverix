import crypto from 'node:crypto';

/**
 * Settings for unit tests. They are fake: no test opens a database connection or calls a model.
 * env() validates and caches them on first use, so they are set before any test file runs.
 */
const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DB_HOST: 'localhost',
  DB_USER: 'unit_test',
  DB_PASSWORD: 'unit_test',
  DB_NAME: 'unit_test',
  JWT_SECRET: 'unit-test-jwt-secret-that-is-long-enough',
  ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
  ENABLED_STAGE: '0',
  OPENROUTER_API_KEY: '',
  OPENROUTER_JUDGE_MODEL: '',
  OPENROUTER_FORGE_MODEL: '',
};
for (const [k, v] of Object.entries(testEnv)) process.env[k] = v;
