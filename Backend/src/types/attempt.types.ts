import type { AttemptCategory } from '../config/exam-registry';
export type AttemptType = 'practice' | 'test';
export interface AttemptResponse {
  questionIndex: number;
  questionId?: string;
  selectedOption: string | null;
  isCorrect: boolean | null;
  markedForReview: boolean;
  visited: boolean;
}
export interface CreateAttemptInput {
  clientAttemptId: string; category: AttemptCategory; sourceType: 'exam' | 'cbse';
  examId: string | null; contentMode: string | null; contentPath: string; title: string;
  attemptType: AttemptType; questionCount: number; answeredCount: number; correctCount: number;
  wrongCount: number; unansweredCount: number; markedCount: number; durationSeconds: number;
  responses: AttemptResponse[];
}
