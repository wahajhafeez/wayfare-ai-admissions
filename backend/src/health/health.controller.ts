import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Response } from 'express';
import { Public } from '../common/decorators/auth.decorators.js';
import { ENV, type Env } from '../config/env.js';
import { DB, type Database } from '../database/database.module.js';

type ReadyBody = {
  status: 'ok' | 'error';
  database: 'ok' | 'unreachable';
  reason?: string;
};

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Liveness: the process is up. Does not touch dependencies. */
  @Public()
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /**
   * Readiness: can this instance serve requests (database reachable)? 503 if not.
   * The underlying reason is included only outside production.
   */
  @Public()
  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadyBody> {
    try {
      await this.db.execute(sql`select 1`);
      return { status: 'ok', database: 'ok' };
    } catch (error) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      const body: ReadyBody = { status: 'error', database: 'unreachable' };
      if (this.env.NODE_ENV !== 'production') body.reason = describe(error);
      return body;
    }
  }
}

/** Drizzle wraps driver errors; surface the innermost message (e.g. ECONNREFUSED, role does not exist). */
export function describe(error: unknown): string {
  let current: unknown = error;
  let message = String(error);
  for (let depth = 0; current && depth < 5; depth++) {
    if (current instanceof Error && current.message) message = current.message;
    else if (typeof current === 'object' && current && 'code' in current)
      message = String((current as { code: unknown }).code);
    current =
      typeof current === 'object' && current && 'cause' in current
        ? (current as { cause: unknown }).cause
        : undefined;
  }
  return message;
}
