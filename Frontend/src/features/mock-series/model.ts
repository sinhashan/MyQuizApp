import {
  buildAnswers, expiryTime, parseQuestions, parseResult, parseTestSession, publicationTime, selectedAnswer,
  type DailyAnswers, type DailyQuiz, type DailyQuizReview, type DailyQuestion, type DailyResult,
  type DailyTestSession, type DailyReviewQuestion,
} from '../quiz-core/model.ts';

export const SERIES_EXAMS = ['JEE', 'NEET', 'BITSAT', 'CBSE', 'AIIMS'] as const;
export const SERIES_CADENCES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type SeriesExam = (typeof SERIES_EXAMS)[number];
export type SeriesCadence = (typeof SERIES_CADENCES)[number];
export type SeriesTestType = 'MIXED' | 'SUBJECT' | 'CHAPTER';

export const CADENCE_LABELS: Record<SeriesCadence, string> = {
  DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly',
};

export interface SeriesPreferences {
  cadences: SeriesCadence[];
  testType: SeriesTestType;
}

export interface SeriesNextAvailable {
  available: true;
  exam: SeriesExam;
  cadence: SeriesCadence;
  seq: number;
  periodKey: string;
  serverTime: string;
  quiz: DailyQuiz;
  attempt: DailyResult | null;
}

export interface SeriesNextUnavailable {
  available: false;
  exam: SeriesExam;
  cadence: SeriesCadence;
  reason: 'ALREADY_DONE_THIS_PERIOD' | 'ALL_DONE' | 'NOT_UPLOADED';
  serverTime: string;
}

export type SeriesNextResponse = SeriesNextAvailable | SeriesNextUnavailable;

export interface SeriesProgressEntry {
  exam: SeriesExam;
  cadence: SeriesCadence;
  lastSeq: number;
}

export interface SeriesHistoryEntry {
  id: string;
  localRecordId?: string;
  exam: SeriesExam;
  cadence: SeriesCadence;
  seq: number;
  title: string;
  quizDate: string;
  attempt: DailyResult | null;
}

export interface SeriesHistory {
  tests: SeriesHistoryEntry[];
  page: number;
  pageSize: number;
  total: number;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function integer(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

function number(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function timestamp(value: unknown): value is string {
  return text(value) && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value));
}

function date(value: unknown): value is string {
  return text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function invalid(): never {
  throw new Error('The mock test response is invalid. Please retry.');
}

function seriesId(exam: SeriesExam, cadence: SeriesCadence): RegExp {
  return new RegExp(`^${exam.toLowerCase()}-${cadence.toLowerCase()}-\\d{1,6}$`);
}

export function isSeriesQuizId(value: string): boolean {
  return /^(jee|neet|bitsat|cbse|aiims)-(daily|weekly|monthly)-\d{1,6}$/.test(value.toLowerCase());
}

export function seriesCoordsFromId(value: string): { exam: SeriesExam; cadence: SeriesCadence; seq: number } | null {
  const match = /^(jee|neet|bitsat|cbse|aiims)-(daily|weekly|monthly)-(\d{1,6})$/.exec(value.toLowerCase());
  if (!match) return null;
  return {
    exam: match[1].toUpperCase() as SeriesExam,
    cadence: match[2].toUpperCase() as SeriesCadence,
    seq: Number(match[3]),
  };
}

// Series tests reuse the daily quiz payload shape; only the id format, subject count and
// duration rules are relaxed because a series file can span any number of subjects.
export function parseSeriesQuiz(value: unknown, exam: SeriesExam, cadence: SeriesCadence): DailyQuiz {
  if (!object(value) || !text(value.id) || !seriesId(exam, cadence).test(value.id)
    || value.kind !== 'daily' || !text(value.title) || value.title.length > 200
    || !date(value.quizDate) || !timestamp(value.publishAt) || !timestamp(value.expiresAt)
    || Date.parse(value.publishAt) !== publicationTime(value.quizDate)
    || Date.parse(value.expiresAt) !== expiryTime(value.quizDate)
    || (value.description !== undefined && (typeof value.description !== 'string' || value.description.length > 2000))
    || !integer(value.questionCount, 1) || !number(value.maxScore)
    || (value.durationSeconds !== undefined &&
      (!integer(value.durationSeconds, 1) || value.durationSeconds > 86_400))
    || (value.subjects !== undefined && (!Array.isArray(value.subjects)
      || value.subjects.length > 60 || !value.subjects.every(text)))) return invalid();
  const questions = parseQuestions(value.questions);
  if (!questions || questions.length !== value.questionCount) return invalid();
  const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
  if (!Number.isFinite(totalMarks) || Math.abs(totalMarks - value.maxScore) > 0.000001) return invalid();
  return {
    id: value.id, kind: 'daily', title: value.title, quizDate: value.quizDate, publishAt: value.publishAt,
    expiresAt: value.expiresAt, questions, questionCount: value.questionCount, maxScore: value.maxScore,
    ...(value.description !== undefined ? { description: value.description } : {}),
    ...(value.durationSeconds !== undefined ? { durationSeconds: value.durationSeconds } : {}),
    ...(value.subjects !== undefined ? { subjects: [...value.subjects] as string[] } : {}),
  };
}

export function parseSeriesNext(value: unknown, exam: SeriesExam, cadence: SeriesCadence): SeriesNextResponse {
  if (!object(value) || !timestamp(value.serverTime) || value.exam !== exam || value.cadence !== cadence) return invalid();
  if (value.available === true) {
    const quiz = parseSeriesQuiz(value.quiz, exam, cadence);
    const attempt = value.attempt === null ? null : parseResult(value.attempt);
    if (!date(value.periodKey) || value.periodKey !== quiz.quizDate) return invalid();
    if (!integer(value.seq, 1)) return invalid();
    if (attempt && (attempt.quizId !== quiz.id || attempt.quizDate !== quiz.quizDate)) return invalid();
    return {
      available: true, exam, cadence, seq: value.seq, periodKey: value.periodKey,
      serverTime: value.serverTime, quiz, attempt,
    };
  }
  if (value.available !== false || (value.reason !== 'ALREADY_DONE_THIS_PERIOD'
    && value.reason !== 'ALL_DONE' && value.reason !== 'NOT_UPLOADED')) return invalid();
  return { available: false, exam, cadence, reason: value.reason, serverTime: value.serverTime };
}

export function parseSeriesProgress(value: unknown): SeriesProgressEntry[] {
  if (!object(value) || !Array.isArray(value.progress) || value.progress.length > 200) return invalid();
  return value.progress.map((entry: unknown): SeriesProgressEntry => {
    if (!object(entry) || !SERIES_EXAMS.includes(entry.exam as SeriesExam)
      || !SERIES_CADENCES.includes(entry.cadence as SeriesCadence)
      || !integer(entry.lastSeq, 0) || entry.lastSeq > 100_000) return invalid();
    return { exam: entry.exam as SeriesExam, cadence: entry.cadence as SeriesCadence, lastSeq: entry.lastSeq };
  });
}

export function parseSeriesSession(value: unknown, quiz: DailyQuiz): DailyTestSession {
  return parseTestSession(value, quiz);
}

export function parseSeriesResultResponse(value: unknown, quizId: string): DailyResult {
  if (!object(value)) return invalid();
  const result = parseResult(value.result);
  if (result.quizId !== quizId) return invalid();
  return result;
}

export function parseSeriesHistory(value: unknown): SeriesHistory {
  if (!object(value) || !Array.isArray(value.tests) || !integer(value.page, 1)
    || !integer(value.pageSize, 1) || value.pageSize > 100 || !integer(value.total)
    || value.tests.length > value.pageSize) return invalid();
  const tests = value.tests.map((entry: unknown): SeriesHistoryEntry => {
    if (!object(entry) || !SERIES_EXAMS.includes(entry.exam as SeriesExam)
      || !SERIES_CADENCES.includes(entry.cadence as SeriesCadence)
      || !integer(entry.seq, 1) || !text(entry.id)
      || !seriesId(entry.exam as SeriesExam, entry.cadence as SeriesCadence).test(entry.id)
      || !text(entry.title) || entry.title.length > 200 || !date(entry.quizDate)) return invalid();
    const attempt = entry.attempt === null ? null : parseResult(entry.attempt);
    if (attempt && (attempt.quizId !== entry.id || attempt.quizDate !== entry.quizDate)) return invalid();
    return {
      id: entry.id, exam: entry.exam as SeriesExam, cadence: entry.cadence as SeriesCadence,
      seq: entry.seq, title: entry.title, quizDate: entry.quizDate, attempt,
    };
  });
  return { tests, page: value.page, pageSize: value.pageSize, total: value.total };
}

export function parseSeriesReview(value: unknown, quizId: string, exam: SeriesExam,
  cadence: SeriesCadence): DailyQuizReview {
  if (!object(value) || typeof value.answersAvailable !== 'boolean' || !object(value.quiz)
    || !Array.isArray(value.quiz.questions)) return invalid();
  const result = value.result === null ? null : parseResult(value.result);
  if (result && result.quizId !== quizId) return invalid();
  const quizValue = value.quiz;
  const reviewQuestions = quizValue.questions as unknown[];
  const publicQuiz = parseSeriesQuiz({
    ...quizValue,
    questions: reviewQuestions.map((question: unknown) => {
      if (!object(question)) return question;
      const { correctAnswer: _correctAnswer, ...publicQuestion } = question;
      return publicQuestion;
    }),
  }, exam, cadence);
  const questions = reviewQuestions.map((question: unknown, index: number): DailyReviewQuestion => {
    if (!object(question) || !text(question.correctAnswer)
      || !publicQuiz.questions[index].options.includes(question.correctAnswer)) return invalid();
    return { ...publicQuiz.questions[index], correctAnswer: question.correctAnswer };
  });
  if (result && (result.quizDate !== publicQuiz.quizDate || result.maxScore !== publicQuiz.maxScore ||
      result.correctCount + result.wrongCount + result.unansweredCount !== questions.length)) return invalid();
  if (value.answersAvailable || value.selectedAnswers !== null) return invalid();
  return { result, answersAvailable: false, quiz: { ...publicQuiz, questions }, selectedAnswers: null };
}

export { buildAnswers, selectedAnswer };
export type { DailyAnswers, DailyQuestion, DailyQuiz, DailyQuizReview, DailyResult, DailyTestSession };
