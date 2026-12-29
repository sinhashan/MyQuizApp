import type { AuthUser } from '../types/auth.types';

export function supportedFirebaseProvider(provider: unknown): AuthUser['provider'] | null {
  if (provider === 'google.com' || provider === 'password' || provider === 'anonymous') {
    return provider;
  }
  return null;
}
