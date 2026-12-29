import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  getNcertExerciseIndex,
  getNcertExercisePdf,
  getNcertExerciseQuestion,
} from '../services/ncert-books.service';
import { errors } from '../utils/errors';

const subjectSchema = z.enum(['CHEMISTRY', 'PHYSICS', 'MATHEMATICS', 'BIOLOGY']);
const classSchema = z.enum(['11', '12']);

export const getIndex = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = z.object({
    subject: subjectSchema,
    refresh: z.enum(['0', '1']).optional(),
  }).safeParse(req.query);
  if (!query.success) throw errors.badRequest('Choose a valid NCERT subject.');
  const bypassCache = query.data.refresh === '1';
  res.setHeader('Cache-Control', bypassCache ? 'private, no-store' : 'private, max-age=300');
  res.json({ data: await getNcertExerciseIndex(query.data.subject, bypassCache) });
});

export const getQuestion = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = z.object({
    subject: subjectSchema,
    classLevel: classSchema,
    file: z.string().regex(/^chapter-\d{1,3}\.json$/i),
    page: z.coerce.number().int().min(1).max(100_000),
  }).safeParse(req.query);
  if (!query.success) throw errors.badRequest('Choose a valid NCERT chapter and question.');
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await getNcertExerciseQuestion(
    query.data.subject,
    query.data.classLevel,
    query.data.file,
    query.data.page,
  ) });
});

export const getPdf = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = z.object({
    subject: subjectSchema,
    classLevel: classSchema,
    file: z.string().regex(/^chapter-\d{1,3}\.pdf$/i),
  }).safeParse(req.query);
  if (!query.success) throw errors.badRequest('Choose a valid NCERT PDF.');
  const host = req.get('host');
  const requestOrigin = host ? `${req.protocol}://${host}` : undefined;
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await getNcertExercisePdf(
    query.data.subject,
    query.data.classLevel,
    query.data.file,
    requestOrigin,
  ) });
});
