import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cleanupExpiredNotifications,
  clearNotificationInbox,
  getNotificationExpiry,
  getNotificationUnreadCount,
  listNotificationInbox,
  markAllNotificationsSeen,
  storeBroadcastInboxNotification,
  storeUserInboxNotification,
} from '../src/services/notification-inbox.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

interface StoredNotification {
  id: string;
  user_id: string;
  event_id: string;
  title: string;
  body: string;
  type: string;
  data_json: string;
  created_at: string;
  expires_at: string;
  seen_at: string | null;
}

class InboxDatabase implements D1Database {
  readonly users = new Set<string>();
  readonly pushDevices = new Set<string>();
  readonly notifications: StoredNotification[] = [];

  prepare(sql: string): PreparedStatement {
    const database = this;
    let values: (string | number | null)[] = [];
    const statement: PreparedStatement = {
      bind(...params) {
        values = params;
        return statement;
      },
      async run(): Promise<SqlResult> {
        if (sql.includes('INSERT OR IGNORE INTO notification_inbox_users')) {
          database.users.add(String(values[0]));
          return { success: true, results: [], meta: { changes: 1 } };
        }
        if (sql.includes('INSERT OR IGNORE INTO notification_inbox(')) {
          const [id, userId, eventId, title, body, type, dataJson, createdAt, expiresAt] = values;
          if (database.notifications.some((row) =>
            row.user_id === userId && row.event_id === eventId)) {
            return { success: true, results: [], meta: { changes: 0 } };
          }
          database.notifications.push({
            id: String(id),
            user_id: String(userId),
            event_id: String(eventId),
            title: String(title),
            body: String(body),
            type: String(type),
            data_json: String(dataJson),
            created_at: String(createdAt),
            expires_at: String(expiresAt),
            seen_at: null,
          });
          return { success: true, results: [], meta: { changes: 1 } };
        }
        if (sql.includes('DELETE FROM notification_inbox WHERE user_id=? AND expires_at<=?')) {
          const [userId, now] = values;
          const initialCount = database.notifications.length;
          for (let index = database.notifications.length - 1; index >= 0; index -= 1) {
            const row = database.notifications[index];
            if (row.user_id === userId && row.expires_at <= now) database.notifications.splice(index, 1);
          }
          return {
            success: true,
            results: [],
            meta: { changes: initialCount - database.notifications.length },
          };
        }
        if (sql.includes('UPDATE notification_inbox SET seen_at=?')) {
          const [seenAt, userId, now] = values;
          let changes = 0;
          for (const row of database.notifications) {
            if (row.user_id === userId && row.seen_at === null && row.expires_at > now) {
              row.seen_at = String(seenAt);
              changes += 1;
            }
          }
          return { success: true, results: [], meta: { changes } };
        }
        if (sql.includes('DELETE FROM notification_inbox WHERE user_id=?')) {
          const userId = values[0];
          const initialCount = database.notifications.length;
          for (let index = database.notifications.length - 1; index >= 0; index -= 1) {
            if (database.notifications[index].user_id === userId) database.notifications.splice(index, 1);
          }
          return {
            success: true,
            results: [],
            meta: { changes: initialCount - database.notifications.length },
          };
        }
        if (sql.includes('DELETE FROM notification_inbox') && sql.includes('ORDER BY expires_at ASC')) {
          const [now, limit] = values;
          const expired = database.notifications
            .filter((row) => row.expires_at <= now)
            .sort((left, right) => left.expires_at.localeCompare(right.expires_at))
            .slice(0, Number(limit));
          const ids = new Set(expired.map((row) => row.id));
          for (let index = database.notifications.length - 1; index >= 0; index -= 1) {
            if (ids.has(database.notifications[index].id)) database.notifications.splice(index, 1);
          }
          return { success: true, results: [], meta: { changes: expired.length } };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      async first<T>(): Promise<T | null> {
        if (!sql.includes('COUNT(*) AS unread_count')) throw new Error(`Unexpected SQL: ${sql}`);
        const [userId, now] = values;
        const unread_count = database.notifications.filter((row) =>
          row.user_id === userId && row.seen_at === null && row.expires_at > now).length;
        return { unread_count } as T;
      },
      async all<T>(): Promise<SqlResult<T>> {
        if (sql.includes('SELECT user_id FROM notification_inbox_users')) {
          const userIds = new Set([...database.users, ...database.pushDevices]);
          return {
            success: true,
            results: [...userIds].map((user_id) => ({ user_id }) as T),
            meta: { changes: 0 },
          };
        }
        if (!sql.includes('FROM notification_inbox') || !sql.includes('ORDER BY created_at DESC')) {
          throw new Error(`Unexpected SQL: ${sql}`);
        }
        const hasCursor = sql.includes('created_at<?');
        const userId = String(values[0]);
        const now = String(values[1]);
        const cursorAt = hasCursor ? String(values[2]) : null;
        const cursorId = hasCursor ? String(values[4]) : null;
        const limit = Number(values[hasCursor ? 5 : 2]);
        const rows = database.notifications
          .filter((row) => row.user_id === userId && row.expires_at > now &&
            (!cursorAt || row.created_at < cursorAt ||
              (row.created_at === cursorAt && row.id < cursorId!)))
          .sort((left, right) =>
            right.created_at.localeCompare(left.created_at) || right.id.localeCompare(left.id))
          .slice(0, limit)
          .map((row) => ({
            id: row.id,
            title: row.title,
            body: row.body,
            type: row.type,
            data_json: row.data_json,
            created_at: row.created_at,
            expires_at: row.expires_at,
            seen_at: row.seen_at,
          }) as T);
        return { success: true, results: rows, meta: { changes: 0 } };
      },
    };
    return statement;
  }

  async batch<T = Record<string, unknown>>(statements: PreparedStatement[]): Promise<SqlResult<T>[]> {
    const results: SqlResult<T>[] = [];
    for (const statement of statements) results.push(await statement.run() as SqlResult<T>);
    return results;
  }
}

const baseTime = '2026-12-26T12:00:00.000Z';

function payload(title: string, type: 'announcement' | 'mock_test' | 'social_challenge' = 'announcement') {
  return { title, body: `${title} body`, data: { type } };
}

test('inbox expiry follows notification type and rejects invalid timestamps', () => {
  assert.equal(getNotificationExpiry('announcement', baseTime), '2026-12-27T12:00:00.000Z');
  assert.equal(getNotificationExpiry('mock_test', baseTime), '2026-12-28T12:00:00.000Z');
  assert.equal(getNotificationExpiry('social_challenge', baseTime), '2027-01-02T12:00:00.000Z');
  assert.throws(() => getNotificationExpiry('announcement', 'invalid'), RangeError);
});

test('broadcast inbox fan-out includes registered inbox users and push-only users without duplicates', async () => {
  const db = new InboxDatabase();
  await storeUserInboxNotification(db, 'inbox-user', 'prior-event', payload('Prior'), baseTime);
  db.pushDevices.add('device-only-user');

  await storeBroadcastInboxNotification(db, 'broadcast-event', payload('Broadcast'), baseTime);

  assert.deepEqual(
    db.notifications.filter((row) => row.event_id === 'broadcast-event').map((row) => row.user_id).sort(),
    ['device-only-user', 'inbox-user'],
  );
  await storeBroadcastInboxNotification(db, 'broadcast-event', payload('Broadcast'), baseTime);
  assert.equal(db.notifications.filter((row) => row.event_id === 'broadcast-event').length, 2);
});

test('listing paginates, marking seen clears unread count, and clear-all is user-scoped', async () => {
  const db = new InboxDatabase();
  await storeUserInboxNotification(db, 'user-a', 'first', payload('First'), baseTime);
  await storeUserInboxNotification(db, 'user-a', 'second', payload('Second'), '2026-12-26T13:00:00.000Z');
  await storeUserInboxNotification(db, 'user-b', 'other', payload('Other'), baseTime);

  const firstPage = await listNotificationInbox(db, 'user-a', { limit: 1 }, '2026-12-26T14:00:00.000Z');
  assert.equal(firstPage.unreadCount, 2);
  assert.equal(firstPage.notifications[0].title, 'Second');
  assert.ok(firstPage.nextCursor);

  const secondPage = await listNotificationInbox(db, 'user-a', {
    limit: 1,
    before: firstPage.nextCursor!,
  }, '2026-12-26T14:00:00.000Z');
  assert.equal(secondPage.notifications[0].title, 'First');
  assert.equal(secondPage.nextCursor, null);

  assert.equal(await markAllNotificationsSeen(db, 'user-a', '2026-12-26T14:00:00.000Z'), 0);
  const seenPage = await listNotificationInbox(db, 'user-a', { limit: 10 }, '2026-12-26T14:00:00.000Z');
  assert.ok(seenPage.notifications.every((notification) => notification.seenAt !== null));

  assert.equal(await clearNotificationInbox(db, 'user-a'), 2);
  const otherPage = await listNotificationInbox(db, 'user-b', { limit: 10 }, '2026-12-26T14:00:00.000Z');
  assert.equal(otherPage.notifications.length, 1);
});

test('expired notifications are omitted, removed on read, and cleaned in bounded batches', async () => {
  const db = new InboxDatabase();
  await storeUserInboxNotification(db, 'user-a', 'expired', payload('Expired'), baseTime);
  await storeUserInboxNotification(db, 'user-a', 'active', payload('Active'), '2026-12-27T11:00:00.000Z');
  await storeUserInboxNotification(db, 'user-b', 'old-mock', payload('Old mock', 'mock_test'), baseTime);

  const page = await listNotificationInbox(db, 'user-a', { limit: 10 }, '2026-12-27T12:00:00.000Z');
  assert.deepEqual(page.notifications.map((notification) => notification.title), ['Active']);
  assert.equal(db.notifications.some((row) => row.event_id === 'expired'), false);
  assert.equal(await cleanupExpiredNotifications(db, '2026-12-28T12:00:00.000Z'), 2);
  assert.equal(db.notifications.length, 0);
});

test('unread badge excludes expired notices without running inbox deletion on every poll', async () => {
  const db = new InboxDatabase();
  await storeUserInboxNotification(db, 'user-a', 'expired', payload('Expired'), baseTime);

  assert.equal(await getNotificationUnreadCount(db, 'user-a', '2026-12-27T12:00:00.000Z'), 0);
  assert.equal(db.notifications.length, 1);
});
