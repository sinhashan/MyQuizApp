import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { getBindings } from '../config/env';
import { getStudyProgress, saveStudyProgress } from '../services/study-progress.service';
import { errors } from '../utils/errors';

const progressSchema = z.object({
  examId: z.enum(['aiims', 'bitsat', 'jee-advance', 'jee-mains', 'neet']),
  bookId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  bookTitle: z.string().trim().min(1).max(200),
  subject: z.enum(['BIOLOGY', 'CHEMISTRY', 'MATHEMATICS', 'PHYSICS']),
  chapterId: z.string().regex(/^[a-z0-9-]{1,100}$/),
  chapterTitle: z.string().trim().min(1).max(200),
  completedQuestions: z.number().int().min(0).max(5000),
  totalQuestions: z.number().int().min(1).max(5000),
}).strict().superRefine((progress, context) => {
  if (progress.completedQuestions > progress.totalQuestions) {
    context.addIssue({
      code: 'custom',
      path: ['completedQuestions'],
      message: 'Completed questions cannot exceed the chapter total.',
    });
  }
});

function userId(req: AuthenticatedRequest) {
  if (!req.user?.id) throw errors.unauthorized();
  return req.user.id;
}

export const get = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: { progress: await getStudyProgress(getBindings().DB, userId(req)) } });
});

export const save = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const parsed = progressSchema.safeParse(req.body);
  if (!parsed.success) throw errors.badRequest('Invalid study chapter progress.');
  const progress = await saveStudyProgress(getBindings().DB, userId(req), parsed.data);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: { progress } });
});
