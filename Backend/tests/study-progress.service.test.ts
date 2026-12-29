import assert from 'node:assert/strict';
import test from 'node:test';

import { getStudyProgress, saveStudyProgress } from '../src/services/study-progress.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

class FakeD1 implements D1Database {
  readonly calls: { sql: string; values: (string | number | null)[] }[] = [];

  prepare(sql: string): PreparedStatement {
    const call = { sql, values: [] as (string | number | null)[] };
    this.calls.push(call);
    return {
      bind(...values) {
        call.values = values;
        return this;
      },
      async first<T>(): Promise<T | null> {
        return null;
      },
      async all<T>(): Promise<SqlResult<T>> {
        return { success: true, results: [] as T[], meta: { changes: 0 } };
      },
      async run(): Promise<SqlResult> {
        return { success: true, results: [], meta: { changes: 1 } };
      },
    };
  }

  async batch<T = Record<string, unknown>>(): Promise<SqlResult<T>[]> {
    return [];
  }
}

const input = {
  examId: 'jee-mains',
  bookId: 'physics-vol-1',
  bookTitle: 'Physics',
  subject: 'PHYSICS' as const,
  chapterId: 'kinematics',
  chapterTitle: 'Kinematics',
  completedQuestions: 3,
  totalQuestions: 8,
};

test('persists only aggregate chapter progress and derives its status', async () => {
  const db = new FakeD1();
  const saved = await saveStudyProgress(db, 'user-1', input);
  assert.equal(saved?.status, 'in_progress');
  assert.match(db.calls[0].sql, /INSERT INTO study_chapter_progress/);
  assert.doesNotMatch(db.calls[0].sql, /selected_option|solution|question_states/i);
  assert.equal(db.calls[0].values[7], 'in_progress');
  assert.equal(db.calls[0].values[8], 3);
  assert.equal(db.calls[0].values[9], 8);

  await saveStudyProgress(db, 'user-1', { ...input, completedQuestions: 8 });
  assert.equal(db.calls[1].values[7], 'completed');
});

test('removes the cloud summary when chapter progress is cleared', async () => {
  const db = new FakeD1();
  const result = await saveStudyProgress(db, 'user-1', { ...input, completedQuestions: 0 });
  assert.equal(result, null);
  assert.match(db.calls[0].sql, /DELETE FROM study_chapter_progress/);
});

test('loads compact progress records for a user', async () => {
  const db = new FakeD1();
  await getStudyProgress(db, 'user-1');
  assert.match(db.calls[0].sql, /SELECT exam_id,book_id,book_title/);
  assert.deepEqual(db.calls[0].values, ['user-1']);
});
