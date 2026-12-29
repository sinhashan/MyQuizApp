import { NextFunction, Request, Response } from 'express';

import { AppError } from '../utils/errors';

// Wrap an async route handler so thrown errors reach the error middleware.
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}

// Central error handler. Converts AppError / unknown errors to a JSON response.
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message },
    });
    return;
  }

  const parserError = typeof err === 'object' && err !== null && 'type' in err ? String(err.type) : '';
  if (parserError === 'entity.too.large' || parserError === 'entity.parse.failed') {
    const large = parserError === 'entity.too.large';
    res.status(large ? 413 : 400).json({ error: {
      code: large ? 'payload_too_large' : 'bad_request',
      message: large ? 'Request body exceeds the size limit.' : 'Invalid JSON request body.',
    } });
    return;
  }
  const errorMessage = err instanceof Error ? err.message : '';
  const missingQuizTable = errorMessage.match(
    /no such table:\s*((?:daily|weekly)_(?:quizzes|results|attempt_sessions))/i,
  )?.[1];
  if (missingQuizTable) {
    console.error(JSON.stringify({ event: 'quiz_schema_missing', requestId: req.headers['x-request-id'],
      table: missingQuizTable }));
    res.status(503).json({ error: {
      code: 'quiz_schema_not_ready',
      message: 'Mock-test database setup is incomplete. In the Backend folder, run npm run db:init:cloud, then restart the API.',
    } });
    return;
  }
  if (errorMessage.includes('D1_ERROR:') || errorMessage.includes('Database is not available')) {
    console.error(JSON.stringify({ event: 'database_unavailable', requestId: req.headers['x-request-id'] }));
    res.status(503).json({ error: {
      code: 'database_unavailable',
      message: 'Mock-test storage is temporarily unavailable. Please try again shortly.',
    } });
    return;
  }
  console.error(JSON.stringify({ event: 'internal_error', requestId: req.headers['x-request-id'], code: 'internal' }));
  res.status(500).json({
    error: { code: 'internal', message: 'Internal server error.' },
  });
}
