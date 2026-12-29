import { Response } from 'express';
import { z } from 'zod';

import { getBindings } from '../config/env';
import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { getProfile, updateProfile } from '../services/profile.service';
import { errors } from '../utils/errors';

const updateProfileSchema = z.object({
  socialPlatform: z.enum(['Instagram', 'Telegram', 'WhatsApp', 'Snapchat']).nullable().optional(),
  socialHandle: z.string().trim().min(1).max(100).nullable().optional(),
}).strict().superRefine((profile, context) => {
  if (Object.keys(profile).length === 0) {
    context.addIssue({ code: 'custom', message: 'At least one profile field is required.' });
  }
  const platformProvided = profile.socialPlatform !== undefined;
  const handleProvided = profile.socialHandle !== undefined;
  if (platformProvided !== handleProvided ||
      (platformProvided && handleProvided &&
        (profile.socialPlatform === null) !== (profile.socialHandle === null))) {
    context.addIssue({
      code: 'custom',
      path: ['socialPlatform'],
      message: 'Social platform and profile handle must be provided or cleared together.',
    });
  }
});

function getUserId(req: AuthenticatedRequest): string {
  if (!req.user?.id) throw errors.unauthorized();
  return req.user.id;
}

export const get = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const profile = await getProfile(getBindings().DB, getUserId(req));
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ profile });
});

export const update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Invalid profile data.');
  const profile = await updateProfile(getBindings().DB, getUserId(req), parsed.data);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ profile });
});
