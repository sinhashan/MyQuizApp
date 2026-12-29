import type { NextFunction, Request, Response } from 'express';

import { getBindings } from '../config/env';
import { errors } from '../utils/errors';

function constantTimeEqual(expected: string, actual: string): boolean {
  let difference = expected.length ^ actual.length;
  const length = Math.max(expected.length, actual.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (expected.charCodeAt(index) || 0) ^ (actual.charCodeAt(index) || 0);
  }
  return difference === 0;
}

export function requireAdminPublishToken(req: Request, _res: Response, next: NextFunction): void {
  const expected = getBindings().ADMIN_PUBLISH_TOKEN;
  const supplied = req.header('x-admin-publish-token') ?? '';
  if (!expected || !constantTimeEqual(expected, supplied)) {
    next(errors.unauthorized('Invalid admin publish credentials.'));
    return;
  }
  next();
}
