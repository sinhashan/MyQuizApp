import assert from 'node:assert/strict';
import test from 'node:test';

import { formatQuestionMath } from '../src/utils/question-math.ts';

test('formats CBSE coordination-compound formula markup as readable chemistry', () => {
  assert.equal(
    formatQuestionMath(String.raw`What type of isomerism is shown by complex $\left[\mathrm{Co}\left(\mathrm{NH}_3\right)_5 \mathrm{Cl}_2\right] \mathrm{SO}_4$?`),
    'What type of isomerism is shown by complex [Co(NH₃)₅Cl₂] SO₄?',
  );
});

test('formats superscripts, fractions, roots, and common operators', () => {
  assert.equal(
    formatQuestionMath(String.raw`$x^2 + \frac{1}{\sqrt{2}} \leq 3$`),
    'x² + 1⁄√2 ≤ 3',
  );
});

test('normalizes double-escaped formulas found in the CBSE mathematics files', () => {
  assert.equal(
    formatQuestionMath(String.raw`$\\left(1-\\mathrm{y}^2\\right) \\frac{\\mathrm{d} x}{\\mathrm{dy}}$`),
    '(1-y²) d x⁄dy',
  );
});

test('leaves ordinary question text unchanged', () => {
  const question = 'Explain the difference between a complex and a double salt.';
  assert.equal(formatQuestionMath(question), question);
});

