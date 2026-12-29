import assert from 'node:assert/strict';
import test from 'node:test';

import { getProfile, updateProfile } from '../src/services/profile.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

type StoredRow = Record<string, string | null>;

class FakeD1 implements D1Database {
  readonly profiles = new Map<string, StoredRow>();

  prepare(sql: string): PreparedStatement {
    const database = this;
    let values: (string | number | null)[] = [];
    return {
      bind(...params) {
        values = params;
        return this;
      },
      async first<T>(): Promise<T | null> {
        return (database.profiles.get(String(values[0])) as T | undefined) ?? null;
      },
      async all<T>(): Promise<SqlResult<T>> {
        return { success: true, results: [], meta: { changes: 0 } };
      },
      async run(): Promise<SqlResult> {
        const userId = String(values[0]);
        if (sql.includes('DELETE FROM user_profiles')) {
          database.profiles.delete(userId);
          return { success: true, results: [], meta: { changes: 1 } };
        }
        const columns = sql.match(/INSERT INTO user_profiles \(([^)]+)\)/)?.[1]
          .split(',') ?? [];
        const row = database.profiles.get(userId) ?? {};
        columns.forEach((column, index) => {
          row[column] = values[index] === null ? null : String(values[index]);
        });
        database.profiles.set(userId, row);
        return { success: true, results: [], meta: { changes: 1 } };
      },
    };
  }
}

test('social profiles are isolated by authenticated user', async () => {
  const db = new FakeD1();
  await updateProfile(db, 'user-one', {
    socialPlatform: 'Telegram',
    socialHandle: 'a_user',
  });
  await updateProfile(db, 'user-one', {
    socialPlatform: 'Instagram',
    socialHandle: 'updated_user',
  });
  await updateProfile(db, 'user-two', {
    socialPlatform: 'Snapchat',
    socialHandle: 'other_user',
  });

  assert.deepEqual(await getProfile(db, 'user-one'), {
    socialPlatform: 'Instagram',
    socialHandle: 'updated_user',
    updatedAt: db.profiles.get('user-one')?.updated_at,
  });
  assert.equal((await getProfile(db, 'user-two')).socialHandle, 'other_user');
});

test('clearing a social profile removes the stored user record', async () => {
  const db = new FakeD1();
  await updateProfile(db, 'user-one', {
    socialPlatform: 'Instagram',
    socialHandle: 'a_user',
  });
  const profile = await updateProfile(db, 'user-one', {
    socialPlatform: null,
    socialHandle: null,
  });

  assert.equal(profile.socialPlatform, null);
  assert.equal(profile.socialHandle, null);
  assert.equal(profile.updatedAt, null);
  assert.equal(db.profiles.has('user-one'), false);
});
