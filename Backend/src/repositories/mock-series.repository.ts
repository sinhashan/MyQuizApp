import type { D1Database } from '../types/platform';
import type { QuizResult } from '../utils/quiz';
import { errors } from '../utils/errors';
import type { SeriesCadence, SeriesExam } from '../utils/mock-series';

export interface SeriesTestRow {
  id: string; exam: SeriesExam; cadence: SeriesCadence; seq: number; title: string;
  object_key: string; object_etag: string; object_version: string; content_hash: string;
  discovered_at: string;
}
interface ResultRow {
  quiz_id: string; title: string; quiz_date: string; score: number; max_score: number;
  correct_count: number; wrong_count: number; unanswered_count: number; submitted_at: string;
  time_spent_seconds: number;
}
export interface SeriesSessionRow {
  started_at: string; deadline_at: string; duration_seconds: number; period_key: string;
}
function result(row: ResultRow): QuizResult {
  return { quizId: row.quiz_id, title: row.title, quizDate: row.quiz_date, score: row.score,
    maxScore: row.max_score, correctCount: row.correct_count, wrongCount: row.wrong_count,
    unansweredCount: row.unanswered_count, submittedAt: row.submitted_at,
    timeSpentSeconds: row.time_spent_seconds };
}
const resultSelect = `r.quiz_id, t.title, r.period_key AS quiz_date, r.score, r.max_score,
  r.correct_count, r.wrong_count, r.unanswered_count, r.submitted_at, r.time_spent_seconds`;

export class MockSeriesRepository {
  constructor(private readonly db: D1Database) {}

  get(id: string) {
    return this.db.prepare('SELECT * FROM published_series_tests WHERE id=?')
      .bind(id).first<SeriesTestRow>();
  }

  async discover(row: SeriesTestRow): Promise<SeriesTestRow> {
    const writes = await this.db.batch<SeriesTestRow>([
      this.db.prepare(`INSERT INTO published_series_tests
        (id,exam,cadence,seq,title,object_key,object_etag,object_version,content_hash,discovered_at)
        VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
        .bind(row.id, row.exam, row.cadence, row.seq, row.title, row.object_key,
          row.object_etag, row.object_version, row.content_hash, row.discovered_at),
      this.db.prepare('SELECT * FROM published_series_tests WHERE id=?').bind(row.id),
    ]);
    const stored = writes[1]?.results[0];
    if (writes.some((entry) => !entry.success) || !stored) {
      throw errors.serviceUnavailable('Unable to register series test.');
    }
    if (stored.content_hash !== row.content_hash || stored.object_etag !== row.object_etag ||
        stored.object_version !== row.object_version || stored.object_key !== row.object_key) {
      throw errors.conflict('Published series test content has changed. Restore the original object.');
    }
    return stored;
  }

  async getResult(userId: string, testId: string): Promise<QuizResult | null> {
    const row = await this.db.prepare(`SELECT ${resultSelect} FROM series_attempts r
      JOIN published_series_tests t ON t.id=r.test_id
      WHERE r.user_id=? AND r.test_id=? AND r.submitted_at IS NOT NULL`)
      .bind(userId, testId).first<ResultRow>();
    return row ? result(row) : null;
  }

  async getSession(userId: string, testId: string): Promise<SeriesSessionRow | null> {
    return this.db.prepare(`SELECT started_at,deadline_at,duration_seconds,period_key FROM series_attempts
      WHERE user_id=? AND test_id=? AND expires_at>?`)
      .bind(userId, testId, new Date().toISOString()).first<SeriesSessionRow>();
  }

  async startSession(
    userId: string, testId: string, periodKey: string, now: Date,
    durationSeconds: number, expiresAt: string,
  ): Promise<SeriesSessionRow> {
    const startedAt = now.toISOString();
    const deadlineAt = new Date(now.getTime() + durationSeconds * 1000).toISOString();
    const writes = await this.db.batch<SeriesSessionRow>([
      this.db.prepare(`INSERT INTO series_attempts
        (test_id,user_id,period_key,started_at,deadline_at,duration_seconds,expires_at)
        SELECT ?,?,?,?,?,?,? WHERE EXISTS (
          SELECT 1 FROM published_series_tests WHERE id=?
        ) ON CONFLICT(test_id,user_id) DO UPDATE SET
          period_key=excluded.period_key,started_at=excluded.started_at,deadline_at=excluded.deadline_at,
          duration_seconds=excluded.duration_seconds,score=NULL,max_score=NULL,correct_count=NULL,
          wrong_count=NULL,unanswered_count=NULL,time_spent_seconds=0,submitted_at=NULL,
          expires_at=excluded.expires_at
          WHERE series_attempts.submitted_at IS NULL AND series_attempts.expires_at<=excluded.started_at`)
        .bind(testId, userId, periodKey, startedAt, deadlineAt, durationSeconds, expiresAt, testId),
      this.db.prepare(`SELECT started_at,deadline_at,duration_seconds,period_key FROM series_attempts
        WHERE user_id=? AND test_id=? AND expires_at>?`)
        .bind(userId, testId, now.toISOString()),
    ]);
    const session = writes[1]?.results[0];
    if (writes.some((entry) => !entry.success) || !session) {
      throw errors.serviceUnavailable('Unable to start the series mock test.');
    }
    return session;
  }

  async submit(userId: string, value: QuizResult): Promise<QuizResult> {
    const expiresAt = new Date(Date.parse(value.submittedAt) + 24 * 60 * 60 * 1000).toISOString();
    const writes = await this.db.batch<ResultRow>([
      this.db.prepare(`UPDATE series_attempts SET score=?,max_score=?,correct_count=?,wrong_count=?,
        unanswered_count=?,submitted_at=?,expires_at=?,
        time_spent_seconds=MAX(0,MIN(duration_seconds,
          CAST((julianday(?) - julianday(started_at))*86400 AS INTEGER)))
        WHERE test_id=? AND user_id=? AND submitted_at IS NULL AND expires_at>?
          AND julianday(?)<=julianday(deadline_at)+(30.0/86400)`)
        .bind(value.score, value.maxScore, value.correctCount, value.wrongCount, value.unansweredCount,
          value.submittedAt, expiresAt, value.submittedAt, value.quizId, userId, value.submittedAt, value.submittedAt),
      this.db.prepare(`SELECT ${resultSelect} FROM series_attempts r
        JOIN published_series_tests t ON t.id=r.test_id
        WHERE r.user_id=? AND r.test_id=? AND r.submitted_at IS NOT NULL`)
        .bind(userId, value.quizId),
    ]);
    const row = writes[1]?.results[0];
    if (writes.some((entry) => !entry.success)) throw errors.serviceUnavailable('Unable to persist series result.');
    if (!row) throw errors.conflict('The test session expired or was already submitted.');
    return result(row);
  }

  // Latest submitted attempt per (exam, cadence) so the client can resume its sequence.
  async progress(userId: string) {
    const rows = await this.db.prepare(`SELECT t.exam,t.cadence,MAX(t.seq) AS last_seq
      FROM series_attempts r JOIN published_series_tests t ON t.id=r.test_id
      WHERE r.user_id=? AND r.submitted_at IS NOT NULL
      GROUP BY t.exam,t.cadence`).bind(userId).all<{ exam: SeriesExam; cadence: SeriesCadence; last_seq: number }>();
    if (!rows.success) throw errors.serviceUnavailable('Unable to load series progress.');
    return rows.results;
  }

  // Period keys (IST day/week/month stamps) with a submitted attempt, for pending checks.
  async submittedPeriods(userId: string, exam: SeriesExam, cadence: SeriesCadence, limit = 60) {
    const rows = await this.db.prepare(`SELECT r.period_key FROM series_attempts r
      JOIN published_series_tests t ON t.id=r.test_id
      WHERE r.user_id=? AND t.exam=? AND t.cadence=? AND r.submitted_at IS NOT NULL
      ORDER BY r.submitted_at DESC LIMIT ?`)
      .bind(userId, exam, cadence, limit).all<{ period_key: string }>();
    if (!rows.success) throw errors.serviceUnavailable('Unable to load series history.');
    return rows.results.map((row) => row.period_key);
  }

  async history(userId: string, page: number, pageSize: number) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 100_000 ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw errors.badRequest('Invalid pagination.');
    const historyResultFields = `r.quiz_id,r.period_key AS quiz_date,r.score,r.max_score,r.correct_count,
      r.wrong_count,r.unanswered_count,r.submitted_at,r.time_spent_seconds`;
    const [tests, count] = await Promise.all([
      this.db.prepare(`SELECT t.exam,t.cadence,t.seq,t.id,t.title,${historyResultFields}
        FROM published_series_tests t JOIN series_attempts r ON r.test_id=t.id
        WHERE r.user_id=? AND r.submitted_at IS NOT NULL
        ORDER BY r.submitted_at DESC LIMIT ? OFFSET ?`)
        .bind(userId, pageSize, (page - 1) * pageSize)
        .all<ResultRow & SeriesTestRow>(),
      this.db.prepare(`SELECT COUNT(*) AS total FROM series_attempts r
        JOIN published_series_tests t ON t.id=r.test_id
        WHERE r.user_id=? AND r.submitted_at IS NOT NULL`)
        .bind(userId).first<{ total: number }>(),
    ]);
    if (!tests.success || !count) throw errors.serviceUnavailable('Unable to load series history.');
    return { tests: tests.results.map((row) => ({
      id: row.id, exam: row.exam, cadence: row.cadence, seq: row.seq, title: row.title,
      quizDate: row.quiz_date, attempt: result(row),
    })), page, pageSize, total: count.total };
  }
}
