import 'server-only';
import { roadmapResponseSchema } from '@wayfare/shared';
import { cache } from 'react';
import { apiRequest } from '@/lib/api/client';

export const getRoadmap = cache(() => apiRequest('/roadmap', roadmapResponseSchema));
