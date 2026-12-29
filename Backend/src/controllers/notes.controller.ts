import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { getNotesPdfUrl, getNotesSubjectIndex } from '../services/notes.service';
import { errors } from '../utils/errors';

const subjectSchema = z.enum(['PHYSICS', 'CHEMISTRY', 'MATHEMATICS', 'BIOLOGY']);

export const getSubjectIndex = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const subject = subjectSchema.safeParse(req.params.subject);
    if (!subject.success) throw errors.notFound('Notes subject not found.');

    const data = await getNotesSubjectIndex(subject.data);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json({ data });
  },
);

export const getPdfUrl = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const subject = subjectSchema.safeParse(req.params.subject);
    const query = z.object({ path: z.string().min(1).max(1000) }).safeParse(req.query);
    if (!subject.success || !query.success) throw errors.badRequest('Unsupported notes PDF request.');

    const host = req.get('host');
    const requestOrigin = host ? `${req.protocol}://${host}` : undefined;
    const data = await getNotesPdfUrl(subject.data, query.data.path, requestOrigin);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data });
  },
);
