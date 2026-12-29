import type { D1Database } from '../types/platform';
import { errors } from '../utils/errors.ts';

const anonymousSessionSeconds = 30 * 60;

interface AnonymousSessionRow {
  device_hash: string;
  user_id: string;
  expires_at: number;
}

async function hashDeviceId(deviceId: string): Promise<string> {
  if (!deviceId || deviceId.length > 128 || /[\0-\x20\x7f]/.test(deviceId)) {
    throw errors.badRequest('This device could not be verified for guest access.');
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`myquizapp-anonymous-device-v1:${deviceId}`),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')).join('');
}

// Unauthenticated pre-check: lets the app avoid creating a Firebase anonymous
// user for a device that already has an active guest session. A device whose
// session has expired may start a fresh 30-minute session (the remaining time
// of the old session is simply lost); only an active session blocks sign-in.
// Also returns the expiry so the app can show the remaining guest time.
export async function peekAnonymousDevice(
  db: D1Database,
  deviceId: string,
): Promise<{ available: boolean; expiresAt: number | null }> {
  const deviceHash = await hashDeviceId(deviceId);
  const row = await db.prepare(
    'SELECT expires_at FROM anonymous_device_sessions WHERE device_hash=?',
  ).bind(deviceHash).first<AnonymousSessionRow>();
  const now = Math.floor(Date.now() / 1000);
  if (!row || row.expires_at <= now) return { available: true, expiresAt: null };
  return { available: false, expiresAt: row.expires_at };
}

export async function claimAnonymousDevice(
  db: D1Database,
  userId: string,
  deviceId: string,
): Promise<{ expiresAt: number }> {
  const deviceHash = await hashDeviceId(deviceId);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + anonymousSessionSeconds;

  const existing = await db.prepare(
    'SELECT device_hash,user_id,expires_at FROM anonymous_device_sessions WHERE device_hash=?',
  ).bind(deviceHash).first<AnonymousSessionRow>();

  if (existing) {
    // A device may only ever be linked to one Firebase guest identity.
    if (existing.user_id !== userId) {
      throw errors.conflict('This device already has a guest session. Please wait for it to finish, or create an account.');
    }
    if (existing.expires_at > now) {
      // The session is still running: resume it with its original expiry so
      // time spent away from the app keeps counting down.
      return { expiresAt: existing.expires_at };
    }
    // The previous session expired; start a fresh 30-minute session for the
    // same device and guest identity.
    await db.prepare(`
      UPDATE anonymous_device_sessions
      SET user_id=?, started_at=?, expires_at=?
      WHERE device_hash=?
    `).bind(userId, now, expiresAt, deviceHash).run();
    return { expiresAt };
  }

  await db.prepare(`
    INSERT INTO anonymous_device_sessions (device_hash,user_id,started_at,expires_at)
    VALUES (?,?,?,?)
    ON CONFLICT DO NOTHING
  `).bind(deviceHash, userId, now, expiresAt).run();

  const [deviceSession, userSession] = await Promise.all([
    db.prepare(
      'SELECT device_hash,user_id,expires_at FROM anonymous_device_sessions WHERE device_hash=?',
    ).bind(deviceHash).first<AnonymousSessionRow>(),
    db.prepare(
      'SELECT device_hash,user_id,expires_at FROM anonymous_device_sessions WHERE user_id=?',
    ).bind(userId).first<AnonymousSessionRow>(),
  ]);
  if (!deviceSession || !userSession ||
      deviceSession.user_id !== userId || userSession.device_hash !== deviceHash) {
    throw errors.conflict('This device already has a guest session. Please wait for it to finish, or create an account.');
  }

  return { expiresAt: deviceSession.expires_at };
}
