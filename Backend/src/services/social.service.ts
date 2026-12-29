import type { D1Database, PreparedStatement } from '../types/platform';
import { errors } from '../utils/errors';
import {
  challengeSourceSchema,
  resolveSocialQuestion,
  socialQuestionReference,
  type ChallengeSource,
} from './social-content.service';
import {
  chooseSocialChallengeWinner,
  getSocialChallengeDeadline,
  isPastSocialChallengeDeadline,
} from '../utils/social-challenge';

export type Interest = 'Physics' | 'Maths' | 'Biology';
export interface SocialProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  interests: Interest[];
  socialPlatform: SocialPlatform | null;
  socialHandle: string | null;
  shareSocialProfile: boolean;
  updatedAt: string;
}

export type SocialPlatform = 'Instagram' | 'Telegram' | 'WhatsApp' | 'Snapchat';

interface ProfileRow {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  interests: string;
  social_platform: SocialPlatform | null;
  social_handle: string | null;
  share_social_profile: number;
  updated_at: string;
}
interface UserSummary {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}
interface RequestRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  sender_username: string;
  sender_display_name: string;
  recipient_username: string;
  recipient_display_name: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  updated_at: string;
}
interface ChallengeRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  source_json: string;
  source_ref?: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'completed' | 'expired';
  sender_answer: string | null;
  recipient_answer: string | null;
  sender_correct: number | null;
  recipient_correct: number | null;
  winner_id: string | null;
  accepted_at: string | null;
  deadline_at: string | null;
  sender_submitted_at: string | null;
  recipient_submitted_at: string | null;
  sender_username: string;
  sender_display_name: string;
  sender_avatar_url?: string | null;
  recipient_username: string;
  recipient_display_name: string;
  recipient_avatar_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfilePatch {
  username?: string;
  displayName?: string;
  avatarUrl?: string | null;
  interests?: Interest[];
  socialPlatform?: SocialPlatform | null;
  socialHandle?: string | null;
  shareSocialProfile?: boolean;
}

export interface PeriodKeys {
  day: string;
  week: string;
  month: string;
}

function parseInterests(raw: string): Interest[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(
      (value): value is Interest => value === 'Physics' || value === 'Maths' || value === 'Biology',
    ) : [];
  } catch {
    return [];
  }
}

function profileFromRow(row: ProfileRow | null): SocialProfile | null {
  return row ? {
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    interests: parseInterests(row.interests),
    socialPlatform: row.social_platform,
    socialHandle: row.social_handle,
    shareSocialProfile: row.share_social_profile === 1,
    updatedAt: row.updated_at,
  } : null;
}

function safeUser(
  userId: string,
  username: string,
  displayName: string,
  avatarUrl: string | null = null,
): UserSummary {
  return { userId, username, displayName, avatarUrl };
}

function publicChallenge(row: ChallengeRow, viewerId: string) {
  const isSender = viewerId === row.sender_id;
  const isResolved = row.status === 'completed' || row.status === 'expired';
  const opponent = isSender
    ? safeUser(row.recipient_id, row.recipient_username, row.recipient_display_name, row.recipient_avatar_url ?? null)
    : safeUser(row.sender_id, row.sender_username, row.sender_display_name, row.sender_avatar_url ?? null);
  const viewerSubmittedAt = isSender ? row.sender_submitted_at : row.recipient_submitted_at;
  const viewerCorrect = isSender
    ? row.sender_correct === null ? null : row.sender_correct === 1
    : row.recipient_correct === null ? null : row.recipient_correct === 1;
  let source: ChallengeSource;
  try {
    source = JSON.parse(row.source_json) as ChallengeSource;
  } catch {
    throw errors.serviceUnavailable('Stored challenge source is invalid.');
  }

  return {
    id: row.id,
    status: row.status,
    source,
    role: isSender ? 'sender' : 'recipient',
    opponent,
    sender: safeUser(row.sender_id, row.sender_username, row.sender_display_name, row.sender_avatar_url ?? null),
    recipient: safeUser(row.recipient_id, row.recipient_username, row.recipient_display_name, row.recipient_avatar_url ?? null),
    acceptedAt: row.accepted_at,
    deadlineAt: row.deadline_at,
    viewerSubmitted: viewerSubmittedAt !== null,
    viewerSubmittedAt,
    viewerCorrect,
    winnerUserId: isResolved ? row.winner_id : null,
    submissions: {
      sender: row.sender_answer !== null,
      recipient: row.recipient_answer !== null,
      senderAt: row.sender_submitted_at,
      recipientAt: row.recipient_submitted_at,
      senderAnswer: row.status === 'completed' ? row.sender_answer : null,
      recipientAnswer: row.status === 'completed' ? row.recipient_answer : null,
    },
    result: isResolved ? {
      senderCorrect: row.sender_correct === null ? null : row.sender_correct === 1,
      recipientCorrect: row.recipient_correct === null ? null : row.recipient_correct === 1,
      winner: row.winner_id === row.sender_id
        ? safeUser(row.sender_id, row.sender_username, row.sender_display_name)
        : row.winner_id === row.recipient_id
          ? safeUser(row.recipient_id, row.recipient_username, row.recipient_display_name)
          : null,
    } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.status === 'completed' ? row.updated_at : null,
  };
}

function storedChallengeSourceReference(
  row: Pick<ChallengeRow, 'source_json' | 'source_ref'>,
): string {
  if (row.source_ref) return row.source_ref;
  let source: unknown;
  try {
    source = JSON.parse(row.source_json);
  } catch {
    throw errors.serviceUnavailable('Stored challenge source is invalid.');
  }
  const parsed = challengeSourceSchema.safeParse(source);
  if (!parsed.success) throw errors.serviceUnavailable('Stored challenge source is invalid.');
  return socialQuestionReference(parsed.data);
}

function deduplicateActiveChallenges(rows: ChallengeRow[]): ChallengeRow[] {
  const unique = new Map<string, ChallengeRow>();
  for (const row of rows) {
    const key = `${row.sender_id}\u0000${row.recipient_id}\u0000${storedChallengeSourceReference(row)}`;
    const current = unique.get(key);
    if (!current || (current.status === 'pending' && row.status === 'accepted')) {
      unique.set(key, row);
    }
  }
  return [...unique.values()];
}

function toPeriodKeys(now = new Date()): PeriodKeys {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const day = `${values.year}-${values.month}-${values.day}`;
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth));
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  const week = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  return { day, week, month: `${values.year}-${values.month}` };
}

export async function getSocialProfile(db: D1Database, userId: string): Promise<SocialProfile | null> {
  const row = await db.prepare(`
    SELECT user_id,username,display_name,avatar_url,interests,social_platform,social_handle,share_social_profile,updated_at
    FROM social_profiles WHERE user_id=?
  `).bind(userId).first<ProfileRow>();
  return profileFromRow(row);
}

export async function patchSocialProfile(
  db: D1Database,
  userId: string,
  patch: ProfilePatch,
): Promise<SocialProfile> {
  const current = await getSocialProfile(db, userId);
  let legacySocial: { social_platform: SocialPlatform | null; social_handle: string | null } | null = null;
  if (!current && patch.socialPlatform === undefined && patch.socialHandle === undefined) {
    legacySocial = await db.prepare(`
      SELECT social_platform,social_handle FROM user_profiles WHERE user_id=?
    `).bind(userId).first<{ social_platform: SocialPlatform | null; social_handle: string | null }>();
  }
  const username = patch.username ?? current?.username;
  const displayName = patch.displayName ?? current?.displayName;
  const avatarUrl = patch.avatarUrl !== undefined ? patch.avatarUrl : current?.avatarUrl ?? null;
  const interests = patch.interests ?? current?.interests ?? [];
  const socialPlatform = patch.socialPlatform !== undefined
    ? patch.socialPlatform
    : current?.socialPlatform ?? legacySocial?.social_platform ?? null;
  const socialHandle = patch.socialHandle !== undefined
    ? patch.socialHandle
    : current?.socialHandle ?? legacySocial?.social_handle ?? null;
  const requestedShare = patch.shareSocialProfile ?? current?.shareSocialProfile ?? false;
  const shareSocialProfile = socialPlatform && socialHandle ? requestedShare : false;
  if (!username || !displayName) {
    throw errors.badRequest('username and displayName are required when creating a profile.');
  }
  if ((socialPlatform === null) !== (socialHandle === null)) {
    throw errors.badRequest('Social platform and handle must be provided or cleared together.');
  }
  if (patch.shareSocialProfile === true && (!socialPlatform || !socialHandle)) {
    throw errors.badRequest('Add a social platform and handle before sharing them with friends.');
  }
  const now = new Date().toISOString();
  try {
    await db.prepare(`
      INSERT INTO social_profiles
        (user_id,username,display_name,avatar_url,interests,social_platform,social_handle,share_social_profile,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET
        username=excluded.username,
        display_name=excluded.display_name,
        avatar_url=excluded.avatar_url,
        interests=excluded.interests,
        social_platform=excluded.social_platform,
        social_handle=excluded.social_handle,
        share_social_profile=excluded.share_social_profile,
        updated_at=excluded.updated_at
    `).bind(
      userId, username, displayName, avatarUrl, JSON.stringify(interests), socialPlatform, socialHandle,
      Number(shareSocialProfile), now, now,
    ).run();
  } catch (error) {
    if (error instanceof Error && /unique constraint failed:\s*social_profiles\.username/i.test(error.message)) {
      throw errors.conflict('That username is already in use.');
    }
    throw error;
  }
  const profile = await getSocialProfile(db, userId);
  if (!profile) throw errors.internal('Unable to save social profile.');
  return profile;
}

export async function searchSocialProfiles(
  db: D1Database,
  userId: string,
  username?: string,
  interests: Interest[] = [],
) {
  if (!username && interests.length === 0) {
    throw errors.badRequest('Provide an exact username or at least one interest.');
  }
  const clauses: string[] = [];
  const values: (string | number | null)[] = [];
  if (username) {
    clauses.push("p.username LIKE ? ESCAPE '\\' COLLATE NOCASE");
    values.push(`${username.replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (interests.length) {
    clauses.push(`EXISTS (
      SELECT 1 FROM json_each(p.interests)
      WHERE json_each.value IN (${interests.map(() => '?').join(',')})
    )`);
    values.push(...interests);
  }
  const result = await db.prepare(`
    WITH me AS (SELECT ? AS user_id)
    SELECT p.user_id,p.username,p.display_name,p.avatar_url,p.interests,
      CASE
        WHEN EXISTS (
          SELECT 1 FROM friendships f
          WHERE (f.user_a=me.user_id AND f.user_b=p.user_id)
             OR (f.user_b=me.user_id AND f.user_a=p.user_id)
        ) THEN 'friend'
        WHEN EXISTS (
          SELECT 1 FROM friend_requests r
          WHERE r.status='pending' AND r.sender_id=p.user_id AND r.recipient_id=me.user_id
        ) THEN 'incoming'
        WHEN EXISTS (
          SELECT 1 FROM friend_requests r
          WHERE r.status='pending' AND r.sender_id=me.user_id AND r.recipient_id=p.user_id
        ) THEN 'outgoing'
        ELSE 'none'
      END AS relationship,
      (SELECT r.id FROM friend_requests r
        WHERE r.status='pending'
          AND ((r.sender_id=p.user_id AND r.recipient_id=me.user_id)
            OR (r.sender_id=me.user_id AND r.recipient_id=p.user_id))
        LIMIT 1) AS request_id
    FROM social_profiles p CROSS JOIN me
    WHERE p.user_id <> me.user_id AND (${clauses.join(' OR ')})
    ORDER BY CASE WHEN p.username = ? COLLATE NOCASE THEN 0 ELSE 1 END, p.username COLLATE NOCASE
    LIMIT 10
  `).bind(userId, ...values, username ?? '').all<{
    user_id: string; username: string; display_name: string; avatar_url: string | null; interests: string;
    relationship: 'friend' | 'incoming' | 'outgoing' | 'none'; request_id: string | null;
  }>();
  return result.results.map((row) => ({
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    interests: parseInterests(row.interests),
    relationship: row.relationship,
    requestId: row.request_id,
  }));
}

export async function listFriends(db: D1Database, userId: string) {
  const result = await db.prepare(`
    SELECT p.user_id,p.username,p.display_name,p.avatar_url,p.interests,p.social_platform,p.social_handle,
      p.share_social_profile,f.created_at
    FROM friendships f
    JOIN social_profiles p ON p.user_id =
      CASE WHEN f.user_a=? THEN f.user_b ELSE f.user_a END
    WHERE f.user_a=? OR f.user_b=?
    ORDER BY p.username COLLATE NOCASE
  `).bind(userId, userId, userId).all<{
    user_id: string; username: string; display_name: string; avatar_url: string | null; interests: string;
    social_platform: SocialPlatform | null; social_handle: string | null;
    share_social_profile: number; created_at: string;
  }>();
  return result.results.map((row) => ({
    ...safeUser(row.user_id, row.username, row.display_name, row.avatar_url),
    interests: parseInterests(row.interests),
    socialProfile: row.share_social_profile === 1
      ? { platform: row.social_platform, handle: row.social_handle }
      : null,
    friendsSince: row.created_at,
  }));
}

export async function getFriendRequestQuota(db: D1Database, userId: string): Promise<number> {
  const day = toPeriodKeys().day;
  const row = await db.prepare(`
    SELECT COUNT(*) AS used FROM friend_requests WHERE sender_id=? AND day_key=?
  `).bind(userId, day).first<{ used: number }>();
  return Math.max(0, 5 - (row?.used ?? 0));
}

export async function createFriendRequest(
  db: D1Database,
  senderId: string,
  recipientUsername: string,
) {
  if (!await getSocialProfile(db, senderId)) {
    throw errors.conflict('Create your social profile before sending friend requests.');
  }
  const recipient = await db.prepare(
    'SELECT user_id FROM social_profiles WHERE username=? COLLATE NOCASE',
  ).bind(recipientUsername).first<{ user_id: string }>();
  if (!recipient) throw errors.notFound('Social profile not found.');
  if (recipient.user_id === senderId) throw errors.badRequest('You cannot send a friend request to yourself.');
  const a = senderId < recipient.user_id ? senderId : recipient.user_id;
  const b = senderId < recipient.user_id ? recipient.user_id : senderId;
  const friendship = await db.prepare(
    'SELECT 1 AS found FROM friendships WHERE user_a=? AND user_b=?',
  ).bind(a, b).first();
  if (friendship) throw errors.conflict('You are already friends.');
  const pending = await db.prepare(`
    SELECT 1 AS found FROM friend_requests
    WHERE status='pending' AND ((sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?))
  `).bind(senderId, recipient.user_id, recipient.user_id, senderId).first();
  if (pending) throw errors.conflict('A friend request is already pending.');

  const periods = toPeriodKeys();
  const now = new Date().toISOString();
  const requestId = crypto.randomUUID();
  const result = await db.prepare(`
    INSERT INTO friend_requests (id,sender_id,recipient_id,status,day_key,created_at,updated_at)
    SELECT ?,?,?, 'pending', ?,?,?
    WHERE (SELECT COUNT(*) FROM friend_requests WHERE sender_id=? AND day_key=?) < 5
  `).bind(
    requestId, senderId, recipient.user_id, periods.day, now, now, senderId, periods.day,
  ).run();
  if (result.meta.changes !== 1) throw errors.tooManyRequests('Daily friend-request limit reached (5 per day).');
  const requests = await getFriendRequest(db, senderId, requestId);
  if (!requests[0]) throw errors.internal('Unable to load friend request.');
  return requests[0];
}

async function getFriendRequest(db: D1Database, viewerId: string, requestId?: string) {
  const result = await db.prepare(`
    SELECT r.id,r.sender_id,r.recipient_id,r.status,r.created_at,r.updated_at,
      s.username AS sender_username,s.display_name AS sender_display_name,
      t.username AS recipient_username,t.display_name AS recipient_display_name
    FROM friend_requests r
    JOIN social_profiles s ON s.user_id=r.sender_id
    JOIN social_profiles t ON t.user_id=r.recipient_id
    WHERE (r.sender_id=? OR r.recipient_id=?) ${requestId ? 'AND r.id=?' : ''}
    ORDER BY r.created_at DESC LIMIT 50
  `).bind(...(requestId ? [viewerId, viewerId, requestId] : [viewerId, viewerId]))
    .all<RequestRow>();
  return result.results.map((row) => {
    const incoming = row.recipient_id === viewerId;
    return {
      id: row.id,
      status: row.status,
      direction: incoming ? 'incoming' as const : 'outgoing' as const,
      user: incoming
        ? safeUser(row.sender_id, row.sender_username, row.sender_display_name)
        : safeUser(row.recipient_id, row.recipient_username, row.recipient_display_name),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export async function listFriendRequests(db: D1Database, userId: string) {
  return getFriendRequest(db, userId);
}

export async function updateFriendRequest(
  db: D1Database,
  userId: string,
  requestId: string,
  action: 'accept' | 'decline' | 'cancel',
) {
  const row = await db.prepare(
    'SELECT sender_id,recipient_id,status FROM friend_requests WHERE id=?',
  ).bind(requestId).first<{ sender_id: string; recipient_id: string; status: string }>();
  if (!row) throw errors.notFound('Friend request not found.');
  if (row.status !== 'pending') throw errors.conflict('This friend request is no longer pending.');
  const isRecipient = row.recipient_id === userId;
  const isSender = row.sender_id === userId;
  if ((action === 'accept' || action === 'decline') && !isRecipient ||
      action === 'cancel' && !isSender) {
    throw errors.forbidden('You cannot perform that action on this friend request.');
  }
  const nextStatus = action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'cancelled';
  const now = new Date().toISOString();
  const statements = [db.prepare(`
    UPDATE friend_requests SET status=?,updated_at=? WHERE id=? AND status='pending'
  `).bind(nextStatus, now, requestId)];
  if (action === 'accept') {
    const a = row.sender_id < row.recipient_id ? row.sender_id : row.recipient_id;
    const b = row.sender_id < row.recipient_id ? row.recipient_id : row.sender_id;
    statements.push(db.prepare(`
      INSERT OR IGNORE INTO friendships (user_a,user_b,created_at)
      SELECT ?,?,? WHERE EXISTS (
        SELECT 1 FROM friend_requests WHERE id=? AND status='accepted'
      )
    `).bind(a, b, now, requestId));
  }
  const results = await db.batch(statements);
  if (results[0]?.meta.changes !== 1) throw errors.conflict('This friend request is no longer pending.');
  return getFriendRequest(db, userId, requestId).then((requests) => requests[0]);
}

const challengeSelect = `
  SELECT c.*,
    s.username AS sender_username,s.display_name AS sender_display_name,s.avatar_url AS sender_avatar_url,
    r.username AS recipient_username,r.display_name AS recipient_display_name,r.avatar_url AS recipient_avatar_url
  FROM social_challenges c
  JOIN social_profiles s ON s.user_id=c.sender_id
  JOIN social_profiles r ON r.user_id=c.recipient_id
`;

export async function createChallenge(
  db: D1Database,
  senderId: string,
  recipientUsername: string,
  source: ChallengeSource,
) {
  if (!await getSocialProfile(db, senderId)) {
    throw errors.conflict('Create your social profile before sending challenges.');
  }
  const recipient = await db.prepare(
    'SELECT user_id FROM social_profiles WHERE username=? COLLATE NOCASE',
  ).bind(recipientUsername).first<{ user_id: string }>();
  if (!recipient) throw errors.notFound('Social profile not found.');
  if (recipient.user_id === senderId) throw errors.badRequest('You cannot challenge yourself.');
  const a = senderId < recipient.user_id ? senderId : recipient.user_id;
  const b = senderId < recipient.user_id ? recipient.user_id : senderId;
  const friendship = await db.prepare(
    'SELECT 1 AS found FROM friendships WHERE user_a=? AND user_b=?',
  ).bind(a, b).first();
  if (!friendship) throw errors.forbidden('Challenges can only be sent to a friend.');
  const sourceRef = socialQuestionReference(source);
  const active = await db.prepare(`
    SELECT id,source_json,source_ref,status
    FROM social_challenges
    WHERE sender_id=? AND recipient_id=? AND status IN ('pending','accepted')
      AND (source_ref=? OR source_ref IS NULL)
    ORDER BY CASE WHEN status='accepted' THEN 0 ELSE 1 END, created_at DESC
    LIMIT 100
  `).bind(senderId, recipient.user_id, sourceRef).all<Pick<ChallengeRow, 'id' | 'source_json' | 'source_ref' | 'status'>>();
  const existing = active.results.find((row) => storedChallengeSourceReference(row) === sourceRef);
  if (existing) return getChallenge(db, existing.id, senderId, true);
  await resolveSocialQuestion(source);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const inserted = await db.prepare(`
    INSERT INTO social_challenges
      (id,sender_id,recipient_id,source_json,source_ref,status,created_at,updated_at)
    VALUES (?,?,?,?,?,'pending',?,?)
    ON CONFLICT DO NOTHING
  `).bind(id, senderId, recipient.user_id, JSON.stringify(source), sourceRef, now, now).run();
  if (inserted.meta.changes !== 1) {
    const activeDuplicate = await db.prepare(`
      SELECT id
      FROM social_challenges
      WHERE sender_id=? AND recipient_id=? AND source_ref=?
        AND status IN ('pending','accepted')
      ORDER BY created_at DESC LIMIT 1
    `).bind(senderId, recipient.user_id, sourceRef).first<{ id: string }>();
    if (!activeDuplicate) throw errors.conflict('An identical challenge is already active. Refresh Social and try again.');
    return getChallenge(db, activeDuplicate.id, senderId, true);
  }
  return getChallenge(db, id, senderId, true);
}

export async function listChallenges(db: D1Database, userId: string) {
  let rows = await db.prepare(`
    ${challengeSelect}
    WHERE (c.sender_id=? OR c.recipient_id=?) AND c.status IN ('pending','accepted')
    ORDER BY c.created_at DESC LIMIT 50
  `).bind(userId, userId).all<ChallengeRow>();
  await Promise.all(rows.results.map((row) => expireChallengeIfPastDeadline(db, row)));
  rows = await db.prepare(`
    ${challengeSelect}
    WHERE (c.sender_id=? OR c.recipient_id=?) AND c.status IN ('pending','accepted')
    ORDER BY c.created_at DESC LIMIT 50
  `).bind(userId, userId).all<ChallengeRow>();
  return deduplicateActiveChallenges(rows.results).map((row) => publicChallenge(row, userId));
}

export async function listCompletedChallengeHistory(db: D1Database, userId: string) {
  const rows = await db.prepare(`
    ${challengeSelect}
    WHERE (c.sender_id=? OR c.recipient_id=?) AND c.status='completed'
    ORDER BY c.updated_at DESC LIMIT 50
  `).bind(userId, userId).all<ChallengeRow>();
  return rows.results.map((row) => publicChallenge(row, userId));
}

export async function getChallenge(
  db: D1Database,
  challengeId: string,
  userId: string,
  includeQuestion = true,
) {
  let row = await db.prepare(`
    ${challengeSelect}
    WHERE c.id=? AND (c.sender_id=? OR c.recipient_id=?)
  `).bind(challengeId, userId, userId).first<ChallengeRow>();
  if (!row) throw errors.notFound('Challenge not found.');
  await expireChallengeIfPastDeadline(db, row);
  row = await db.prepare(`
    ${challengeSelect}
    WHERE c.id=? AND (c.sender_id=? OR c.recipient_id=?)
  `).bind(challengeId, userId, userId).first<ChallengeRow>();
  if (!row) throw errors.notFound('Challenge not found.');
  const challenge = publicChallenge(row, userId);
  if (!includeQuestion) return challenge;
  const source = JSON.parse(row.source_json) as ChallengeSource;
  const question = await resolveSocialQuestion(source);
  return {
    ...challenge,
    question: question.question,
    gradable: question.gradable,
    ...(row.status === 'completed' ? { review: question.review } : {}),
  };
}

export async function updateChallenge(
  db: D1Database,
  userId: string,
  challengeId: string,
  action: 'accept' | 'decline' | 'cancel',
) {
  const row = await db.prepare(
    'SELECT sender_id,recipient_id,status FROM social_challenges WHERE id=?',
  ).bind(challengeId).first<{ sender_id: string; recipient_id: string; status: string }>();
  if (!row) throw errors.notFound('Challenge not found.');
  if (row.status !== 'pending') throw errors.conflict('This challenge is no longer pending.');
  const isSender = row.sender_id === userId;
  const isRecipient = row.recipient_id === userId;
  if ((action === 'accept' || action === 'decline') && !isRecipient ||
      action === 'cancel' && !isSender) {
    throw errors.forbidden('You cannot perform that action on this challenge.');
  }
  const status = action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'cancelled';
  const acceptedAt = action === 'accept' ? new Date().toISOString() : null;
  const deadlineAt = acceptedAt
    ? getSocialChallengeDeadline(acceptedAt)
    : null;
  const result = await db.prepare(`
    UPDATE social_challenges
    SET status=?,updated_at=?,accepted_at=?,deadline_at=?
    WHERE id=? AND status='pending'
  `).bind(status, new Date().toISOString(), acceptedAt, deadlineAt, challengeId).run();
  if (result.meta.changes !== 1) throw errors.conflict('This challenge is no longer pending.');
  return getChallenge(db, challengeId, userId, true);
}

function scoreInsert(
  db: D1Database,
  userId: string,
  points: number,
  type: 'practice_correct' | 'challenge_complete' | 'challenge_win',
  reference: string,
  periods: PeriodKeys,
  now: string,
): PreparedStatement {
  return db.prepare(`
    INSERT OR IGNORE INTO social_score_events
      (id,user_id,points,event_type,day_key,week_key,month_key,reference_id,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).bind(crypto.randomUUID(), userId, points, type, periods.day, periods.week, periods.month, reference, now);
}

async function expireChallengeIfPastDeadline(db: D1Database, row: ChallengeRow): Promise<boolean> {
  if (row.status !== 'accepted' || !isPastSocialChallengeDeadline(row.deadline_at)) {
    return false;
  }
  const winnerId = chooseSocialChallengeWinner({
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    senderCorrect: row.sender_correct,
    recipientCorrect: row.recipient_correct,
    senderSubmittedAt: row.sender_submitted_at,
    recipientSubmittedAt: row.recipient_submitted_at,
  });
  const now = new Date().toISOString();
  const statements = [db.prepare(`
    UPDATE social_challenges SET status='expired',winner_id=?,updated_at=?
    WHERE id=? AND status='accepted'
      AND (deadline_at IS NULL OR julianday(deadline_at) IS NULL OR deadline_at<?)
  `).bind(winnerId, now, row.id, now)];
  if (winnerId) {
    statements.push(scoreInsert(
      db, winnerId, 100, 'challenge_win', row.id, toPeriodKeys(), now,
    ));
  }
  const results = await db.batch(statements);
  return results[0]?.meta.changes === 1;
}

export async function submitChallengeAnswer(
  db: D1Database,
  userId: string,
  challengeId: string,
  answer: string,
) {
  const row = await db.prepare(`
    SELECT sender_id,recipient_id,source_json,status,sender_answer,recipient_answer,
      sender_correct,recipient_correct,sender_submitted_at,recipient_submitted_at,deadline_at,id
    FROM social_challenges WHERE id=?
  `).bind(challengeId).first<{
    sender_id: string; recipient_id: string; source_json: string; status: string;
    sender_answer: string | null; recipient_answer: string | null;
    sender_correct: number | null; recipient_correct: number | null;
    sender_submitted_at: string | null; recipient_submitted_at: string | null;
    deadline_at: string | null; id: string;
  }>();
  if (!row) throw errors.notFound('Challenge not found.');
  if (row.status !== 'accepted') throw errors.conflict('Only an accepted challenge can be answered.');
  const isSender = row.sender_id === userId;
  if (!isSender && row.recipient_id !== userId) throw errors.notFound('Challenge not found.');
  if ((isSender ? row.sender_answer : row.recipient_answer) !== null) {
    throw errors.conflict('You have already submitted an answer.');
  }
  const now = new Date().toISOString();
  if (isPastSocialChallengeDeadline(row.deadline_at)) {
    await expireChallengeIfPastDeadline(db, {
      ...row,
      status: 'accepted',
      accepted_at: null,
      sender_username: '',
      sender_display_name: '',
      recipient_username: '',
      recipient_display_name: '',
      created_at: now,
      updated_at: now,
      winner_id: null,
    });
    throw errors.conflict('The 15-minute challenge deadline has passed.');
  }
  const source = JSON.parse(row.source_json) as ChallengeSource;
  const resolved = await resolveSocialQuestion(source);
  const correct = resolved.isCorrect(answer);
  const answerColumn = isSender ? 'sender_answer' : 'recipient_answer';
  const correctColumn = isSender ? 'sender_correct' : 'recipient_correct';
  const submittedAtColumn = isSender ? 'sender_submitted_at' : 'recipient_submitted_at';
  const submittedAt = new Date().toISOString();
  if (isPastSocialChallengeDeadline(row.deadline_at)) {
    await expireChallengeIfPastDeadline(db, {
      ...row,
      status: 'accepted',
      accepted_at: null,
      sender_username: '',
      sender_display_name: '',
      recipient_username: '',
      recipient_display_name: '',
      created_at: submittedAt,
      updated_at: submittedAt,
      winner_id: null,
    });
    throw errors.conflict('The 15-minute challenge deadline has passed.');
  }
  const update = await db.prepare(`
    UPDATE social_challenges
    SET ${answerColumn}=?,${correctColumn}=?,${submittedAtColumn}=?,updated_at=?
    WHERE id=? AND status='accepted' AND ${answerColumn} IS NULL AND deadline_at>=?
  `).bind(
    answer, correct === null ? null : Number(correct), submittedAt, submittedAt, challengeId, submittedAt,
  ).run();
  if (update.meta.changes !== 1) {
    const latestStatus = await db.prepare(
      'SELECT status,deadline_at FROM social_challenges WHERE id=?',
    ).bind(challengeId).first<{ status: string; deadline_at: string | null }>();
    if (latestStatus?.status === 'accepted' && isPastSocialChallengeDeadline(latestStatus.deadline_at)) {
      await expireChallengeIfPastDeadline(db, { ...row, status: 'accepted', deadline_at: latestStatus.deadline_at,
        accepted_at: null, winner_id: null, sender_username: '', sender_display_name: '',
        recipient_username: '', recipient_display_name: '', created_at: now, updated_at: now });
      throw errors.conflict('The 15-minute challenge deadline has passed.');
    }
    throw errors.conflict('You have already submitted an answer or this challenge has ended.');
  }

  const latest = await db.prepare(`
    SELECT sender_id,recipient_id,sender_answer,recipient_answer,sender_correct,recipient_correct,
      sender_submitted_at,recipient_submitted_at,status
    FROM social_challenges WHERE id=?
  `).bind(challengeId).first<{
    sender_id: string; recipient_id: string; sender_answer: string | null; recipient_answer: string | null;
    sender_correct: number | null; recipient_correct: number | null;
    sender_submitted_at: string | null; recipient_submitted_at: string | null; status: string;
  }>();
  if (latest?.status === 'accepted' && latest.sender_answer !== null && latest.recipient_answer !== null) {
    const winnerId = chooseSocialChallengeWinner({
      senderId: latest.sender_id,
      recipientId: latest.recipient_id,
      senderCorrect: latest.sender_correct,
      recipientCorrect: latest.recipient_correct,
      senderSubmittedAt: latest.sender_submitted_at,
      recipientSubmittedAt: latest.recipient_submitted_at,
    });
    const periods = toPeriodKeys();
    const now = new Date().toISOString();
    const statements = [db.prepare(`
      UPDATE social_challenges SET status='completed',winner_id=?,updated_at=?
      WHERE id=? AND status='accepted' AND sender_answer IS NOT NULL AND recipient_answer IS NOT NULL
    `).bind(winnerId, now, challengeId)];
    for (const participantId of [latest.sender_id, latest.recipient_id]) {
      statements.push(scoreInsert(
        db, participantId, 10, 'challenge_complete', `${challengeId}:${participantId}`, periods, now,
      ));
    }
    if (winnerId) {
      statements.push(scoreInsert(db, winnerId, 100, 'challenge_win', challengeId, periods, now));
    }
    const results = await db.batch(statements);
    if (results[0]?.meta.changes !== 1) {
      // Another submission request completed and scored this challenge first.
    }
  }
  return getChallenge(db, challengeId, userId, true);
}

export async function scorePracticeAnswer(
  db: D1Database,
  userId: string,
  source: ChallengeSource,
  answer: string,
) {
  const resolved = await resolveSocialQuestion(source);
  const correct = resolved.isCorrect(answer);
  if (correct !== true) {
    return { correct, gradable: resolved.gradable, pointsAwarded: 0 };
  }
  const periods = toPeriodKeys();
  const sourceId = socialQuestionReference(source);
  const result = await scoreInsert(
    db,
    userId,
    10,
    'practice_correct',
    `${periods.day}:${sourceId}`,
    periods,
    new Date().toISOString(),
  ).run();
  return { correct: true, gradable: true, pointsAwarded: result.meta.changes === 1 ? 10 : 0 };
}

export async function getSocialLeaderboard(
  db: D1Database,
  period: 'daily' | 'weekly' | 'monthly' | 'challenges',
  viewerId: string,
) {
  const keys = toPeriodKeys();
  const column = period === 'daily' ? 'day_key' : period === 'weekly' ? 'week_key' : 'month_key';
  const key = period === 'daily' ? keys.day : period === 'weekly' ? keys.week : keys.month;
  const result = await db.prepare(`
    WITH totals AS (
      SELECT p.user_id,p.username,p.display_name,p.avatar_url,
        SUM(s.points) AS points,
        SUM(CASE WHEN s.event_type IN ('challenge_complete','challenge_win') THEN s.points ELSE 0 END) AS challenge_points
      FROM social_score_events s
      JOIN social_profiles p ON p.user_id=s.user_id
      WHERE ${period === 'challenges'
        ? "s.event_type IN ('challenge_complete','challenge_win')"
        : `s.${column}=?`}
      GROUP BY p.user_id,p.username,p.display_name,p.avatar_url
    ), ranked AS (
      SELECT user_id,username,display_name,avatar_url,points,challenge_points,
        ROW_NUMBER() OVER (ORDER BY points DESC,username COLLATE NOCASE) AS rank
      FROM totals
    )
    SELECT user_id,username,display_name,avatar_url,points,challenge_points,rank
    FROM ranked WHERE rank <= 20 OR user_id=?
    ORDER BY rank
  `).bind(...(period === 'challenges' ? [viewerId] : [key, viewerId])).all<{
    user_id: string; username: string; display_name: string; avatar_url: string | null;
    points: number; challenge_points: number; rank: number;
  }>();
  const viewerRow = result.results.find((row) => row.user_id === viewerId);
  return {
    leaderboard: result.results.filter((row) => row.rank <= 20).map((row) => ({
      userId: row.user_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      points: period === 'challenges' ? row.challenge_points : row.points,
      challengePoints: row.challenge_points,
      rank: row.rank,
    })),
    viewer: {
      userId: viewerId,
      rank: viewerRow?.rank ?? null,
      points: period === 'challenges' ? viewerRow?.challenge_points ?? 0 : viewerRow?.points ?? 0,
      challengePoints: viewerRow?.challenge_points ?? 0,
    },
  };
}
