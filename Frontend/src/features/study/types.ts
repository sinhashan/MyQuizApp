export type StudySubjectId = 'PHYSICS' | 'CHEMISTRY' | 'MATHEMATICS' | 'BIOLOGY';

export interface StudyChapter {
  id: string;
  title: string;
  questionCount: number;
}

export interface StudyBook {
  id: string;
  title: string;
  subject: StudySubjectId;
  chapters: StudyChapter[];
}

export interface StudySubject {
  id: StudySubjectId;
  title: string;
  books: StudyBook[];
}

export interface StudyLibrary {
  examId: string;
  subjects: StudySubject[];
}

export interface StudyChapterContent {
  book: { id: string; title: string };
  chapter: { id: string; title: string };
  sections: Record<string, unknown>;
}

export interface StudyChapterPdf {
  title: string;
  filename: string;
  url: string;
}

export interface StudyChapterProgress {
  examId: string;
  bookId: string;
  bookTitle: string;
  subject: StudySubjectId;
  chapterId: string;
  chapterTitle: string;
  status: 'in_progress' | 'completed';
  completedQuestions: number;
  totalQuestions: number;
  updatedAt: string;
}
