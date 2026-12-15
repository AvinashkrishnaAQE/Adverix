import rateLimit from 'express-rate-limit';

/** General API limit (in-memory store; switch to rate-limit-redis when Redis is turned on). */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

/** Failed sign-ins per IP. Successful ones don't count. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again in 15 minutes.' },
  },
});

/** Forgot-password requests and reset-link checks per IP (the per-account limit is in the DB). */
export const resetLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Too many tries. Try again in 15 minutes.' },
  },
});
