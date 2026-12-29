import assert from 'node:assert/strict';
import test from 'node:test';

import { getSocialQuestionReview, gradeSocialQuestion, sanitizeSocialQuestion } from '../src/utils/social-question.ts';

test('sanitizing a question removes answer keys and hidden explanations recursively', () => {
  assert.deepEqual(sanitizeSocialQuestion({
    question: 'Choose an option',
    options: ['A', 'B'],
    correct_answer: 'A',
    explanation: 'Private solution',
    media: [{ image: 'question.png', answer_image: 'answer.png' }],
  }), {
    question: 'Choose an option',
    options: ['A', 'B'],
    media: [{ image: 'question.png' }],
  });
});

test('canonical answer comparison is normalized and unknown formats remain ungradable', () => {
  const question = { question: 'Q', correct_answer: 'Option A' };
  assert.deepEqual(gradeSocialQuestion(question, ' option   a ', true), {
    gradable: true,
    isCorrect: true,
  });
  assert.deepEqual(gradeSocialQuestion(question, 'Option B', true), {
    gradable: true,
    isCorrect: false,
  });
  assert.deepEqual(gradeSocialQuestion({ question: 'Q', solution: '42' }, '42', true), {
    gradable: false,
    isCorrect: null,
  });
  assert.deepEqual(gradeSocialQuestion(question, 'Option A', false), {
    gradable: false,
    isCorrect: null,
  });
});

test('canonical option metadata grades server-provided single and multiple choice keys', () => {
  const question = {
    question: 'Choose',
    options: [
      { id: 'alpha', text: 'First', isCorrect: true },
      { id: 'beta', text: 'Second', isCorrect: false },
      { id: 'gamma', text: 'Third', isCorrect: true },
    ],
  };
  assert.deepEqual(gradeSocialQuestion(question, 'C, A', true), {
    gradable: true,
    isCorrect: true,
  });

  test('completed challenge review reveals answer key and explanation separately from sanitized question', () => {
    const question = {
      question: 'Choose',
      options: [
        { id: 'alpha', text: 'First', isCorrect: true },
        { id: 'beta', text: 'Second', isCorrect: false },
      ],
      explanation: '<p>First is correct.</p>',
    };
    assert.deepEqual(getSocialQuestionReview(question), {
      correctAnswer: 'A',
      explanation: '<p>First is correct.</p>',
    });
    assert.deepEqual(sanitizeSocialQuestion(question), {
      question: 'Choose',
      options: [{ id: 'alpha', text: 'First' }, { id: 'beta', text: 'Second' }],
    });
  });
  assert.deepEqual(gradeSocialQuestion(question, 'A, B', true), {
    gradable: true,
    isCorrect: false,
  });
});
