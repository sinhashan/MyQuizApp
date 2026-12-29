import type { D1Database } from '../types/platform';

export const socialPlatforms = ['Instagram', 'Telegram', 'WhatsApp', 'Snapchat'] as const;
export type SocialPlatform = typeof socialPlatforms[number];

export interface ProfileChanges {
  socialPlatform?: SocialPlatform | null;
  socialHandle?: string | null;
}

export interface Profile {
  socialPlatform: SocialPlatform | null;
  socialHandle: string | null;
  updatedAt: string | null;
}

interface ProfileRow {
  social_platform: SocialPlatform | null;
  social_handle: string | null;
  updated_at: string;
}

const profileColumns: Record<keyof ProfileChanges, string> = {
  socialPlatform: 'social_platform',
  socialHandle: 'social_handle',
};

function toProfile(row: ProfileRow | null): Profile {
  return {
    socialPlatform: row?.social_platform ?? null,
    socialHandle: row?.social_handle ?? null,
    updatedAt: row?.updated_at ?? null,
  };
}

export async function getProfile(db: D1Database, userId: string): Promise<Profile> {
  const row = await db.prepare(`
    SELECT social_platform,social_handle,updated_at
    FROM user_profiles WHERE user_id=?
  `).bind(userId).first<ProfileRow>();
  return toProfile(row);
}

export async function updateProfile(
  db: D1Database,
  userId: string,
  changes: ProfileChanges,
): Promise<Profile> {
  const fields = (Object.keys(profileColumns) as (keyof ProfileChanges)[])
    .filter((field) => Object.hasOwn(changes, field));
  if (fields.length === 0) throw new Error('A profile update must include at least one field.');

  if (changes.socialPlatform === null && changes.socialHandle === null) {
    await db.prepare('DELETE FROM user_profiles WHERE user_id=?').bind(userId).run();
    return getProfile(db, userId);
  }

  const columns = fields.map((field) => profileColumns[field]);
  const values = fields.map((field) => changes[field] ?? null);
  const updatedAt = new Date().toISOString();
  const insertColumns = ['user_id', ...columns, 'updated_at'];
  const insertValues = ['?', ...columns.map(() => '?'), '?'].join(',');
  const updateColumns = [...columns, 'updated_at']
    .map((column) => `${column}=excluded.${column}`)
    .join(',');

  await db.prepare(`
    INSERT INTO user_profiles (${insertColumns.join(',')})
    VALUES (${insertValues})
    ON CONFLICT(user_id) DO UPDATE SET ${updateColumns}
  `).bind(userId, ...values, updatedAt).run();

  return getProfile(db, userId);
}
