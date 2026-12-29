import { FirebaseError, getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword as createUserWithEmailAndPasswordJs,
  getAuth,
  getReactNativePersistence,
  initializeAuth,
  signInWithEmailAndPassword as signInWithEmailAndPasswordJs,
  type Auth,
  type User as FirebaseJsUser,
  GoogleAuthProvider as FirebaseJsGoogleAuthProvider,
  onIdTokenChanged as onFirebaseJsIdTokenChanged,
  signInAnonymously as signInFirebaseJsAnonymously,
  signInWithCredential as signInFirebaseJsWithCredential,
  sendPasswordResetEmail as sendPasswordResetEmailJs,
  signOut as signOutFirebaseJs,
  updateProfile as updateFirebaseJsProfile,
} from 'firebase/auth';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  GoogleAuthProvider as NativeGoogleAuthProvider,
  createUserWithEmailAndPassword as createNativeUserWithEmailAndPassword,
  getAuth as getNativeFirebaseAuth,
  onIdTokenChanged as onNativeIdTokenChanged,
  signInAnonymously as signInNativeAnonymously,
  signInWithEmailAndPassword as signInNativeWithEmailAndPassword,
  signInWithCredential as signInNativeWithCredential,
  sendPasswordResetEmail as sendNativePasswordResetEmail,
  signOut as signOutNative,
  updateProfile as updateNativeProfile,
  type User as NativeFirebaseUser,
} from '@react-native-firebase/auth';

import { appConstants } from '../constants/appConstants';
import { sessionStorage } from './auth/sessionStorage';

export type AuthIdentity = FirebaseJsUser | NativeFirebaseUser;

const firebaseConfig = {
  apiKey: appConstants.firebaseApiKey,
  authDomain: `${appConstants.firebaseProjectId}.firebaseapp.com`,
  projectId: appConstants.firebaseProjectId,
  storageBucket: appConstants.firebaseStorageBucket,
  messagingSenderId: appConstants.firebaseMessagingSenderId,
  appId: appConstants.firebaseAppId,
};

let firebaseAuth: Auth | undefined;

export function getFirebaseAuth(): Auth {
  if (firebaseAuth) return firebaseAuth;
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('REPLACE')) {
    throw new Error(
      'Firebase API key is missing. Set EXPO_PUBLIC_FIREBASE_API_KEY in Frontend/.env for local builds ' +
      'or in the matching EAS environment for cloud builds.',
    );
  }
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  try {
    firebaseAuth = initializeAuth(app, {
      persistence: Platform.OS === 'web'
        ? browserLocalPersistence
        : getReactNativePersistence(sessionStorage),
    });
  } catch (error) {
    if (!(error instanceof FirebaseError) || error.code !== 'auth/already-initialized') throw error;
    firebaseAuth = getAuth(app);
  }
  return firebaseAuth;
}

export function usesNativeFirebaseAuth(): boolean {
  return Platform.OS === 'android' &&
    Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

export function getCurrentFirebaseUser(): AuthIdentity | null {
  return usesNativeFirebaseAuth()
    ? getNativeFirebaseAuth().currentUser
    : getFirebaseAuth().currentUser;
}

export function firebaseAuthStateReady(): Promise<void> {
  return usesNativeFirebaseAuth()
    ? getNativeFirebaseAuth().authStateReady()
    : getFirebaseAuth().authStateReady();
}

export function onFirebaseIdTokenChanged(
  listener: (user: AuthIdentity | null) => void,
): () => void {
  return usesNativeFirebaseAuth()
    ? onNativeIdTokenChanged(getNativeFirebaseAuth(), listener)
    : onFirebaseJsIdTokenChanged(getFirebaseAuth(), listener);
}

export async function signInWithGoogleIdToken(idToken: string): Promise<void> {
  if (usesNativeFirebaseAuth()) {
    await signInNativeWithCredential(
      getNativeFirebaseAuth(),
      NativeGoogleAuthProvider.credential(idToken),
    );
    return;
  }
  await signInFirebaseJsWithCredential(
    getFirebaseAuth(),
    FirebaseJsGoogleAuthProvider.credential(idToken),
  );
}

export async function signInFirebaseAnonymously(): Promise<AuthIdentity> {
  const credential = usesNativeFirebaseAuth()
    ? await signInNativeAnonymously(getNativeFirebaseAuth())
    : await signInFirebaseJsAnonymously(getFirebaseAuth());
  return credential.user;
}

export async function createEmailPasswordAccount(
  email: string,
  password: string,
  displayName: string,
): Promise<AuthIdentity> {
  if (usesNativeFirebaseAuth()) {
    const credential = await createNativeUserWithEmailAndPassword(
      getNativeFirebaseAuth(),
      email,
      password,
    );
    await updateNativeProfile(credential.user, { displayName });
    return credential.user;
  }
  const credential = await createUserWithEmailAndPasswordJs(
    getFirebaseAuth(),
    email,
    password,
  );
  await updateFirebaseJsProfile(credential.user, { displayName });
  return credential.user;
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<AuthIdentity> {
  if (usesNativeFirebaseAuth()) {
    const credential = await signInNativeWithEmailAndPassword(
      getNativeFirebaseAuth(),
      email,
      password,
    );
    return credential.user;
  }

  const credential = await signInWithEmailAndPasswordJs(
    getFirebaseAuth(),
    email,
    password,
  );
  return credential.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (usesNativeFirebaseAuth()) {
    await sendNativePasswordResetEmail(getNativeFirebaseAuth(), email);
    return;
  }
  await sendPasswordResetEmailJs(getFirebaseAuth(), email);
}

// Sends the Firebase verification email. Returns false when Firebase asks the
// user to sign in again first (auth/requires-recent-login style protection).
export async function sendEmailVerificationLink(
  identity: AuthIdentity,
): Promise<boolean> {
  try {
    if (usesNativeFirebaseAuth()) {
      const nativeUser = identity as unknown as {
        sendEmailVerification?: () => Promise<void>;
      };
      if (typeof nativeUser.sendEmailVerification !== 'function') {
        throw new FirebaseError('auth/operation-not-allowed', 'Email verification is not available.');
      }
      await nativeUser.sendEmailVerification();
    } else {
      // The JS SDK types do not list sendEmailVerification, but the installed
      // version ships it for every user object.
      const jsUser = identity as unknown as {
        sendEmailVerification?: () => Promise<void>;
      };
      if (typeof jsUser.sendEmailVerification !== 'function') {
        throw new FirebaseError('auth/operation-not-allowed', 'Email verification is not available.');
      }
      await jsUser.sendEmailVerification();
    }
    return true;
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'auth/requires-recent-login') {
      return false;
    }
    throw error;
  }
}

// Re-reads the account from Firebase so emailVerified reflects a link the
// user just clicked in their email.
export async function refreshEmailVerification(identity: AuthIdentity): Promise<AuthIdentity> {
  if (usesNativeFirebaseAuth()) {
    const user = identity as NativeFirebaseUser;
    await user.reload();
    return getNativeFirebaseAuth().currentUser ?? user;
  }
  const user = identity as FirebaseJsUser;
  await user.reload();
  return getFirebaseAuth().currentUser ?? user;
}

export async function signOutFirebaseUser(): Promise<void> {
  if (usesNativeFirebaseAuth()) {
    await signOutNative(getNativeFirebaseAuth());
    return;
  }
  await signOutFirebaseJs(getFirebaseAuth());
}

export async function deleteCurrentFirebaseUser(): Promise<void> {
  const identity = getCurrentFirebaseUser();
  if (!identity) throw new Error('You are signed out. Please log in again.');
  if (usesNativeFirebaseAuth()) {
    await (identity as NativeFirebaseUser).delete();
    return;
  }
  await (identity as FirebaseJsUser).delete();
}

export async function updateCurrentFirebaseProfile(displayName: string): Promise<AuthIdentity> {
  if (usesNativeFirebaseAuth()) {
    const user = getNativeFirebaseAuth().currentUser;
    if (!user) throw new Error('You are signed out. Sign in again to update your profile.');
    await updateNativeProfile(user, { displayName });
    await user.getIdToken(true);
    return user;
  }
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error('You are signed out. Sign in again to update your profile.');
  await updateFirebaseJsProfile(user, { displayName });
  await user.getIdToken(true);
  return user;
}
