import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { DocumentAnalysisAgent } from './agents/document-analysis/document-analysis.agent.js';
import { LLM_CLIENT, type LlmClient } from './llm-client.js';
import { FakeLlmClient } from './providers/fake-llm-client.js';
import { GeminiLlmClient } from './providers/gemini-llm-client.js';

/** Local-only placeholder: every field comes back "not found", so the review flow can be tried. */
const placeholderReading = () => ({
  documentType: 'other',
  readable: true,
  fields: [],
});

/** The AI layer: one LlmClient (ADR-013) and the narrow agents built on it. */
@Module({
  providers: [
    {
      provide: LLM_CLIENT,
      inject: [ENV],
      useFactory: (env: Env): LlmClient => {
        if (env.LLM_PROVIDER === 'gemini' && env.LLM_API_KEY) {
          return new GeminiLlmClient(
            env.LLM_MODEL,
            env.LLM_API_KEY,
            env.LLM_TIMEOUT_MS,
          );
        }
        return new FakeLlmClient(placeholderReading);
      },
    },
    DocumentAnalysisAgent,
  ],
  exports: [LLM_CLIENT, DocumentAnalysisAgent],
})
export class AiModule {}
