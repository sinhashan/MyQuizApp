import * as SecureStore from 'expo-secure-store';
import { FirebaseError } from 'firebase/app';

import { getCurrentFirebaseUser, signOutFirebaseUser } from '../firebase';

const storageKey = 'myquiz_anonymous_trial_expiry';

interface AnonymousTrialExpiry {
  userId: string;
  expiresAt: number;
}

const listeners = new Set<(expiry: AnonymousTrialExpiry | null) => void>();
let cachedExpiry: AnonymousTrialExpiry | null = null;
let pendingEnrollment: {
  promise: Promise<void>;
  resolve: () => void;
  count: number;
} | null = null;

function notify(expiry: AnonymousTrialExpiry | null): void {
  for (const listener of listeners) listener(expiry);
}

export async function getAnonymousTrialExpiry(userId: string): Promise<number | null> {
  if (cachedExpiry?.userId === userId) return cachedExpiry.expiresAt;
  try {
    const stored = await SecureStore.getItemAsync(storageKey);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === 'object' &&
      value !== null &&
      'userId' in value &&
      value.userId === userId &&
      'expiresAt' in value &&
      typeof value.expiresAt === 'number' &&
      Number.isSafeInteger(value.expiresAt)
    ) {
      cachedExpiry = { userId, expiresAt: value.expiresAt };
      return value.expiresAt;
    }
    return null;
  } catch (error) {
    console.warn('[auth] Could not restore the guest-session expiration time.', error);
    return null;
  }
}

export async function saveAnonymousTrialExpiry(
  userId: string,
  expiresAt: number,
): Promise<void> {
  const expiry = { userId, expiresAt };
  cachedExpiry = expiry;
  notify(expiry);
  try {
    await SecureStore.setItemAsync(storageKey, JSON.stringify(expiry), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch (error) {
    console.error('[auth] Could not persist the guest-session expiration time.', error);
  }
}

export async function clearAnonymousTrialExpiry(): Promise<void> {
  cachedExpiry = null;
  notify(null);
  try {
    await SecureStore.deleteItemAsync(storageKey);
  } catch (error) {
    console.error('[auth] Could not clear the guest-session expiration time.', error);
  }
}

// Ends a guest session and removes the Firebase anonymous account so failed
// or expired trials never leave orphaned "(anonymous)" users in Firebase.
export async function discardAnonymousSession(): Promise<void> {
  const identity = getCurrentFirebaseUser();
  if (identity?.isAnonymous) {
    try {
      await identity.delete();
    } catch (deleteError) {
      const code = deleteError && typeof deleteError === 'object' && 'code' in deleteError
        ? String((deleteError as FirebaseError).code)
        : '';
      if (code !== 'auth/user-not-found' && code !== 'auth/invalid-credential') {
        console.warn('[auth] The guest account could not be deleted; signing it out instead.', deleteError);
      }
      try {
        if (getCurrentFirebaseUser()?.uid === identity.uid) await signOutFirebaseUser();
      } catch (signOutError) {
        console.error('[auth] Could not end an unregistered guest session.', signOutError);
      }
    }
  } else if (identity) {
    await signOutFirebaseUser();
  }
  await clearAnonymousTrialExpiry();
}

export function subscribeToAnonymousTrialExpiry(
  listener: (expiry: AnonymousTrialExpiry | null) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function beginAnonymousEnrollment(): () => void {
  if (!pendingEnrollment) {
    let resolveEnrollment: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      resolveEnrollment = resolve;
    });
    pendingEnrollment = { promise, resolve: resolveEnrollment, count: 0 };
  }
  const enrollment = pendingEnrollment;
  enrollment.count += 1;
  let finished = false;
  return () => {
    if (finished || pendingEnrollment !== enrollment) return;
    finished = true;
    enrollment.count -= 1;
    if (enrollment.count === 0) {
      pendingEnrollment = null;
      enrollment.resolve();
    }
  };
}

export async function waitForAnonymousEnrollment(): Promise<void> {
  await pendingEnrollment?.promise;
}
