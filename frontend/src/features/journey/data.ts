import 'server-only';
import { cache } from 'react';
import { getMyDocuments } from '@/features/documents/data';
import { getMatches } from '@/features/matching/data';
import { getMyProfile } from '@/features/profile/data';
import { getRoadmap } from '@/features/roadmap/data';
import { buildJourney } from './journey';

/**
 * Everything the journey needs, read in parallel and once per request (each loader is cached, so
 * a page that already loaded its own data costs nothing extra). Call inside <Suspense>.
 */
export const getJourney = cache(async () => {
  const [profile, matches, documents, roadmap] = await Promise.all([
    getMyProfile(),
    getMatches(),
    getMyDocuments(),
    getRoadmap(),
  ]);
  const tasks = roadmap.roadmap?.tasks ?? [];
  const steps = buildJourney({
    profileReady: matches.profileReady,
    documentCount: documents.filter((d) => d.status !== 'pending_upload' && d.status !== 'rejected').length,
    shortlistedCount: matches.matches.filter((m) => m.shortlisted).length,
    hasAssessment: roadmap.hasAssessment,
    hasRoadmap: roadmap.roadmap !== null,
    tasksTotal: tasks.length,
    tasksDone: tasks.filter((t) => t.status === 'done').length,
  });
  return { steps, profile, matches, documents, roadmap };
});
