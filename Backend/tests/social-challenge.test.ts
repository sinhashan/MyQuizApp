import assert from 'node:assert/strict';
import test from 'node:test';

import {
  chooseSocialChallengeWinner,
  getSocialChallengeDeadline,
  isPastSocialChallengeDeadline,
} from '../src/utils/social-challenge.ts';

test('challenge deadline is 15 minutes after server acceptance time', () => {
  const acceptedAt = '2026-12-12T00:00:00.000Z';
  const deadlineAt = getSocialChallengeDeadline(acceptedAt);
  assert.equal(deadlineAt, '2026-12-12T00:15:00.000Z');
  assert.equal(isPastSocialChallengeDeadline(deadlineAt, Date.parse(deadlineAt)), false);
  assert.equal(isPastSocialChallengeDeadline(deadlineAt, Date.parse(deadlineAt) + 1), true);
});

test('challenge winner prefers correctness, then earliest server submission, else tie', () => {
  const base = {
    senderId: 'sender',
    recipientId: 'recipient',
    senderSubmittedAt: '2026-12-12T00:01:00.000Z',
    recipientSubmittedAt: '2026-12-12T00:02:00.000Z',
  };
  assert.equal(chooseSocialChallengeWinner({
    ...base,
    senderCorrect: 0,
    recipientCorrect: 1,
  }), 'recipient');
  assert.equal(chooseSocialChallengeWinner({
    ...base,
    senderCorrect: 1,
    recipientCorrect: 1,
  }), 'sender');
  assert.equal(chooseSocialChallengeWinner({
    ...base,
    senderCorrect: 0,
    recipientCorrect: 0,
  }), null);
  assert.equal(chooseSocialChallengeWinner({
    ...base,
    senderCorrect: 1,
    recipientCorrect: null,
  }), null);
  assert.equal(chooseSocialChallengeWinner({
    ...base,
    senderCorrect: 1,
    recipientCorrect: null,
    recipientSubmittedAt: null,
  }), 'sender');
});
