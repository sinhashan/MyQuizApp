import type { NextFunction, Response } from 'express';

import { requireAuth } from './auth.middleware';
import type { AuthenticatedRequest } from '../types/express.d';
import { errors } from '../utils/errors';

export function requireSocialAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  requireAuth(req, res, (error?: unknown) => {
    if (error) {
      next(error);
      return;
    }
    if (!req.user || req.user.provider === 'anonymous') {
      next(errors.forbidden('Sign in with a permanent account to use social features.'));
      return;
    }
    next();
  });
}
