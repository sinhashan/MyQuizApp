import assert from 'node:assert/strict';
import test from 'node:test';

import { parseQuizReview } from '../src/features/quiz-core/model.ts';

const quiz = {
  id: 'daily-2026-01-01',
  kind: 'daily',
  title: 'Series mock test',
  quizDate: '2026-01-01',
  publishAt: '2025-12-31T18:30:00.000Z',
  expiresAt: '2026-01-01T18:30:00.000Z',
  questions: [{
    id: 'physics-q1',
    type: 'single',
    question: 'Choose the correct option.',
    options: ['A', 'B'],
    marks: 1,
    correctAnswer: 'B',
  }],
  questionCount: 1,
  maxScore: 1,
  durationSeconds: 3600,
};

test('parses an expired mock review using its answer key without a result or selected answers', () => {
  const review = parseQuizReview({
    result: null,
    answersAvailable: false,
    selectedAnswers: null,
    quiz,
  }, quiz.id);

  assert.equal(review.result, null);
  assert.equal(review.answersAvailable, false);
  assert.equal(review.quiz.questions[0].correctAnswer, 'B');
});

test('rejects server-selected answers without a retained result summary', () => {
  assert.throws(() => parseQuizReview({
    result: null,
    answersAvailable: true,
    selectedAnswers: [{ questionId: 'physics-q1', selectedAnswer: 'A' }],
    quiz,
  }, quiz.id));
});
