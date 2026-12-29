import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  seriesHistory, seriesNext, seriesProgress, seriesTestResult, seriesTestReview,
  startSeriesTest, submitSeriesTest,
} from '../services/mock-series.service';
import { errors } from '../utils/errors';

const router = Router();
router.use(requireAuth);
function userId(req: AuthenticatedRequest): string {
  if (!req.user) throw errors.unauthorized();
  return req.user.id;
}
function pageNumber(value: unknown, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) throw errors.badRequest('Invalid pagination.');
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number > max) throw errors.badRequest('Invalid pagination.');
  return number;
}
function readOnlyProbe(req: { query: Record<string, unknown> }): boolean {
  if (req.query.readOnly !== undefined && req.query.readOnly !== 'true') {
    throw errors.badRequest('Invalid read-only quiz probe.');
  }
  return req.query.readOnly === 'true';
}
router.get('/progress', asyncHandler(async (req, res) => res.json(await seriesProgress(userId(req)))));
router.get('/next', asyncHandler(async (req, res) => res.json(await seriesNext(
  userId(req), req.query.exam, req.query.cadence, readOnlyProbe(req)))));
router.post('/:id/start', asyncHandler(async (req, res) =>
  res.json(await startSeriesTest(userId(req), String(req.params.id)))));
router.post('/:id/submit', asyncHandler(async (req, res) =>
  res.json(await submitSeriesTest(userId(req), String(req.params.id), req.body))));
router.get('/:id/result', asyncHandler(async (req, res) =>
  res.json(await seriesTestResult(userId(req), String(req.params.id)))));
router.get('/:id/review', asyncHandler(async (req, res) =>
  res.json(await seriesTestReview(userId(req), String(req.params.id)))));
router.get('/history', asyncHandler(async (req, res) => res.json(await seriesHistory(userId(req),
  pageNumber(req.query.page, 1, 100_000), pageNumber(req.query.pageSize, 25, 100)))));
export default router;
