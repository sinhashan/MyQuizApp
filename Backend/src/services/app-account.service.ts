import type { D1Database } from '../types/platform';
import { errors } from '../utils/errors.ts';

interface AppAccountRow {
  user_id: string;
  email: string;
  phone: string;
  name: string;
}

// Registers the backend-side account record for a Firebase email/password
// user. Firebase Authentication owns the credential and email uniqueness;
// this table additionally enforces that neither the email nor the phone is
// reused by another account, with UNIQUE constraints as the final guard.
export async function registerAppAccount(
  db: D1Database,
  account: {
    userId: string;
    email: string;
    phone: string;
    name: string;
  },
): Promise<{ created: boolean }> {
  const email = account.email.trim().toLowerCase();
  const phone = account.phone.trim();
  const name = account.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw errors.badRequest('A valid email address is required.');
  }

  if (!/^\+91\d{10}$/.test(phone)) {
    throw errors.badRequest('A valid 10-digit Indian phone number is required.');
  }
  if (!name || name.length > 100) {
    throw errors.badRequest('Your name must be between 1 and 100 characters.');
  }

  const existing = await db.prepare(
    'SELECT user_id,email,phone,name FROM app_accounts WHERE user_id=?',
  ).bind(account.userId).first<AppAccountRow>();
  if (existing) {
    // Keep the record in sync if the user re-registers after a partial signup.
    if (existing.email !== email || existing.phone !== phone || existing.name !== name) {
      await db.prepare(`
        UPDATE app_accounts SET email=?, phone=?, name=? WHERE user_id=?
      `).bind(email, phone, name, account.userId).run();
    }
    return { created: false };
  }

  try {
    await db.prepare(`
      INSERT INTO app_accounts (user_id,email,phone,name,created_at)
      VALUES (?,?,?,?,?)
    `).bind(account.userId, email, phone, name, new Date().toISOString()).run();
  } catch (error) {
    // The UNIQUE constraints are the source of truth for duplicates; surface
    // them as friendly conflicts instead of raw database errors.
    const message = error instanceof Error ? error.message : String(error);
    if (/UNIQUE constraint failed: app_accounts\.email/i.test(message)) {
      throw errors.conflict('This email is already registered with another account.');
    }
    if (/UNIQUE constraint failed: app_accounts\.phone/i.test(message)) {
      throw errors.conflict('This phone number is already registered with another account.');
    }
    throw error;
  }
  return { created: true };
}

export async function getAppAccountStatus(
  db: D1Database,
  userId: string,
): Promise<{ registered: boolean }> {
  const row = await db.prepare(
    'SELECT user_id FROM app_accounts WHERE user_id=?',
  ).bind(userId).first<{ user_id: string }>();
  return { registered: Boolean(row) };
}