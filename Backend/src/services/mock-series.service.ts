import { getBindings } from '../config/env';
import { MockSeriesRepository, type SeriesTestRow } from '../repositories/mock-series.repository';
import type { BucketMetadata, D1Database, PrivateBucket } from '../types/platform';
import { publicMockQuiz, publicMockReview, scoreQuiz, validateQuizAnswers,
  type QuizContent } from '../utils/quiz';
import { errors } from '../utils/errors';
import {
  parseSeriesCadenceParam, parseSeriesExamParam, parseSeriesTestId, seriesDateStamp,
  seriesTestId, seriesTestKey, seriesWeekStamp, seriesMonthStamp, seriesWindow,
  validateSeriesMock, type SeriesCadence, type SeriesCatalogEntry, type SeriesExam,
} from '../utils/mock-series';
import { signPrivateImageUrls } from './r2-storage.service';

const maxQuizBytes = 2 * 1024 * 1024;
const catalogTtlMs = 120_000;
interface DiscoveredTest { row: SeriesTestRow; content: QuizContent }
interface SnapshotEntry { test: DiscoveredTest; expiresAt: number }
interface SnapshotState {
  cache: Map<string, SnapshotEntry>;
  pending: Map<string, Promise<DiscoveredTest | null>>;
  catalogs: Map<string, { entries: SeriesCatalogEntry[]; expiresAt: number }>;
}
const states = new WeakMap<D1Database, WeakMap<PrivateBucket, SnapshotState>>();
function snapshotState(db: D1Database, bucket: PrivateBucket): SnapshotState {
  let buckets = states.get(db);
  if (!buckets) { buckets = new WeakMap(); states.set(db, buckets); }
  let state = buckets.get(bucket);
  if (!state) { state = { cache: new Map(), pending: new Map(), catalogs: new Map() }; buckets.set(bucket, state); }
  return state;
}
function cacheSnapshot(state: SnapshotState, key: string, test: DiscoveredTest) {
  state.cache.delete(key);
  state.cache.set(key, { test, expiresAt: Date.now() + 300_000 });
  while (state.cache.size > 32) {
    const oldest = state.cache.keys().next().value!;
    state.cache.delete(oldest);
  }
}
function validMetadata(metadata: BucketMetadata, key: string) {
  if (metadata.key !== key || !metadata.etag || !metadata.version ||
      !Number.isSafeInteger(metadata.size) || metadata.size < 1 || metadata.size > maxQuizBytes) {
    throw errors.serviceUnavailable('Series test object metadata is invalid or exceeds the size limit.');
  }
}
function assertIdentity(row: SeriesTestRow, metadata: BucketMetadata) {
  if (row.object_key !== metadata.key || row.object_etag !== metadata.etag ||
      row.object_version !== metadata.version) {
    throw errors.conflict('Published series test content has changed. Restore the original object.');
  }
}

// List owner-uploaded NNNN.json files for one exam/cadence folder (cached per Worker isolate).
export async function seriesCatalog(exam: SeriesExam, cadence: SeriesCadence,
  readOnly = false): Promise<SeriesCatalogEntry[]> {
  const bindings = getBindings(), state = snapshotState(bindings.DB, bindings.CONTENT_BUCKET);
  const cacheKey = `${exam}:${cadence}`;
  const cached = state.catalogs.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.entries;
  const prefix = `${seriesTestKey(exam, cadence, 1).replace(/0001\.json$/, '')}`;
  const keys: number[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    let listing;
    try {
      listing = await bindings.CONTENT_BUCKET.list(cursor ? { prefix, limit: 1000, cursor } : { prefix, limit: 1000 });
    } catch { throw errors.serviceUnavailable('Series test storage is unavailable.'); }
    for (const object of listing.objects) {
      const match = /^(\d{1,6})\.json$/.exec(object.key.slice(prefix.length));
      if (match) keys.push(Number(match[1]));
    }
    if (!listing.truncated || !listing.cursor) break;
    cursor = listing.cursor;
  }
  const entries = [...new Set(keys)].sort((a, b) => a - b).slice(0, 2000)
    .map((seq) => ({ seq, title: '', questionCount: 0, durationSeconds: 0 }));
  if (!readOnly) state.catalogs.set(cacheKey, { entries, expiresAt: Date.now() + catalogTtlMs });
  return entries;
}

async function discoverTest(exam: SeriesExam, cadence: SeriesCadence, seq: number,
  readOnly: boolean): Promise<DiscoveredTest | null> {
  const bindings = getBindings(), state = snapshotState(bindings.DB, bindings.CONTENT_BUCKET);
  const key = seriesTestKey(exam, cadence, seq);
  const pendingKey = `${exam}:${cadence}:${seq}:${readOnly ? 'read' : 'write'}`;
  const pending = state.pending.get(pendingKey);
  if (pending) return pending;
  const operation = loadTest(exam, cadence, seq, key, readOnly, state);
  state.pending.set(pendingKey, operation);
  try { return await operation; } finally { state.pending.delete(pendingKey); }
}

async function loadTest(exam: SeriesExam, cadence: SeriesCadence, seq: number, key: string,
  readOnly: boolean, state: SnapshotState): Promise<DiscoveredTest | null> {
  const bindings = getBindings();
  const repository = new MockSeriesRepository(bindings.DB);
  const id = seriesTestId(exam, cadence, seq);
  const cached = state.cache.get(key);
  if (cached && cached.expiresAt <= Date.now()) state.cache.delete(key);
  const reusable = cached && cached.expiresAt > Date.now() ? cached.test : undefined;
  const existing = reusable?.row ?? await repository.get(id);
  let metadata;
  try { metadata = await bindings.CONTENT_BUCKET.head(key); }
  catch { throw errors.serviceUnavailable('Series test storage metadata is unavailable.'); }
  if (!metadata) {
    if (existing) throw errors.conflict('Published series test object is missing.');
    return null;
  }
  validMetadata(metadata, key);
  if (existing) {
    assertIdentity(existing, metadata);
    if (reusable) return reusable;
  }
  let object;
  try { object = await bindings.CONTENT_BUCKET.get(key); }
  catch { throw errors.serviceUnavailable('Series test storage is unavailable.'); }
  if (!object) throw errors.conflict('Series test object changed during discovery.');
  validMetadata(object, key);
  if (metadata.etag !== object.etag || metadata.version !== object.version) {
    throw errors.conflict('Series test object changed during discovery.');
  }
  let bytes: ArrayBuffer;
  let parsed: unknown;
  try {
    bytes = await object.arrayBuffer();
    if (bytes.byteLength > maxQuizBytes) throw new Error();
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch { throw errors.serviceUnavailable('Uploaded series test JSON is invalid.'); }
  const content = validateSeriesMock(parsed, cadence, seq);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (existing && existing.content_hash !== hash) {
    throw errors.conflict('Published series test content has changed. Restore the original R2 object.');
  }
  const captured: SeriesTestRow = existing ?? { id, exam, cadence, seq, title: content.title,
    object_key: key, object_etag: object.etag, object_version: object.version, content_hash: hash,
    discovered_at: new Date().toISOString() };
  if (readOnly) return { row: captured, content };
  const row = await repository.discover(captured);
  const test = { row, content };
  cacheSnapshot(state, key, test);
  return test;
}

function periodKey(now: Date, cadence: SeriesCadence): string {
  return cadence === 'DAILY' ? seriesDateStamp(now)
    : cadence === 'WEEKLY' ? seriesWeekStamp(now) : `${seriesMonthStamp(now)}-01`;
}

export async function seriesProgress(userId: string) {
  const rows = await new MockSeriesRepository(getBindings().DB).progress(userId);
  return { progress: rows.map((row) => ({ exam: row.exam, cadence: row.cadence, lastSeq: row.last_seq })) };
}

export async function seriesNext(userId: string, examValue: unknown, cadenceValue: unknown,
  readOnly = false) {
  const exam = parseSeriesExamParam(examValue), cadence = parseSeriesCadenceParam(cadenceValue);
  const now = new Date();
  const repository = new MockSeriesRepository(getBindings().DB);
  const [catalog, progress, periods] = await Promise.all([
    seriesCatalog(exam, cadence, readOnly),
    repository.progress(userId),
    repository.submittedPeriods(userId, exam, cadence),
  ]);
  const current = periodKey(now, cadence);
  const unavailable = (reason: string) => ({ available: false as const, exam, cadence, reason,
    serverTime: now.toISOString() });
  if (periods.includes(current)) return unavailable('ALREADY_DONE_THIS_PERIOD');
  const lastSeq = progress.find((row) => row.exam === exam && row.cadence === cadence)?.last_seq ?? 0;
  let seq = lastSeq + 1;
  // Skip sequences whose files were removed by the owner; never go backwards.
  const availableSeqs = new Set(catalog.map((entry) => entry.seq));
  while (seq <= 2000 && !availableSeqs.has(seq)) seq += 1;
  if (seq > 2000) return unavailable('ALL_DONE');
  const discovered = await discoverTest(exam, cadence, seq, readOnly);
  if (!discovered) return unavailable('NOT_UPLOADED');
  const window = seriesWindow(now, cadence);
  const imageLinkLifetime = Math.max(1, Math.min(24 * 60 * 60,
    Math.ceil((Date.parse(window.expiresAt) - now.getTime()) / 1000)));
  return { available: true as const, exam, cadence, seq, periodKey: current,
    serverTime: now.toISOString(),
    quiz: await signPrivateImageUrls(
      publicMockQuiz(discovered.row.id, current, discovered.content), imageLinkLifetime),
    attempt: await repository.getResult(userId, discovered.row.id) };
}

export async function startSeriesTest(userId: string, id: string) {
  const parsed = parseSeriesTestId(id);
  if (!parsed) throw errors.badRequest('Invalid series test id.');
  const repository = new MockSeriesRepository(getBindings().DB);
  if (await repository.getResult(userId, id)) throw errors.conflict('This mock test has already been submitted.');
  const now = new Date();
  let session = await repository.getSession(userId, id);
  if (!session) {
    const test = await discoverTest(parsed.exam, parsed.cadence, parsed.seq, false);
    if (!test) throw errors.notFound('This mock test has not been uploaded yet.');
    const window = seriesWindow(now, parsed.cadence);
    session = await repository.startSession(userId, id, periodKey(now, parsed.cadence), now,
      test.content.durationSeconds ?? 3600,
      new Date(Date.parse(window.expiresAt) + 24 * 60 * 60 * 1000).toISOString());
  }
  if (Date.now() > Date.parse(session.deadline_at) + 30_000) {
    throw errors.conflict('The time for this mock test has ended.');
  }
  return { startedAt: session.started_at, deadlineAt: session.deadline_at,
    durationSeconds: session.duration_seconds, serverTime: now.toISOString() };
}

export async function submitSeriesTest(userId: string, id: string, body: unknown) {
  const parsed = parseSeriesTestId(id);
  if (!parsed) throw errors.badRequest('Invalid series test id.');
  const repository = new MockSeriesRepository(getBindings().DB);
  const existing = await repository.getResult(userId, id);
  if (existing) return { result: existing };
  const session = await repository.getSession(userId, id);
  if (!session) throw errors.conflict('Start the mock test before submitting.');
  const submitted = new Date();
  if (submitted.getTime() > Date.parse(session.deadline_at) + 30_000) {
    throw errors.conflict('The mock test time has ended.');
  }
  const test = await discoverTest(parsed.exam, parsed.cadence, parsed.seq, false);
  if (!test) throw errors.notFound('This mock test has not been uploaded yet.');
  const answers = validateQuizAnswers(body, test.content);
  // Score the captured, identity-checked immutable snapshot, never a second R2 read.
  const result = await repository.submit(userId, { quizId: id, title: test.content.title,
    quizDate: session.period_key, ...scoreQuiz(test.content, answers),
    submittedAt: submitted.toISOString() });
  return { result };
}

export async function seriesTestResult(userId: string, id: string) {
  if (!parseSeriesTestId(id)) throw errors.badRequest('Invalid series test id.');
  const result = await new MockSeriesRepository(getBindings().DB).getResult(userId, id);
  if (!result) throw errors.notFound('Mock test result was not found.');
  return { result };
}

export async function seriesTestReview(userId: string, id: string) {
  const parsed = parseSeriesTestId(id);
  if (!parsed) throw errors.badRequest('Invalid series test id.');
  const repository = new MockSeriesRepository(getBindings().DB);
  const saved = await repository.getResult(userId, id);
  const discovered = await discoverTest(parsed.exam, parsed.cadence, parsed.seq, false);
  if (!discovered) throw errors.notFound('The original test file is no longer available.');
  if (saved && saved.maxScore !== discovered.content.questions.reduce((total, question) =>
    total + Math.round(question.marks * 100), 0) / 100) {
    throw errors.conflict('The original test does not match this saved result.');
  }
  return {
    result: saved ?? null,
    answersAvailable: false,
    quiz: await signPrivateImageUrls(
      publicMockReview(id, saved?.quizDate ?? seriesDateStamp(new Date()), discovered.content),
      24 * 60 * 60,
    ),
    selectedAnswers: null,
  };
}

export async function seriesHistory(userId: string, page: number, pageSize: number) {
  return new MockSeriesRepository(getBindings().DB).history(userId, page, pageSize);
}
