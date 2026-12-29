import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  examIds,
  examIndexModes,
  getExamContentFile,
  getExamIndex,
} from '../services/exam-index.service';
import { errors } from '../utils/errors';

const paramsSchema = z.object({
  examId: z.enum(examIds),
  mode: z.enum(examIndexModes),
});
const fileQuerySchema = z.object({
  path: z.string().min(1).max(800),
  page: z.coerce.number().int().min(1).max(100_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const getIndex = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      throw errors.badRequest('Unsupported exam or index type.');
    }

    const index = await getExamIndex(params.data.examId, params.data.mode);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json({
      examId: params.data.examId,
      mode: params.data.mode,
      index,
    });
  },
);

export const getFile = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const params = paramsSchema.safeParse(req.params);
    const query = fileQuerySchema.safeParse(req.query);
    if (!params.success || !query.success) {
      throw errors.badRequest('Unsupported exam, index type, or data file.');
    }

    const data = await getExamContentFile(
      params.data.examId,
      params.data.mode,
      query.data.path,
      query.data.page === undefined
        ? undefined
        : { page: query.data.page, pageSize: query.data.pageSize },
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ examId: params.data.examId, mode: params.data.mode, data });
  },
);
