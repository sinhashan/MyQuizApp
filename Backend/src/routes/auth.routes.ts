import { Router } from 'express';

import * as authController from '../controllers/auth.controller';
import { requireAnonymousEnrollmentAuth, requireAuth } from '../middleware/auth.middleware';

const router = Router();

// Public pre-check (IP rate-limited at the worker edge). No Firebase token
// exists yet at this point in the guest flow.
router.post(
  '/anonymous-session/preview',
  authController.previewAnonymousSession,
);

router.post(
  '/anonymous-session',
  requireAnonymousEnrollmentAuth,
  authController.registerAnonymousSession,
);

// Called right after Firebase creates an email/password account. The backend
// record enforces that the email and the phone are unique across accounts.
router.post(
  '/account',
  requireAuth,
  authController.createAccount,
);

router.post(
  '/account/status',
  requireAuth,
  authController.accountStatus,
);

export default router;
