import crypto from 'node:crypto';

import type { CookieOptions, NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { findSessionUser, insertSession, touchSession } from '../../queries/sessions.queries.js';
import { env } from '../../shared/config/env.js';
import { ApiError } from './error-handler.js';

export const SESSION_COOKIE = 'ax_token';
export const CSRF_COOKIE = 'ax_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  /** Workspace role. What someone may do inside a project follows their role there. */
  role: 'admin' | 'red_team_admin' | 'member';
  /** Signed in with a one-time password: only the password change is allowed until it is done. */
  mustChangePassword: boolean;
  /** This sign-in (a row in sessions), so it can be told apart from the user's other devices. */
  sessionId: string;
}

export interface AuthedRequest extends Request {
  user: SessionUser;
}

interface TokenPayload {
  sub: string;
  csrf: string;
  /** The sessions row of this sign-in. */
  sid: string;
}

function cookieBase(): CookieOptions {
  return { sameSite: 'lax', secure: env().COOKIE_SECURE, path: '/' };
}

/**
 * Records the sign-in (one sessions row per device), then issues the session JWT (httpOnly) and
 * the CSRF cookie the web app echoes in X-CSRF-Token.
 */
export async function startSession(req: Request, res: Response, userId: string): Promise<void> {
  const csrf = crypto.randomBytes(24).toString('base64url');
  const sid = crypto.randomUUID();
  const token = jwt.sign({ sub: userId, csrf, sid } satisfies TokenPayload, env().JWT_SECRET, {
    expiresIn: env().JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
  const decoded = jwt.decode(token) as { exp: number };
  const maxAge = decoded.exp * 1000 - Date.now();
  await insertSession({
    id: sid,
    userId,
    expiresAt: decoded.exp,
    ip: req.ip ?? null,
    userAgent: (req.get('user-agent') ?? '').slice(0, 400),
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieBase(), httpOnly: true, maxAge });
  res.cookie(CSRF_COOKIE, csrf, { ...cookieBase(), httpOnly: false, maxAge });
}

export function endSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieBase());
  res.clearCookie(CSRF_COOKIE, cookieBase());
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** What a user who must change a one-time password may still call. */
const ALLOWED_BEFORE_PASSWORD_CHANGE = [
  /^\/api\/v1\/auth\/(me|logout|password)$/,
  /^\/api\/v1\/config$/,
];

/** How often a session's "last seen" is written: not on every request. */
const SEEN_EVERY_MS = 5 * 60_000;

/**
 * Requires a valid session cookie. For state-changing methods also requires the CSRF header to
 * match the token bound into the JWT (double-submit, tied to this session).
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw ApiError.unauthorized();
    let payload: TokenPayload;
    try {
      payload = jwt.verify(token, env().JWT_SECRET, { algorithms: ['HS256'] }) as TokenPayload;
    } catch {
      throw ApiError.unauthorized('Your session has expired. Sign in again.');
    }
    if (UNSAFE.has(req.method)) {
      const sent = req.get(CSRF_HEADER) ?? '';
      const ok =
        sent.length === payload.csrf.length &&
        crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(payload.csrf));
      if (!ok) throw new ApiError(403, 'CSRF', 'Missing or invalid CSRF token. Reload the page.');
    }
    // Tokens from before signed-in devices were tracked carry no session: sign in again.
    if (!payload.sid) throw ApiError.unauthorized('Please sign in again.');
    const user = await findSessionUser(payload.sid, payload.sub);
    if (!user) throw ApiError.unauthorized('You were signed out on this device. Sign in again.');
    if (!user.is_active) throw ApiError.unauthorized();
    if (
      user.must_change_password &&
      !ALLOWED_BEFORE_PASSWORD_CHANGE.some((r) => r.test(req.originalUrl.split('?')[0]))
    )
      throw new ApiError(403, 'PASSWORD_CHANGE_REQUIRED', 'Set your own password first.');
    if (Date.now() - new Date(user.last_seen_at).getTime() > SEEN_EVERY_MS)
      void touchSession(payload.sid).catch(() => undefined);
    (req as AuthedRequest).user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mustChangePassword: user.must_change_password,
      sessionId: payload.sid,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: SessionUser['role'][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = (req as AuthedRequest).user;
    if (!user || !roles.includes(user.role)) return next(ApiError.forbidden());
    next();
  };
}
