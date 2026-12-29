import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeSocialChallenge } from '../src/features/social/normalize.ts';

const source = {
  kind: 'exam',
  examId: 'JEE_MAIN',
  mode: 'chapter-wise',
  path: 'physics/chapter-1.json',
  questionIndex: 4,
};

function challenge(overrides = {}) {
  return {
    id: 'challenge-1',
    status: 'accepted',
    source,
    role: 'sender',
    opponent: { userId: 'friend-1', username: 'friend', displayName: 'Friend' },
    acceptedAt: '2026-01-01T10:00:00.000Z',
    deadlineAt: '2026-01-01T10:15:00.000Z',
    viewerSubmitted: true,
    viewerSubmittedAt: '2026-01-01T10:04:00.000Z',
    viewerCorrect: true,
    winnerUserId: null,
    submissions: {
      sender: true,
      recipient: false,
      senderAt: '2026-01-01T10:04:00.000Z',
      recipientAt: null,
    },
    result: null,
    createdAt: '2026-01-01T09:00:00.000Z',
    question: { question: 'Choose the correct option' },
    gradable: true,
    ...overrides,
  };
}

test('maps sender view to viewer-relative submission and server deadline fields', () => {
  const result = normalizeSocialChallenge(challenge());

  assert.equal(result.role, 'sender');
  assert.equal(result.submittedByMe, true);
  assert.equal(result.submittedByOpponent, false);
  assert.equal(result.submittedAt, '2026-01-01T10:04:00.000Z');
  assert.equal(result.opponentSubmittedAt, null);
  assert.equal(result.myCorrect, true);
  assert.equal(result.opponentCorrect, null);
  assert.equal(result.deadlineAt, '2026-01-01T10:15:00.000Z');
  assert.equal(result.sourceLabel, 'JEE MAIN · Chapter-wise');
});

test('maps recipient view and completed answer correctness by participant', () => {
  const result = normalizeSocialChallenge(challenge({
    status: 'completed',
    role: 'recipient',
    viewerSubmitted: true,
    viewerSubmittedAt: '2026-01-01T10:05:00.000Z',
    viewerCorrect: false,
    winnerUserId: 'sender-1',
    submissions: {
      sender: true,
      recipient: true,
      senderAt: '2026-01-01T10:04:00.000Z',
      recipientAt: '2026-01-01T10:05:00.000Z',
    },
    result: { senderCorrect: true, recipientCorrect: false },
  }));

  assert.equal(result.role, 'recipient');
  assert.equal(result.submittedByOpponent, true);
  assert.equal(result.opponentSubmittedAt, '2026-01-01T10:04:00.000Z');
  assert.equal(result.myCorrect, false);
  assert.equal(result.opponentCorrect, true);
  assert.equal(result.winnerUserId, 'sender-1');
});
