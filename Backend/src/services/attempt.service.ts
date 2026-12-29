import { getBindings } from '../config/env';
import { AttemptRepository } from '../repositories/attempt.repository';
import type { AttemptCategory } from '../config/exam-registry';
export type { AttemptCategory } from '../config/exam-registry';
export const attemptCategories = ['jee', 'neet', 'bitsat', 'comedk', 'cbse'] as const;
import type { CreateAttemptInput } from '../types/attempt.types';
export type { CreateAttemptInput, AttemptResponse, AttemptType } from '../types/attempt.types';
export function createAttempt(userId: string, input: CreateAttemptInput) {
  const bindings = getBindings();
  return new AttemptRepository(bindings.DB, bindings.CONTENT_BUCKET).create(userId, input);
}
export function listAttempts(userId: string, category?: AttemptCategory, page = 1, pageSize = 25) {
  return new AttemptRepository(getBindings().DB, getBindings().CONTENT_BUCKET).list(userId, category, page, pageSize);
}
export function getAttempt(userId: string, id: string) {
  const bindings = getBindings();
  return new AttemptRepository(bindings.DB, bindings.CONTENT_BUCKET).get(userId, id);
}
