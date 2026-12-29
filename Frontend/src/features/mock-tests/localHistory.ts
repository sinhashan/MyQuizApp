import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DailyAnswers } from '../quiz-core/model';
import {
  parseMockTestAttempt, parseMockTestQuiz,
  type MockTestAttempt, type MockTestQuiz,
} from './model';
import { createMockTestRecord } from '../backup/backupModel';
import {
  deleteLocalQuizRecord,
  getLocalQuizRecord,
  listLocalQuizRecords,
  putLocalQuizRecord,
} from '../../services/localQuizData';

const prefix = 'myquiz:mock-test:v1:';
const inMemoryAttempts = new Map<string, MockTestAttempt>();

function userPrefix(userId: string) {
  if (!userId.trim()) throw new Error('Sign in to save mock test history.');
  return `${prefix}${encodeURIComponent(userId)}:`;
}

function resultKey(userId: string, attemptId: string) {
  return `${userPrefix(userId)}result:${encodeURIComponent(attemptId)}`;
}

function draftKey(userId: string, quizId: string) {
  return `${userPrefix(userId)}draft:${encodeURIComponent(quizId)}`;
}

function activeAttemptKey(userId: string, quizId: string) {
  return `${userPrefix(userId)}attempt:${encodeURIComponent(quizId)}`;
}

export async function getMockTestAttemptId(userId: string, quizId: string) {
  const key = activeAttemptKey(userId, quizId);
  const saved = await AsyncStorage.getItem(key);
  if (saved && /^[A-Za-z0-9_-]{10,100}$/.test(saved)) return saved;
  const attemptId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  await AsyncStorage.setItem(key, attemptId);
  return attemptId;
}

export async function saveMockTestAttempt(userId: string, attempt: MockTestAttempt) {
  const previousUpdatedAt = Date.parse(attempt.updatedAt ?? attempt.result.submittedAt);
  const savedAttempt = {
    ...attempt,
    updatedAt: new Date(Math.max(Date.now(), previousUpdatedAt + 1)).toISOString(),
  };
  if (!parseMockTestAttempt(savedAttempt)) throw new Error('This mock test result is invalid and cannot be saved.');
  const key = resultKey(userId, attempt.attemptId);
  inMemoryAttempts.set(key, savedAttempt);
  await Promise.all([
    AsyncStorage.setItem(key, JSON.stringify(savedAttempt)),
    putLocalQuizRecord(userId, createMockTestRecord(savedAttempt, savedAttempt.updatedAt)),
  ]);
  if (inMemoryAttempts.get(key) === savedAttempt) inMemoryAttempts.delete(key);
}

export async function listMockTestAttempts(userId: string) {
  const resultPrefix = `${userPrefix(userId)}result:`;
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(resultPrefix));
  const values = await AsyncStorage.multiGet(keys);
  const records = new Map<string, MockTestAttempt>();
  const localRecords = await listLocalQuizRecords(userId, 'mock-test');
  for (const record of localRecords) {
    if (record.recordType === 'mock-test') records.set(record.recordId, record.payload);
  }
  for (const [key, raw] of values) {
    if (!raw) continue;
    let value: unknown;
    try { value = JSON.parse(raw); } catch { throw new Error('A saved mock test result is corrupted.'); }
    const attempt = parseMockTestAttempt(value);
    if (!attempt) throw new Error('A saved mock test result is invalid.');
    const current = records.get(attempt.attemptId);
    if (!current || Date.parse(attempt.updatedAt ?? attempt.result.submittedAt) >
        Date.parse(current.updatedAt ?? current.result.submittedAt)) {
      records.set(attempt.attemptId, attempt);
    }
  }
  for (const [key, attempt] of inMemoryAttempts) {
    if (key.startsWith(resultPrefix)) {
      const current = records.get(attempt.attemptId);
      if (!current || Date.parse(attempt.updatedAt ?? attempt.result.submittedAt) >
          Date.parse(current.updatedAt ?? current.result.submittedAt)) {
        records.set(attempt.attemptId, attempt);
      }
    }
  }
  return [...records.values()].sort((left, right) =>
    Date.parse(right.result.submittedAt) - Date.parse(left.result.submittedAt));
}

export async function getMockTestAttempt(userId: string, attemptId: string) {
  const key = resultKey(userId, attemptId);
  const cached = inMemoryAttempts.get(key);
  if (cached) return cached;
  const localRecord = await getLocalQuizRecord(userId, 'mock-test', attemptId);
  if (localRecord?.recordType === 'mock-test') return localRecord.payload;
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('This saved mock test is corrupted.'); }
  const attempt = parseMockTestAttempt(value);
  if (!attempt) throw new Error('This saved mock test is invalid.');
  return attempt;
}

export async function deleteMockTestAttempt(userId: string, attemptId: string) {
  await Promise.all([
    AsyncStorage.removeItem(resultKey(userId, attemptId)),
    deleteLocalQuizRecord(userId, 'mock-test', attemptId),
  ]);
  inMemoryAttempts.delete(resultKey(userId, attemptId));
}

export async function saveMockTestDraft(userId: string, quizId: string, answers: DailyAnswers) {
  const selected = Object.fromEntries(Object.entries(answers).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string'));
  await AsyncStorage.setItem(draftKey(userId, quizId), JSON.stringify(selected));
}

export async function loadMockTestDraft(userId: string, quiz: MockTestQuiz): Promise<DailyAnswers> {
  const raw = await AsyncStorage.getItem(draftKey(userId, quiz.id));
  if (!raw) return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Your saved answers are corrupted. Clear them to start again.'); }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Your saved answers are invalid. Clear them to start again.');
  }
  const selected: DailyAnswers = {};
  for (const [questionId, answer] of Object.entries(value)) {
    const question = quiz.questions.find((entry) => entry.id === questionId);
    if (!question || typeof answer !== 'string' || !question.options.includes(answer)) {
      throw new Error('Your saved answers no longer match this test. Clear them to start again.');
    }
    selected[questionId] = answer;
  }
  return selected;
}

export async function clearMockTestDraft(userId: string, quizId: string) {
  await AsyncStorage.multiRemove([draftKey(userId, quizId), activeAttemptKey(userId, quizId)]);
}
