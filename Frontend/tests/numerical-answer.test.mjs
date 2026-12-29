import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areNumericalAnswersEqual,
  isAllowedNumericalInput,
  isNumericalQuestionType,
  isValidNumericalAnswer,
} from '../src/utils/numerical-answer.ts';

test('recognizes numerical question labels and common variants', () => {
  for (const type of ['Numerical', 'Numerical Answer Type', 'NAT', 'integer_answer', 'numeric-value']) {
    assert.equal(isNumericalQuestionType(type), true, type);
  }
  assert.equal(isNumericalQuestionType('Single Correct'), false);
  assert.equal(isNumericalQuestionType(undefined), false);
});

test('allows only numeric input characters and a decimal form while typing', () => {
  for (const value of ['', '-', '.', '-.', '0', '-4', '2.5', '.25', '2.']) {
    assert.equal(isAllowedNumericalInput(value), true, value);
  }
  for (const value of ['1e3', '+2', '1.2.3', '--1', 'abc', '1/2', '1 2']) {
    assert.equal(isAllowedNumericalInput(value), false, value);
  }
});

test('accepts finite signed decimal answers only', () => {
  for (const answer of ['0', '-4', '2.5', '.25', '2.']) {
    assert.equal(isValidNumericalAnswer(answer), true, answer);
  }
  for (const answer of ['', ' ', '.', '-', '+2', '1e-3', '1/2', 'NaN', 'Infinity']) {
    assert.equal(isValidNumericalAnswer(answer), false, answer);
  }
});

test('compares equivalent numeric representations and rejects invalid values', () => {
  assert.equal(areNumericalAnswersEqual('2', '2.0'), true);
  assert.equal(areNumericalAnswersEqual('0.001', '1e-3'), true);
  assert.equal(areNumericalAnswersEqual('2.01', '2'), false);
  assert.equal(areNumericalAnswersEqual('.', '0'), false);
  assert.equal(areNumericalAnswersEqual('2', undefined), false);
});
