export interface QuestionPageOptions {
  page: number;
  pageSize: number;
}

export interface QuestionPage extends QuestionPageOptions {
  questions: Record<string, unknown>[];
  total: number;
  hasMore: boolean;
}

function collectQuestions(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(collectQuestions);
  if (typeof value !== 'object' || value === null) return [];

  const record = value as Record<string, unknown>;
  if (Array.isArray(record.questions)) return collectQuestions(record.questions);
  if (
    typeof record.question === 'string' ||
    typeof record.questionImage === 'string' ||
    Array.isArray(record.questionImages) ||
    Array.isArray(record.question_images)
  ) {
    return [record];
  }
  return [];
}

export function getQuestionPage(
  value: unknown,
  { page, pageSize }: QuestionPageOptions,
): QuestionPage {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100_000 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 50
  ) {
    throw new RangeError('Invalid question page.');
  }

  const questions = collectQuestions(value);
  const start = (page - 1) * pageSize;
  return {
    questions: questions.slice(start, start + pageSize),
    page,
    pageSize,
    total: questions.length,
    hasMore: start + pageSize < questions.length,
  };
}