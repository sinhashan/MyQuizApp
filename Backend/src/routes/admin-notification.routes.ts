import { Router } from 'express';

import * as adminNotificationController from '../controllers/admin-notification.controller';
import { requireAdminPublishToken } from '../middleware/admin-publish.middleware';

const router = Router();
router.use(requireAdminPublishToken);
router.post('/mock-tests/publish', adminNotificationController.publishMockTest);
router.post('/notifications/send', adminNotificationController.sendAdminNotification);

export default router;
