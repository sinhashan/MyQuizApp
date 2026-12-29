import { Router } from 'express';

import * as notificationController from '../controllers/notification.controller';
import * as inboxController from '../controllers/notification-inbox.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();
router.use(requireAuth);
router.get('/inbox', inboxController.getInbox);
router.get('/inbox/unread-count', inboxController.getUnreadCount);
router.post('/inbox/seen', inboxController.markSeen);
router.delete('/inbox', inboxController.clearAll);
router.post('/device', notificationController.registerDevice);
router.delete('/device', notificationController.unregisterDevice);

export default router;
