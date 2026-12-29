import { getBindings } from '../config/env.ts';
import type { PrivateBucket } from '../types/platform.ts';
import { errors } from '../utils/errors.ts';
import { scoreQuiz, validateQuizAnswers, type QuizContent } from '../utils/quiz.ts';
import { validateSeriesMock } from '../utils/mock-series.ts';
import { signAssetKey } from '../utils/media.ts';

export const MOCK_TEST_EXAMS = ['JEE_MAINS', 'NEET', 'JEE_ADVANCE', 'BITSAT', 'CBSE'] as const;
export const MOCK_TEST_CADENCES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type MockTestExam = (typeof MOCK_TEST_EXAMS)[number];
export type MockTestCadence = (typeof MOCK_TEST_CADENCES)[number];

const root = 'All_Exam_Mock_Test';
const maxJsonBytes = 10 * 1024 * 1024;
const datePattern = /^(\d{2})-(\d{2})-(\d{4})$/;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function examParam(value: unknown): MockTestExam {
  if (typeof value !== 'string' || !(MOCK_TEST_EXAMS as readonly string[]).includes(value)) {
    throw errors.badRequest('Choose a supported mock test exam.');
  }
  return value as MockTestExam;
}

function cadenceParam(value: unknown): MockTestCadence {
  if (typeof value !== 'string' || !(MOCK_TEST_CADENCES as readonly string[]).includes(value)) {
    throw errors.badRequest('Choose a daily, weekly, or monthly mock test.');
  }
  return value as MockTestCadence;
}

function dateParam(value: unknown): string {
  if (typeof value !== 'string') throw errors.badRequest('Choose a valid mock test date.');
  const match = datePattern.exec(value);
  if (!match) throw errors.badRequest('Choose a valid mock test date.');
  const [, day, month, year] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() !== Number(month) - 1 ||
      parsed.getUTCDate() !== Number(day)) throw errors.badRequest('Choose a valid mock test date.');
  return value;
}

function toIsoDate(value: string) {
  const [, day, month, year] = datePattern.exec(value)!;
  return `${year}-${month}-${day}`;
}

function isManifestDate(value: string) {
  try { dateParam(value); return true; } catch { return false; }
}

function testKey(exam: MockTestExam, cadence: MockTestCadence, date: string, file: string) {
  if (!/^[A-Za-z0-9_-]{1,100}\.json$/.test(file)) throw errors.serviceUnavailable('Mock test index is invalid.');
  return `${root}/${exam}/${cadence}/${date}/${file}`;
}

async function bucket(): Promise<PrivateBucket> {
  const value = getBindings().MOCK_TEST_BUCKET;
  if (!value) throw errors.serviceUnavailable('The mock test bucket is not configured.');
  return value;
}

async function readJson(store: PrivateBucket, key: string, maxBytes = maxJsonBytes): Promise<unknown> {
  let file;
  try { file = await store.get(key); }
  catch { throw errors.serviceUnavailable('Mock test storage is temporarily unavailable.'); }
  if (!file) throw errors.notFound('This mock test has not been uploaded yet.');
  if (file.size < 1 || file.size > maxBytes) throw errors.serviceUnavailable('Mock test JSON is empty or too large.');
  try {
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength < 1 || bytes.byteLength > maxBytes) throw new Error();
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw errors.serviceUnavailable('Mock test JSON is invalid.');
  }
}

interface IndexedTest {
  date: string;
  file: string;
}

async function readIndex(store: PrivateBucket, exam: MockTestExam) {
  const value = await readJson(store, `${root}/${exam}/index.json`, 2 * 1024 * 1024);
  if (!object(value)) throw errors.serviceUnavailable('Mock test index is invalid.');
  const indexed = new Map<MockTestCadence, IndexedTest[]>();
  for (const cadence of MOCK_TEST_CADENCES) {
    const entries = value[cadence];
    if (entries === undefined) {
      indexed.set(cadence, []);
      continue;
    }
    if (!object(entries) || Object.keys(entries).length > 2000) {
      throw errors.serviceUnavailable('Mock test index is invalid.');
    }
    const tests: IndexedTest[] = [];
    for (const [date, entry] of Object.entries(entries)) {
      if (!isManifestDate(date) || !object(entry) || typeof entry.files !== 'string') {
        throw errors.serviceUnavailable('Mock test index is invalid.');
      }
      testKey(exam, cadence, date, entry.files);
      tests.push({ date, file: entry.files });
    }
    indexed.set(cadence, tests);
  }
  return indexed;
}

async function listAvailableFiles(store: PrivateBucket, exam: MockTestExam, cadence: MockTestCadence) {
  const prefix = `${root}/${exam}/${cadence}/`;
  const found = new Map<string, number>();
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    let listing;
    try {
      listing = await store.list(cursor ? { prefix, limit: 1000, cursor } : { prefix, limit: 1000 });
    } catch {
      throw errors.serviceUnavailable('Mock test availability could not be loaded.');
    }
    for (const entry of listing.objects) found.set(entry.key, entry.size);
    if (!listing.truncated) return found;
    if (!listing.cursor) throw errors.serviceUnavailable('Mock test availability could not be loaded.');
    cursor = listing.cursor;
  }
  throw errors.serviceUnavailable('Mock test index contains too many files.');
}

async function availableTestFile(exam: MockTestExam, cadence: MockTestCadence, date: string) {
  const store = await bucket();
  const entries = await readIndex(store, exam);
  const entry = entries.get(cadence)?.find((test) => test.date === date);
  if (!entry) throw errors.notFound('No mock test is available for this date.');
  const key = testKey(exam, cadence, date, entry.file);
  let metadata;
  try { metadata = await store.head(key); }
  catch { throw errors.serviceUnavailable('Mock test storage is temporarily unavailable.'); }
  if (!metadata || metadata.size < 1) throw errors.notFound('No mock test is available for this date.');
  return { store, key };
}

export async function mockTestIndex(examValue: unknown) {
  const exam = examParam(examValue);
  const store = await bucket();
  const indexed = await readIndex(store, exam);
  const cadences = {} as Record<MockTestCadence, { dates: string[] }>;
  for (const cadence of MOCK_TEST_CADENCES) {
    const files = await listAvailableFiles(store, exam, cadence);
    cadences[cadence] = {
      dates: (indexed.get(cadence) ?? [])
        .filter((entry) => (files.get(testKey(exam, cadence, entry.date, entry.file)) ?? 0) > 0)
        .map((entry) => entry.date)
        .sort((left, right) => {
          const a = dateParam(left).split('-').reverse().join('');
          const b = dateParam(right).split('-').reverse().join('');
          return b.localeCompare(a);
        }),
    };
  }
  return { exam, cadences };
}

async function contentFor(examValue: unknown, cadenceValue: unknown, dateValue: unknown, signImages = true) {
  const exam = examParam(examValue);
  const cadence = cadenceParam(cadenceValue);
  const date = dateParam(dateValue);
  const { store, key } = await availableTestFile(exam, cadence, date);
  const raw = await readJson(store, key);
  const content = validateSeriesMock(raw, cadence, 1);
  const title = `${exam.replace('_', ' ')} ${cadence.toLowerCase()} mock test`;
  const quizDate = toIsoDate(date);
  const durationSeconds = content.durationSeconds ?? Math.min(86_400, content.questions.length * 120);
  const id = `${exam.toLowerCase()}-${cadence.toLowerCase()}-${date}`;
  const signedContent = signImages
    ? await signMockImages(content, key.substring(0, key.lastIndexOf('/') + 1))
    : content;
  return { exam, cadence, date, quizDate, title, durationSeconds, id, content: signedContent };
}

async function signMockImages(content: QuizContent, directory: string): Promise<QuizContent> {
  const bindings = getBindings();
  async function sign(value: string): Promise<string> {
    if (/^https:\/\//i.test(value)) {
      const url = new URL(value);
      if (url.hostname !== 'mock-test-data.r2.cloudflarestorage.com' ||
          url.username || url.password || url.search || url.hash) return value;
      const key = decodeURIComponent(url.pathname.slice(1));
      if (!key.startsWith(`${root}/`)) throw errors.serviceUnavailable('Mock test image link is invalid.');
      return signAssetKey(key, bindings.SERVER_URL, bindings.ASSET_SIGNING_SECRET, Date.now(), 86_400);
    }
    if (!value.trim() || value.length > 2000 || value.startsWith('/') ||
        value.includes('\\') || value.split('/').some((part) => !part || part === '.' || part === '..')) {
      throw errors.serviceUnavailable('Mock test image link is invalid.');
    }
    const key = value.startsWith(`${root}/`) ? value : `${directory}${value}`;
    return signAssetKey(key, bindings.SERVER_URL,
      bindings.ASSET_SIGNING_SECRET, Date.now(), 86_400);
  }
  return {
    ...content,
    questions: await Promise.all(content.questions.map(async (question) => ({
      ...question,
      ...(question.questionImages ? { questionImages: await Promise.all(question.questionImages.map(sign)) } : {}),
      ...(question.optionImages ? { optionImages: await Promise.all(question.optionImages.map(sign)) } : {}),
      ...(question.optionImageGroups ? {
        optionImageGroups: await Promise.all(question.optionImageGroups.map((group) => Promise.all(group.map(sign)))),
      } : {}),
      ...(question.explanationImages ? { explanationImages: await Promise.all(question.explanationImages.map(sign)) } : {}),
    }))),
  };
}

function response(test: Awaited<ReturnType<typeof contentFor>>, includeAnswers: boolean) {
  const questions = includeAnswers
    ? test.content.questions
    : test.content.questions.map(({ correctAnswer: _answer, explanation: _explanation,
      explanationImages: _explanationImages, ...question }) => question);
  return {
    id: test.id,
    exam: test.exam,
    cadence: test.cadence,
    date: test.date,
    quizDate: test.quizDate,
    title: test.title,
    durationSeconds: test.durationSeconds,
    questionCount: questions.length,
    maxScore: questions.reduce((total, question) => total + Math.round(question.marks * 100), 0) / 100,
    subjects: test.content.subjects ?? [],
    questions,
  };
}

export async function getMockTest(exam: unknown, cadence: unknown, date: unknown) {
  return response(await contentFor(exam, cadence, date), false);
}

export async function mockTestCompletion(userId: string, examValue: unknown, cadenceValue: unknown,
  dateValue: unknown) {
  const exam = examParam(examValue);
  const cadence = cadenceParam(cadenceValue);
  const date = dateParam(dateValue);
  const completion = await getBindings().DB.prepare(`SELECT attempt_id,exam,cadence,test_date,completed_at,
    title,question_count,answered_count,score,max_score,correct_count,wrong_count,unanswered_count,duration_seconds
    FROM mock_test WHERE user_id=? AND exam=? AND cadence=? AND test_date=? LIMIT 1`)
    .bind(userId, exam, cadence, date)
    .first<{
      attempt_id: string; exam: MockTestExam; cadence: MockTestCadence; test_date: string;
      completed_at: string; title: string; question_count: number; answered_count: number;
      score: number; max_score: number; correct_count: number; wrong_count: number;
      unanswered_count: number; duration_seconds: number;
    }>();
  if (!completion) return null;
  return {
    attemptId: completion.attempt_id,
    exam: completion.exam,
    cadence: completion.cadence,
    date: completion.test_date,
    title: completion.title,
    completedAt: completion.completed_at,
    questionCount: completion.question_count,
    answeredCount: completion.answered_count,
    score: completion.score,
    maxScore: completion.max_score,
    correctCount: completion.correct_count,
    wrongCount: completion.wrong_count,
    unansweredCount: completion.unanswered_count,
    durationSeconds: completion.duration_seconds,
  };
}

export async function getMockTestReview(userId: string, examValue: unknown, cadenceValue: unknown, dateValue: unknown) {
  const exam = examParam(examValue);
  const cadence = cadenceParam(cadenceValue);
  const date = dateParam(dateValue);
  const completion = await getBindings().DB.prepare(`SELECT 1 AS completed FROM mock_test
    WHERE user_id=? AND exam=? AND cadence=? AND test_date=? LIMIT 1`)
    .bind(userId, exam, cadence, date).first<{ completed: number }>();
  if (!completion) throw errors.forbidden('Submit this mock test before opening its answer key.');
  return response(await contentFor(exam, cadence, date), true);
}

export async function completeMockTest(userId: string, examValue: unknown, cadenceValue: unknown,
  dateValue: unknown, bodyValue: unknown) {
  const exam = examParam(examValue);
  const cadence = cadenceParam(cadenceValue);
  const date = dateParam(dateValue);
  if (!object(bodyValue) || Object.keys(bodyValue).some((key) =>
    !['attemptId', 'answers', 'durationSeconds', 'expectedSummary'].includes(key)) ||
      typeof bodyValue.attemptId !== 'string' || !/^[A-Za-z0-9_-]{10,100}$/.test(bodyValue.attemptId) ||
      !Number.isSafeInteger(bodyValue.durationSeconds) || Number(bodyValue.durationSeconds) < 0 ||
      Number(bodyValue.durationSeconds) > 7 * 24 * 60 * 60 || !Array.isArray(bodyValue.answers)) {
    throw errors.badRequest('Invalid mock test attempt.');
  }
  const existing = await getBindings().DB.prepare(`SELECT attempt_id FROM mock_test
    WHERE user_id=? AND exam=? AND cadence=? AND test_date=? LIMIT 1`)
    .bind(userId, exam, cadence, date)
    .first<{ attempt_id: string }>();
  if (existing && existing.attempt_id !== bodyValue.attemptId) {
    throw errors.conflict('This mock test has already been completed. Open your dashboard to review it.');
  }
  const test = await contentFor(exam, cadence, date, false);
  const answers = validateQuizAnswers({ answers: bodyValue.answers }, test.content);
  const metrics = scoreQuiz(test.content, answers);
  const answeredCount = answers.filter((answer) => answer.answer !== null).length;
  if (bodyValue.expectedSummary !== undefined) {
    const expected = bodyValue.expectedSummary;
    if (!object(expected) || Object.keys(expected).some((key) =>
      !['questionCount', 'answeredCount', 'score', 'maxScore', 'correctCount', 'wrongCount', 'unansweredCount'].includes(key)) ||
        !Number.isSafeInteger(expected.questionCount) || expected.questionCount !== test.content.questions.length ||
        !Number.isSafeInteger(expected.answeredCount) || expected.answeredCount !== answeredCount ||
        typeof expected.score !== 'number' || !Number.isFinite(expected.score) || expected.score !== metrics.score ||
        typeof expected.maxScore !== 'number' || !Number.isFinite(expected.maxScore) || expected.maxScore !== metrics.maxScore ||
        !Number.isSafeInteger(expected.correctCount) || expected.correctCount !== metrics.correctCount ||
        !Number.isSafeInteger(expected.wrongCount) || expected.wrongCount !== metrics.wrongCount ||
        !Number.isSafeInteger(expected.unansweredCount) || expected.unansweredCount !== metrics.unansweredCount) {
      throw errors.conflict('The saved result does not match the currently published mock test.');
    }
  }
  const durationSeconds = Math.min(test.durationSeconds, Number(bodyValue.durationSeconds));
  const completedAt = new Date().toISOString();
  const db = getBindings().DB;
  let write;
  try {
    write = await db.prepare(`INSERT INTO mock_test
    (user_id,attempt_id,exam,cadence,test_date,completed_at,title,question_count,answered_count,
     score,max_score,correct_count,wrong_count,unanswered_count,duration_seconds)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,attempt_id) DO UPDATE SET
      title=excluded.title,question_count=excluded.question_count,answered_count=excluded.answered_count,
      score=excluded.score,max_score=excluded.max_score,correct_count=excluded.correct_count,
      wrong_count=excluded.wrong_count,unanswered_count=excluded.unanswered_count,
      duration_seconds=excluded.duration_seconds
      WHERE mock_test.question_count=0
        AND mock_test.exam=excluded.exam
        AND mock_test.cadence=excluded.cadence
        AND mock_test.test_date=excluded.test_date`)
    .bind(userId, bodyValue.attemptId, exam, cadence, date, completedAt, test.title,
      test.content.questions.length, answeredCount, metrics.score, metrics.maxScore,
      metrics.correctCount, metrics.wrongCount, metrics.unansweredCount, durationSeconds).run();
  } catch (error) {
    const completed = await db.prepare(`SELECT attempt_id FROM mock_test
      WHERE user_id=? AND exam=? AND cadence=? AND test_date=? LIMIT 1`)
      .bind(userId, exam, cadence, date)
      .first<{ attempt_id: string }>();
    if (completed && completed.attempt_id !== bodyValue.attemptId) {
      throw errors.conflict('This mock test has already been completed. Open your dashboard to review it.');
    }
    throw error;
  }
  if (!write.success) throw errors.serviceUnavailable('Mock test completion could not be saved.');
  const record = await db.prepare(`SELECT exam,cadence,test_date,completed_at,title,question_count,
    answered_count,score,max_score,correct_count,wrong_count,unanswered_count,duration_seconds
    FROM mock_test WHERE user_id=? AND attempt_id=?`)
    .bind(userId, bodyValue.attemptId)
    .first<{
      exam: MockTestExam; cadence: MockTestCadence; test_date: string; completed_at: string;
      title: string; question_count: number; answered_count: number; score: number; max_score: number;
      correct_count: number; wrong_count: number; unanswered_count: number; duration_seconds: number;
    }>();
  if (!record) throw errors.serviceUnavailable('Mock test completion could not be saved.');
  if (record.exam !== exam || record.cadence !== cadence || record.test_date !== date) {
    throw errors.conflict('This attempt identifier belongs to a different mock test.');
  }
  if (record.question_count !== test.content.questions.length || record.answered_count !== answeredCount ||
      record.score !== metrics.score || record.max_score !== metrics.maxScore ||
      record.correct_count !== metrics.correctCount || record.wrong_count !== metrics.wrongCount ||
      record.unanswered_count !== metrics.unansweredCount) {
    throw errors.conflict('This attempt identifier was already used for a different result.');
  }
  return {
    attemptId: bodyValue.attemptId, exam: record.exam, cadence: record.cadence, date: record.test_date,
    title: record.title, completedAt: record.completed_at,
    questionCount: record.question_count, answeredCount: record.answered_count,
    score: record.score, maxScore: record.max_score, correctCount: record.correct_count,
    wrongCount: record.wrong_count, unansweredCount: record.unanswered_count,
    durationSeconds: record.duration_seconds,
  };
}

export async function mockTestHistory(userId: string) {
  const db = getBindings().DB;
  const [count, rows] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS total FROM mock_test WHERE user_id=?')
      .bind(userId).first<{ total: number }>(),
    db.prepare(`SELECT attempt_id,exam,cadence,test_date,completed_at,title,question_count,answered_count,
      score,max_score,correct_count,wrong_count,unanswered_count,duration_seconds FROM mock_test
      WHERE user_id=? ORDER BY completed_at DESC LIMIT 500`).bind(userId)
      .all<{
        attempt_id: string; exam: MockTestExam; cadence: MockTestCadence; test_date: string;
        completed_at: string; title: string; question_count: number; answered_count: number;
        score: number; max_score: number; correct_count: number; wrong_count: number;
        unanswered_count: number; duration_seconds: number;
      }>(),
  ]);
  if (!count || !rows.success) throw errors.serviceUnavailable('Mock test progress could not be loaded.');
  return { total: count.total, completed: rows.results };
}

