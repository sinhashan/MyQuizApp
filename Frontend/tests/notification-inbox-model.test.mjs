import assert from 'node:assert/strict';
import test from 'node:test';

import {
  parseNotificationClearResult,
  parseNotificationInbox,
  parseNotificationUnreadCount,
} from '../src/features/notifications/model.ts';

const validNotification = {
  id: 'd9428888-122b-4a33-8319-8c73effa9c21',
  title: 'Daily mock test',
  body: 'A new JEE Mains mock is ready.',
  type: 'mock_test',
  data: {
    type: 'mock_test',
    exam: 'JEE_MAINS',
    cadence: 'DAILY',
    date: '26-12-2026',
  },
  createdAt: '2026-12-26T12:00:00.000Z',
  expiresAt: '2026-12-28T12:00:00.000Z',
  seenAt: null,
};

test('parses inbox entries and preserves validated mock test deep-link fields', () => {
  const page = parseNotificationInbox({
    notifications: [validNotification],
    unreadCount: 1,
    nextCursor: { createdAt: validNotification.createdAt, id: validNotification.id },
  });
  assert.equal(page.notifications[0].data.exam, 'JEE_MAINS');
  assert.deepEqual(page.nextCursor, {
    createdAt: validNotification.createdAt,
    id: validNotification.id,
  });
});

test('rejects invalid mock test dates and mismatched notification data types', () => {
  assert.throws(() => parseNotificationInbox({
    notifications: [{
      ...validNotification,
      data: { ...validNotification.data, date: '31-02-2026' },
    }],
    unreadCount: 0,
    nextCursor: null,
  }));
  assert.throws(() => parseNotificationInbox({
    notifications: [{ ...validNotification, data: { ...validNotification.data, type: 'announcement' } }],
    unreadCount: 0,
    nextCursor: null,
  }));
});

test('validates unread count and clear-all response shapes', () => {
  assert.deepEqual(parseNotificationUnreadCount({ unreadCount: 4 }), { unreadCount: 4 });
  assert.deepEqual(parseNotificationClearResult({ deletedCount: 7 }), { deletedCount: 7 });
  assert.throws(() => parseNotificationUnreadCount({ unreadCount: -1 }));
  assert.throws(() => parseNotificationClearResult({ deletedCount: '7' }));
});
