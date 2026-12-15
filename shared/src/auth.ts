import { z } from 'zod';

/** RBAC roles. MVP implements `student` and `platform_admin`; the others are reserved. */
export const USER_ROLES = ['student', 'counselor', 'org_admin', 'platform_admin'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address' }).max(254));

const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { message: `Use at least ${PASSWORD_MIN_LENGTH} characters` })
  .max(PASSWORD_MAX_LENGTH, { message: `Use at most ${PASSWORD_MAX_LENGTH} characters` });

export const signUpRequestSchema = z.object({
  fullName: z.string().trim().min(1, { message: 'Enter your name' }).max(120),
  email: emailSchema,
  password: newPasswordSchema,
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

export const signInRequestSchema = z.object({
  email: emailSchema,
  // No length policy on sign-in: never leak the policy through a different error.
  password: z.string().min(1, { message: 'Enter your password' }).max(PASSWORD_MAX_LENGTH),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** The only user shape that leaves the API. Never includes the password hash. */
export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  fullName: z.string(),
  role: userRoleSchema,
  createdAt: z.iso.datetime(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const authSessionResponseSchema = z.object({
  user: publicUserSchema,
  session: z.object({
    /** Opaque bearer token. Stored by the web app in an httpOnly cookie, never exposed to client JS. */
    token: z.string().min(32),
    expiresAt: z.iso.datetime(),
  }),
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const meResponseSchema = z.object({ user: publicUserSchema });
export type MeResponse = z.infer<typeof meResponseSchema>;
