import type { Response } from 'express';
import { z } from 'zod';

import { getBindings } from '../config/env';
import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  clearNotificationInbox,
  getNotificationUnreadCount,
  listNotificationInbox,
  markAllNotificationsSeen,
} from '../services/notification-inbox.service';
import { errors } from '../utils/errors';

const idSchema = z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i);
const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  beforeAt: z.string().max(40).optional(),
  beforeId: idSchema.optional(),
}).strict().superRefine((query, context) => {
  if ((query.beforeAt === undefined) !== (query.beforeId === undefined)) {
    context.addIssue({ code: 'custom', message: 'Both notification cursor values are required.' });
  }
  if (query.beforeAt !== undefined &&
      (!Number.isFinite(Date.parse(query.beforeAt)) || new Date(query.beforeAt).toISOString() !== query.beforeAt)) {
    context.addIssue({ code: 'custom', message: 'Invalid notification cursor time.' });
  }
});

function authenticatedUserId(req: AuthenticatedRequest): string {
  if (!req.user?.id) throw errors.unauthorized();
  return req.user.id;
}

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'private, no-store');
}

export const getInbox = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) throw errors.badRequest('Invalid notification inbox cursor.');
  const { limit, beforeAt, beforeId } = parsed.data;
  const result = await listNotificationInbox(getBindings().DB, authenticatedUserId(req), {
    limit,
    ...(beforeAt && beforeId ? { before: { createdAt: beforeAt, id: beforeId } } : {}),
  });
  noStore(res);
  res.json(result);
});

export const getUnreadCount = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const unreadCount = await getNotificationUnreadCount(getBindings().DB, authenticatedUserId(req));
  noStore(res);
  res.json({ unreadCount });
});

export const markSeen = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const unreadCount = await markAllNotificationsSeen(getBindings().DB, authenticatedUserId(req));
  noStore(res);
  res.json({ unreadCount });
});

export const clearAll = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const deletedCount = await clearNotificationInbox(getBindings().DB, authenticatedUserId(req));
  noStore(res);
  res.json({ deletedCount });
});
