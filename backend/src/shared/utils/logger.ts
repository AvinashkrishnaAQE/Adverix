import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';
const level = process.env.LOG_LEVEL ?? (isProduction ? 'info' : 'debug');

/**
 * Paths that must never reach a log line: credentials, tokens, target secrets, system prompts.
 */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'password',
  '*.password',
  'token',
  '*.token',
  'secretHeaders',
  'loginCredentials',
  '*.loginCredentials',
  '*.secretHeaders',
  'systemPrompt',
  '*.systemPrompt',
  'apiKey',
  '*.apiKey',
];

/**
 * Every log line is also saved to backend/logs/backend.log (JSON, one line each), so an error
 * can be looked up after the terminal is cleared. The file is never rotated: delete it by hand.
 * Read it nicely with: npx pino-pretty < logs/backend.log
 */
export const LOG_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../logs/backend.log',
);

export const logger = pino({
  level,
  redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
  transport: {
    targets: [
      isProduction
        ? { target: 'pino/file', level, options: { destination: 1 } }
        : {
            target: 'pino-pretty',
            level,
            options: { colorize: true, translateTime: 'SYS:standard', ignore: 'pid,hostname' },
          },
      { target: 'pino/file', level, options: { destination: LOG_FILE, mkdir: true } },
    ],
  },
});
