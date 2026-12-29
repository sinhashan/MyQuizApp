import { Router } from 'express';

import * as attemptController from '../controllers/attempt.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.post('/', requireAuth, attemptController.create);
router.get('/', requireAuth, attemptController.list);
router.get('/:id', requireAuth, attemptController.get);

export default router;
