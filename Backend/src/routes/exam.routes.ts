import { Router } from 'express';

import * as examController from '../controllers/exam.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { getExamCatalog } from '../config/exam-registry';
import { getExamIndex } from '../services/exam-index.service';

const router = Router();
router.get('/catalog', async (_req, res, next) => {
  try {
    const catalog = getExamCatalog();
    const entries = await Promise.all(catalog.exams.map(async (exam) => {
      try {
        const response = await getExamIndex(exam.id, 'year-wise');
        const questionCount = 'total_questions' in response
          ? response.total_questions
          : undefined;
        return {
          ...exam,
          ...(typeof questionCount === 'number' ? { questionCount } : {}),
        };
      } catch {
        return exam;
      }
    }));
    res.json({ exams: entries });
  } catch (error) {
    next(error);
  }
});

router.get('/:examId/:mode/index', requireAuth, examController.getIndex);
router.get('/:examId/:mode/file', requireAuth, examController.getFile);

export default router;
