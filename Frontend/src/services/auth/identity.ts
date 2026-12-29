import type { User } from '../../types/auth.types';
import type { AuthIdentity } from '../firebase';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function cachedIdentity(identity: AuthIdentity): User {
  return {
    id: identity.uid,
    name: identity.displayName,
    email: identity.email,
    avatarUrl: identity.photoURL,
    emailVerified: identity.emailVerified,
    isAnonymous: identity.isAnonymous,
  };
}
