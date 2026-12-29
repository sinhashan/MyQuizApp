import assert from 'node:assert/strict';
import test from 'node:test';
import { assignOptionImages } from '../src/utils/option-images.ts';

test('maps flat option images to choices in order when counts match', () => {
  assert.deepEqual(assignOptionImages([[], [], [], []], ['a.png', 'b.png', 'c.png', 'd.png']), [
    ['a.png'],
    ['b.png'],
    ['c.png'],
    ['d.png'],
  ]);
});

test('keeps explicit option image groups and avoids guessing on mismatched counts', () => {
  assert.deepEqual(assignOptionImages([['inline.png'], []], ['a.png', 'b.png', 'c.png']), [
    ['inline.png'],
    [],
  ]);
});
