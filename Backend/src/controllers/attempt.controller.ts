import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  attemptCategories,
  createAttempt,
  getAttempt,
  listAttempts,
} from '../services/attempt.service';
import { examIds } from '../services/exam-index.service';
import { errors } from '../utils/errors';
import { getAttemptCategory } from '../config/exam-registry';
import { calculateAttemptMetrics } from '../utils/attempt-validation';

const responseSchema = z.object({
  questionIndex: z.number().int().min(0).max(5000),
  questionId: z.string().max(200).optional(),
  selectedOption: z.string().trim().min(1).max(100).nullable(),
  isCorrect: z.boolean().nullable(),
  markedForReview: z.boolean(),
  visited: z.boolean(),
});

const createAttemptSchema = z.object({
  clientAttemptId: z.string().min(1).max(100),
  sourceType: z.enum(['exam', 'cbse']),
  examId: z.enum(examIds).nullable(),
  contentMode: z.enum(['year-wise', 'chapter-wise']).nullable(),
  contentPath: z.string().min(1).max(800),
  title: z.string().min(1).max(200),
  attemptType: z.enum(['practice', 'test']),
  questionCount: z.number().int().min(1).max(5000),
  durationSeconds: z.number().int().min(0).max(7 * 24 * 60 * 60),
  responses: z.array(responseSchema).max(5000),
}).superRefine((attempt, context) => {
  if (attempt.responses.length !== attempt.questionCount) {
    context.addIssue({
      code: 'custom',
      path: ['responses'],
      message: 'A response is required for every question in the attempt.',
    });
  }
  if (new Set(attempt.responses.map((response) => response.questionIndex)).size !== attempt.questionCount) {
    context.addIssue({
      code: 'custom',
      path: ['responses'],
      message: 'Question response indexes must be unique.',
    });
  }
  if (attempt.sourceType === 'cbse' && (attempt.examId !== null || attempt.contentMode !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['sourceType'],
      message: 'CBSE attempts cannot specify an exam id or exam mode.',
    });
  }
  if (attempt.sourceType === 'exam' && (!attempt.examId || !attempt.contentMode)) {
    context.addIssue({
      code: 'custom',
      path: ['sourceType'],
      message: 'Exam attempts require an exam id and mode.',
    });
  }
});

const listQuerySchema = z.object({
  category: z.enum(attemptCategories).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

function getUserId(req: AuthenticatedRequest): string {
  if (!req.user?.id) throw errors.unauthorized();
  return req.user.id;
}

export const create = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createAttemptSchema.safeParse(req.body);
    if (!parsed.success) throw errors.badRequest('Invalid quiz attempt data.');
    const userId = getUserId(req);
    const responses = parsed.data.responses;
    const metrics = calculateAttemptMetrics(parsed.data.questionCount, responses);
    const attempt = await createAttempt(userId, {
      ...parsed.data,
      category: getAttemptCategory(parsed.data.sourceType, parsed.data.examId),
      ...metrics,
    });
    res.status(201).json({ attempt });
  },
);

export const list = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) throw errors.badRequest('Invalid quiz history filter.');
    const result = await listAttempts(
      getUserId(req),
      parsed.data.category,
      parsed.data.page,
      parsed.data.pageSize,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(result);
  },
);

export const get = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const id = z.string().min(1).max(100).safeParse(req.params.id);
    if (!id.success) throw errors.badRequest('Invalid quiz history id.');
    const attempt = await getAttempt(getUserId(req), id.data);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ attempt });
  },
);
