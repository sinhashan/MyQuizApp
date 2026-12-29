import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { getSyllabusIndex, getSyllabusPdfUrl } from '../services/syllabus.service';
import { errors } from '../utils/errors';

export const getIndex = asyncHandler(
  async (_req: AuthenticatedRequest, res: Response) => {
    const data = await getSyllabusIndex();
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json({ data });
  },
);

export const getPdfUrl = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const query = z.object({ path: z.string().min(1).max(1000) }).safeParse(req.query);
    if (!query.success) throw errors.badRequest('Unsupported syllabus PDF request.');

    const host = req.get('host');
    const requestOrigin = host ? `${req.protocol}://${host}` : undefined;
    const data = await getSyllabusPdfUrl(query.data.path, requestOrigin);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data });
  },
);
