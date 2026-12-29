import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseMockTestAttempt, parseMockTestCalendar, parseMockTestCompletionSummary, parseMockTestQuiz, scoreMockTest,
} from '../src/features/mock-tests/model.ts';

const question = {
  id: 'physics-1',
  type: 'single',
  question: 'Pick the correct answer.',
  options: ['Correct', 'Incorrect'],
  marks: 4,
  wrongMarks: -1,
  questionImages: [],
  correctAnswer: 'Correct',
  explanation: 'A short explanation.',
};

const quiz = {
  id: 'jee_mains-daily-26-12-2026',
  exam: 'JEE_MAINS',
  cadence: 'DAILY',
  date: '26-12-2026',
  quizDate: '2026-12-26',
  title: 'JEE Mains daily mock test',
  durationSeconds: 120,
  questionCount: 1,
  maxScore: 4,
  subjects: ['physics'],
  questions: [question],
};

test('sorts only real manifest dates and rejects impossible dates', () => {
  const calendar = parseMockTestCalendar({
    exam: 'JEE_MAINS',
    cadences: {
      DAILY: { dates: ['25-12-2026', '26-12-2026'] },
      WEEKLY: { dates: [] },
      MONTHLY: { dates: [] },
    },
  }, 'JEE_MAINS');
  assert.deepEqual(calendar.cadences.DAILY.dates, ['26-12-2026', '25-12-2026']);
  assert.throws(() => parseMockTestCalendar({
    exam: 'JEE_MAINS',
    cadences: { DAILY: { dates: ['31-02-2026'] }, WEEKLY: { dates: [] }, MONTHLY: { dates: [] } },
  }, 'JEE_MAINS'));
});

test('keeps answer keys and solutions out of the in-progress quiz shape', () => {
  const current = parseMockTestQuiz(quiz);
  const review = parseMockTestQuiz(quiz, true);
  assert.equal('correctAnswer' in current.questions[0], false);
  assert.equal('explanation' in current.questions[0], false);
  assert.equal(review.questions[0].correctAnswer, 'Correct');
  assert.equal(review.questions[0].explanation, 'A short explanation.');
});

test('scores unanswered and incorrect questions with the exam penalty and floor', () => {
  const review = parseMockTestQuiz(quiz, true);
  assert.deepEqual(scoreMockTest(review, {}), {
    score: 0, maxScore: 4, correctCount: 0, wrongCount: 0, unansweredCount: 1,
  });
  assert.deepEqual(scoreMockTest(review, { 'physics-1': 'Incorrect' }), {
    score: 0, maxScore: 4, correctCount: 0, wrongCount: 1, unansweredCount: 0,
  });
});

test('keeps duration on synced attempts and reads older local summaries', () => {
  const attempt = {
    attemptId: 'attempt-1234567890',
    exam: 'JEE_MAINS',
    cadence: 'DAILY',
    date: '26-12-2026',
    title: quiz.title,
    quiz,
    selected: { 'physics-1': 'Correct' },
    result: {
      score: 4,
      maxScore: 4,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 0,
      submittedAt: '2026-12-26T06:00:00.000Z',
    },
    synced: true,
  };
  assert.equal(parseMockTestAttempt(attempt)?.result.durationSeconds, 0);
  assert.equal(parseMockTestAttempt({
    ...attempt,
    result: { ...attempt.result, durationSeconds: 73 },
  })?.result.durationSeconds, 73);
});

test('accepts a server-scored attempt while its answer key is loaded on demand', () => {
  const saved = parseMockTestQuiz(quiz);
  const attempt = parseMockTestAttempt({
    attemptId: 'attempt-1234567890',
    exam: 'JEE_MAINS',
    cadence: 'DAILY',
    date: '26-12-2026',
    title: quiz.title,
    quiz: saved,
    selected: { 'physics-1': 'Correct' },
    result: {
      score: 4,
      maxScore: 4,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 0,
      submittedAt: '2026-12-26T06:00:00.000Z',
      durationSeconds: 20,
    },
    synced: true,
  });
  assert.ok(attempt);
  assert.equal(attempt.quiz.questions[0].correctAnswer, undefined);
  assert.equal(attempt.result.score, 4);
});

test('preserves mock-test results and any available review keys despite partial or corrected keys', () => {
  const attempt = {
    attemptId: 'attempt-1234567890',
    exam: quiz.exam,
    cadence: quiz.cadence,
    date: quiz.date,
    title: quiz.title,
    quiz: {
      ...quiz,
      questionCount: 2,
      maxScore: 8,
      questions: [
        { ...question, correctAnswer: 'Correct', explanation: 'Answer explanation' },
        {
          id: 'q2',
          type: question.type,
          question: question.question,
          options: question.options,
          marks: question.marks,
          wrongMarks: question.wrongMarks,
          questionImages: [],
        },
      ],
    },
    selected: { [question.id]: 'Correct' },
    result: {
      score: 4,
      maxScore: 8,
      correctCount: 1,
      wrongCount: 0,
      unansweredCount: 1,
      submittedAt: '2025-01-01T12:00:00.000Z',
      durationSeconds: 30,
    },
    synced: true,
  };
  const partialKey = parseMockTestAttempt(attempt);
  assert.equal(partialKey?.quiz.questions[0].correctAnswer, 'Correct');
  assert.equal(partialKey?.quiz.questions[1].correctAnswer, undefined);
  assert.deepEqual(partialKey?.selected, { [question.id]: 'Correct' });

  const staleKey = parseMockTestAttempt({
    ...attempt,
    quiz: {
      ...attempt.quiz,
      questions: attempt.quiz.questions.map((entry) => ({ ...entry, correctAnswer: 'Incorrect' })),
    },
  });
  assert.equal(staleKey?.quiz.questions[0].correctAnswer, 'Incorrect');
  assert.equal(staleKey?.result.score, 4);
});

test('validates a completion summary for the immediate result screen', () => {
  const summary = {
    attemptId: 'attempt-1234567890',
    exam: 'BITSAT',
    cadence: 'DAILY',
    date: '26-12-2026',
    title: 'BITSAT daily mock test',
    completedAt: '2026-12-26T06:00:00.000Z',
    questionCount: 10,
    answeredCount: 8,
    score: 24,
    maxScore: 30,
    correctCount: 6,
    wrongCount: 2,
    unansweredCount: 2,
    durationSeconds: 73,
  };
  assert.deepEqual(parseMockTestCompletionSummary(summary), summary);
  assert.equal(parseMockTestCompletionSummary({ ...summary, unansweredCount: 1 }), null);
});
