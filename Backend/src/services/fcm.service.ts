import { getBindings } from '../config/env.ts';
import type { D1Database } from '../types/platform.ts';
import { errors } from '../utils/errors.ts';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

interface FcmPayload {
  title: string;
  body: string;
  data: Record<string, string>;
}

let cachedAccessToken: { value: string; expiresAt: number } | undefined;

function base64Url(value: string | Uint8Array): string {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function parseServiceAccount(): ServiceAccount {
  const raw = getBindings().FCM_SERVICE_ACCOUNT_JSON;
  if (!raw) throw errors.serviceUnavailable('FCM credentials are not configured.');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw errors.serviceUnavailable('FCM credentials are not valid JSON.');
  }
  if (typeof value !== 'object' || value === null ||
      !('client_email' in value) || typeof value.client_email !== 'string' ||
      !('private_key' in value) || typeof value.private_key !== 'string' ||
      !('project_id' in value) || value.project_id !== getBindings().FIREBASE_PROJECT_ID) {
    throw errors.serviceUnavailable('FCM credentials do not match the configured Firebase project.');
  }
  return value as ServiceAccount;
}

async function accessToken(): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  const account = parseServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  let der: Uint8Array;
  try {
    der = Uint8Array.from(atob(pem), (character) => character.charCodeAt(0));
  } catch {
    throw errors.serviceUnavailable('FCM private key is invalid.');
  }
  let key: CryptoKey;
  try {
    const keyData = new ArrayBuffer(der.byteLength);
    new Uint8Array(keyData).set(der);
    key = await crypto.subtle.importKey(
      'pkcs8',
      keyData,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
  } catch {
    throw errors.serviceUnavailable('FCM private key could not be loaded.');
  }
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned),
  );
  const assertion = `${unsigned}.${base64Url(new Uint8Array(signature))}`;
  let response: Response;
  try {
    response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
  } catch {
    throw errors.serviceUnavailable('FCM authentication service is unavailable.');
  }
  if (!response.ok) throw errors.serviceUnavailable('FCM authentication was rejected.');
  const result: unknown = await response.json();
  if (typeof result !== 'object' || result === null ||
      !('access_token' in result) || typeof result.access_token !== 'string' ||
      !('expires_in' in result) || typeof result.expires_in !== 'number') {
    throw errors.serviceUnavailable('FCM returned an invalid access token.');
  }
  cachedAccessToken = {
    value: result.access_token,
    expiresAt: Date.now() + result.expires_in * 1000,
  };
  return result.access_token;
}

async function sendMessage(target: { token: string } | { topic: string }, payload: FcmPayload) {
  const projectId = getBindings().FIREBASE_PROJECT_ID;
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          ...target,
          notification: { title: payload.title, body: payload.body },
          data: payload.data,
          android: { priority: 'high' },
        },
      }),
    });
  } catch {
    throw errors.serviceUnavailable('FCM could not be reached.');
  }
  if (response.ok) return;
  const details = await response.text().catch(() => '');
  if (target && 'token' in target && /UNREGISTERED/.test(details)) {
    await getBindings().DB.prepare('DELETE FROM push_devices WHERE token=?')
      .bind(target.token).run();
  }
  console.error(JSON.stringify({ event: 'fcm_send_failed', status: response.status }));
  throw errors.serviceUnavailable('FCM rejected the notification.');
}

export async function sendToUser(userId: string, payload: FcmPayload): Promise<number> {
  const db = getBindings().DB;
  const rows = await db.prepare(
    'SELECT token FROM push_devices WHERE user_id=? ORDER BY updated_at DESC LIMIT 10',
  ).bind(userId).all<{ token: string }>();
  if (!rows.success) throw errors.serviceUnavailable('Notification devices could not be loaded.');
  if (rows.results.length === 0) throw errors.notFound('This user has no registered notification devices.');
  for (const row of rows.results) await sendMessage({ token: row.token }, payload);
  return rows.results.length;
}

export function sendToAllUsers(payload: FcmPayload): Promise<void> {
  return sendMessage({ topic: 'all_users' }, payload);
}

async function claimEvent(db: D1Database, eventId: string): Promise<'claimed' | 'sent'> {
  const now = new Date().toISOString();
  const inserted = await db.prepare(
    `INSERT OR IGNORE INTO push_notification_events(event_id,status,updated_at)
     VALUES (?,'sending',?)`,
  ).bind(eventId, now).run();
  if (inserted.meta.changes === 1) return 'claimed';
  const row = await db.prepare(
    'SELECT status FROM push_notification_events WHERE event_id=?',
  ).bind(eventId).first<{ status: string }>();
  if (row?.status === 'sent') return 'sent';
  if (row?.status === 'failed') {
    const retry = await db.prepare(
      `UPDATE push_notification_events SET status='sending',updated_at=?
       WHERE event_id=? AND status='failed'`,
    ).bind(now, eventId).run();
    if (retry.meta.changes === 1) return 'claimed';
  }
  throw errors.conflict('This notification is already being sent.');
}

async function finishEvent(db: D1Database, eventId: string, status: 'sent' | 'failed') {
  const result = await db.prepare(
    'UPDATE push_notification_events SET status=?,updated_at=? WHERE event_id=? AND status=?',
  ).bind(status, new Date().toISOString(), eventId, 'sending').run();
  if (!result.success || result.meta.changes !== 1) {
    throw errors.serviceUnavailable('Notification delivery status could not be saved.');
  }
}

export async function sendNotificationOnce(
  eventId: string,
  send: () => Promise<unknown>,
): Promise<boolean> {
  const db = getBindings().DB;
  if (await claimEvent(db, eventId) === 'sent') return false;
  try {
    await send();
    await finishEvent(db, eventId, 'sent');
    return true;
  } catch (error) {
    await finishEvent(db, eventId, 'failed');
    throw error;
  }
}
