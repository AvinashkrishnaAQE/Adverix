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

export const logger = pino({
  level,
  redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard', ignore: 'pid,hostname' },
      },
});
