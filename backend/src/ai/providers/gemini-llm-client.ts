import { ApiError, GoogleGenAI, type Part } from '@google/genai';
import { z } from 'zod';
import {
  LlmTransientError,
  type LlmClient,
  type LlmPart,
  type LlmRequest,
  type LlmResult,
} from '../llm-client.js';

const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

/**
 * Gemini via @google/genai (ADR-013). Structured output through `responseJsonSchema`; the response
 * is still parsed with the zod schema — the provider's schema mode is a hint, not a guarantee.
 */
export class GeminiLlmClient implements LlmClient {
  private readonly ai: GoogleGenAI;

  constructor(
    readonly model: string,
    apiKey: string,
    timeoutMs: number,
  ) {
    // SDK retries off: the job queue owns retries, so attempts and backoff live in one place.
    this.ai = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } },
    });
  }

  async generateStructured<S extends z.ZodType>(
    request: LlmRequest<S>,
  ): Promise<LlmResult<z.output<S>>> {
    const started = Date.now();
    let response;
    try {
      response = await this.ai.models.generateContent({
        model: this.model,
        contents: [{ role: 'user', parts: request.parts.map(toPart) }],
        config: {
          systemInstruction: request.system,
          responseMimeType: 'application/json',
          responseJsonSchema: toProviderJsonSchema(request.schema),
          temperature: 0,
        },
      });
    } catch (error) {
      throw classify(error);
    }

    const usage = {
      inputTokens: response.usageMetadata?.promptTokenCount ?? null,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? null,
    };
    const latencyMs = Date.now() - started;
    const invalid = (detail: string): LlmResult<z.output<S>> => ({
      ok: false,
      reason: 'invalid_output',
      detail,
      model: this.model,
      usage,
      latencyMs,
    });

    const text = response.text;
    if (!text) {
      const finish = response.candidates?.[0]?.finishReason ?? 'unknown';
      const blocked = response.promptFeedback?.blockReason;
      return invalid(
        `Empty response (finish: ${finish}${blocked ? `, blocked: ${blocked}` : ''})`,
      );
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return invalid('Response was not valid JSON');
    }
    const parsed = request.schema.safeParse(json);
    if (!parsed.success)
      return invalid(z.prettifyError(parsed.error).slice(0, 1000));
    return { ok: true, data: parsed.data, model: this.model, usage, latencyMs };
  }
}

function toPart(part: LlmPart): Part {
  return part.kind === 'text'
    ? { text: part.text }
    : {
        inlineData: {
          mimeType: part.mimeType,
          data: Buffer.from(part.data).toString('base64'),
        },
      };
}

/** Gemini accepts a JSON Schema subset; `$schema` is not part of it. */
function toProviderJsonSchema(schema: z.ZodType): unknown {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, {
    io: 'output',
  }) as Record<string, unknown>;
  return rest;
}

/** Never include request contents in the error: they are student documents. */
function classify(error: unknown): Error {
  if (error instanceof ApiError) {
    return TRANSIENT_STATUSES.has(error.status)
      ? new LlmTransientError(`Gemini responded ${error.status}`)
      : new Error(`Gemini rejected the request (${error.status})`);
  }
  // Timeouts and network failures surface as fetch errors.
  const name = error instanceof Error ? error.name : '';
  if (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    name === 'TypeError'
  ) {
    return new LlmTransientError(`Gemini request failed (${name})`);
  }
  return error instanceof Error ? error : new Error(String(error));
}
