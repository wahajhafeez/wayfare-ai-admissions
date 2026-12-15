import type { NextFunction, Request, Response } from 'express';
import { v7 as uuidv7 } from 'uuid';

const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

/** Accepts an upstream X-Request-Id (from the Next.js BFF) if well-formed, else generates one. */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.get('x-request-id');
  req.requestId = incoming && SAFE_ID.test(incoming) ? incoming : uuidv7();
  res.setHeader('x-request-id', req.requestId);
  next();
}
