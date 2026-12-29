import { Router } from 'express';

import * as profileController from '../controllers/profile.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.get('/', requireAuth, profileController.get);
router.patch('/', requireAuth, profileController.update);

export default router;
