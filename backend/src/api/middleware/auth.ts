import crypto from 'node:crypto';

import type { CookieOptions, NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { queryOne } from '../../shared/config/database.js';
import { env } from '../../shared/config/env.js';
import { ApiError } from './error-handler.js';

export const SESSION_COOKIE = 'ax_token';
export const CSRF_COOKIE = 'ax_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'tester' | 'viewer';
}

export interface AuthedRequest extends Request {
  user: SessionUser;
}

interface TokenPayload {
  sub: string;
  csrf: string;
}

function cookieBase(): CookieOptions {
  return { sameSite: 'lax', secure: env().COOKIE_SECURE, path: '/' };
}

/** Issues the session JWT (httpOnly) and the CSRF cookie the web app echoes in X-CSRF-Token. */
export function startSession(res: Response, userId: string): void {
  const csrf = crypto.randomBytes(24).toString('base64url');
  const token = jwt.sign({ sub: userId, csrf } satisfies TokenPayload, env().JWT_SECRET, {
    expiresIn: env().JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
  const decoded = jwt.decode(token) as { exp: number };
  const maxAge = decoded.exp * 1000 - Date.now();
  res.cookie(SESSION_COOKIE, token, { ...cookieBase(), httpOnly: true, maxAge });
  res.cookie(CSRF_COOKIE, csrf, { ...cookieBase(), httpOnly: false, maxAge });
}

export function endSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieBase());
  res.clearCookie(CSRF_COOKIE, cookieBase());
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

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
    const user = await queryOne<SessionUser & { is_active: boolean }>(
      'SELECT id, email, name, role, is_active FROM users WHERE id = $1',
      [payload.sub],
    );
    if (!user || !user.is_active) throw ApiError.unauthorized();
    (req as AuthedRequest).user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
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
