import { Inject, Injectable } from '@nestjs/common';
import type {
  AnalyzableDocumentType,
  AllowedUploadType,
} from '@wayfare/shared';
import {
  LLM_CLIENT,
  type LlmClient,
  type LlmPart,
  type LlmUsage,
} from '../../llm-client.js';
import { modelOutputSchema } from './document-analysis.schema.js';
import {
  AGENT_NAME,
  PROMPT_VERSION,
  SYSTEM_PROMPT,
  userPrompt,
} from './document-analysis.prompt.js';
import {
  validateExtraction,
  type ValidatedExtraction,
} from './document-analysis.validate.js';

export interface DocumentAnalysisInput {
  declaredType: AnalyzableDocumentType;
  contentType: AllowedUploadType;
  bytes: Uint8Array;
}

interface RunMeta {
  agentName: string;
  promptVersion: string;
  model: string;
  usage: LlmUsage;
  latencyMs: number;
}

export type DocumentAnalysisOutcome =
  | ({ ok: true; extraction: ValidatedExtraction } & RunMeta)
  /** The model's output never matched the schema, even after one repair attempt. */
  | ({ ok: false; reason: 'invalid_output' } & RunMeta);

/**
 * Document Analysis Agent (PDF §11, ticket T4). One job: read one document and propose the fields
 * for its type. Model output → zod schema → deterministic validation → confidence flags.
 * Transient provider errors are thrown (LlmTransientError) so the job queue retries them.
 */
@Injectable()
export class DocumentAnalysisAgent {
  constructor(@Inject(LLM_CLIENT) private readonly llm: LlmClient) {}

  async analyze(
    input: DocumentAnalysisInput,
    now = new Date(),
  ): Promise<DocumentAnalysisOutcome> {
    const parts: LlmPart[] = [
      { kind: 'file', mimeType: input.contentType, data: input.bytes },
      { kind: 'text', text: userPrompt(input.declaredType) },
    ];
    const request = {
      system: SYSTEM_PROMPT,
      parts,
      schema: modelOutputSchema,
      schemaName: 'document_reading',
    };

    let result = await this.llm.generateStructured(request);
    let usage = result.usage;
    let latencyMs = result.latencyMs;
    if (!result.ok) {
      // One repair attempt with the reason; the document is sent again because calls are stateless.
      result = await this.llm.generateStructured({
        ...request,
        parts: [
          ...parts,
          {
            kind: 'text',
            text: `Your previous answer did not match the required JSON schema (${result.detail.slice(0, 300)}). Answer again with valid JSON only.`,
          },
        ],
      });
      usage = addUsage(usage, result.usage);
      latencyMs += result.latencyMs;
    }

    const meta: RunMeta = {
      agentName: AGENT_NAME,
      promptVersion: PROMPT_VERSION,
      model: result.model,
      usage,
      latencyMs,
    };
    if (!result.ok) return { ok: false, reason: 'invalid_output', ...meta };
    return {
      ok: true,
      extraction: validateExtraction(input.declaredType, result.data, now),
      ...meta,
    };
  }
}

function addUsage(a: LlmUsage, b: LlmUsage): LlmUsage {
  const sum = (x: number | null, y: number | null) =>
    x === null && y === null ? null : (x ?? 0) + (y ?? 0);
  return {
    inputTokens: sum(a.inputTokens, b.inputTokens),
    outputTokens: sum(a.outputTokens, b.outputTokens),
  };
}
