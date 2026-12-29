import type { QuestionChallengeSource, SocialChallenge } from './types';

export interface BackendSocialChallenge {
  id: string;
  status: SocialChallenge['status'];
  source: QuestionChallengeSource;
  role: 'sender' | 'recipient';
  opponent: SocialChallenge['opponent'];
  sender: SocialChallenge['sender'];
  recipient: SocialChallenge['recipient'];
  acceptedAt: string | null;
  deadlineAt: string | null;
  viewerSubmitted: boolean;
  viewerSubmittedAt: string | null;
  viewerCorrect: boolean | null;
  winnerUserId: string | null;
  submissions: {
    sender: boolean;
    recipient: boolean;
    senderAt: string | null;
    recipientAt: string | null;
    senderAnswer: string | null;
    recipientAnswer: string | null;
  };
  result: {
    senderCorrect: boolean | null;
    recipientCorrect: boolean | null;
  } | null;
  createdAt: string;
  completedAt: string | null;
  question?: Record<string, unknown>;
  gradable?: boolean;
  review?: SocialChallenge['review'];
}

function challengeSourceLabel(source: QuestionChallengeSource): string {
  if (source.kind === 'ncert-exercise') {
    const subject = source.subject === 'MATHEMATICS'
      ? 'Maths'
      : source.subject[0] + source.subject.slice(1).toLowerCase();
    return `NCERT · Class ${source.classLevel} · ${subject}`;
  }
  if (source.kind === 'cbse') return 'CBSE practice';
  const exam = source.examId.replace(/[_-]+/g, ' ');
  const mode = source.mode === 'year-wise' ? 'Year-wise' : 'Chapter-wise';
  return `${exam} · ${mode}`;
}

export function normalizeSocialChallenge(challenge: BackendSocialChallenge): SocialChallenge {
  const opponentSubmittedAt = challenge.role === 'sender'
    ? challenge.submissions.recipientAt
    : challenge.submissions.senderAt;
  const opponentCorrect = challenge.result
    ? challenge.role === 'sender'
      ? challenge.result.recipientCorrect
      : challenge.result.senderCorrect
    : null;
  return {
    id: challenge.id,
    status: challenge.status,
    role: challenge.role,
    opponent: challenge.opponent,
    sender: challenge.sender,
    recipient: challenge.recipient,
    source: challenge.source,
    title: 'Practice question',
    sourceLabel: challengeSourceLabel(challenge.source),
    createdAt: challenge.createdAt,
    completedAt: challenge.completedAt,
    acceptedAt: challenge.acceptedAt,
    deadlineAt: challenge.deadlineAt,
    submittedByMe: challenge.viewerSubmitted,
    submittedByOpponent: challenge.role === 'sender'
      ? challenge.submissions.recipient
      : challenge.submissions.sender,
    opponentSubmittedAt,
    submittedAt: challenge.viewerSubmittedAt,
    myCorrect: challenge.viewerCorrect,
    opponentCorrect,
    winnerUserId: challenge.winnerUserId,
    senderAnswer: challenge.submissions.senderAnswer,
    recipientAnswer: challenge.submissions.recipientAnswer,
    question: challenge.question,
    gradable: challenge.gradable,
    review: challenge.review,
  };
}
