import assert from 'node:assert/strict';
import test from 'node:test';
import { getAttemptCategory } from '../src/config/exam-registry.ts';

test('keeps BITSAT and COMEDK distinct from the broad JEE catalog grouping', () => {
  assert.equal(getAttemptCategory('exam', 'bitsat'), 'bitsat');
  assert.equal(getAttemptCategory('exam', 'comedk'), 'comedk');
  assert.equal(getAttemptCategory('exam', 'jee-mains'), 'jee');
  assert.equal(getAttemptCategory('exam', 'neet'), 'neet');
  assert.equal(getAttemptCategory('cbse', null), 'cbse');
});
