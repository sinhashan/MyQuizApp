import type { Response } from 'express';
import { z } from 'zod';

import { getBindings } from '../config/env';
import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { errors } from '../utils/errors';

const tokenSchema = z.object({
  token: z.string().min(20).max(4096).regex(/^[^\u0000-\u001f\u007f]+$/),
}).strict();

export const registerDevice = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = tokenSchema.safeParse(req.body);
  if (!parsed.success || !req.user?.id) throw errors.badRequest('A valid notification device token is required.');
  const db = getBindings().DB;
  const now = new Date().toISOString();
  const saved = await db.prepare(`
    INSERT INTO push_devices(token,user_id,created_at,updated_at) VALUES (?,?,?,?)
    ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id,updated_at=excluded.updated_at
  `).bind(parsed.data.token, req.user.id, now, now).run();
  if (!saved.success) throw errors.serviceUnavailable('Notification device could not be saved.');
  await db.prepare(`
    DELETE FROM push_devices WHERE user_id=? AND token NOT IN (
      SELECT token FROM push_devices WHERE user_id=? ORDER BY updated_at DESC LIMIT 10
    )
  `).bind(req.user.id, req.user.id).run();
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(204).end();
});

export const unregisterDevice = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = tokenSchema.safeParse(req.body);
  if (!parsed.success || !req.user?.id) throw errors.badRequest('A valid notification device token is required.');
  const result = await getBindings().DB.prepare(
    'DELETE FROM push_devices WHERE token=? AND user_id=?',
  ).bind(parsed.data.token, req.user.id).run();
  if (!result.success) throw errors.serviceUnavailable('Notification device could not be removed.');
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(204).end();
});
