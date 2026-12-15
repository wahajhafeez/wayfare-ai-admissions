import type { Request } from 'express';
import { requestMeta } from '../../common/http/request-meta.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import type { Actor } from '../verification/sources.service.js';

export const actorOf = (auth: AuthContext, req: Request): Actor => ({
  userId: auth.userId,
  meta: requestMeta(req),
});
