import type { D1Database, PreparedStatement } from '../types/platform';
import { errors } from '../utils/errors.ts';

export type InboxNotificationType = 'announcement' | 'mock_test' | 'social_challenge';

export interface InboxNotificationPayload {
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface InboxNotification {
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
  notifications: InboxNotification[];
  unreadCount: number;
  nextCursor: NotificationCursor | null;
}

const retentionMs: Record<InboxNotificationType, number> = {
  announcement: 24 * 60 * 60 * 1000,
  mock_test: 48 * 60 * 60 * 1000,
  social_challenge: 7 * 24 * 60 * 60 * 1000,
};
const insertBatchSize = 50;
const cleanupBatchSize = 500;

function notificationType(data: Record<string, string>): InboxNotificationType {
  const type = data.type;
  if (type === 'announcement' || type === 'mock_test' || type === 'social_challenge') return type;
  throw errors.badRequest('This notification type cannot be stored in the inbox.');
}

export function getNotificationExpiry(type: InboxNotificationType, createdAt: string): string {
  const createdAtMs = Date.parse(createdAt);
  if (!Number.isFinite(createdAtMs)) throw new RangeError('Invalid notification creation time.');
  return new Date(createdAtMs + retentionMs[type]).toISOString();
}

async function registerInboxUser(db: D1Database, userId: string, now: string): Promise<void> {
  const result = await db.prepare(`
    INSERT OR IGNORE INTO notification_inbox_users(user_id,first_seen_at)
    VALUES (?,?)
  `).bind(userId, now).run();
  if (!result.success) throw errors.serviceUnavailable('Notification inbox could not be initialized.');
}

function insertNotification(
  db: D1Database,
  userId: string,
  eventId: string,
  payload: InboxNotificationPayload,
  createdAt: string,
  expiresAt: string,
): PreparedStatement {
  return db.prepare(`
    INSERT OR IGNORE INTO notification_inbox(
      id,user_id,event_id,title,body,type,data_json,created_at,expires_at,seen_at
    ) VALUES (?,?,?,?,?,?,?,?,?,NULL)
  `).bind(
    crypto.randomUUID(),
    userId,
    eventId,
    payload.title,
    payload.body,
    notificationType(payload.data),
    JSON.stringify(payload.data),
    createdAt,
    expiresAt,
  );
}

export async function storeUserInboxNotification(
  db: D1Database,
  userId: string,
  eventId: string,
  payload: InboxNotificationPayload,
  createdAt = new Date().toISOString(),
): Promise<void> {
  const type = notificationType(payload.data);
  const expiresAt = getNotificationExpiry(type, createdAt);
  await registerInboxUser(db, userId, createdAt);
  const result = await insertNotification(db, userId, eventId, payload, createdAt, expiresAt).run();
  if (!result.success) throw errors.serviceUnavailable('Notification could not be saved to the inbox.');
}

export async function storeBroadcastInboxNotification(
  db: D1Database,
  eventId: string,
  payload: InboxNotificationPayload,
  createdAt = new Date().toISOString(),
): Promise<void> {
  const type = notificationType(payload.data);
  const expiresAt = getNotificationExpiry(type, createdAt);
  const users = await db.prepare(`
    SELECT user_id FROM notification_inbox_users
    UNION
    SELECT user_id FROM push_devices
  `).all<{ user_id: string }>();
  if (!users.success) throw errors.serviceUnavailable('Notification recipients could not be loaded.');
  const statements: PreparedStatement[] = [];
  for (const { user_id: userId } of users.results) {
    statements.push(insertNotification(db, userId, eventId, payload, createdAt, expiresAt));
  }
  for (let offset = 0; offset < statements.length; offset += insertBatchSize) {
    const results = await db.batch(statements.slice(offset, offset + insertBatchSize));
    if (results.length !== Math.min(insertBatchSize, statements.length - offset) ||
        results.some((result) => !result.success)) {
      throw errors.serviceUnavailable('Broadcast notifications could not be saved to user inboxes.');
    }
  }
}

async function deleteExpiredForUser(db: D1Database, userId: string, now: string): Promise<void> {
  const result = await db.prepare(
    'DELETE FROM notification_inbox WHERE user_id=? AND expires_at<=?',
  ).bind(userId, now).run();
  if (!result.success) throw errors.serviceUnavailable('Expired notifications could not be removed.');
}

async function unreadCountForUser(db: D1Database, userId: string, now: string): Promise<number> {
  const result = await db.prepare(`
    SELECT COUNT(*) AS unread_count
    FROM notification_inbox
    WHERE user_id=? AND seen_at IS NULL AND expires_at>?
  `).bind(userId, now).first<{ unread_count: number }>();
  if (!result || !Number.isSafeInteger(result.unread_count) || result.unread_count < 0) {
    throw errors.serviceUnavailable('Notification unread count could not be loaded.');
  }
  return result.unread_count;
}

function parseData(value: string): Record<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value) as unknown;
  } catch {
    throw errors.serviceUnavailable('Stored notification data is invalid.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) ||
      Object.keys(parsed).length > 20 ||
      Object.entries(parsed).some(([key, item]) =>
        key.length > 100 || typeof item !== 'string' || item.length > 500)) {
    throw errors.serviceUnavailable('Stored notification data is invalid.');
  }
  return parsed as Record<string, string>;
}

function mapNotification(row: {
  id: string;
  title: string;
  body: string;
  type: string;
  data_json: string;
  created_at: string;
  expires_at: string;
  seen_at: string | null;
}): InboxNotification {
  if (row.type !== 'announcement' && row.type !== 'mock_test' && row.type !== 'social_challenge') {
    throw errors.serviceUnavailable('Stored notification type is invalid.');
  }
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    type: row.type,
    data: parseData(row.data_json),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    seenAt: row.seen_at,
  };
}

export async function listNotificationInbox(
  db: D1Database,
  userId: string,
  options: { limit: number; before?: NotificationCursor },
  now = new Date().toISOString(),
): Promise<NotificationInboxPage> {
  await registerInboxUser(db, userId, now);
  await deleteExpiredForUser(db, userId, now);
  const statement = options.before
    ? db.prepare(`
        SELECT id,title,body,type,data_json,created_at,expires_at,seen_at
        FROM notification_inbox
        WHERE user_id=? AND expires_at>? AND
          (created_at<? OR (created_at=? AND id<?))
        ORDER BY created_at DESC,id DESC
        LIMIT ?
      `).bind(
        userId,
        now,
        options.before.createdAt,
        options.before.createdAt,
        options.before.id,
        options.limit + 1,
      )
    : db.prepare(`
        SELECT id,title,body,type,data_json,created_at,expires_at,seen_at
        FROM notification_inbox
        WHERE user_id=? AND expires_at>?
        ORDER BY created_at DESC,id DESC
        LIMIT ?
      `).bind(userId, now, options.limit + 1);
  const [rows, unreadCount] = await Promise.all([
    statement.all<{
      id: string;
      title: string;
      body: string;
      type: string;
      data_json: string;
      created_at: string;
      expires_at: string;
      seen_at: string | null;
    }>(),
    unreadCountForUser(db, userId, now),
  ]);
  if (!rows.success) throw errors.serviceUnavailable('Notifications could not be loaded.');
  const hasMore = rows.results.length > options.limit;
  const notifications = rows.results.slice(0, options.limit).map(mapNotification);
  const last = notifications.at(-1);
  return {
    notifications,
    unreadCount,
    nextCursor: hasMore && last
      ? { createdAt: last.createdAt, id: last.id }
      : null,
  };
}

export async function getNotificationUnreadCount(
  db: D1Database,
  userId: string,
  now = new Date().toISOString(),
): Promise<number> {
  await registerInboxUser(db, userId, now);
  return unreadCountForUser(db, userId, now);
}

export async function markAllNotificationsSeen(
  db: D1Database,
  userId: string,
  now = new Date().toISOString(),
): Promise<number> {
  await registerInboxUser(db, userId, now);
  await deleteExpiredForUser(db, userId, now);
  const updated = await db.prepare(`
    UPDATE notification_inbox SET seen_at=?
    WHERE user_id=? AND seen_at IS NULL AND expires_at>?
  `).bind(now, userId, now).run();
  if (!updated.success) throw errors.serviceUnavailable('Notifications could not be marked as seen.');
  return unreadCountForUser(db, userId, now);
}

export async function clearNotificationInbox(db: D1Database, userId: string): Promise<number> {
  const deleted = await db.prepare(
    'DELETE FROM notification_inbox WHERE user_id=?',
  ).bind(userId).run();
  if (!deleted.success) throw errors.serviceUnavailable('Notifications could not be cleared.');
  return deleted.meta.changes;
}

export async function cleanupExpiredNotifications(
  db: D1Database,
  now = new Date().toISOString(),
): Promise<number> {
  if (!Number.isFinite(Date.parse(now))) throw new RangeError('Invalid notification cleanup timestamp.');
  const result = await db.prepare(`
    DELETE FROM notification_inbox
    WHERE id IN (
      SELECT id FROM notification_inbox
      WHERE expires_at<=?
      ORDER BY expires_at ASC
      LIMIT ?
    )
  `).bind(now, cleanupBatchSize).run();
  if (!result.success) throw errors.serviceUnavailable('Expired notifications could not be cleaned up.');
  return result.meta.changes;
}
