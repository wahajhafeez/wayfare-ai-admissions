import type { PublicUser } from '@wayfare/shared';
import type { UserRow } from '../../database/schema/index.js';

/** The only way a user row leaves the API — the password hash can't slip through. */
export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}
