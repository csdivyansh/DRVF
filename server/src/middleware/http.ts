import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ZodError, type z, type ZodTypeAny } from 'zod';
import type { User } from '@drvf/shared';
import { env } from '../config/env.js';
import { db } from '../data/store.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);

/** Wraps async handlers so rejections reach the error middleware. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export const parseBody = <S extends ZodTypeAny>(schema: S, body: unknown): z.output<S> => schema.parse(body);

export function signToken(userId: string) {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] });
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Authentication required'));
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET) as jwt.JwtPayload;
    const record = db.users.find((u) => u.id === payload.sub);
    if (!record) return next(new HttpError(401, 'User no longer exists'));
    const { passwordHash: _ignored, ...user } = record;
    req.user = user;
    next();
  } catch {
    next(new HttpError(401, 'Session expired — please sign in again'));
  }
};

/** Viewers have read-only access. */
export const requireWrite: RequestHandler = (req, _res, next) => {
  if (req.method !== 'GET' && req.user?.role === 'viewer') return next(new HttpError(403, 'Your role has read-only access'));
  next();
};

export const mockLatency: RequestHandler = (_req, _res, next) => {
  if (env.MOCK_LATENCY_MS > 0) setTimeout(next, env.MOCK_LATENCY_MS);
  else next();
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Validation failed', details: err.flatten().fieldErrors });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

export const actorOf = (req: Request) => ({ id: req.user?.id ?? 'anonymous', name: req.user?.name ?? 'Anonymous' });
