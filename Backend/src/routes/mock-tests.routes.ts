import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { asyncHandler } from '../middleware/error.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import {
  completeMockTest, getMockTest, getMockTestReview, mockTestCompletion, mockTestHistory, mockTestIndex,
} from '../services/mock-tests.service';
import { errors } from '../utils/errors';

const router = Router();
router.use(requireAuth);

function userId(req: AuthenticatedRequest): string {
  if (!req.user) throw errors.unauthorized();
  return req.user.id;
}

router.get('/:exam/index', asyncHandler(async (req, res) =>
  res.json(await mockTestIndex(req.params.exam))));
router.get('/:exam/:cadence/:date/completion', asyncHandler(async (req, res) =>
  res.json(await mockTestCompletion(userId(req), req.params.exam, req.params.cadence, req.params.date))));
router.get('/:exam/:cadence/:date/review', asyncHandler(async (req, res) =>
  res.json(await getMockTestReview(userId(req), req.params.exam, req.params.cadence, req.params.date))));
router.get('/:exam/:cadence/:date', asyncHandler(async (req, res) =>
  res.json(await getMockTest(req.params.exam, req.params.cadence, req.params.date))));
router.post('/:exam/:cadence/:date/complete', asyncHandler(async (req, res) =>
  res.json(await completeMockTest(userId(req), req.params.exam, req.params.cadence,
    req.params.date, req.body))));
router.get('/history', asyncHandler(async (req, res) =>
  res.json(await mockTestHistory(userId(req)))));

export default router;
