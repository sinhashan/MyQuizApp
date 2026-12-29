import assert from 'node:assert/strict';
import test from 'node:test';

import { claimAnonymousDevice, peekAnonymousDevice } from '../src/services/anonymous-session.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

interface SessionRow {
  device_hash: string;
  user_id: string;
  started_at: number;
  expires_at: number;
}

class FakeD1 implements D1Database {
  readonly sessionsByDevice = new Map<string, SessionRow>();
  readonly sessionsByUser = new Map<string, SessionRow>();

  prepare(sql: string): PreparedStatement {
    const thisDatabase = this;
    let values: (string | number | null)[] = [];
    return {
      bind(...params) {
        values = params;
        return this;
      },
      async first<T>(): Promise<T | null> {
        const key = String(values[0] ?? '');
        const row = sql.includes('WHERE device_hash=?')
          ? thisDatabase.sessionsByDevice.get(key)
          : thisDatabase.sessionsByUser.get(key);
        return (row as T | undefined) ?? null;
      },
      async all<T>(): Promise<SqlResult<T>> {
        return { success: true, results: [], meta: { changes: 0 } };
      },
      async run(): Promise<SqlResult> {
        if (sql.includes('INSERT INTO anonymous_device_sessions')) {
          const [deviceHash, userId, startedAt, expiresAt] = values;
          const device = String(deviceHash);
          const user = String(userId);
          if (!thisDatabase.sessionsByDevice.has(device) &&
              !thisDatabase.sessionsByUser.has(user)) {
            const row = {
              device_hash: device,
              user_id: user,
              started_at: Number(startedAt),
              expires_at: Number(expiresAt),
            };
            thisDatabase.sessionsByDevice.set(device, row);
            thisDatabase.sessionsByUser.set(user, row);
          }
        }
        return { success: true, results: [], meta: { changes: 1 } };
      },
    };
  }
}

test('a guest device is claimed and the trial lasts thirty minutes', async () => {
  const db = new FakeD1();
  const startedAt = Math.floor(Date.now() / 1000);
  const first = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  const retry = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');

  assert.ok(first.expiresAt >= startedAt + 1799 && first.expiresAt <= startedAt + 1801);
  assert.equal(retry.expiresAt, first.expiresAt);
  assert.equal(db.sessionsByDevice.size, 1);
  assert.equal([...db.sessionsByDevice.keys()][0].includes('device-123'), false);
});

test('an expired guest session can be resumed with a fresh thirty minutes', async () => {
  const db = new FakeD1();
  await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  [...db.sessionsByDevice.values()][0].expires_at = Math.floor(Date.now() / 1000) - 1;

  const resumed = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  const now = Math.floor(Date.now() / 1000);
  assert.ok(resumed.expiresAt >= now + 1799 && resumed.expiresAt <= now + 1801);
  assert.equal(db.sessionsByDevice.size, 1);
});

test('an active guest session keeps its original expiry when resumed', async () => {
  const db = new FakeD1();
  const first = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  const resumed = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  assert.equal(resumed.expiresAt, first.expiresAt);
});

test('clearing app data cannot claim a second guest session from the same device', async () => {
  const db = new FakeD1();
  await claimAnonymousDevice(db, 'guest-one', 'android:device-123');

  await assert.rejects(
    claimAnonymousDevice(db, 'new-guest', 'android:device-123'),
    { status: 409 },
  );
});

test('one Firebase guest identity cannot claim another device', async () => {
  const db = new FakeD1();
  await claimAnonymousDevice(db, 'guest-one', 'android:device-123');

  await assert.rejects(
    claimAnonymousDevice(db, 'guest-one', 'android:device-456'),
    { status: 409 },
  );
});

test('an expired device claim cannot be renewed', async () => {
  const db = new FakeD1();
  await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  const row = [...db.sessionsByDevice.values()][0];
  row.expires_at = Math.floor(Date.now() / 1000) - 1;

  // A different Firebase guest identity can never take over the claimed device.
  await assert.rejects(
    claimAnonymousDevice(db, 'guest-two', 'android:device-123'),
    { status: 409 },
  );
  // The same guest identity may start a fresh session on the same device.
  const resumed = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  assert.ok(resumed.expiresAt > row.expires_at);
});

test('the availability pre-check reports fresh devices as available', async () => {
  const db = new FakeD1();
  assert.deepEqual(await peekAnonymousDevice(db, 'android:device-123'), {
    available: true,
    expiresAt: null,
  });
});

test('the availability pre-check reports claimed devices as unavailable with their expiry', async () => {
  const db = new FakeD1();
  const claimed = await claimAnonymousDevice(db, 'guest-one', 'android:device-123');

  assert.deepEqual(await peekAnonymousDevice(db, 'android:device-123'), {
    available: false,
    expiresAt: claimed.expiresAt,
  });
  assert.deepEqual(await peekAnonymousDevice(db, 'android:device-456'), {
    available: true,
    expiresAt: null,
  });
});

test('the availability pre-check reports expired claims as available again', async () => {
  const db = new FakeD1();
  await claimAnonymousDevice(db, 'guest-one', 'android:device-123');
  [...db.sessionsByDevice.values()][0].expires_at = Math.floor(Date.now() / 1000) - 1;

  assert.deepEqual(await peekAnonymousDevice(db, 'android:device-123'), {
    available: true,
    expiresAt: null,
  });
});
