export interface QuizFailure {
  status: number | 'FETCH_ERROR';
  message: string;
}

function safeStatus(status: unknown): QuizFailure['status'] {
  return typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
    ? status : 'FETCH_ERROR';
}

function publicMessage(status: QuizFailure['status']): string {
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'Your account cannot access this quiz. Please sign in again.';
  if (status === 404) return 'This quiz is not available right now.';
  if (status === 503) return 'Quizzes are temporarily unavailable. Please retry shortly.';
  if (status === 400 || status === 409 || status === 410) {
    return 'The server could not accept this submission. Check the test window and retry the status check.';
  }
  if (status === 500) return 'We’re having trouble loading this quiz right now. Please try again in a moment.';
  return 'Could not reach the quiz service. Check your connection and try again.';
}

export class QuizRequestError extends Error {
  readonly status: QuizFailure['status'];

  constructor(status: unknown, cacheWarning?: string, serverMessage?: string) {
    const normalized = safeStatus(status);
    const message = normalized === 503 && serverMessage
      ? serverMessage
      : publicMessage(normalized);
    super(`${message}${cacheWarning ? ` ${cacheWarning}` : ''}`);
    this.name = 'QuizRequestError';
    this.status = normalized;
  }
}

export function quizFailure(error: unknown): QuizFailure {
  if (error instanceof QuizRequestError) return { status: error.status, message: error.message };
  return { status: 'FETCH_ERROR', message: publicMessage('FETCH_ERROR') };
}
