export interface AuthUser {
  id: string;
  provider: 'google.com' | 'password' | 'anonymous';
  avatarUrl?: string | null;
}
