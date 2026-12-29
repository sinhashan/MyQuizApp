import assert from 'node:assert/strict';
import test from 'node:test';

import { sendNotificationOnce } from '../src/services/fcm.service.ts';
import { withBindings, type Bindings } from '../src/config/env.ts';

class EventDatabase {
  readonly statuses = new Map<string, string>();

  prepare(sql: string) {
    let values: (string | number | null)[] = [];
    const statement = {
      bind(...params: (string | number | null)[]) {
        values = params;
        return statement;
      },
      async run() {
        const [eventId] = values;
        if (sql.includes('INSERT OR IGNORE')) {
          if (thisDb.statuses.has(String(eventId))) return { success: true, results: [], meta: { changes: 0 } };
          thisDb.statuses.set(String(eventId), 'sending');
          return { success: true, results: [], meta: { changes: 1 } };
        }
        if (sql.includes('UPDATE push_notification_events')) {
          if (sql.includes("SET status='sending'")) {
            const [_, updateEventId] = values;
            if (thisDb.statuses.get(String(updateEventId)) !== 'failed') {
              return { success: true, results: [], meta: { changes: 0 } };
            }
            thisDb.statuses.set(String(updateEventId), 'sending');
            return { success: true, results: [], meta: { changes: 1 } };
          }
          const [status, _time, updateEventId, expectedStatus] = values;
          if (thisDb.statuses.get(String(updateEventId)) !== expectedStatus) {
            return { success: true, results: [], meta: { changes: 0 } };
          }
          thisDb.statuses.set(String(updateEventId), String(status));
          return { success: true, results: [], meta: { changes: 1 } };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      async first<T>() {
        const eventId = String(values[0]);
        const status = thisDb.statuses.get(eventId);
        return status ? ({ status } as T) : null;
      },
      async all<T>() {
        return { success: true, results: [] as T[], meta: { changes: 0 } };
      },
    };
    const thisDb = this;
    return statement;
  }

  async batch() {
    return [];
  }
}

function bindings(db: EventDatabase): Bindings {
  const bucket = {
    get: async () => null,
    head: async () => null,
    put: async () => ({ key: '', etag: '', version: '', size: 0 }),
    delete: async () => {},
    list: async () => ({ objects: [], truncated: false }),
  };
  const limiter = { limit: async () => ({ success: true }) };
  return {
    DB: db as unknown as Bindings['DB'],
    CONTENT_BUCKET: bucket,
    IP_RATE_LIMITER: limiter,
    USER_RATE_LIMITER: limiter,
    ENVIRONMENT: 'development',
    FIREBASE_PROJECT_ID: 'myquizapp-81df3',
    CORS_ORIGINS: 'http://localhost:8081',
    SERVER_URL: 'https://myquizapp-api-development.example.workers.dev',
    R2_BUCKET_NAME: 'quiz-app-all-data',
    ASSET_SIGNING_SECRET: 'test-secret-with-more-than-thirty-two-characters',
  };
}

test('notification event IDs prevent successful duplicate sends', async () => {
  const db = new EventDatabase();
  let sends = 0;
  const result = await withBindings(bindings(db), async () => {
    const first = await sendNotificationOnce('test:once', async () => { sends += 1; });
    const duplicate = await sendNotificationOnce('test:once', async () => { sends += 1; });
    return [first, duplicate];
  });
  assert.deepEqual(result, [true, false]);
  assert.equal(sends, 1);
});

test('failed notification event can be retried without hiding the first error', async () => {
  const db = new EventDatabase();
  const result = await withBindings(bindings(db), async () => {
    await assert.rejects(
      sendNotificationOnce('test:retry', async () => { throw new Error('delivery failed'); }),
      /delivery failed/,
    );
    return sendNotificationOnce('test:retry', async () => {});
  });
  assert.equal(result, true);
  assert.equal(db.statuses.get('test:retry'), 'sent');
});
