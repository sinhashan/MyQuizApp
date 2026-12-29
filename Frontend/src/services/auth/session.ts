import {
  firebaseAuthStateReady,
  getCurrentFirebaseUser,
  type AuthIdentity,
} from '../firebase';

let snapshot: AuthIdentity | null = null;
let pendingReady: Promise<void> | undefined;
let revision = 0;

export function updateSessionSnapshot(user: AuthIdentity | null): void {
  if (snapshot?.uid !== user?.uid) revision += 1;
  snapshot = user;
}

export function currentSessionUserId(): string | null {
  return snapshot?.uid ?? null;
}

export function currentSessionRevision(): number {
  return revision;
}

export async function getAccessSession(): Promise<AuthIdentity | null> {
  if (!pendingReady) {
    pendingReady = firebaseAuthStateReady().then(() => {
      updateSessionSnapshot(getCurrentFirebaseUser());
    }).finally(() => {
      pendingReady = undefined;
    });
  }
  await pendingReady;
  return snapshot;
}

export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  const user = await getAccessSession();
  if (!user) return null;
  const expectedRevision = revision;
  const token = await user.getIdToken(forceRefresh);
  if (revision !== expectedRevision || snapshot?.uid !== user.uid) {
    throw new Error('The signed-in account changed while refreshing the access token.');
  }
  return token;
}
