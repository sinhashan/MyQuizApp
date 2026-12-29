import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStudySections,
  collectStudyQuestions,
  formatStudyText,
  legacyStudyBookId,
  questionProgress,
} from '../src/features/study/model.ts';

test('collects nested questions and preserves difficulty or source section names', () => {
  const questions = collectStudyQuestions({
    Exercises: {
      'Basic Questions': {
        'Question 1': { question: 'Choose one' },
      },
      'Advanced Questions': {
        'Question 2': { question: 'Explain this' },
      },
    },
  });

  assert.equal(questions.length, 2);
  assert.equal(questions[0].section, 'Basic Questions');
  assert.equal(questions[1].section, 'Advanced Questions');
  assert.deepEqual(questions.map((question) => question.number), ['Question 1', 'Question 2']);
  assert.equal(questionProgress(questions, {
    [questions[0].id]: { solved: true, selectedOption: null, isCorrect: null, answerShown: false, solutionShown: false },
  }).percent, 50);
});

test('uses explicit difficulty labels and formats common textbook math syntax', () => {
  const questions = collectStudyQuestions({
    Exercises: {
      Basic: {
        'Question 1': { question: 'Find x' },
      },
    },
  });
  assert.equal(questions[0].section, 'Basic');
  assert.equal(formatStudyText('frac{1}{2} + sqrt{3}'), '(1)⁄(2) + √(3)');
});

test('preserves every nested section and context in the source hierarchy', () => {
  const sections = buildStudySections({
    Exercises: {
      context: 'Choose the correct answer.',
      'Single Correct Option': {
        Trigonometry: {
          context: 'Use the identities below.',
          'Question 1': { question: 'Evaluate sin(pi/2).' },
        },
      },
    },
  });

  assert.equal(sections[0].title, 'Exercises');
  assert.equal(sections[0].context, 'Choose the correct answer.');
  assert.equal(sections[0].children[0].title, 'Single Correct Option');
  assert.equal(sections[0].children[0].children[0].context, 'Use the identities below.');
  assert.equal(sections[0].children[0].children[0].questions[0].path.join(' / '),
    'Exercises / Single Correct Option / Trigonometry / Question 1');
  assert.equal(sections[0].children[0].children[0].questions[0].section, 'Trigonometry');
});

test('formats nested textbook expressions without losing their grouping', () => {
  assert.equal(
    formatStudyText('frac{frac{a}{b}}{sqrt{c}} + int{0}{1}{x^(2)} + vec{AB} + hat{x} + \\pi'),
    '((a)⁄(b))⁄(√(c)) + ∫₀¹ x² + AB⃗ + x̂ + π',
  );
  assert.equal(formatStudyText('spin + 2 times pi'), 'spin + 2 × π');
});

test('maps the renamed physics book to its previous progress identity', () => {
  assert.equal(legacyStudyBookId('Physics_DC_Pandey'), 'DC_Pandey_Book');
  assert.equal(legacyStudyBookId('another-book'), null);
});

