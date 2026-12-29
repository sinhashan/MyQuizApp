import type { D1Database, PrivateBucket } from '../types/platform';
import type { AttemptCategory } from '../config/exam-registry';
import type { AttemptResponse, CreateAttemptInput } from '../types/attempt.types';
import { errors } from '../utils/errors';
import { calculateAttemptMetrics } from '../utils/attempt-validation';
import { loadAttemptResponses, storeAttemptResponses } from '../services/attempt-response-storage.service';
import { allAttemptRowsSql, attemptTableForType } from './attempt-tables.ts';

const reviewRetentionMs = 24 * 60 * 60 * 1000;

interface AttemptRow {
  id: string; user_id: string; client_attempt_id: string; category: AttemptCategory;
  source_type: 'exam' | 'cbse'; exam_id: string | null; content_mode: string | null;
  content_path: string; title: string; attempt_type: 'practice' | 'test';
  question_count: number; answered_count: number; correct_count: number; wrong_count: number;
  unanswered_count: number; marked_count: number; duration_seconds: number; score: number; max_score: number;
  created_at: string; responses: string; response_object_key: string | null;
  response_expires_at: string | null;
}
function summary(row: AttemptRow) {
  const expiresAt = row.response_expires_at ? Date.parse(row.response_expires_at) : Number.NaN;
  return {
    id: row.id, category: row.category, sourceType: row.source_type, examId: row.exam_id,
    contentMode: row.content_mode, contentPath: row.content_path, title: row.title,
    attemptType: row.attempt_type, questionCount: row.question_count,
    answeredCount: row.answered_count, correctCount: row.correct_count,
    wrongCount: row.wrong_count, unansweredCount: row.unanswered_count,
    markedCount: row.marked_count, durationSeconds: row.duration_seconds,
    score: row.score, maxScore: row.max_score, createdAt: row.created_at,
    reviewAvailable: Number.isFinite(expiresAt) && expiresAt > Date.now(),
  };
}
const summaryColumns = `id, category, source_type, exam_id, content_mode, content_path, title,
  attempt_type, question_count, answered_count, correct_count, wrong_count, unanswered_count,
  marked_count, duration_seconds, score, max_score, created_at, response_expires_at`;

export class AttemptRepository {
  constructor(private readonly db: D1Database, private readonly bucket: PrivateBucket) {}

  async create(userId: string, input: CreateAttemptInput) {
    const metrics = calculateAttemptMetrics(input.questionCount, input.responses);
    if (input.answeredCount !== metrics.answeredCount || input.correctCount !== metrics.correctCount ||
        input.wrongCount !== metrics.wrongCount || input.unansweredCount !== metrics.unansweredCount ||
        input.markedCount !== metrics.markedCount) throw errors.badRequest('Attempt metrics are inconsistent.');
    const existing = await this.db.prepare(`SELECT ${summaryColumns} FROM (${allAttemptRowsSql})
      WHERE user_id=? AND client_attempt_id=?`).bind(userId, input.clientAttemptId).first<AttemptRow>();
    if (existing) return summary(existing);

    const id = crypto.randomUUID();
    const responseObjectKey = `attempt-responses/${id}.json.gz`;
    const createdAt = new Date();
    const createdAtIso = createdAt.toISOString();
    const responseExpiresAt = new Date(createdAt.getTime() + reviewRetentionMs).toISOString();
    try {
      await storeAttemptResponses(this.bucket, responseObjectKey, input.responses);
    } catch (error) {
      console.error(JSON.stringify({
        event: 'attempt_response_upload_failed',
        attemptId: id,
        message: error instanceof Error ? error.message : 'Unknown storage error.',
      }));
      throw errors.serviceUnavailable('Unable to store attempt review data.');
    }

    const table = attemptTableForType(input.attemptType);
    const insert = this.db.prepare(`INSERT INTO ${table}
      (id,user_id,client_attempt_id,category,source_type,exam_id,content_mode,content_path,title,
       attempt_type,question_count,answered_count,correct_count,wrong_count,unanswered_count,
       marked_count,duration_seconds,score,max_score,responses,response_object_key,response_expires_at,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'[]',?,?,?)
      ON CONFLICT(user_id,client_attempt_id) DO NOTHING`).bind(
      id, userId, input.clientAttemptId, input.category, input.sourceType, input.examId,
      input.contentMode, input.contentPath, input.title, input.attemptType, input.questionCount,
      input.answeredCount, input.correctCount, input.wrongCount, input.unansweredCount,
      input.markedCount, input.durationSeconds, input.correctCount, input.questionCount,
      responseObjectKey, responseExpiresAt, createdAtIso,
    );
    const select = this.db.prepare(`SELECT ${summaryColumns}, response_object_key FROM ${table}
      WHERE user_id=? AND client_attempt_id=?`).bind(userId, input.clientAttemptId);
    let persisted = false;
    try {
      const results = await this.db.batch<AttemptRow>([insert, select]);
      const row = results[1]?.results[0];
      if (results.some((result) => !result.success) || !row) {
        throw errors.serviceUnavailable('Unable to persist attempt.');
      }
      persisted = row.response_object_key === responseObjectKey;
      return summary(row);
    } finally {
      if (!persisted) {
        try {
          await this.bucket.delete(responseObjectKey);
        } catch {
          console.error(JSON.stringify({ event: 'orphaned_attempt_response_cleanup_failed', attemptId: id }));
          throw errors.serviceUnavailable('Unable to clean up temporary attempt review data.');
        }
      }
    }
  }

  async list(userId: string, category?: AttemptCategory, page = 1, pageSize = 25) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 100_000 ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw errors.badRequest('Invalid pagination.');
    const where = category ? 'user_id=? AND category=?' : 'user_id=?';
    const values = category ? [userId, category] : [userId];
    const [list, count, types] = await Promise.all([
      this.db.prepare(`SELECT ${summaryColumns} FROM (${allAttemptRowsSql}) WHERE ${where}
        ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).bind(...values, pageSize, (page - 1) * pageSize).all<AttemptRow>(),
      this.db.prepare(`SELECT COUNT(*) AS total FROM (${allAttemptRowsSql}) WHERE ${where}`).bind(...values).first<{ total: number }>(),
      this.db.prepare(`SELECT attempt_type, COUNT(*) AS total FROM (${allAttemptRowsSql})
        WHERE user_id=? GROUP BY attempt_type`).bind(userId).all<{ attempt_type: string; total: number }>(),
    ]);
    if (!list.success || !types.success || !count) throw errors.serviceUnavailable('Unable to load attempts.');
    return {
      attempts: list.results.map(summary), page, pageSize, total: count.total,
      summary: {
        totalTests: types.results.find((row) => row.attempt_type === 'test')?.total ?? 0,
        totalPractices: types.results.find((row) => row.attempt_type === 'practice')?.total ?? 0,
      },
    };
  }

  async get(userId: string, id: string) {
    const row = await this.db.prepare(`SELECT ${summaryColumns}, responses, response_object_key
      FROM (${allAttemptRowsSql})
      WHERE user_id=? AND id=?`).bind(userId, id).first<AttemptRow>();
    if (!row) throw errors.notFound('Quiz history was not found.');
    if (row.response_expires_at &&
        (!Number.isFinite(Date.parse(row.response_expires_at)) || Date.parse(row.response_expires_at) <= Date.now())) {
      return { ...summary(row), responses: [] as AttemptResponse[], reviewAvailable: false };
    }
    if (row.response_object_key && !row.response_expires_at) {
      throw errors.serviceUnavailable('Attempt review expiry is not configured.');
    }
    const responses = row.response_object_key
      ? await loadAttemptResponses(this.bucket, row.response_object_key)
      : parseStoredResponses(row.responses);
    return { ...summary(row), responses, reviewAvailable: responses.length > 0 };
  }
}

function parseStoredResponses(value: string): AttemptResponse[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed as AttemptResponse[];
  } catch {
    throw errors.serviceUnavailable('Stored attempt review data is invalid.');
  }
  throw errors.serviceUnavailable('Stored attempt review data is invalid.');
}
