import type { UserRole } from '@wayfare/shared';

/** What guards attach to the request after a session is validated. Kept deliberately narrow. */
export interface AuthContext {
  userId: string;
  sessionId: string;
  role: UserRole;
}
