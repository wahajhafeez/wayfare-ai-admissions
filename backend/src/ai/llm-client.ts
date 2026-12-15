import type { z } from 'zod';

export const LLM_CLIENT = Symbol('LLM_CLIENT');

/** One input part: an uploaded file (PDF/JPEG/PNG) or text. */
export type LlmPart =
  | { kind: 'file'; mimeType: string; data: Uint8Array }
  | { kind: 'text'; text: string };

export interface LlmRequest<S extends z.ZodType> {
  system: string;
  parts: LlmPart[];
  /** The output must parse with this schema; the provider is asked for JSON matching it. */
  schema: S;
  schemaName: string;
}

export interface LlmUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export type LlmResult<T> =
  | { ok: true; data: T; model: string; usage: LlmUsage; latencyMs: number }
  /** The model answered but its JSON didn't match the schema. Not retried by the queue. */
  | {
      ok: false;
      reason: 'invalid_output';
      detail: string;
      model: string;
      usage: LlmUsage;
      latencyMs: number;
    };

/**
 * Transient provider failure (timeout, 429, 5xx, network). Thrown so the job queue retries it.
 * Anything else the provider rejects (bad key, unsupported input) is thrown as a plain Error.
 */
export class LlmTransientError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'LlmTransientError';
  }
}

/**
 * The only door to an LLM (CLAUDE.md §4). One provider behind it at a time (ADR-013); agents never
 * import a provider SDK. Never log request parts: they hold student documents.
 */
export interface LlmClient {
  readonly model: string;
  generateStructured<S extends z.ZodType>(
    request: LlmRequest<S>,
  ): Promise<LlmResult<z.output<S>>>;
}
