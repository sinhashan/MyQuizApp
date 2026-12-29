// Firebase Authentication owns the account and session; Redux mirrors its public profile.

// The app-facing user shape returned by the backend.
export interface User {
  id: string;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  isAnonymous: boolean;
}

export type SocialPlatform = 'Instagram' | 'Telegram' | 'WhatsApp' | 'Snapchat';

export interface SocialProfile {
  platform: SocialPlatform;
  handle: string;
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  initializationError: string | null;
}

export type LoginMethod = 'google' | 'anonymous';
