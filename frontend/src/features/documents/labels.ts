import {
  isAnalyzable,
  type Confidence,
  type DocumentDto,
  type DocumentStatus,
  type DocumentType,
  type ExtractionFieldKey,
} from '@wayfare/shared';

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  transcript: 'Transcript / marks sheet',
  degree_certificate: 'Certificate / degree',
  provisional_certificate: 'Provisional certificate',
  english_test_report: 'English test report',
  passport: 'Passport',
  cv: 'CV',
  recommendation_letter: 'Recommendation letter',
  other: 'Other',
};

/** Only statuses a listed document can have. Rust (attention) only where the student must act. */
export const DOCUMENT_STATUS_TAGS: Partial<Record<DocumentStatus, { tone: 'ok' | 'progress' | 'attention'; label: string }>> = {
  uploaded: { tone: 'ok', label: 'Uploaded' },
  processing: { tone: 'progress', label: 'Being read' },
  extracted: { tone: 'ok', label: 'Read' },
  needs_review: { tone: 'attention', label: 'Please review' },
  failed: { tone: 'attention', label: 'Couldn’t read' },
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const EXTRACTION_FIELD_LABELS: Record<ExtractionFieldKey, string> = {
  student_name: 'Name',
  institution: 'Institution',
  awarding_body: 'Board / awarding body',
  qualification_title: 'Qualification',
  grading_scheme: 'Grading scheme',
  grade_value: 'Result',
  grade_scale: 'Out of',
  division: 'Division',
  completion_date: 'Completion date',
  candidate_name: 'Name',
  test_name: 'Test',
  test_date: 'Test date',
  overall: 'Overall',
  listening: 'Listening',
  reading: 'Reading',
  writing: 'Writing',
  speaking: 'Speaking',
  full_name: 'Full name',
  nationality: 'Nationality',
  expiry_date: 'Expiry date',
};

/** AI confidence shown on every value it read (product rule #4). Low always asks for confirmation. */
export const CONFIDENCE_TAGS: Record<Confidence, { tone: 'ok' | 'progress' | 'attention'; label: string }> = {
  high: { tone: 'ok', label: 'High' },
  medium: { tone: 'progress', label: 'Medium' },
  low: { tone: 'attention', label: 'Low · please confirm' },
};

/** What the document's link in the list says, or null when there's nothing to read. */
export function readingLinkLabel(doc: Pick<DocumentDto, 'type' | 'status'>): string | null {
  if (!isAnalyzable(doc.type)) return null;
  switch (doc.status) {
    case 'uploaded':
    case 'failed':
      return 'Read with AI';
    case 'processing':
      return 'Being read…';
    case 'needs_review':
      return 'Review reading';
    case 'extracted':
      return 'View reading';
    default:
      return null;
  }
}
