import {
  parseQuizReview,
  parseQuiz,
  parseResult,
  resultForQuiz,
} from '../quiz-core/model.ts';
import type {
  DailyAnswers,
  DailyQuiz,
  DailyQuizReview,
  DailyResult,
  QuizKind,
} from '../quiz-core/model';
import type {
  AttemptCategory,
  AttemptReference,
  AttemptResponse,
  AttemptSummary,
  AttemptType,
  CreateAttemptPayload,
  ExamQuestionSnapshot,
  QuizAttempt,
} from '../../types/exam.types';
import { examIds } from '../../types/exam.types.ts';
import { isSeriesQuizId, parseSeriesQuiz, parseSeriesReview, seriesCoordsFromId } from '../mock-series/model.ts';
import type { SeriesCadence, SeriesExam } from '../mock-series/model';
import { parseMockTestAttempt } from '../mock-tests/model.ts';
import type { MockTestAttempt } from '../mock-tests/model';

export type BackupRecordType = 'exam-attempt' | 'daily-result' | 'series-result' | 'study-progress' | 'mock-test';

export interface ExamAttemptBackup {
  category: AttemptCategory;
  payload: CreateAttemptPayload;
  createdAt: string;
  serverAttempt: AttemptReference | null;
  questionSnapshot?: ExamQuestionSnapshot[];
}

export interface DailyResultBackup {
  quiz: DailyQuiz;
  result: DailyResult;
  selected: DailyAnswers;
  review: DailyQuizReview | null;
}

// Series mock results reuse the daily payload shape plus the series coordinates, which the
// history UI shows as "JEE · Daily · Test 12".
export interface SeriesResultBackup extends DailyResultBackup {
  series: { exam: SeriesExam; cadence: SeriesCadence; seq: number };
}

export interface StudyQuestionProgress {
  solved: boolean;
  selectedOption: string | null;
  isCorrect: boolean | null;
  answerShown: boolean;
  solutionShown: boolean;
}

export interface StudyProgressBackup {
  examId: string;
  bookId: string;
  bookTitle: string;
  subject: string;
  chapterId: string;
  chapterTitle: string;
  questionCount: number;
  questionStates: Record<string, StudyQuestionProgress>;
}

type ExamAttemptLocalRecord<T> = {
  recordType: 'exam-attempt';
  recordId: string;
  updatedAt: string;
  payload: T;
};

type DailyResultLocalRecord<T> = {
  recordType: 'daily-result';
  recordId: string;
  updatedAt: string;
  payload: T;
};

type SeriesResultLocalRecord<T> = {
  recordType: 'series-result';
  recordId: string;
  updatedAt: string;
  payload: T;
};

type StudyProgressLocalRecord<T> = {
  recordType: 'study-progress';
  recordId: string;
  updatedAt: string;
  payload: T;
};

type MockTestLocalRecord<T> = {
  recordType: 'mock-test';
  recordId: string;
  updatedAt: string;
  payload: T;
};

export type LocalQuizRecord<T =
  ExamAttemptBackup | DailyResultBackup | SeriesResultBackup | StudyProgressBackup | MockTestAttempt> =
  T extends MockTestAttempt
    ? MockTestLocalRecord<T>
    : T extends SeriesResultBackup
    ? SeriesResultLocalRecord<T>
    : T extends StudyProgressBackup
      ? StudyProgressLocalRecord<T>
      : T extends ExamAttemptBackup
        ? ExamAttemptLocalRecord<T>
        : T extends DailyResultBackup
          ? DailyResultLocalRecord<T>
          : never;

export interface BackupRecordEnvelope {
  schemaVersion: 1;
  ownerUid: string;
  record: LocalQuizRecord;
}

export interface BackupBatchEnvelope {
  schemaVersion: 1;
  ownerUid: string;
  batchId: string;
  createdAt: string;
  records: BackupRecordEnvelope[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, maxLength = 1000): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function isTimestamp(value: unknown): value is string {
  return isText(value, 40) &&
    /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

function categoryFor(sourceType: unknown, examId: unknown): AttemptCategory | null {
  if (sourceType === 'cbse') return examId === null ? 'cbse' : null;
  if (sourceType !== 'exam' || typeof examId !== 'string' ||
      !(examIds as readonly string[]).includes(examId)) return null;
  if (examId === 'bitsat' || examId === 'comedk') return examId;
  return examId === 'aiims' || examId === 'neet' ? 'neet' : 'jee';
}

function isLegacyGroupedExamCategory(sourceType: unknown, examId: unknown, category: unknown) {
  return sourceType === 'exam' && (examId === 'bitsat' || examId === 'comedk') && category === 'jee';
}

function parseAttemptReference(value: unknown): AttemptReference | null {
  if (value === null) return null;
  const expectedCategory = isObject(value) ? categoryFor(value.sourceType, value.examId) : null;
  if (!isObject(value) || !isText(value.id, 200) ||
      !['jee', 'neet', 'bitsat', 'comedk', 'cbse'].includes(String(value.category)) ||
      (value.sourceType !== 'exam' && value.sourceType !== 'cbse') ||
      (value.examId !== null && !isText(value.examId, 80)) ||
      (value.contentMode !== null && value.contentMode !== 'year-wise' && value.contentMode !== 'chapter-wise') ||
      !isText(value.contentPath, 500) || !isText(value.title, 200) ||
      (value.attemptType !== 'practice' && value.attemptType !== 'test') ||
      !Number.isSafeInteger(value.questionCount) || Number(value.questionCount) < 1 ||
      !Number.isSafeInteger(value.answeredCount) || Number(value.answeredCount) < 0 ||
      !Number.isSafeInteger(value.correctCount) || Number(value.correctCount) < 0 ||
      !Number.isSafeInteger(value.wrongCount) || Number(value.wrongCount) < 0 ||
      !Number.isSafeInteger(value.unansweredCount) || Number(value.unansweredCount) < 0 ||
      !Number.isSafeInteger(value.markedCount) || Number(value.markedCount) < 0 ||
      !Number.isSafeInteger(value.durationSeconds) || Number(value.durationSeconds) < 0 ||
      !isTimestamp(value.createdAt) || Number(value.questionCount) > 5000 ||
      Number(value.markedCount) > Number(value.questionCount) ||
      Number(value.durationSeconds) > 7 * 24 * 60 * 60 ||
      expectedCategory === null || (expectedCategory !== value.category &&
        !isLegacyGroupedExamCategory(value.sourceType, value.examId, value.category)) ||
      (value.sourceType === 'cbse' && value.contentMode !== null) ||
      (value.sourceType === 'exam' && !value.contentMode)) return null;
  if (Number(value.answeredCount) + Number(value.unansweredCount) !== Number(value.questionCount) ||
      Number(value.correctCount) + Number(value.wrongCount) !== Number(value.answeredCount)) return null;
  return {
    id: value.id,
    category: expectedCategory,
    sourceType: value.sourceType,
    examId: value.examId as string | null,
    contentMode: value.contentMode as AttemptReference['contentMode'],
    contentPath: value.contentPath,
    title: value.title,
    attemptType: value.attemptType as AttemptType,
    questionCount: Number(value.questionCount),
    answeredCount: Number(value.answeredCount),
    correctCount: Number(value.correctCount),
    wrongCount: Number(value.wrongCount),
    unansweredCount: Number(value.unansweredCount),
    markedCount: Number(value.markedCount),
    durationSeconds: Number(value.durationSeconds),
    score: typeof value.score === 'number' && Number.isFinite(value.score)
      ? value.score : Number(value.correctCount),
    maxScore: typeof value.maxScore === 'number' && Number.isFinite(value.maxScore)
      ? value.maxScore : Number(value.questionCount),
    createdAt: value.createdAt,
  };
}

function parseAttemptPayload(value: unknown): CreateAttemptPayload | null {
  if (!isObject(value) || !isText(value.clientAttemptId, 200) ||
      (value.sourceType !== 'exam' && value.sourceType !== 'cbse') ||
      (value.examId !== null && !isText(value.examId, 80)) ||
      (value.contentMode !== null && value.contentMode !== 'year-wise' && value.contentMode !== 'chapter-wise') ||
      !isText(value.contentPath, 500) || !isText(value.title, 200) ||
      (value.attemptType !== 'practice' && value.attemptType !== 'test') ||
      !Number.isSafeInteger(value.questionCount) || Number(value.questionCount) < 1 ||
      !Number.isSafeInteger(value.answeredCount) || Number(value.answeredCount) < 0 ||
      !Number.isSafeInteger(value.correctCount) || Number(value.correctCount) < 0 ||
      !Number.isSafeInteger(value.wrongCount) || Number(value.wrongCount) < 0 ||
      !Number.isSafeInteger(value.unansweredCount) || Number(value.unansweredCount) < 0 ||
      !Number.isSafeInteger(value.markedCount) || Number(value.markedCount) < 0 ||
      !Number.isSafeInteger(value.durationSeconds) || Number(value.durationSeconds) < 0 ||
      !Array.isArray(value.responses) || value.responses.length !== value.questionCount ||
      Number(value.questionCount) > 5000 ||
      Number(value.markedCount) > Number(value.questionCount) ||
      Number(value.durationSeconds) > 7 * 24 * 60 * 60 ||
      categoryFor(value.sourceType, value.examId) === null ||
      Number(value.answeredCount) + Number(value.unansweredCount) !== Number(value.questionCount) ||
      Number(value.correctCount) + Number(value.wrongCount) !== Number(value.answeredCount)) return null;

  const indices = new Set<number>();
  const responses: AttemptResponse[] = [];
  for (const entry of value.responses) {
    if (!isObject(entry) || !Number.isSafeInteger(entry.questionIndex) ||
        Number(entry.questionIndex) < 0 || Number(entry.questionIndex) >= value.questionCount ||
        indices.has(Number(entry.questionIndex)) ||
        (entry.questionId !== undefined && !isText(entry.questionId, 200)) ||
        (entry.selectedOption !== null && !isText(entry.selectedOption, 1000)) ||
        (entry.isCorrect !== null && typeof entry.isCorrect !== 'boolean') ||
        typeof entry.markedForReview !== 'boolean' || typeof entry.visited !== 'boolean') return null;
    indices.add(Number(entry.questionIndex));
    if (entry.selectedOption === null && entry.isCorrect !== null) return null;
    responses.push({
      questionIndex: Number(entry.questionIndex),
      ...(typeof entry.questionId === 'string' ? { questionId: entry.questionId } : {}),
      selectedOption: entry.selectedOption as string | null,
      isCorrect: entry.isCorrect as boolean | null,
      markedForReview: entry.markedForReview,
      visited: entry.visited,
    });
  }
  if (responses.filter((entry) => entry.selectedOption !== null).length !== value.answeredCount ||
      responses.filter((entry) => entry.isCorrect === true).length !== value.correctCount ||
      responses.filter((entry) => entry.markedForReview).length !== value.markedCount) return null;
  if (value.sourceType === 'cbse' && (value.examId !== null || value.contentMode !== null)) return null;
  if (value.sourceType === 'exam' && (!value.examId || !value.contentMode)) return null;
  return {
    clientAttemptId: value.clientAttemptId,
    sourceType: value.sourceType,
    examId: value.examId as string | null,
    contentMode: value.contentMode as CreateAttemptPayload['contentMode'],
    contentPath: value.contentPath,
    title: value.title,
    attemptType: value.attemptType as AttemptType,
    questionCount: Number(value.questionCount),
    answeredCount: Number(value.answeredCount),
    correctCount: Number(value.correctCount),
    wrongCount: Number(value.wrongCount),
    unansweredCount: Number(value.unansweredCount),
    markedCount: Number(value.markedCount),
    durationSeconds: Number(value.durationSeconds),
    responses,
  };
}

function validImageUrls(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 40 && value.every((entry) => {
    if (!isText(entry, 2000)) return false;
    try {
      const url = new URL(entry);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  });
}

function parseQuestionSnapshot(value: unknown, payload: CreateAttemptPayload): ExamQuestionSnapshot[] | null {
  if (!Array.isArray(value) || value.length !== payload.questionCount || value.length > 5000) return null;
  const questions: ExamQuestionSnapshot[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (!isObject(entry) || !isText(entry.id, 200) ||
        (entry.prompt !== undefined && !isText(entry.prompt, 20_000)) ||
        (entry.type !== undefined && !isText(entry.type, 200)) ||
        (entry.answerMode !== undefined && entry.answerMode !== 'numeric' && entry.answerMode !== 'text') ||
        (entry.subject !== undefined && !isText(entry.subject, 500)) ||
        (entry.marks !== undefined && (typeof entry.marks !== 'number' || !Number.isFinite(entry.marks))) ||
        (entry.wrongMarks !== undefined && (typeof entry.wrongMarks !== 'number' || !Number.isFinite(entry.wrongMarks))) ||
        !validImageUrls(entry.questionImages) ||
        (entry.optionImages !== undefined && !validImageUrls(entry.optionImages)) ||
        !Array.isArray(entry.options) || entry.options.length > 20 ||
        (entry.answer !== undefined && !isText(entry.answer, 4000)) ||
        (entry.explanation !== undefined && typeof entry.explanation !== 'string') ||
        (entry.explanation !== undefined && entry.explanation.length > 20_000) ||
        (entry.explanationImages !== undefined && !validImageUrls(entry.explanationImages))) return null;
    const options: ExamQuestionSnapshot['options'] = [];
    const labels = new Set<string>();
    for (const option of entry.options) {
      if (!isObject(option) || !isText(option.value, 1000) || !isText(option.label, 100) ||
          labels.has(option.label) ||
          (option.text !== undefined && !isText(option.text, 4000)) ||
          (option.images !== undefined && !validImageUrls(option.images)) ||
          (option.isCorrect !== undefined && typeof option.isCorrect !== 'boolean')) return null;
      labels.add(option.label);
      options.push({
        value: option.value,
        label: option.label,
        ...(typeof option.text === 'string' ? { text: option.text } : {}),
        ...(Array.isArray(option.images) ? { images: [...option.images] } : {}),
        ...(typeof option.isCorrect === 'boolean' ? { isCorrect: option.isCorrect } : {}),
      });
    }
    if (!entry.prompt && entry.questionImages.length === 0) return null;
    const response = payload.responses[index];
    if (response.questionId !== undefined && response.questionId !== entry.id) return null;
    if (response.selectedOption !== null && options.length > 0 &&
        !options.some((option) => option.label === response.selectedOption || option.value === response.selectedOption)) {
      return null;
    }
    questions.push({
      id: entry.id,
      ...(typeof entry.prompt === 'string' ? { prompt: entry.prompt } : {}),
      ...(typeof entry.type === 'string' ? { type: entry.type } : {}),
      ...(entry.answerMode === 'numeric' || entry.answerMode === 'text' ? { answerMode: entry.answerMode } : {}),
      ...(typeof entry.subject === 'string' ? { subject: entry.subject } : {}),
      ...(typeof entry.marks === 'number' ? { marks: entry.marks } : {}),
      ...(typeof entry.wrongMarks === 'number' ? { wrongMarks: entry.wrongMarks } : {}),
      questionImages: [...entry.questionImages],
      ...(Array.isArray(entry.optionImages) ? { optionImages: [...entry.optionImages] } : {}),
      options,
      ...(typeof entry.answer === 'string' ? { answer: entry.answer } : {}),
      ...(typeof entry.explanation === 'string' ? { explanation: entry.explanation } : {}),
      ...(Array.isArray(entry.explanationImages) ? { explanationImages: [...entry.explanationImages] } : {}),
    });
  }
  return questions;
}

function parseDailyBackup(
  value: unknown,
  recordId: string,
): DailyResultBackup | null {
  if (!isObject(value) || !isObject(value.quiz) || !isObject(value.result) ||
      !isObject(value.selected) || (value.review !== null && !isObject(value.review))) return null;
  const kind = value.quiz.kind;
  if (kind !== 'daily' && kind !== 'weekly') return null;
  try {
    const quiz = parseQuiz(value.quiz, kind as QuizKind);
    const result = resultForQuiz(parseResult(value.result), quiz);
    if (result.quizId !== recordId) return null;
    const selected: DailyAnswers = {};
    for (const [questionId, answer] of Object.entries(value.selected)) {
      const question = quiz.questions.find((entry) => entry.id === questionId);
      if (!question || typeof answer !== 'string' || !question.options.includes(answer)) return null;
      selected[questionId] = answer;
    }
    let review: DailyQuizReview | null = null;
    if (value.review !== null) {
      try { review = parseQuizReview(value.review, result.quizId); } catch { /* Keep the valid result without stale review details. */ }
    }
    if (review && (
      (review.result && (review.result.submittedAt !== result.submittedAt ||
        review.result.score !== result.score)) ||
      (review.answersAvailable && review.selectedAnswers?.some((answer) =>
        (selected[answer.questionId] ?? null) !== answer.selectedAnswer))
    )) review = null;
    return { quiz, result, selected, review };
  } catch {
    return null;
  }
}

function parseSeriesBackup(
  value: unknown,
  recordId: string,
): SeriesResultBackup | null {
  if (!isObject(value) || !isObject(value.quiz) || !isObject(value.result) ||
      !isObject(value.selected) || (value.review !== null && !isObject(value.review)) ||
      !isObject(value.series)) return null;
  const coords = seriesCoordsFromId(recordId);
  if (!coords || value.series.exam !== coords.exam || value.series.cadence !== coords.cadence ||
      !Number.isSafeInteger(value.series.seq) || value.series.seq !== coords.seq) return null;
  try {
    const quiz = parseSeriesQuiz(value.quiz, coords.exam, coords.cadence);
    const result = resultForQuiz(parseResult(value.result), quiz);
    if (result.quizId !== recordId) return null;
    const selected: DailyAnswers = {};
    for (const [questionId, answer] of Object.entries(value.selected)) {
      const question = quiz.questions.find((entry) => entry.id === questionId);
      if (!question || typeof answer !== 'string' || !question.options.includes(answer)) return null;
      selected[questionId] = answer;
    }
    let review: DailyQuizReview | null = null;
    if (value.review !== null) {
      try { review = parseSeriesReview(value.review, result.quizId, coords.exam, coords.cadence); } catch {
        // Keep the valid result without stale review details.
      }
    }
    if (review?.result && (review.result.submittedAt !== result.submittedAt ||
        review.result.score !== result.score)) review = null;
    return { quiz, result, selected, review, series: coords };
  } catch {
    return null;
  }
}

function parseStudyProgressBackup(value: unknown): StudyProgressBackup | null {
  if (!isObject(value)) return null;
  const { examId, bookId, bookTitle, subject, chapterId, chapterTitle, questionCount } = value;
  const rawStates = value.questionStates;
  const validSubjects = ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS', 'BIOLOGY'] as const;
  if (!isText(examId, 80) || !(examIds as readonly string[]).includes(examId) ||
      !isText(bookId, 100) || !/^[A-Za-z0-9_-]+$/.test(bookId) ||
      !isText(bookTitle, 200) || typeof subject !== 'string' ||
      !(validSubjects as readonly string[]).includes(subject) ||
      !isText(chapterId, 100) || !/^[a-z0-9-]+$/.test(chapterId) ||
      !isText(chapterTitle, 200) ||
      !Number.isSafeInteger(questionCount) || Number(questionCount) < 0 ||
      Number(questionCount) > 10_000 || !isObject(rawStates)) return null;
  const questionStates: Record<string, StudyQuestionProgress> = {};
  const entries = Object.entries(rawStates);
  if (entries.length > 10_000) return null;
  for (const [questionId, state] of entries) {
    if (!isText(questionId, 500) || !isObject(state) ||
        typeof state.solved !== 'boolean' ||
        (state.selectedOption !== null && !isText(state.selectedOption, 1000)) ||
        (state.isCorrect !== undefined && state.isCorrect !== null && typeof state.isCorrect !== 'boolean') ||
        typeof state.answerShown !== 'boolean' || typeof state.solutionShown !== 'boolean') return null;
    questionStates[questionId] = {
      solved: state.solved,
      selectedOption: state.selectedOption as string | null,
      isCorrect: typeof state.isCorrect === 'boolean' ? state.isCorrect : null,
      answerShown: state.answerShown,
      solutionShown: state.solutionShown,
    };
  }
  return {
    examId,
    bookId,
    bookTitle,
    subject,
    chapterId,
    chapterTitle,
    questionCount: Number(questionCount),
    questionStates,
  };
}

export function parseBackupRecord(value: unknown, ownerUid: string): LocalQuizRecord | null {
  if (!isObject(value) || !isObject(value.record) || value.schemaVersion !== 1 ||
      value.ownerUid !== ownerUid) return null;
  const record = value.record;
  if ((record.recordType !== 'exam-attempt' && record.recordType !== 'daily-result' &&
      record.recordType !== 'series-result' && record.recordType !== 'study-progress' &&
      record.recordType !== 'mock-test') ||
      !isText(record.recordId, 200) || !isTimestamp(record.updatedAt) || !isObject(record.payload)) return null;
  if (record.sharedTransferId !== undefined) return null;

  if (record.recordType === 'exam-attempt') {
    const payload = record.payload;
    const parsedAttempt = parseAttemptPayload(payload.payload);
    const serverAttempt = parseAttemptReference(payload.serverAttempt);
    const questionSnapshot = payload.questionSnapshot === undefined
      ? undefined
      : parsedAttempt ? parseQuestionSnapshot(payload.questionSnapshot, parsedAttempt) : null;
    const category = parsedAttempt ? categoryFor(parsedAttempt.sourceType, parsedAttempt.examId) : null;
    if (!parsedAttempt || !isTimestamp(payload.createdAt) ||
        !['jee', 'neet', 'bitsat', 'comedk', 'cbse'].includes(String(payload.category)) ||
        category === null || (category !== payload.category &&
          !isLegacyGroupedExamCategory(parsedAttempt.sourceType, parsedAttempt.examId, payload.category)) ||
        parsedAttempt.clientAttemptId !== record.recordId) return null;
    const matchingServerAttempt = serverAttempt &&
      serverAttempt.sourceType === parsedAttempt.sourceType &&
      serverAttempt.category === category &&
      serverAttempt.examId === parsedAttempt.examId &&
      serverAttempt.contentMode === parsedAttempt.contentMode &&
      serverAttempt.contentPath === parsedAttempt.contentPath &&
      serverAttempt.title === parsedAttempt.title &&
      serverAttempt.attemptType === parsedAttempt.attemptType &&
      serverAttempt.questionCount === parsedAttempt.questionCount &&
      serverAttempt.answeredCount === parsedAttempt.answeredCount &&
      serverAttempt.correctCount === parsedAttempt.correctCount &&
      serverAttempt.wrongCount === parsedAttempt.wrongCount &&
      serverAttempt.unansweredCount === parsedAttempt.unansweredCount &&
      serverAttempt.markedCount === parsedAttempt.markedCount &&
      serverAttempt.durationSeconds === parsedAttempt.durationSeconds
      ? serverAttempt
      : null;
    return {
      recordType: record.recordType,
      recordId: record.recordId,
      updatedAt: new Date(record.updatedAt).toISOString(),
      payload: {
        category,
        payload: parsedAttempt,
        createdAt: payload.createdAt,
        serverAttempt: matchingServerAttempt,
        ...(questionSnapshot ? { questionSnapshot } : {}),
      },
    };
  }

  if (record.recordType === 'series-result') {
    if (!isSeriesQuizId(record.recordId)) return null;
    const series = parseSeriesBackup(record.payload, record.recordId);
    return series && series.quiz.id === record.recordId ? {
      recordType: record.recordType,
      recordId: record.recordId,
      updatedAt: new Date(record.updatedAt).toISOString(),
      payload: series,
    } : null;
  }

  if (record.recordType === 'study-progress') {
    const progress = parseStudyProgressBackup(record.payload);
    if (!progress || record.recordId !==
        `${progress.examId}:${progress.bookId}:${progress.chapterId}`) return null;
    return {
      recordType: 'study-progress',
      recordId: record.recordId,
      updatedAt: new Date(record.updatedAt).toISOString(),
      payload: progress,
    };
  }

  if (record.recordType === 'mock-test') {
    const attempt = parseMockTestAttempt(record.payload);
    return attempt && attempt.attemptId === record.recordId ? {
      recordType: record.recordType,
      recordId: record.recordId,
      updatedAt: new Date(record.updatedAt).toISOString(),
      payload: { ...attempt, updatedAt: new Date(record.updatedAt).toISOString() },
    } : null;
  }

  const daily = parseDailyBackup(record.payload, record.recordId);
  return daily && daily.quiz.id === record.recordId && !isSeriesQuizId(record.recordId) ? {
    recordType: record.recordType,
    recordId: record.recordId,
    updatedAt: new Date(record.updatedAt).toISOString(),
    payload: daily,
  } : null;
}

export function createRecordEnvelope(ownerUid: string, record: LocalQuizRecord): BackupRecordEnvelope {
  return { schemaVersion: 1, ownerUid, record };
}

export function shouldMergeBackupRecord(
  local: LocalQuizRecord | null,
  incoming: LocalQuizRecord,
) {
  return local === null || Date.parse(incoming.updatedAt) > Date.parse(local.updatedAt);
}

export function parseBackupBatch(value: unknown, ownerUid: string): BackupBatchEnvelope | null {
  if (!isObject(value) || value.schemaVersion !== 1 || value.ownerUid !== ownerUid ||
      !isText(value.batchId, 200) || !isTimestamp(value.createdAt) ||
      !Array.isArray(value.records) || value.records.length === 0) return null;
  const records: BackupRecordEnvelope[] = [];
  const keys = new Set<string>();
  for (const entry of value.records) {
    const record = parseBackupRecord(entry, ownerUid);
    if (!record) return null;
    const envelope = createRecordEnvelope(ownerUid, record);
    const key = `${envelope.record.recordType}:${envelope.record.recordId}`;
    if (keys.has(key)) return null;
    keys.add(key);
    records.push(envelope);
  }
  return {
    schemaVersion: 1,
    ownerUid,
    batchId: value.batchId,
    createdAt: value.createdAt,
    records,
  };
}

export function createExamAttemptRecord(
  payload: CreateAttemptPayload,
  category: AttemptCategory,
  serverAttempt: AttemptReference | null = null,
  now = new Date().toISOString(),
  questionSnapshot?: ExamQuestionSnapshot[],
): LocalQuizRecord<ExamAttemptBackup> {
  return {
    recordType: 'exam-attempt',
    recordId: payload.clientAttemptId,
    updatedAt: now,
    payload: {
      category,
      payload,
      createdAt: now,
      serverAttempt,
      ...(questionSnapshot ? { questionSnapshot } : {}),
    },
  };
}

export function createDailyResultRecord(
  quiz: DailyQuiz,
  result: DailyResult,
  selected: DailyAnswers,
  review: DailyQuizReview | null = null,
  now = new Date().toISOString(),
): LocalQuizRecord<DailyResultBackup> {
  return {
    recordType: 'daily-result',
    recordId: result.quizId,
    updatedAt: now,
    payload: { quiz, result, selected, review },
  };
}

export function createSeriesResultRecord(
  quiz: DailyQuiz,
  result: DailyResult,
  selected: DailyAnswers,
  series: { exam: SeriesExam; cadence: SeriesCadence; seq: number },
  review: DailyQuizReview | null = null,
  now = new Date().toISOString(),
): LocalQuizRecord<SeriesResultBackup> {
  return {
    recordType: 'series-result',
    recordId: result.quizId,
    updatedAt: now,
    payload: { quiz, result, selected, review, series },
  };
}

export function createStudyProgressRecord(
  payload: StudyProgressBackup,
  now = new Date().toISOString(),
): LocalQuizRecord<StudyProgressBackup> {
  return {
    recordType: 'study-progress',
    recordId: `${payload.examId}:${payload.bookId}:${payload.chapterId}`,
    updatedAt: now,
    payload,
  };
}

export function createMockTestRecord(
  attempt: MockTestAttempt,
  now = attempt.updatedAt ?? attempt.result.submittedAt,
): LocalQuizRecord<MockTestAttempt> {
  return {
    recordType: 'mock-test',
    recordId: attempt.attemptId,
    updatedAt: now,
    payload: attempt,
  };
}

export function toAttemptSummary(record: LocalQuizRecord<ExamAttemptBackup>): AttemptSummary {
  const { payload, category, createdAt, serverAttempt } = record.payload;
  return serverAttempt ? { ...serverAttempt, reviewAvailable: true } : {
    id: `local-${record.recordId}`,
    category,
    sourceType: payload.sourceType,
    examId: payload.examId,
    contentMode: payload.contentMode,
    contentPath: payload.contentPath,
    title: payload.title,
    attemptType: payload.attemptType as AttemptType,
    questionCount: payload.questionCount,
    answeredCount: payload.answeredCount,
    correctCount: payload.correctCount,
    wrongCount: payload.wrongCount,
    unansweredCount: payload.unansweredCount,
    markedCount: payload.markedCount,
    durationSeconds: payload.durationSeconds,
    createdAt,
    reviewAvailable: true,
  };
}

export function toQuizAttempt(record: LocalQuizRecord<ExamAttemptBackup>): QuizAttempt {
  return {
    ...toAttemptSummary(record),
    id: record.payload.serverAttempt?.id ?? `local-${record.recordId}`,
    responses: record.payload.payload.responses,
    reviewAvailable: true,
    ...(record.payload.questionSnapshot ? { questionSnapshot: record.payload.questionSnapshot } : {}),
  };
}

