import { isRecord } from '../../services/auth/identity';
import { isExamId, type ExamDefinition } from '../../types/exam.types';

export function parseExamCatalog(value: unknown): ExamDefinition[] {
  if (!isRecord(value) || !Array.isArray(value.exams) || value.exams.length > 100) {
    throw new Error('The server returned an invalid exam catalog.');
  }
  const ids = new Set<string>();
  return value.exams.map((exam: unknown) => {
    if (
      !isRecord(exam) || typeof exam.id !== 'string' || !isExamId(exam.id) ||
      ids.has(exam.id) ||
      typeof exam.title !== 'string' || !exam.title.trim() || exam.title.length > 160 ||
      typeof exam.subtitle !== 'string' || exam.subtitle.length > 200 ||
      (exam.category !== 'jee' && exam.category !== 'neet' && exam.category !== 'cbse') ||
      (exam.questionCount !== undefined &&
        (typeof exam.questionCount !== 'number' ||
          !Number.isSafeInteger(exam.questionCount) ||
          exam.questionCount < 0)) ||
      (exam.icon !== undefined && (typeof exam.icon !== 'string' || exam.icon.length > 80))
    ) throw new Error('The server returned an invalid exam catalog entry.');
    ids.add(exam.id);
    return {
      id: exam.id,
      title: exam.title,
      subtitle: exam.subtitle,
      category: exam.category,
      ...(typeof exam.questionCount === 'number' ? { questionCount: exam.questionCount } : {}),
      ...(typeof exam.icon === 'string' ? { icon: exam.icon } : {}),
    };
  });
}
