import type { ExamId, ExamIndexMode } from '../../types/exam.types';

// Backend API endpoints (relative to the base URL in apiClient).
//
// Firebase Authentication provides app sessions; the backend verifies ID
// tokens before serving protected app data.
export const endpoints = {
  health: '/health',
  account: '/auth/account',
  accountStatus: '/auth/account/status',
  anonymousSession: '/auth/anonymous-session',
  anonymousSessionPreview: '/auth/anonymous-session/preview',
  profile: '/profile',
  examCatalog: '/exams/catalog',
  examIndex: (examId: ExamId, mode: ExamIndexMode) =>
    `/exams/${examId}/${mode}/index`,
  examFile: (examId: ExamId, mode: ExamIndexMode) =>
    `/exams/${examId}/${mode}/file`,
  contentIndex: (collection: 'cbse' | 'formulas' | 'ncert') =>
    `/content/${collection}/index`,
  contentFile: (collection: 'cbse' | 'formulas' | 'ncert') =>
    `/content/${collection}/file`,
  notesSubjectIndex: (subject: string) => `/content/notes/${subject}/index`,
  notesPdf: (subject: string) => `/content/notes/${subject}/pdf`,
  studyIndex: '/content/study/index',
  studyChapter: '/content/study/chapter',
  studyPdf: '/content/study/pdf',
  ncertBooksIndex: '/content/ncert-books/index',
  ncertBooksQuestion: '/content/ncert-books/question',
  ncertBooksPdf: '/content/ncert-books/pdf',
  syllabusIndex: '/content/syllabus/index',
  syllabusPdf: '/content/syllabus/pdf',
  collegeIndex: '/content/colleges/index',
  collegeCutoff: '/content/colleges/file',
  predictColleges: '/content/colleges/predict',
  attempts: '/attempts',
  attempt: (id: string) => `/attempts/${encodeURIComponent(id)}`,
} as const;
