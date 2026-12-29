// A typed application error that carries an HTTP status code.
export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'error') {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

// Common, reusable error factories.
export const errors = {
  badRequest: (message = 'Bad request') =>
    new AppError(message, 400, 'bad_request'),
  unauthorized: (message = 'Unauthorized') =>
    new AppError(message, 401, 'unauthorized'),
  anonymousSessionExpired: () =>
    new AppError(
      'The guest session has expired. Sign in again or create an account to continue.',
      401,
      'anonymous_session_expired',
    ),
  forbidden: (message = 'Forbidden') =>
    new AppError(message, 403, 'forbidden'),
  notFound: (message = 'Not found') =>
    new AppError(message, 404, 'not_found'),
  conflict: (message = 'Conflict') =>
    new AppError(message, 409, 'conflict'),
  tooManyRequests: (message = 'Request rate limit exceeded.') =>
    new AppError(message, 429, 'rate_limited'),
  serviceUnavailable: (message = 'Service temporarily unavailable') =>
    new AppError(message, 503, 'service_unavailable'),
  internal: (message = 'Internal server error') =>
    new AppError(message, 500, 'internal'),
};
