import {
  MOCK_TEST_CADENCES,
  MOCK_TEST_EXAMS,
  type MockTestCadence,
  type MockTestExam,
} from '../mock-tests/model.ts';

export type InboxNotificationType = 'announcement' | 'mock_test' | 'social_challenge';

export interface NotificationInboxItem {
  id: string;
  title: string;
  body: string;
  type: InboxNotificationType;
  data: Record<string, string>;
  createdAt: string;
  expiresAt: string;
  seenAt: string | null;
}

export interface NotificationCursor {
  createdAt: string;
  id: string;
}

export interface NotificationInboxPage {
  notifications: NotificationInboxItem[];
  unreadCount: number;
  nextCursor: NotificationCursor | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isId(value: unknown): value is string {
  return typeof value === 'string' &&
    (/^[a-f0-9]{32}$/i.test(value) ||
      /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value));
}

function parseData(value: unknown, type: InboxNotificationType): Record<string, string> {
  if (!isRecord(value) || Object.keys(value).length > 20 ||
      Object.entries(value).some(([key, item]) =>
        key.length > 100 || typeof item !== 'string' || item.length > 500)) {
    throw new Error('Notification data is invalid.');
  }
  if (value.type !== type) throw new Error('Notification type does not match its data.');
  if (type === 'mock_test') {
    if (!MOCK_TEST_EXAMS.includes(value.exam as MockTestExam) ||
        !MOCK_TEST_CADENCES.includes(value.cadence as MockTestCadence) ||
        typeof value.date !== 'string' || !/^\d{2}-\d{2}-\d{4}$/.test(value.date)) {
      throw new Error('Mock test notification details are invalid.');
    }
    const [day, month, year] = value.date.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new Error('Mock test notification date is invalid.');
    }
  }
  if (type === 'social_challenge' &&
      (typeof value.challengeId !== 'string' || value.challengeId.length < 1 || value.challengeId.length > 100)) {
    throw new Error('Social challenge notification details are invalid.');
  }
  return value as Record<string, string>;
}

function parseCursor(value: unknown): NotificationCursor | null {
  if (value === null) return null;
  if (!isRecord(value) || !isTimestamp(value.createdAt) || !isId(value.id)) {
    throw new Error('Notification page cursor is invalid.');
  }
  return { createdAt: value.createdAt, id: value.id };
}

export function parseNotificationInbox(value: unknown): NotificationInboxPage {
  if (!isRecord(value) || !Array.isArray(value.notifications) ||
      value.notifications.length > 50 || !Number.isSafeInteger(value.unreadCount) ||
      Number(value.unreadCount) < 0 || !('nextCursor' in value)) {
    throw new Error('Notification inbox response is invalid.');
  }
  const notifications = value.notifications.map((entry): NotificationInboxItem => {
    if (!isRecord(entry) || !isId(entry.id) ||
        typeof entry.title !== 'string' || !entry.title.trim() || entry.title.length > 100 ||
        typeof entry.body !== 'string' || !entry.body.trim() || entry.body.length > 300 ||
        (entry.type !== 'announcement' && entry.type !== 'mock_test' && entry.type !== 'social_challenge') ||
        !isTimestamp(entry.createdAt) || !isTimestamp(entry.expiresAt) ||
        Date.parse(entry.expiresAt) <= Date.parse(entry.createdAt) ||
        (entry.seenAt !== null && !isTimestamp(entry.seenAt))) {
      throw new Error('Notification inbox entry is invalid.');
    }
    return {
      id: entry.id,
      title: entry.title,
      body: entry.body,
      type: entry.type,
      data: parseData(entry.data, entry.type),
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
      seenAt: entry.seenAt,
    };
  });
  return {
    notifications,
    unreadCount: Number(value.unreadCount),
    nextCursor: parseCursor(value.nextCursor),
  };
}

export function parseNotificationUnreadCount(value: unknown): { unreadCount: number } {
  if (!isRecord(value) || !Number.isSafeInteger(value.unreadCount) || Number(value.unreadCount) < 0) {
    throw new Error('Notification unread count is invalid.');
  }
  return { unreadCount: Number(value.unreadCount) };
}

export function parseNotificationClearResult(value: unknown): { deletedCount: number } {
  if (!isRecord(value) || !Number.isSafeInteger(value.deletedCount) || Number(value.deletedCount) < 0) {
    throw new Error('Notification clear response is invalid.');
  }
  return { deletedCount: Number(value.deletedCount) };
}
