import 'server-only';
import { attestationRuleSchema, attestationStepSchema } from '@wayfare/shared';
import { cache } from 'react';
import { apiRequest } from '@/lib/api/client';

export const listAttestationSteps = cache(() => apiRequest('/admin/attestation-steps', attestationStepSchema.array()));
export const listAttestationRules = cache(() => apiRequest('/admin/attestation-rules', attestationRuleSchema.array()));
