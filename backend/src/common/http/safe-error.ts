import { DrizzleQueryError } from 'drizzle-orm/errors';

/**
 * What may go into a log line about an error. Drizzle's query errors carry the statement AND its
 * parameters in `message` — on a failed sign-up insert that is the email, the name and the hash; on
 * a failed extraction insert, the student's passport fields. Logs must never hold that (CLAUDE.md
 * §12), so only the driver's code/message and the parameter-free statement are kept, and never
 * Postgres' `detail`, which repeats row values.
 */
export function safeError(error: unknown): { name: string; message: string; code?: string; query?: string } {
  if (error instanceof DrizzleQueryError) {
    const cause = error.cause as { code?: unknown; message?: unknown } | undefined;
    return {
      name: 'DrizzleQueryError',
      code: typeof cause?.code === 'string' ? cause.code : undefined,
      message: typeof cause?.message === 'string' ? cause.message.slice(0, 300) : 'query failed',
      query: error.query.slice(0, 300),
    };
  }
  if (error instanceof Error) return { name: error.name, message: error.message.slice(0, 500) };
  return { name: 'Error', message: String(error).slice(0, 500) };
}

/** A stack without the first line (the message), for the same reason. */
export function safeStack(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  return error.stack.split('\n').slice(1).join('\n');
}
