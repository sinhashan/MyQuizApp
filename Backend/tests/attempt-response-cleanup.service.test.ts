import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanupExpiredAttemptResponses } from '../src/services/attempt-response-cleanup.service.ts';
import type { D1Database, PreparedStatement, PrivateBucket, SqlResult } from '../src/types/platform.ts';

interface AttemptRow {
  id: string;
  responses: string;
  response_object_key: string | null;
  response_expires_at: string | null;
  created_at: string;
  attempt_type: 'test' | 'practice';
}

class FakeD1 implements D1Database {
  readonly attempts: AttemptRow[];

  constructor(attempts: AttemptRow[]) {
    this.attempts = attempts;
  }

  prepare(sql: string): PreparedStatement {
    const database = this;
    let values: (string | number | null)[] = [];
    return {
      bind(...params) {
        values = params;
        return this;
      },
      async first<T>(): Promise<T | null> {
        return null;
      },
      async all<T>(): Promise<SqlResult<T>> {
        const now = String(values[0]);
        const cutoff = String(values[1]);
        const limit = Number(values[2]);
        const rows = database.attempts
          .filter((row) => (row.response_expires_at !== null && row.response_expires_at <= now) ||
            row.created_at <= cutoff)
          .sort((left, right) => left.created_at.localeCompare(right.created_at))
          .slice(0, limit);
        return { success: true, results: rows as T[], meta: { changes: rows.length } };
      },
      async run(): Promise<SqlResult> {
        if (sql.includes('UPDATE PY_exam_test') || sql.includes('UPDATE practice_attempts')) {
          const row = database.attempts.find((attempt) => attempt.id === String(values[0]));
          if (row && ((row.response_expires_at !== null && row.response_expires_at <= String(values[1])) ||
              row.created_at <= String(values[2]))) {
            row.responses = '[]';
            row.response_object_key = null;
            return { success: true, results: [], meta: { changes: 1 } };
          }
        }
        if (sql.includes('DELETE FROM series_attempts')) {
          return { success: true, results: [], meta: { changes: 0 } };
        }
        return { success: true, results: [], meta: { changes: 0 } };
      },
    };
  }

  async batch<T = Record<string, unknown>>(statements: PreparedStatement[]): Promise<SqlResult<T>[]> {
    const results = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
}

class FakeBucket implements PrivateBucket {
  readonly deletedKeys: string[] = [];

  async delete(key: string): Promise<void> {
    this.deletedKeys.push(key);
  }
  async get(): Promise<null> { return null; }
  async head(): Promise<null> { return null; }
  async put(): Promise<never> { throw new Error('Not used in this test.'); }
  async list(): Promise<{ objects: []; truncated: false }> { return { objects: [], truncated: false }; }
}

test('cleanup expires answer details but retains durable attempt summaries', async () => {
  const attempts: AttemptRow[] = [
    { id: 'expired-r2', responses: '[]', response_object_key: 'attempt-responses/expired.gz', response_expires_at: '2025-01-01T11:00:00.000Z', created_at: '2024-12-31T11:00:00.000Z', attempt_type: 'test' },
    { id: 'expired-d1', responses: '[{"selectedOption":"A"}]', response_object_key: null, response_expires_at: '2025-01-01T11:00:00.000Z', created_at: '2024-12-31T11:00:00.000Z', attempt_type: 'practice' },
    { id: 'still-available', responses: '[]', response_object_key: 'attempt-responses/fresh.gz', response_expires_at: '2025-01-02T00:00:00.000Z', created_at: '2025-01-01T11:00:00.000Z', attempt_type: 'test' },
  ];
  const db = new FakeD1(attempts);
  const bucket = new FakeBucket();

  const cleaned = await cleanupExpiredAttemptResponses(db, bucket, '2025-01-01T12:00:00.000Z');

  assert.equal(cleaned, 2);
  assert.deepEqual(bucket.deletedKeys, ['attempt-responses/expired.gz']);
  assert.deepEqual(attempts.map((row) => row.id), ['expired-r2', 'expired-d1', 'still-available']);
  assert.deepEqual(attempts.slice(0, 2).map((row) => ({
    responses: row.responses,
    responseObjectKey: row.response_object_key,
  })), [
    { responses: '[]', responseObjectKey: null },
    { responses: '[]', responseObjectKey: null },
  ]);
});
