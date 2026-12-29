import { Request } from 'express';

import type { AuthUser } from './auth.types';

// Express request augmented with the authenticated user (set by auth middleware).
export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
