export type SocialInterest = 'Physics' | 'Maths' | 'Biology';

export interface SocialProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  interests: SocialInterest[];
  socialPlatform: 'Instagram' | 'Telegram' | 'WhatsApp' | 'Snapchat' | null;
  socialHandle: string | null;
  shareSocialProfile: boolean;
  updatedAt: string;
}

export interface SocialUser {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  interests: SocialInterest[];
  relationship: 'none' | 'incoming' | 'outgoing' | 'friend';
  requestId?: string;
  socialProfile?: SocialFriendContact | null;
}

export interface SocialUserSummary {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface SocialFriendContact {
  platform: 'Instagram' | 'Telegram' | 'WhatsApp' | 'Snapchat' | null;
  handle: string | null;
}

export interface SocialRequest {
  id: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  direction: 'incoming' | 'outgoing';
  user: SocialUserSummary;
  createdAt: string;
  updatedAt: string;
}

export interface SocialRequestList {
  requests: SocialRequest[];
  quotaRemaining: number;
}

export interface SocialFriend extends SocialUserSummary {
  interests: SocialInterest[];
  socialProfile: SocialFriendContact | null;
  friendsSince: string;
  relationship: 'friend';
}

export type ChallengeStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'completed'
  | 'expired';

export type QuestionChallengeSource =
  | {
      kind: 'exam';
      examId: string;
      mode: 'year-wise' | 'chapter-wise';
      path: string;
      questionIndex: number;
    }
  | { kind: 'cbse'; path: string; questionIndex: number }
  | {
      kind: 'ncert-exercise';
      subject: 'CHEMISTRY' | 'PHYSICS' | 'MATHEMATICS' | 'BIOLOGY';
      classLevel: '11' | '12';
      file: string;
      questionIndex: number;
    };

export interface SocialChallenge {
  id: string;
  status: ChallengeStatus;
  role: 'sender' | 'recipient';
  opponent: SocialUserSummary;
  sender: SocialUserSummary;
  recipient: SocialUserSummary;
  source: QuestionChallengeSource;
  title: string;
  sourceLabel: string;
  createdAt: string;
  completedAt: string | null;
  acceptedAt: string | null;
  deadlineAt: string | null;
  submittedByMe: boolean;
  submittedByOpponent: boolean;
  opponentSubmittedAt: string | null;
  submittedAt: string | null;
  myCorrect: boolean | null;
  opponentCorrect: boolean | null;
  winnerUserId: string | null;
  senderAnswer: string | null;
  recipientAnswer: string | null;
  question?: Record<string, unknown>;
  gradable?: boolean;
  review?: {
    correctAnswer: string | null;
    explanation: string | null;
  };
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  points: number;
  challengePoints: number;
}

export type LeaderboardPeriod = 'daily' | 'weekly' | 'monthly' | 'challenges';
