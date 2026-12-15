import 'server-only';
import { assessmentStatusSchema } from '@wayfare/shared';
import { cache } from 'react';
import { apiRequest } from '@/lib/api/client';

export const getAssessment = cache(() => apiRequest('/billing/assessment', assessmentStatusSchema));
