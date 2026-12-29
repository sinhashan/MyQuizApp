import type { Response } from 'express';
import { z } from 'zod';

import { getBindings } from '../config/env';
import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  createChallenge,
  createFriendRequest,
  getChallenge,
  getFriendRequestQuota,
  getSocialLeaderboard,
  getSocialProfile,
  listChallenges,
  listCompletedChallengeHistory,
  listFriendRequests,
  listFriends,
  patchSocialProfile,
  scorePracticeAnswer,
  searchSocialProfiles,
  submitChallengeAnswer,
  updateChallenge,
  updateFriendRequest,
} from '../services/social.service';
import { removeFriendship } from '../services/social-friendship.service';
import { challengeSourceSchema } from '../services/social-content.service';
import { errors } from '../utils/errors';
import { sendNotificationOnce, sendToUser } from '../services/fcm.service';
import { storeUserInboxNotification } from '../services/notification-inbox.service';

const interestSchema = z.enum(['Physics', 'Maths', 'Biology']);
const profilePatchSchema = z.object({
  username: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9](?:[a-zA-Z0-9_]{1,22}[a-zA-Z0-9])$/).optional(),
  displayName: z.string().trim().min(1).max(60)
    .refine((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Display name cannot be an email address.')
    .optional(),
  interests: z.array(interestSchema).max(3).refine(
    (values) => new Set(values).size === values.length,
    'Interests must be unique.',
  ).optional(),
  socialPlatform: z.enum(['Instagram', 'Telegram', 'WhatsApp', 'Snapchat']).nullable().optional(),
  socialHandle: z.string().trim().min(1).max(100)
    .regex(/^[^\u0000-\u001f\u007f]+$/)
    .refine((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Social handle cannot be an email address.')
    .nullable().optional(),
  shareSocialProfile: z.boolean().optional(),
}).strict().superRefine((value, context) => {
  if (Object.keys(value).length === 0) {
    context.addIssue({ code: 'custom', message: 'At least one field is required.' });
  }
  const platformProvided = value.socialPlatform !== undefined;
  const handleProvided = value.socialHandle !== undefined;
  if (platformProvided !== handleProvided ||
      (platformProvided && handleProvided && (value.socialPlatform === null) !== (value.socialHandle === null))) {
    context.addIssue({
      code: 'custom',
      path: ['socialPlatform'],
      message: 'Social platform and handle must be provided or cleared together.',
    });
  }
});

const requestActionSchema = z.object({ action: z.enum(['accept', 'decline', 'cancel']) }).strict();
const challengeRequestSchema = z.object({
  username: z.string().trim().min(3).max(24),
  source: challengeSourceSchema,
}).strict();
const challengeSubmitSchema = z.object({
  answer: z.string().trim().min(1).max(500),
}).strict();
const practiceScoreSchema = challengeSubmitSchema.extend({
  source: challengeSourceSchema,
}).strict();

function userId(req: AuthenticatedRequest): string {
  if (!req.user?.id) throw errors.unauthorized();
  return req.user.id;
}

function parseId(value: unknown, label: string): string {
  const parsed = z.string().uuid().safeParse(value);
  if (!parsed.success) throw errors.badRequest(`Invalid ${label}.`);
  return parsed.data;
}

function responseNoStore(res: Response): void {
  res.setHeader('Cache-Control', 'private, no-store');
}

export const getProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getBindings().DB;
  const id = userId(req);
  let profile = await getSocialProfile(db, id);
  if (profile && req.user?.avatarUrl && profile.avatarUrl !== req.user.avatarUrl) {
    profile = await patchSocialProfile(db, id, { avatarUrl: req.user.avatarUrl });
  }
  responseNoStore(res);
  res.json({ profile });
});

export const patchProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = profilePatchSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Invalid social profile data.');
  const profile = await patchSocialProfile(getBindings().DB, userId(req), {
    ...parsed.data,
    ...(req.user?.avatarUrl ? { avatarUrl: req.user.avatarUrl } : {}),
  });
  responseNoStore(res);
  res.json({ profile });
});

export const search = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = z.object({
    username: z.string().trim().min(3).max(24).optional(),
    interests: z.string().max(80).optional(),
  }).strict().safeParse(req.query);
  if (!parsed.success) throw errors.badRequest('Invalid social search filters.');
  const interests = parsed.data.interests
    ? parsed.data.interests.split(',').map((value) => interestSchema.safeParse(value.trim()))
    : [];
  if (interests.some((value) => !value.success)) throw errors.badRequest('Invalid interest filter.');
  const results = await searchSocialProfiles(
    getBindings().DB,
    userId(req),
    parsed.data.username,
    interests.map((value) => (value as { success: true; data: z.infer<typeof interestSchema> }).data),
  );
  responseNoStore(res);
  res.json({ results });
});

export const friends = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const friends = await listFriends(getBindings().DB, userId(req));
  responseNoStore(res);
  res.json({ friends });
});

export const removeFriend = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const friendId = parseId(req.params.id, 'classmate id');
  await removeFriendship(getBindings().DB, userId(req), friendId);
  responseNoStore(res);
  res.status(204).end();
});

export const getRequests = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getBindings().DB;
  const id = userId(req);
  const [requests, quotaRemaining] = await Promise.all([
    listFriendRequests(db, id),
    getFriendRequestQuota(db, id),
  ]);
  responseNoStore(res);
  res.json({ requests, quotaRemaining });
});

export const postRequest = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = z.object({ username: z.string().trim().min(3).max(24) }).strict().safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Provide a valid username.');
  const db = getBindings().DB;
  const id = userId(req);
  const request = await createFriendRequest(db, id, parsed.data.username);
  const quotaRemaining = await getFriendRequestQuota(db, id);
  responseNoStore(res);
  res.status(201).json({ requests: [request], quotaRemaining });
});

export const patchRequest = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const id = parseId(req.params.id, 'friend request id');
  const parsed = requestActionSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Choose accept, decline, or cancel.');
  const db = getBindings().DB;
  const requesterId = userId(req);
  const request = await updateFriendRequest(db, requesterId, id, parsed.data.action);
  const quotaRemaining = await getFriendRequestQuota(db, requesterId);
  responseNoStore(res);
  res.json({ requests: request ? [request] : [], quotaRemaining });
});

export const getChallenges = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const challenges = await listChallenges(getBindings().DB, userId(req));
  responseNoStore(res);
  res.json({ challenges });
});

export const getChallengeHistory = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const challenges = await listCompletedChallengeHistory(getBindings().DB, userId(req));
  responseNoStore(res);
  res.json({ challenges });
});

export const postChallenge = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = challengeRequestSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Invalid challenge or source reference.');
  const challenge = await createChallenge(
    getBindings().DB,
    userId(req),
    parsed.data.username,
    parsed.data.source,
  );
  try {
    const eventId = `social-challenge:${challenge.id}:pending`;
    const payload = {
      title: 'New challenge',
      body: 'A friend challenged you. Open Social to play.',
      data: { type: 'social_challenge', challengeId: challenge.id },
    };
    await sendNotificationOnce(eventId, async () => {
      await storeUserInboxNotification(getBindings().DB, challenge.recipient.userId, eventId, payload);
      await sendToUser(challenge.recipient.userId, payload);
    });
  } catch (error) {
    console.error(JSON.stringify({
      event: 'social_challenge_push_failed',
      challengeId: challenge.id,
      message: error instanceof Error ? error.message : 'Unknown notification error.',
    }));
  }
  responseNoStore(res);
  res.status(201).json({ challenge });
});

export const getChallengeDetail = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const challenge = await getChallenge(getBindings().DB, parseId(req.params.id, 'challenge id'), userId(req));
  responseNoStore(res);
  res.json({ challenge });
});

export const challengeAction = (action: 'accept' | 'decline' | 'cancel') => asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const challenge = await updateChallenge(
      getBindings().DB,
      userId(req),
      parseId(req.params.id, 'challenge id'),
      action,
    );
    if (action === 'accept') {
      try {
        const eventId = `social-challenge:${challenge.id}:accepted`;
        const payload = {
          title: 'Challenge accepted',
          body: 'Your friend accepted your challenge.',
          data: { type: 'social_challenge', challengeId: challenge.id },
        };
        await sendNotificationOnce(eventId, async () => {
          await storeUserInboxNotification(getBindings().DB, challenge.opponent.userId, eventId, payload);
          await sendToUser(challenge.opponent.userId, payload);
        });
      } catch (error) {
        console.error(JSON.stringify({
          event: 'social_challenge_accept_push_failed',
          challengeId: challenge.id,
          message: error instanceof Error ? error.message : 'Unknown notification error.',
        }));
      }
    }
    responseNoStore(res);
    res.json({ challenge });
  },
);

export const submitChallenge = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = challengeSubmitSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Submit one answer.');
  const challenge = await submitChallengeAnswer(
    getBindings().DB,
    userId(req),
    parseId(req.params.id, 'challenge id'),
    parsed.data.answer,
  );
  responseNoStore(res);
  res.json({ challenge });
});

export const practiceScore = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = practiceScoreSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Invalid practice score submission.');
  const result = await scorePracticeAnswer(
    getBindings().DB,
    userId(req),
    parsed.data.source,
    parsed.data.answer,
  );
  responseNoStore(res);
  res.json({ result });
});

export const leaderboard = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = z.object({ period: z.enum(['daily', 'weekly', 'monthly', 'challenges']).default('daily') })
    .strict().safeParse(req.query);
  if (!parsed.success) throw errors.badRequest('Choose daily, weekly, or monthly.');
  const data = await getSocialLeaderboard(getBindings().DB, parsed.data.period, userId(req));
  responseNoStore(res);
  res.json({ ...data, period: parsed.data.period });
});
