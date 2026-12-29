import { isAxiosError } from 'axios';
import { apiClient } from '../../services/api/apiClient';
import { normalizeSocialChallenge } from './normalize';
import type { BackendSocialChallenge } from './normalize';
import type {
  LeaderboardEntry,
  LeaderboardPeriod,
  QuestionChallengeSource,
  SocialChallenge,
  SocialFriend,
  SocialInterest,
  SocialProfile,
  SocialRequest,
  SocialRequestList,
  SocialUser,
} from './types';

export interface SocialSearchInput {
  username?: string;
  interests: SocialInterest[];
}

async function request<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (failure) {
    if (isAxiosError(failure)) {
      const body: unknown = failure.response?.data;
      if (typeof body === 'object' && body !== null && 'error' in body) {
        const apiError = body.error;
        if (typeof apiError === 'object' && apiError !== null &&
            'message' in apiError && typeof apiError.message === 'string') {
          throw new Error(apiError.message);
        }
      }
      if (!failure.response) throw new Error('Could not reach Social. Check your connection and retry.');
    }
    throw failure;
  }
}

export async function getSocialProfile(): Promise<SocialProfile | null> {
  return request(async () => {
    const { data } = await apiClient.get<{ profile: SocialProfile | null }>('/social/profile');
    return data.profile;
  });
}

export async function saveSocialProfile(profile: {
  username: string;
  displayName: string;
  interests: SocialInterest[];
  socialPlatform: SocialProfile['socialPlatform'];
  socialHandle: string | null;
  shareSocialProfile: boolean;
}): Promise<SocialProfile> {
  return request(async () => {
    const { data } = await apiClient.patch<{ profile: SocialProfile }>('/social/profile', profile);
    return data.profile;
  });
}

export async function searchSocialUsers(input: SocialSearchInput): Promise<SocialUser[]> {
  return request(async () => {
    const { data } = await apiClient.get<{ results: SocialUser[] }>('/social/search', {
      params: {
        ...(input.username ? { username: input.username } : {}),
        ...(input.interests.length ? { interests: input.interests.join(',') } : {}),
      },
    });
    return data.results;
  });
}

export async function listSocialFriends(): Promise<SocialFriend[]> {
  return request(async () => {
    const { data } = await apiClient.get<{ friends: SocialFriend[] }>('/social/friends');
    return data.friends.map((friend) => ({ ...friend, relationship: 'friend' }));
  });
}

export async function removeSocialFriend(friendId: string): Promise<void> {
  return request(async () => {
    await apiClient.delete(`/social/friends/${encodeURIComponent(friendId)}`);
  });
}

export async function listSocialRequests(): Promise<SocialRequestList> {
  return request(async () => {
    const { data } = await apiClient.get<SocialRequestList>('/social/requests');
    return {
      ...data,
      requests: data.requests.filter((item) => item.status === 'pending'),
    };
  });
}

export async function createFriendRequest(username: string): Promise<void> {
  return request(async () => { await apiClient.post('/social/requests', { username }); });
}

export async function updateFriendRequest(
  requestId: string,
  action: 'accept' | 'decline' | 'cancel',
): Promise<void> {
  return request(async () => { await apiClient.patch(`/social/requests/${encodeURIComponent(requestId)}`, { action }); });
}

export async function listSocialChallenges(): Promise<SocialChallenge[]> {
  return request(async () => {
    const { data } = await apiClient.get<{ challenges: BackendSocialChallenge[] }>('/social/challenges');
    return data.challenges.map(normalizeSocialChallenge);
  });
}

export async function listSocialChallengeHistory(): Promise<SocialChallenge[]> {
  return request(async () => {
    const { data } = await apiClient.get<{ challenges: BackendSocialChallenge[] }>('/social/challenges/history');
    return data.challenges.map(normalizeSocialChallenge);
  });
}

export async function createSocialChallenge(
  username: string,
  source: QuestionChallengeSource,
): Promise<SocialChallenge> {
  return request(async () => {
    const { data } = await apiClient.post<{ challenge: BackendSocialChallenge }>('/social/challenges', {
      username,
      source,
    });
    return normalizeSocialChallenge(data.challenge);
  });
}

export async function getSocialChallenge(id: string): Promise<SocialChallenge> {
  return request(async () => {
    const { data } = await apiClient.get<{ challenge: BackendSocialChallenge }>(
      `/social/challenges/${encodeURIComponent(id)}`,
    );
    return normalizeSocialChallenge(data.challenge);
  });
}

export async function actOnSocialChallenge(
  id: string,
  action: 'accept' | 'decline' | 'cancel',
): Promise<SocialChallenge> {
  return request(async () => {
    const { data } = await apiClient.post<{ challenge: BackendSocialChallenge }>(
      `/social/challenges/${encodeURIComponent(id)}/${action}`,
    );
    return normalizeSocialChallenge(data.challenge);
  });
}

export async function submitSocialChallenge(
  id: string,
  answer: string,
): Promise<SocialChallenge> {
  return request(async () => {
    const { data } = await apiClient.post<{ challenge: BackendSocialChallenge }>(
      `/social/challenges/${encodeURIComponent(id)}/submit`,
      { answer },
    );
    return normalizeSocialChallenge(data.challenge);
  });
}

export async function awardPracticeAnswer(
  source: QuestionChallengeSource,
  answer: string,
): Promise<{ correct: boolean | null; gradable: boolean; pointsAwarded: number }> {
  return request(async () => {
    const { data } = await apiClient.post<{
      result: { correct: boolean | null; gradable: boolean; pointsAwarded: number };
    }>(
      '/social/practice/score',
      { source, answer },
    );
    return data.result;
  });
}

export async function getSocialLeaderboard(
  period: LeaderboardPeriod,
): Promise<{ entries: LeaderboardEntry[]; myRank: number | null; myPoints: number; myChallengePoints: number }> {
  return request(async () => {
    const { data } = await apiClient.get<{
      leaderboard: LeaderboardEntry[];
      period: LeaderboardPeriod;
      viewer: { rank: number | null; points: number; challengePoints: number };
    }>('/social/leaderboard', { params: { period } });
    return {
      entries: data.leaderboard,
      myRank: data.viewer.rank,
      myPoints: data.viewer.points,
      myChallengePoints: data.viewer.challengePoints,
    };
  });
}
