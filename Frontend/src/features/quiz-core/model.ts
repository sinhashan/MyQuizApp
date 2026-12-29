export interface DailyQuestion {
  id: string;
  type: 'single' | 'true_false';
  question: string;
  options: string[];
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

export interface DailyQuiz {
  id: string;
  kind: QuizKind;
  title: string;
  description?: string;
  quizDate: string;
  publishAt: string;
  expiresAt: string;
  questions: DailyQuestion[];
  questionCount: number;
  maxScore: number;
  durationSeconds?: number;
  subjects?: string[];
}

export interface DailyTestSession {
  startedAt: string;
  deadlineAt: string;
  durationSeconds: number;
  serverTime: string;
}

export interface DailyResult {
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

export type QuizKind = 'daily' | 'weekly';

export interface DailyReviewQuestion extends DailyQuestion {
  correctAnswer: string;
}

export interface DailyQuizReview {
  result: DailyResult | null;
  answersAvailable: boolean;
  quiz: Omit<DailyQuiz, 'questions'> & { questions: DailyReviewQuestion[] };
  selectedAnswers: { questionId: string; selectedAnswer: string | null }[] | null;
}

export interface DailyAnswers {
  [questionId: string]: string | undefined;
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

export function publicationTime(quizDate: string): number {
  return Date.parse(`${quizDate}T00:00:00+05:30`);
}

export function expiryTime(quizDate: string): number {
  return Date.parse(`${quizDate}T00:00:00+05:30`) + 86_400_000;
}

function schedule(value: Record<string, unknown>): boolean {
  return date(value.quizDate) && timestamp(value.publishAt) && timestamp(value.expiresAt)
    && Date.parse(value.publishAt) === publicationTime(value.quizDate)
    && Date.parse(value.expiresAt) === expiryTime(value.quizDate);
}

function invalid(): never {
  throw new Error('The quiz response is invalid. Please retry.');
}

export function parseQuiz(value: unknown, expectedKind: QuizKind = 'daily'): DailyQuiz {
  if (!object(value) || !text(value.id) || !text(value.title) || !date(value.quizDate)
    || value.kind !== expectedKind || value.id !== `${expectedKind}-${value.quizDate}` || value.title.length > 200
    || !timestamp(value.publishAt) || !timestamp(value.expiresAt) || !schedule(value)
    || (value.description !== undefined && (typeof value.description !== 'string' || value.description.length > 2000))
    || !Array.isArray(value.questions) || value.questions.length === 0
    || value.questions.length > 1000 || !integer(value.questionCount, 1)
    || value.questionCount !== value.questions.length || !number(value.maxScore)
    || (value.durationSeconds !== undefined &&
      (!integer(value.durationSeconds, 1) || value.durationSeconds > 10_800))
    || (value.subjects !== undefined && (!Array.isArray(value.subjects) || value.subjects.length < 1
      || value.subjects.length > 3 || !value.subjects.every(text)
      || value.durationSeconds !== value.subjects.length * 60 * 60))) return invalid();

  const questions = parseQuestions(value.questions);
  if (!questions) return invalid();
  const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
  if (!Number.isFinite(totalMarks) || Math.abs(totalMarks - value.maxScore) > 0.000001) return invalid();
  return {
    id: value.id, kind: expectedKind, title: value.title, quizDate: value.quizDate, publishAt: value.publishAt,
    expiresAt: value.expiresAt, questions, questionCount: value.questionCount, maxScore: value.maxScore,
    ...(value.description !== undefined ? { description: value.description } : {}),
    ...(value.durationSeconds !== undefined ? { durationSeconds: value.durationSeconds } : {}),
    ...(value.subjects !== undefined ? { subjects: [...value.subjects] as string[] } : {}),
  };
}

// Shared question validator for daily/weekly and series mock tests.
export function parseQuestions(value: unknown): DailyQuestion[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 1000) return null;
  const ids = new Set<string>();
  const questions: DailyQuestion[] = [];
  for (const entry of value) {
    if (!object(entry) || !text(entry.id) || entry.id.length > 100 ||
      !/^[A-Za-z0-9_-]+$/.test(entry.id) || ['__proto__', 'constructor', 'prototype'].includes(entry.id) ||
      ids.has(entry.id)
      || (entry.type !== 'single' && entry.type !== 'true_false') || !text(entry.question)
      || entry.question.length > 4000
      || !Array.isArray(entry.options) || entry.options.length < 2 || entry.options.length > 8
      || !entry.options.every(text) || new Set(entry.options).size !== entry.options.length
      || entry.options.some((option: string) => option.length > 1000)
      || (entry.type === 'true_false' && (entry.options.length !== 2 ||
        !entry.options.some((option: string) => option.toLowerCase() === 'true') ||
        !entry.options.some((option: string) => option.toLowerCase() === 'false')))
      || !number(entry.marks) || entry.marks <= 0 || entry.marks > 1000 ||
      Math.abs(entry.marks * 100 - Math.round(entry.marks * 100)) > 1e-8
      || (entry.wrongMarks !== undefined && (typeof entry.wrongMarks !== 'number'
        || !Number.isFinite(entry.wrongMarks) || entry.wrongMarks > 0 || entry.wrongMarks < -1000))
      || (entry.subject !== undefined && !text(entry.subject))
      || (entry.chapter !== undefined && !text(entry.chapter))
      || (entry.displayType !== undefined && !text(entry.displayType))
      || (entry.explanation !== undefined && typeof entry.explanation !== 'string')
      || !validImages(entry.questionImages) || !validImages(entry.optionImages)
      || !validImageGroups(entry.optionImageGroups)
      || !validImages(entry.explanationImages)) return null;
    ids.add(entry.id);
    // Reconstruct the allowlisted public shape; never persist unknown fields or answer keys.
    questions.push({
      id: entry.id, type: entry.type, question: entry.question, options: [...entry.options], marks: entry.marks,
      ...(entry.wrongMarks !== undefined ? { wrongMarks: entry.wrongMarks } : {}),
      ...(entry.subject !== undefined ? { subject: entry.subject } : {}),
      ...(entry.chapter !== undefined ? { chapter: entry.chapter } : {}),
      ...(entry.displayType !== undefined ? { displayType: entry.displayType } : {}),
      ...(entry.questionImages !== undefined ? { questionImages: [...entry.questionImages] } : {}),
      ...(entry.optionImages !== undefined ? { optionImages: [...entry.optionImages] } : {}),
      ...(entry.optionImageGroups !== undefined ? { optionImageGroups: entry.optionImageGroups.map((group) => [...group]) } : {}),
      ...(entry.explanation !== undefined ? { explanation: entry.explanation } : {}),
      ...(entry.explanationImages !== undefined ? { explanationImages: [...entry.explanationImages] } : {}),
    });
  }
  return questions;
}

function validImages(value: unknown): value is string[] | undefined {
  return value === undefined || (Array.isArray(value) && value.length <= 20
    && value.every((image) => typeof image === 'string' && image.length <= 2000));
}

function validImageGroups(value: unknown): value is string[][] | undefined {
  return value === undefined || (Array.isArray(value) && value.length <= 8 && value.every(
    (group) => Array.isArray(group) && group.length <= 20
      && group.every((image) => typeof image === 'string' && image.length <= 2000),
  ));
}

export function parseTestSession(value: unknown, quiz: DailyQuiz): DailyTestSession {
  if (!object(value) || !timestamp(value.startedAt) || !timestamp(value.deadlineAt)
    || !timestamp(value.serverTime) || !integer(value.durationSeconds, 1)
    || value.durationSeconds !== (quiz.durationSeconds ?? 60 * 60)
    || Date.parse(value.deadlineAt) <= Date.parse(value.startedAt)
    || Date.parse(value.deadlineAt) !== Date.parse(value.startedAt) + value.durationSeconds * 1000) return invalid();
  return {
    startedAt: value.startedAt,
    deadlineAt: value.deadlineAt,
    durationSeconds: value.durationSeconds,
    serverTime: value.serverTime,
  };
}

export function parseResult(value: unknown): DailyResult {
  if (!object(value) || !text(value.quizId) || !text(value.title) || !date(value.quizDate)
    || !number(value.score) || !number(value.maxScore) || value.score > value.maxScore
    || !integer(value.correctCount) || !integer(value.wrongCount) || !integer(value.unansweredCount)
    || (value.timeSpentSeconds !== undefined && !integer(value.timeSpentSeconds))
    || !timestamp(value.submittedAt)) return invalid();
  return {
    quizId: value.quizId, title: value.title, quizDate: value.quizDate,
    score: value.score, maxScore: value.maxScore, correctCount: value.correctCount,
    wrongCount: value.wrongCount, unansweredCount: value.unansweredCount, submittedAt: value.submittedAt,
    ...(value.timeSpentSeconds !== undefined ? { timeSpentSeconds: value.timeSpentSeconds } : {}),
  };
}

export function resultForQuiz(result: DailyResult, quiz: DailyQuiz): DailyResult {
  if (result.quizId !== quiz.id || result.quizDate !== quiz.quizDate || result.maxScore !== quiz.maxScore
    || result.correctCount + result.wrongCount + result.unansweredCount !== quiz.questionCount) return invalid();
  return result;
}

export function parseResultResponse(value: unknown, quizId: string): DailyResult {
  if (!object(value)) return invalid();
  const result = parseResult(value.result);
  if (result.quizId !== quizId) return invalid();
  return result;
}

export function parseQuizReview(value: unknown, quizId: string): DailyQuizReview {
  if (!object(value) || typeof value.answersAvailable !== 'boolean' || !object(value.quiz)
    || !Array.isArray(value.quiz.questions)) return invalid();
  const result = value.result === null ? null : parseResult(value.result);
  if (result && result.quizId !== quizId) return invalid();
  const kind = value.quiz.kind;
  if (kind !== 'daily' && kind !== 'weekly') return invalid();
  const quizValue = value.quiz;
  const reviewQuestions = quizValue.questions as unknown[];
  const publicQuiz = parseQuiz({
    ...quizValue,
    questions: reviewQuestions.map((question: unknown) => {
      if (!object(question)) return question;
      const { correctAnswer: _correctAnswer, ...publicQuestion } = question;
      return publicQuestion;
    }),
  }, kind);
  const questions = reviewQuestions.map((question: unknown, index: number): DailyReviewQuestion => {
    if (!object(question) || !text(question.correctAnswer)
      || !publicQuiz.questions[index].options.includes(question.correctAnswer)) return invalid();
    return { ...publicQuiz.questions[index], correctAnswer: question.correctAnswer };
  });
  if (result && (result.quizDate !== publicQuiz.quizDate || result.maxScore !== publicQuiz.maxScore ||
      result.correctCount + result.wrongCount + result.unansweredCount !== questions.length)) return invalid();
  let selectedAnswers: DailyQuizReview['selectedAnswers'] = null;
  if (value.answersAvailable) {
    if (!result || !Array.isArray(value.selectedAnswers) || value.selectedAnswers.length !== questions.length) return invalid();
    selectedAnswers = value.selectedAnswers.map((entry: unknown, index) => {
      if (!object(entry) || typeof entry.questionId !== 'string' || entry.questionId !== questions[index].id
        || (entry.selectedAnswer !== null && (typeof entry.selectedAnswer !== 'string'
          || !questions[index].options.includes(entry.selectedAnswer)))) return invalid();
      return { questionId: entry.questionId, selectedAnswer: entry.selectedAnswer as string | null };
    });
    const correctCount = selectedAnswers.filter((answer, index) =>
      answer.selectedAnswer === questions[index].correctAnswer).length;
    const unansweredCount = selectedAnswers.filter((answer) => answer.selectedAnswer === null).length;
    if (correctCount !== result.correctCount ||
        selectedAnswers.length - correctCount - unansweredCount !== result.wrongCount ||
        unansweredCount !== result.unansweredCount) return invalid();
  } else if (value.selectedAnswers !== null) return invalid();
  return {
    result,
    answersAvailable: value.answersAvailable,
    quiz: { ...publicQuiz, questions },
    selectedAnswers,
  };
}

export function selectedAnswer(selected: DailyAnswers, questionId: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(selected, questionId) ? selected[questionId] : undefined;
}

export function buildAnswers(quiz: DailyQuiz, selected: DailyAnswers) {
  return quiz.questions.map((question) => {
    const answer = selectedAnswer(selected, question.id);
    if (answer !== undefined && !question.options.includes(answer)) {
      throw new Error('An answer no longer matches this quiz. Please select it again.');
    }
    return { questionId: question.id, answer: answer ?? null };
  });
}

