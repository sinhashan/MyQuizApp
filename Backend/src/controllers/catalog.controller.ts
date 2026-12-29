import { Response } from 'express';
import { z } from 'zod';

import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  getCollegeCutoff,
  getCollegeIndex,
  getCatalogFile,
  getCbseIndex,
  getFormulaCatalog,
  getNcertIndex,
  getNcertQuestionPage,
} from '../services/catalog.service';
import {
  collegePredictionRequestSchema,
  predictColleges,
} from '../services/college-predictor.service';
import { errors } from '../utils/errors';

const collectionSchema = z.enum(['cbse', 'formulas', 'colleges', 'ncert']);
const fileQuerySchema = z.object({
  path: z.string().min(1).max(800),
  subject: z.string().regex(/^[A-Za-z]+_(XI|XII)$/).optional(),
  page: z.coerce.number().int().min(1).max(100_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const getIndex = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const collection = collectionSchema.safeParse(req.params.collection);
    if (!collection.success) throw errors.notFound('Catalog not found.');

    const data =
      collection.data === 'cbse'
        ? await getCbseIndex()
        : collection.data === 'formulas'
          ? await getFormulaCatalog()
          : collection.data === 'colleges'
            ? await getCollegeIndex()
            : await getNcertIndex();
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json({ collection: collection.data, data });
  },
);

export const getFile = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const collection = collectionSchema.safeParse(req.params.collection);
    if (collection.success && collection.data === 'colleges') {
      const query = z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        year: z.string().regex(/^\d{4}$/),
      }).safeParse(req.query);
      if (!query.success) throw errors.badRequest('Unsupported college or cutoff year.');

      const data = await getCollegeCutoff(query.data.id, query.data.year);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json({ collection: collection.data, data });
      return;
    }

    const query = fileQuerySchema.safeParse(req.query);
    if (!collection.success || collection.data === 'colleges' || !query.success) {
      throw errors.badRequest('Unsupported catalog or data file.');
    }

    if (collection.data === 'ncert') {
      if (!query.data.subject || query.data.page === undefined || query.data.pageSize !== 1) {
        throw errors.badRequest('A book, chapter, and one-question page are required.');
      }
      const data = await getNcertQuestionPage(
        query.data.subject,
        query.data.path,
        query.data.page,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ collection: collection.data, data });
      return;
    }

    const data = await getCatalogFile(
      collection.data,
      query.data.path,
      query.data.page === undefined
        ? undefined
        : { page: query.data.page, pageSize: query.data.pageSize },
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ collection: collection.data, data });
  },
);

export const postCollegePrediction = asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const request = collegePredictionRequestSchema.safeParse(req.body);
    if (!request.success) {
      throw errors.badRequest('Enter a valid exam, category, rank, seat pool, and state of eligibility.');
    }

    const data = await predictColleges(request.data);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data });
  },
);
