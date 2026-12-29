import type { Response } from 'express';
import { z } from 'zod';

import { getBindings } from '../config/env';
import { asyncHandler } from '../middleware/error.middleware';
import { getMockTest } from '../services/mock-tests.service';
import { sendNotificationOnce, sendToAllUsers, sendToUser } from '../services/fcm.service';
import {
  storeBroadcastInboxNotification,
  storeUserInboxNotification,
} from '../services/notification-inbox.service';
import { errors } from '../utils/errors';

const examSchema = z.enum(['JEE_MAINS', 'NEET', 'JEE_ADVANCE', 'BITSAT', 'CBSE']);
const cadenceSchema = z.enum(['DAILY', 'WEEKLY', 'MONTHLY']);
const dateSchema = z.string().regex(/^\d{2}-\d{2}-\d{4}$/);
const messageSchema = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(300),
}).strict();

const publishSchema = messageSchema.extend({
  exam: examSchema,
  cadence: cadenceSchema,
  date: dateSchema,
  revision: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

const sendSchema = messageSchema.extend({
  eventId: z.string().uuid(),
  audience: z.discriminatedUnion('type', [
    z.object({ type: z.literal('all') }).strict(),
    z.object({ type: z.literal('user'), userId: z.string().min(1).max(128) }).strict(),
  ]),
}).strict();

export const publishMockTest = asyncHandler(async (req, res: Response) => {
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Provide a supported exam, test type, date and notification message.');
  const { exam, cadence, date, revision, title, body } = parsed.data;
  await getMockTest(exam, cadence, date);
  const eventId = `mock-test:${exam}:${cadence}:${date}:${revision}`;
  const payload = { title, body, data: { type: 'mock_test', exam, cadence, date } };
  const sent = await sendNotificationOnce(eventId, async () => {
    await storeBroadcastInboxNotification(getBindings().DB, eventId, payload);
    await sendToAllUsers(payload);
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ sent, eventId });
});

export const sendAdminNotification = asyncHandler(async (req, res: Response) => {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Provide a unique event ID, message and valid audience.');
  const { eventId, title, body, audience } = parsed.data;
  const sent = await sendNotificationOnce(eventId, () => {
    const payload = { title, body, data: { type: 'announcement' } };
    return audience.type === 'all'
      ? storeBroadcastInboxNotification(getBindings().DB, eventId, payload)
        .then(() => sendToAllUsers(payload))
      : storeUserInboxNotification(getBindings().DB, audience.userId, eventId, payload)
        .then(() => sendToUser(audience.userId, payload));
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ sent, eventId });
});
