import { errors } from './errors.ts';

export interface QuizQuestion {
  id: string;
  type: 'single' | 'true_false';
  question: string;
  options: string[];
  correctAnswer: string;
  marks: number;
  wrongMarks?: number;
  subject?: string;
  chapter?: string;
  displayType?: string;
  questionImages?: string[];
  optionImages?: string[];
  optionImageGroups?: string[][];
  explanation?: string;
  explanationImages?: string[];
}

export interface QuizContent {
  title: string;
  description?: string;
  questions: QuizQuestion[];
  durationSeconds?: number;
  subjects?: string[];
}

export interface QuizResult {
  quizId: string;
  title: string;
  quizDate: string;
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  submittedAt: string;
  timeSpentSeconds?: number;
}

export interface QuizAnswer {
  questionId: string;
  answer: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, keys: string[]) {
  return Object.keys(record).every((key) => keys.includes(key));
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value;
}

function quizSchedule(quizDate: string) {
  if (!validDate(quizDate)) throw errors.badRequest('Invalid quiz date.');
  const day = Date.parse(`${quizDate}T00:00:00.000Z`);
  return {
    quizDate,
    publishAt: new Date(day - 330 * 60_000).toISOString(),
    expiresAt: new Date(day + 1110 * 60_000).toISOString(),
  };
}

export function publicMockQuiz(id: string, date: string, content: QuizContent) {
  return {
    id,
    kind: 'daily' as const,
    title: content.title,
    ...(content.description !== undefined ? { description: content.description } : {}),
    ...quizSchedule(date),
    questions: content.questions.map(({ correctAnswer: _answer, explanation: _explanation,
      explanationImages: _explanationImages, ...question }) => question),
    questionCount: content.questions.length,
    maxScore: content.questions.reduce((sum, question) => sum + Math.round(question.marks * 100), 0) / 100,
    ...(content.durationSeconds !== undefined ? { durationSeconds: content.durationSeconds } : {}),
    ...(content.subjects !== undefined ? { subjects: content.subjects } : {}),
  };
}

export function publicMockReview(id: string, date: string, content: QuizContent) {
  return {
    ...publicMockQuiz(id, date, content),
    questions: content.questions.map(({ correctAnswer, explanation, explanationImages, ...question }) => ({
      ...question,
      correctAnswer,
      ...(explanation !== undefined ? { explanation } : {}),
      ...(explanationImages !== undefined ? { explanationImages } : {}),
    })),
  };
}

export function validateQuizAnswers(value: unknown, content: QuizContent): QuizAnswer[] {
  if (!isRecord(value) || !hasOnlyKeys(value, ['answers']) || !Array.isArray(value.answers) ||
      value.answers.length > content.questions.length) throw errors.badRequest('Invalid quiz answers.');
  const seen = new Set<string>();
  return value.answers.map((item: unknown) => {
    if (!isRecord(item) || !hasOnlyKeys(item, ['questionId', 'answer']) || typeof item.questionId !== 'string' ||
        seen.has(item.questionId)) throw errors.badRequest('Invalid or duplicate question answer.');
    const question = content.questions.find((entry) => entry.id === item.questionId);
    if (!question || (item.answer !== null && (typeof item.answer !== 'string' ||
      !question.options.includes(item.answer)))) throw errors.badRequest('Unknown question or answer.');
    seen.add(item.questionId);
    return { questionId: item.questionId, answer: item.answer };
  });
}

export function scoreQuiz(content: QuizContent, answers: QuizAnswer[]) {
  const byId = new Map(answers.map((item) => [item.questionId, item.answer]));
  let correctCount = 0, wrongCount = 0, unansweredCount = 0, score = 0, maxScore = 0;
  for (const question of content.questions) {
    const marks = Math.round(question.marks * 100);
    maxScore += marks;
    const answer = byId.get(question.id);
    if (answer === null || answer === undefined) unansweredCount++;
    else if (answer === question.correctAnswer) { correctCount++; score += marks; }
    else { wrongCount++; score -= Math.round(Math.abs(question.wrongMarks ?? 0) * 100); }
  }
  return { score: Math.max(0, score) / 100, maxScore: maxScore / 100, correctCount, wrongCount, unansweredCount };
}
