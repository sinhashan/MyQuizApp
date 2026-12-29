import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanupCompletedSocialChallenges } from '../src/services/social-challenge-cleanup.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

interface ChallengeRow {
  id: string;
  status: string;
  updated_at: string;
}

class FakeD1 implements D1Database {
  readonly challenges: ChallengeRow[];

  constructor(challenges: ChallengeRow[]) {
    this.challenges = challenges;
  }

  prepare(_sql: string): PreparedStatement {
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
        return { success: true, results: [], meta: { changes: 0 } };
      },
      async run(): Promise<SqlResult> {
        const cutoff = String(values[0]);
        const limit = Number(values[1]);
        const expired = database.challenges
          .filter((challenge) => challenge.status === 'completed' && challenge.updated_at <= cutoff)
          .sort((left, right) => left.updated_at.localeCompare(right.updated_at))
          .slice(0, limit);
        for (const challenge of expired) {
          database.challenges.splice(database.challenges.indexOf(challenge), 1);
        }
        return { success: true, results: [], meta: { changes: expired.length } };
      },
    };
  }

  async batch<T = Record<string, unknown>>(_statements: PreparedStatement[]): Promise<SqlResult<T>[]> {
    throw new Error('Batch is not used in this test.');
  }
}

test('cleanup removes only completed challenges at least seven days old', async () => {
  const db = new FakeD1([
    { id: 'old-completed', status: 'completed', updated_at: '2026-12-04T11:59:59.999Z' },
    { id: 'recent-completed', status: 'completed', updated_at: '2026-12-05T12:00:00.001Z' },
    { id: 'old-expired', status: 'expired', updated_at: '2026-12-01T00:00:00.000Z' },
    { id: 'old-pending', status: 'pending', updated_at: '2026-12-01T00:00:00.000Z' },
  ]);

  const cleaned = await cleanupCompletedSocialChallenges(db, '2026-12-12T12:00:00.000Z');

  assert.equal(cleaned, 1);
  assert.deepEqual(db.challenges.map(({ id }) => id), [
    'recent-completed',
    'old-expired',
    'old-pending',
  ]);
});

test('cleanup rejects an invalid timestamp instead of deleting records', async () => {
  const db = new FakeD1([{ id: 'completed', status: 'completed', updated_at: '2026-12-01T00:00:00.000Z' }]);

  await assert.rejects(
    cleanupCompletedSocialChallenges(db, 'not-a-date'),
    RangeError,
  );
  assert.equal(db.challenges.length, 1);
});
