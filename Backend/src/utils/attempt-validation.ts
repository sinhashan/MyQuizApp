import type { AttemptResponse } from '../types/attempt.types';
import { errors } from './errors';

export function calculateAttemptMetrics(questionCount: number, responses: readonly AttemptResponse[]) {
  if (!Number.isSafeInteger(questionCount) || questionCount < 1 || questionCount > 5000 ||
      responses.length !== questionCount) throw errors.badRequest('Invalid attempt question count.');
  const seen = new Set<number>();
  let answeredCount = 0, correctCount = 0, markedCount = 0;
  for (const response of responses) {
    if (!Number.isSafeInteger(response.questionIndex) || response.questionIndex < 0 ||
        response.questionIndex >= questionCount || seen.has(response.questionIndex)) {
      throw errors.badRequest('Question response indexes must be unique and within the attempt.');
    }
    if (response.selectedOption === null && response.isCorrect === true) {
      throw errors.badRequest('Unanswered questions cannot be marked correct.');
    }
    seen.add(response.questionIndex);
    if (response.selectedOption !== null) answeredCount++;
    if (response.isCorrect === true) correctCount++;
    if (response.markedForReview) markedCount++;
  }
  const wrongCount = answeredCount - correctCount, unansweredCount = questionCount - answeredCount;
  if (wrongCount < 0 || unansweredCount < 0 || correctCount > answeredCount ||
      answeredCount + unansweredCount !== questionCount || markedCount > questionCount) {
    throw errors.badRequest('Attempt metrics are inconsistent.');
  }
  return { answeredCount, correctCount, wrongCount, unansweredCount, markedCount };
}
