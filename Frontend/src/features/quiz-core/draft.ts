import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DailyAnswers, DailyQuiz } from './model';

function draftKey(userId: string, quizId: string): string {
  return `daily-mock:v1:${encodeURIComponent(userId)}:${encodeURIComponent(quizId)}`;
}

export async function loadMockTestDraft(userId: string, quiz: DailyQuiz): Promise<DailyAnswers> {
  const raw = await AsyncStorage.getItem(draftKey(userId, quiz.id));
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Saved answers are invalid. Clear this test draft and retry.');
  }
  const allowed = new Map(quiz.questions.map((question) => [question.id, new Set(question.options)]));
  const answers: DailyAnswers = {};
  for (const [questionId, answer] of Object.entries(parsed)) {
    const options = allowed.get(questionId);
    if (!options || typeof answer !== 'string' || !options.has(answer)) {
      throw new Error('Saved answers no longer match this test. Clear this test draft and retry.');
    }
    answers[questionId] = answer;
  }
  return answers;
}

export function saveMockTestDraft(userId: string, quizId: string, answers: DailyAnswers): Promise<void> {
  return AsyncStorage.setItem(draftKey(userId, quizId), JSON.stringify(answers));
}

export function clearMockTestDraft(userId: string, quizId: string): Promise<void> {
  return AsyncStorage.removeItem(draftKey(userId, quizId));
}
