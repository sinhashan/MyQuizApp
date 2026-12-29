export const socialChallengeDurationMs = 15 * 60 * 1000;

export function getSocialChallengeDeadline(acceptedAt: string): string {
  const timestamp = Date.parse(acceptedAt);
  if (!Number.isFinite(timestamp)) throw new RangeError('Invalid challenge acceptance timestamp.');
  return new Date(timestamp + socialChallengeDurationMs).toISOString();
}

export function isPastSocialChallengeDeadline(deadlineAt: string | null, now = Date.now()): boolean {
  if (!deadlineAt) return true;
  const deadline = Date.parse(deadlineAt);
  return !Number.isFinite(deadline) || now > deadline;
}

export function chooseSocialChallengeWinner(row: {
  senderId: string;
  recipientId: string;
  senderCorrect: number | null;
  recipientCorrect: number | null;
  senderSubmittedAt: string | null;
  recipientSubmittedAt: string | null;
}): string | null {
  if (row.senderCorrect === 1 &&
      (row.recipientCorrect === 0 || (row.recipientCorrect === null && !row.recipientSubmittedAt))) {
    return row.senderId;
  }
  if (row.recipientCorrect === 1 &&
      (row.senderCorrect === 0 || (row.senderCorrect === null && !row.senderSubmittedAt))) {
    return row.recipientId;
  }
  if (row.senderCorrect === 1 && row.recipientCorrect === 1) {
    if (!row.senderSubmittedAt || !row.recipientSubmittedAt) return null;
    if (row.senderSubmittedAt < row.recipientSubmittedAt) return row.senderId;
    if (row.recipientSubmittedAt < row.senderSubmittedAt) return row.recipientId;
  }
  return null;
}
