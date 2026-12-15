import { z } from 'zod';

/**
 * Product rule #1: matching is explainable, never probabilistic.
 * There is deliberately no numeric "chance" anywhere in the contract.
 */
export const MATCH_VERDICTS = ['meets', 'does_not_meet', 'uncertain'] as const;

export const matchVerdictSchema = z.enum(MATCH_VERDICTS);
export type MatchVerdict = z.infer<typeof matchVerdictSchema>;
