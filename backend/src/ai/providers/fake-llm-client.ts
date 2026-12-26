import type { z } from 'zod';
import type { LlmClient, LlmRequest, LlmResult } from '../llm-client.js';

export type FakeResponder = (request: LlmRequest<z.ZodType>) => unknown;

/**
 * Deterministic LlmClient: no network, no key. Tests queue raw model outputs (fixtures) or a
 * responder; `LLM_PROVIDER=fake` uses it locally so the whole flow runs without an LLM.
 * Raw outputs still go through the request's zod schema, exactly like a real provider.
 */
export class FakeLlmClient implements LlmClient {
  readonly model = 'fake';
  /** What each call received (file parts summarised — tests assert on them, never on bytes). */
  readonly calls: {
    system: string;
    texts: string[];
    files: { mimeType: string; bytes: number }[];
  }[] = [];
  /** Raw outputs to return next; an Error instance is thrown instead. */
  private readonly queued: unknown[] = [];
  /** Test hook: runs while the "model" is busy, before it answers (e.g. delete the document meanwhile). */
  beforeAnswer?: () => Promise<void>;

  constructor(private readonly responder?: FakeResponder) {}

  /** Next call returns this raw output (or throws it, if it's an Error). */
  respondWith(...outputs: unknown[]): this {
    this.queued.push(...outputs);
    return this;
  }

  async generateStructured<S extends z.ZodType>(
    request: LlmRequest<S>,
  ): Promise<LlmResult<z.output<S>>> {
    this.calls.push({
      system: request.system,
      texts: request.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])),
      files: request.parts.flatMap((p) =>
        p.kind === 'file'
          ? [{ mimeType: p.mimeType, bytes: p.data.byteLength }]
          : [],
      ),
    });
    if (this.beforeAnswer) {
      const hook = this.beforeAnswer;
      this.beforeAnswer = undefined;
      await hook();
    }
    const next =
      this.queued.length > 0 ? this.queued.shift() : this.responder?.(request);
    if (next instanceof Error) throw next;
    const usage = { inputTokens: 0, outputTokens: 0 };
    const parsed = request.schema.safeParse(next);
    return parsed.success
      ? { ok: true, data: parsed.data, model: this.model, usage, latencyMs: 0 }
      : {
          ok: false,
          reason: 'invalid_output',
          detail: 'Fake output did not match schema',
          model: this.model,
          usage,
          latencyMs: 0,
        };
  }
}
