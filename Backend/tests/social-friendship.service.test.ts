import assert from 'node:assert/strict';
import test from 'node:test';

import { removeFriendship } from '../src/services/social-friendship.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

class FakeD1 implements D1Database {
  readonly friendships = new Set<string>();
  lastDelete: string[] | null = null;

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
        return { success: true, results: [], meta: { changes: 0 } };
      },
      async run(): Promise<SqlResult> {
        assert.match(sql, /DELETE FROM friendships/);
        const [userA, userB] = values.map(String);
        database.lastDelete = [userA, userB];
        const deleted = database.friendships.delete(`${userA}:${userB}`);
        return { success: true, results: [], meta: { changes: deleted ? 1 : 0 } };
      },
    };
  }

  async batch<T>(): Promise<SqlResult<T>[]> {
    return [];
  }
}

test('removing a friendship deletes the normalized pair for either participant', async () => {
  const db = new FakeD1();
  db.friendships.add('user-a:user-z');

  await removeFriendship(db, 'user-z', 'user-a');

  assert.deepEqual(db.lastDelete, ['user-a', 'user-z']);
  assert.equal(db.friendships.size, 0);
});

test('removing a non-friend reports not found', async () => {
  const db = new FakeD1();

  await assert.rejects(removeFriendship(db, 'user-a', 'user-z'), {
    message: 'Classmate not found.',
    status: 404,
  });
});

test('a user cannot remove themselves as a friend', async () => {
  const db = new FakeD1();

  await assert.rejects(removeFriendship(db, 'user-a', 'user-a'), {
    message: 'You cannot remove yourself as a classmate.',
    status: 400,
  });
  assert.equal(db.lastDelete, null);
});
