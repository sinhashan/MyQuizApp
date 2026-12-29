import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { getStudyChapter, getStudyChapterPdf, getStudyLibrary } from '../services/study-library.service';
import { errors } from '../utils/errors';

const bookQuery = z.object({
  exam: z.enum(['aiims', 'bitsat', 'jee-advance', 'jee-mains', 'neet']),
  book: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  chapter: z.string().regex(/^[a-z0-9-]{1,100}$/),
});

export const getIndex = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = z.object({
    exam: z.enum(['aiims', 'bitsat', 'jee-advance', 'jee-mains', 'neet']),
    subject: z.enum(['BIOLOGY', 'CHEMISTRY', 'MATHEMATICS', 'PHYSICS']).optional(),
  }).safeParse(req.query);
  if (!query.success) throw errors.badRequest('Choose a supported exam for the study library.');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.json({ data: await getStudyLibrary(query.data.exam, query.data.subject) });
});

export const getChapter = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = bookQuery.safeParse(req.query);
  if (!query.success) throw errors.badRequest('Choose a valid book and chapter.');
  const host = req.get('host');
  const requestOrigin = host ? `${req.protocol}://${host}` : undefined;
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.json({ data: await getStudyChapter(query.data.exam, query.data.book, query.data.chapter, requestOrigin) });
});

export const getChapterPdf = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const query = bookQuery.safeParse(req.query);
  if (!query.success) throw errors.badRequest('Choose a valid book and chapter.');
  const host = req.get('host');
  const requestOrigin = host ? `${req.protocol}://${host}` : undefined;
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ data: await getStudyChapterPdf(query.data.exam, query.data.book, query.data.chapter, requestOrigin) });
});
