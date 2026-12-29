import {
  Platform,
} from 'react-native';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import { FirebaseError } from 'firebase/app';
import { isAxiosError } from 'axios';

import type { SocialPlatform, SocialProfile, User } from '../types/auth.types';
import { appConstants } from '../constants/appConstants';
import { apiClient } from './api/apiClient';
import {
  createEmailPasswordAccount,
  deleteCurrentFirebaseUser,
  getCurrentFirebaseUser,
  refreshEmailVerification,
  sendEmailVerificationLink,
  sendPasswordReset,
  signInWithEmailPassword,
  signInFirebaseAnonymously,
  signInWithGoogleIdToken,
  signOutFirebaseUser,
  updateCurrentFirebaseProfile,
} from './firebase';
import { cachedIdentity } from './auth/identity';
import { unregisterPushDevice } from './pushNotifications';
import { endpoints } from './api/endpoints';
import {
  beginAnonymousEnrollment,
  clearAnonymousTrialExpiry,
  discardAnonymousSession,
  saveAnonymousTrialExpiry,
} from './auth/anonymousSession';

const socialPlatforms: SocialPlatform[] = ['Instagram', 'Telegram', 'WhatsApp', 'Snapchat'];
const pendingEmailAccountKey = 'myquiz_pending_email_account';

interface PendingEmailAccount {
  name: string;
  email: string;
  phone: string;
}

async function savePendingEmailAccount(account: PendingEmailAccount): Promise<void> {
  await SecureStore.setItemAsync(pendingEmailAccountKey, JSON.stringify(account), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function loadPendingEmailAccount(): Promise<PendingEmailAccount | null> {
  const stored = await SecureStore.getItemAsync(pendingEmailAccountKey);
  if (!stored) return null;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    await clearPendingEmailAccount();
    return null;
  }
  if (
    typeof value === 'object' && value !== null &&
    'name' in value && typeof value.name === 'string' &&
    'email' in value && typeof value.email === 'string' &&
    'phone' in value && typeof value.phone === 'string'
  ) return { name: value.name, email: value.email, phone: value.phone };
  return null;
}

async function clearPendingEmailAccount(): Promise<void> {
  await SecureStore.deleteItemAsync(pendingEmailAccountKey);
}

function isPasswordIdentity(identity: {
  providerId?: string;
  providerData?: Array<{ providerId?: string }>;
}): boolean {
  return identity.providerId === 'password' ||
    identity.providerData?.some((provider) => provider.providerId === 'password') === true;
}

function isSocialPlatform(value: unknown): value is SocialPlatform {
  return typeof value === 'string' && socialPlatforms.some((platform) => platform === value);
}

function firebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code);
    // The native SDK prefixes codes with "auth/"; normalize both shapes.
    if (code.startsWith('auth/')) return code;
    const lastSegment = code.split('/').pop();
    return lastSegment ? `auth/${lastSegment}` : code;
  }
  return '';
}

// The native SDK can throw a raw string or an object whose message is the
// error text itself (for example "No user currently signed in."). Map those
// to friendly text so technical codes never reach the screen.
function friendlyAuthMessage(error: unknown): string | null {
  const code = firebaseErrorCode(error);
  if (code) {
    const messages: Record<string, string> = {
      'auth/no-current-user': 'Your session ended. Please log in again.',
      'auth/user-not-found': 'That email or password is not correct. Please try again.',
      'auth/invalid-credential': 'That email or password is not correct. Please try again.',
      'auth/wrong-password': 'That email or password is not correct. Please try again.',
      'auth/email-already-in-use': 'This email is already registered. Try logging in instead.',
      'auth/invalid-email': 'That email address does not look right. Please check it.',
      'auth/weak-password': 'Please choose a longer password with at least 6 characters.',
      'auth/user-disabled': 'This account is no longer active. Please contact support.',
      'auth/too-many-requests': 'Too many attempts. Please wait a little while and try again.',
      'auth/operation-not-allowed': 'This sign-in method is not set up yet. Please try again later.',
      'auth/app-not-authorized': 'This app is not set up for signing in yet. Please try again later.',
      'auth/network-request-failed': 'Please check your internet connection and try again.',
      'auth/requires-recent-login': 'Please log in again first, then tap the button to get the link.',
      'auth/internal-error': 'Something went wrong on our side. Please try again.',
    };
    if (messages[code]) return messages[code];
  }
  if (typeof error === 'string') {
    const text = error.trim().toLowerCase();
    if (text.includes('no user currently signed in') || text.includes('no-current-user')) {
      return 'Your session ended. Please log in again.';
    }
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message).trim().toLowerCase();
    if (message.includes('no user currently signed in') || message.includes('no-current-user')) {
      return 'Your session ended. Please log in again.';
    }
  }
  return null;
}

function errorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const responseData: unknown = error.response?.data;
    if (
      typeof responseData === 'object' &&
      responseData !== null &&
      'error' in responseData &&
      typeof responseData.error === 'object' &&
      responseData.error !== null &&
      'message' in responseData.error &&
      typeof responseData.error.message === 'string'
    ) return responseData.error.message;
  }
  const code = firebaseErrorCode(error);
  const friendly = friendlyAuthMessage(error);
  if (friendly) return friendly;
  const authMessages: Record<string, string> = {
    'auth/email-already-in-use': 'This email is already registered. Try logging in instead.',
    'auth/invalid-email': 'That email address does not look right. Please check it.',
    'auth/weak-password': 'Please choose a longer password with at least 6 characters.',
    'auth/invalid-credential': 'That email or password is not correct. Please try again.',
    'auth/wrong-password': 'That email or password is not correct. Please try again.',
    'auth/user-not-found': 'That email or password is not correct. Please try again.',
    'auth/user-disabled': 'This account is no longer active. Please contact support.',
    'auth/too-many-requests': 'Too many attempts. Please wait a little while and try again.',
    'auth/operation-not-allowed': 'This sign-in method is not set up yet. Please try again later.',
    'auth/app-not-authorized': 'This app is not set up for signing in yet. Please try again later.',
    'auth/network-request-failed': 'Please check your internet connection and try again.',
    'auth/requires-recent-login': 'Please log in again first, then tap the button to get the link.',
  };
  if (authMessages[code]) return authMessages[code];
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message);
    if (message) return message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}

export async function loginWithGoogle(idToken: string): Promise<void> {
  await signInWithGoogleIdToken(idToken);
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(email: string): string {
  const trimmed = email.trim();
  if (!trimmed) throw new Error('Please enter your email address.');
  if (!emailPattern.test(trimmed)) throw new Error('That email address does not look right. Please check it.');
  return trimmed.toLowerCase();
}

function validatePassword(password: string): string {
  if (password.length < 6) {
    throw new Error('Please choose a password with at least 6 characters.');
  }
  return password;
}

// Creates the Firebase account, stores the display name, and sends the
// verification email. The caller must confirm the link before logging in.
export async function signUpWithEmail(fields: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
}): Promise<void> {
  const name = fields.name.trim();
  if (!name) throw new Error('Please enter your name.');
  if (name.length > 100) throw new Error('Your name is too long. Please use a shorter name.');
  const email = validateEmail(fields.email);
  const password = validatePassword(fields.password);
  if (fields.password !== fields.confirmPassword) {
    throw new Error('The two passwords do not match. Please check them.');
  }
  const phone = `+91${fields.phone.trim()}`;
  if (!/^\+91\d{10}$/.test(phone)) {
    throw new Error('Please enter your 10-digit phone number.');
  }

  await clearPendingEmailAccount();
  await savePendingEmailAccount({ name, email, phone });
  let identity;
  try {
    identity = await createEmailPasswordAccount(email, password, name);
  } catch (error) {
    await clearPendingEmailAccount();
    throw error;
  }
  const sent = await sendEmailVerificationLink(identity);
  if (!sent) {
    // The account exists but the link could not be sent; the user can resend
    // from the verification screen after signing in.
    console.warn('[auth] The verification email could not be sent right after sign-up.');
  }
}

// Signs in with email and password. Throws a friendly error when the account
// has not confirmed its email yet so the app can show the verification screen.
export async function loginWithEmail(fields: {
  email: string;
  password: string;
}): Promise<{ emailVerified: boolean }> {
  const email = validateEmail(fields.email);
  const password = validatePassword(fields.password);
  const identity = await signInWithEmailPassword(email, password);
  if (!identity.emailVerified) return { emailVerified: false };

  try {
    const status = await apiClient.post<{ registered: boolean }>(endpoints.accountStatus);
    if (!status.data.registered) {
      await signOutFirebaseUser();
      throw new Error('This account is not ready yet. Please create the account again or contact support.');
    }

  } catch (error) {
    if (error instanceof Error && error.message.includes('not ready yet')) throw error;
    await signOutFirebaseUser().catch(() => undefined);
    throw error;
  }
  return { emailVerified: true };
}

export async function forgotPassword(email: string): Promise<void> {
  const normalizedEmail = validateEmail(email);
  try {
    await sendPasswordReset(normalizedEmail);
  } catch (error) {
    // Do not reveal whether an account exists. Firebase may return
    // user-not-found for an unknown email; show the same success state.
    if (firebaseErrorCode(error) === 'auth/user-not-found') return;
    throw error;
  }
}

// Sends (or resends) the verification email for the signed-in account.
export async function resendVerificationEmail(): Promise<void> {
  const identity = getCurrentFirebaseUser();
  if (!identity) {
    // The session was lost (for example after a failed account delete). Send
    // the user back to the login screen instead of showing a raw error.
    throw new Error('Your session ended. Please log in again, then tap the button to get a new link.');
  }
  try {
    const sent = await sendEmailVerificationLink(identity);
    if (!sent) {
      throw new Error('Please log in again first, then tap the button to get the link.');
    }
  } catch (error) {
    // A lost session (auth/no-current-user) means the account was removed or
    // the app restarted mid-flow. Clear the stale session so the next tap
    // starts clean instead of failing forever.
    if (firebaseErrorCode(error) === 'auth/no-current-user') {
      await signOutFirebaseUser().catch(() => undefined);
      await clearPendingEmailAccount();
      throw new Error('Your session ended. Please log in again, then tap the button to get a new link.');
    }
    throw error;
  }
}

// Re-checks with Firebase whether the verification link has been clicked.
export async function checkEmailVerified(): Promise<boolean> {
  const identity = getCurrentFirebaseUser();
  if (!identity) {
    throw new Error('Your session ended. Please log in again to continue.');
  }
  let refreshed;
  try {
    refreshed = await refreshEmailVerification(identity);
  } catch (error) {
    // A lost session (auth/no-current-user) means the account was removed or
    // the app restarted mid-flow. Clear the stale session so the next tap
    // starts clean instead of failing forever.
    if (firebaseErrorCode(error) === 'auth/no-current-user') {
      await signOutFirebaseUser().catch(() => undefined);
      await clearPendingEmailAccount();
      throw new Error('Your session ended. Please log in again to continue.');
    }
    throw error;
  }
  if (!refreshed.emailVerified) return false;

  const pending = await loadPendingEmailAccount();
  if (!pending) return true;
  if (pending.email !== (refreshed.email ?? '').trim().toLowerCase()) {
    throw new Error('This account does not match the email you started creating.');
  }
  try {
    await apiClient.post(endpoints.account, {
      email: pending.email,
      phone: pending.phone,
      name: pending.name,
    });
    await clearPendingEmailAccount();
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 409) {
      // The email or phone belongs to another account. Remove this account so
      // it can never be used, then tell the user to log in with the original.
      try {
        await deleteCurrentFirebaseUser();
      } catch {
        // Deleting can require a recent login; signing out is enough because
        // the auth bootstrap blocks unverified accounts anyway.
        await signOutFirebaseUser();
      }
      await clearPendingEmailAccount();
      throw new Error('This email or phone is already registered with another account. Please log in with that account instead.');
    }
    throw error;
  }
  await refreshed.getIdToken(true);
  return true;
}

export async function loginWithAnonymous(): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Guest sign-in is available in the Android and iOS apps only.');
  }
  const deviceId = await getStableDeviceId();
  // Ask the backend first so a device that already used its one-time trial
  // never creates a Firebase anonymous account at all.
  try {
    const preview = await apiClient.post<{ available: boolean }>(
      endpoints.anonymousSessionPreview,
      { deviceId },
    );
    if (preview.data.available === false) {
      throw new Error('A guest session is already running on this device. Please wait for it to finish, or create an account.');
    }
  } catch (error) {
    // A definitive "not available" answer must stop the flow; other preview
    // failures (offline, 5xx) fall through — the claim endpoint still enforces.
    if (isAxiosError(error) && error.response && error.response.status < 500) {
      throw new Error('A guest session is already running on this device. Please wait for it to finish, or create an account.');
    }
    console.warn('[auth] Guest availability check is unavailable; continuing with sign-up.', error);
  }

  const finishEnrollment = beginAnonymousEnrollment();
  try {
    const identity = await signInFirebaseAnonymously();
    let response;
    try {
      response = await apiClient.post<{ expiresAt: number }>(
        endpoints.anonymousSession,
        { deviceId },
      );
    } catch (error) {
      if (!isAxiosError(error) || (error.response && error.response.status < 500)) throw error;
      response = await apiClient.post<{ expiresAt: number }>(
        endpoints.anonymousSession,
        { deviceId },
      );
    }
    const expiresAt = response.data.expiresAt * 1000;
    if (!Number.isSafeInteger(response.data.expiresAt) || expiresAt <= Date.now()) {
      throw new Error('The guest-session service returned an invalid expiration time.');
    }
    await saveAnonymousTrialExpiry(identity.uid, expiresAt);
  } catch (error) {
    // Never leave an orphaned anonymous account behind a failed claim.
    if (getCurrentFirebaseUser()?.isAnonymous) {
      await discardAnonymousSession().catch((discardError: unknown) => {
        console.error('[auth] Could not discard an unregistered guest session.', discardError);
      });
    }
    throw error;
  } finally {
    finishEnrollment();
  }
}

async function getStableDeviceId(): Promise<string> {
  if (Platform.OS === 'android') {
    const androidId = Application.getAndroidId();
    if (androidId) return `android:${androidId}`;
  }
  if (Platform.OS === 'ios') {
    const vendorId = await Application.getIosIdForVendorAsync();
    if (vendorId) return `ios:${vendorId}`;
  }
  throw new Error('Could not read a stable device identifier. Guest sign-in is unavailable on this device.');
}

export async function logout(): Promise<void> {
  try {
    await unregisterPushDevice();
  } catch (error) {
    console.warn('[auth] Push device cleanup failed during sign-out.', error);
  }
  const identity = getCurrentFirebaseUser();
  if (!identity) {
    await clearPendingEmailAccount();
    await clearAnonymousTrialExpiry();
    return;
  }
  if (identity?.isAnonymous) {
    // A guest ending their session (or being signed out) should not leave an
    // orphaned "(anonymous)" user behind in Firebase Authentication.
    await discardAnonymousSession();
    return;
  }
  if (identity && isPasswordIdentity(identity) && !identity.emailVerified) {
    try {
      await deleteCurrentFirebaseUser();
    } catch {
      // Deleting can require a recent login; signing out is enough because
      // the auth bootstrap blocks unverified accounts anyway.
      try {
        await signOutFirebaseUser();
      } catch (error) {
        if (firebaseErrorCode(error) !== 'auth/no-current-user') throw error;
      }
    }
    await clearPendingEmailAccount();
    await clearAnonymousTrialExpiry();
    return;
  }
  await signOutFirebaseUser();
  await clearPendingEmailAccount();
  await clearAnonymousTrialExpiry();
}

// Minutes left on the device's guest session, or null when the device has no
// active guest session. Used to show "X minutes remaining" under the guest
// button.
export async function getGuestRemainingMinutes(): Promise<number | null> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  try {
    const deviceId = await getStableDeviceId();
    const preview = await apiClient.post<{ available: boolean; expiresAt: number | null }>(
      endpoints.anonymousSessionPreview,
      { deviceId },
    );
    const expiresAt = preview.data.expiresAt;
    if (typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt)) return null;
    const remainingMs = expiresAt * 1000 - Date.now();
    if (remainingMs <= 0) return null;
    return Math.max(1, Math.ceil(remainingMs / 60000));
  } catch {
    // The note is best-effort; never block the screen on it.
    return null;
  }
}

export async function updateProfile(fields: { name: string }): Promise<User> {
  const name = fields.name.trim();
  if (!name || name.length > 100) throw new Error('Display name must contain 1 to 100 characters.');
  const identity = await updateCurrentFirebaseProfile(name);
  return cachedIdentity(identity);
}

export async function getSocialProfile(): Promise<SocialProfile | null> {
  const identity = getCurrentFirebaseUser();
  if (!identity) throw new Error('You are signed out. Sign in again to view your social profile.');
  const response = await apiClient.get<{ profile: {
    socialPlatform: SocialPlatform | null;
    socialHandle: string | null;
  } }>(endpoints.profile);
  const { socialPlatform, socialHandle } = response.data.profile;
  if (socialPlatform === null && socialHandle === null) return null;
  if (socialPlatform === null || socialHandle === null) {
    throw new Error('The saved social profile has invalid data.');
  }
  return { platform: socialPlatform, handle: socialHandle };
}

export async function saveSocialProfile(
  profile: SocialProfile | null,
): Promise<SocialProfile | null> {
  const identity = getCurrentFirebaseUser();
  if (!identity) throw new Error('You are signed out. Sign in again to save your social profile.');
  let socialPlatform: SocialPlatform | null = null;
  let socialHandle: string | null = null;
  if (profile) {
    if (!isSocialPlatform(profile.platform)) throw new Error('Select a supported social platform.');
    socialHandle = profile.handle.trim();
    if (!socialHandle || socialHandle.length > 100) {
      throw new Error('Enter a social profile name or number between 1 and 100 characters.');
    }
    socialPlatform = profile.platform;
  }

  const response = await apiClient.patch<{ profile: {
    socialPlatform: SocialPlatform | null;
    socialHandle: string | null;
  } }>(endpoints.profile, {
    socialPlatform,
    socialHandle,
  });
  const savedProfile = response.data.profile;
  if (savedProfile.socialPlatform === null && savedProfile.socialHandle === null) return null;
  if (savedProfile.socialPlatform === null || savedProfile.socialHandle === null) {
    throw new Error('The saved social profile has invalid data.');
  }
  return { platform: savedProfile.socialPlatform, handle: savedProfile.socialHandle };
}

// Re-export for convenience.
export { errorMessage };
