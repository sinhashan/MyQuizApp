import { AppState } from 'react-native';
import {
  getCurrentFirebaseUser,
  onFirebaseIdTokenChanged,
  type AuthIdentity,
} from '../../services/firebase';

import { appConstants } from '../../constants/appConstants';
import type { AppStore } from '../../redux/store';
import authSlice from '../../redux/slices/authSlice';
import { errorMessage } from '../../services/auth.service';
import { apiClient } from '../../services/api/apiClient';
import { endpoints } from '../../services/api/endpoints';
import { signOutFirebaseUser } from '../../services/firebase';
import { cachedIdentity } from '../../services/auth/identity';
import { getAccessSession, updateSessionSnapshot } from '../../services/auth/session';
import {
  discardAnonymousSession,
  getAnonymousTrialExpiry,
  subscribeToAnonymousTrialExpiry,
  waitForAnonymousEnrollment,
} from '../../services/auth/anonymousSession';
import { prefetchLandingTabs } from './prefetchHome';
import { withinBudget, withTimeout } from './deadline';

export function startAuthBootstrap(store: AppStore): { retry: () => void; dispose: () => void } {
  let active = true;
  let initialized = false;
  let run = 0;
  let anonymousTimer: ReturnType<typeof setTimeout> | undefined;
  let anonymousTimerUserId: string | null = null;
  let unsubscribeAuth: (() => void) | undefined;
  let unsubscribeApp: (() => void) | undefined;
  let unsubscribeAnonymousExpiry: (() => void) | undefined;

  function clearAnonymousTimer(): void {
    if (anonymousTimer !== undefined) clearTimeout(anonymousTimer);
    anonymousTimer = undefined;
    anonymousTimerUserId = null;
  }

  function scheduleAnonymousLogout(identity: AuthIdentity, expiresAt: number): void {
    clearAnonymousTimer();
    anonymousTimerUserId = identity.uid;
    const expire = () => {
      if (getCurrentFirebaseUser()?.uid !== identity.uid) return;
      void discardAnonymousSession()
        .catch((error: unknown) => {
          console.error('[auth] The guest session could not be signed out.', error);
          store.dispatch(authSlice.actions.setInitializationError(errorMessage(error)));
        });
    };

    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      expire();
      return;
    }
    anonymousTimer = setTimeout(expire, remaining);
  }

  async function applyUser(identity: AuthIdentity | null): Promise<void> {
    if (!active) return;
    updateSessionSnapshot(identity);
    if (!identity) {
      run += 1;
      initialized = true;
      store.dispatch(authSlice.actions.clearUser());
      return;
    }

    if (identity.isAnonymous) {
      await waitForAnonymousEnrollment();
      if (!active || getCurrentFirebaseUser()?.uid !== identity.uid) return;
    }

    const appUser = cachedIdentity(identity);
    const initial = !initialized;
    const currentRun = ++run;

    if (identity.isAnonymous) {
      const savedExpiry = await getAnonymousTrialExpiry(identity.uid);
      const createdAt = identity.metadata.creationTime
        ? Date.parse(identity.metadata.creationTime)
        : Number.NaN;
      const expiresAt = savedExpiry ?? createdAt + appConstants.guestSessionMs;
      if (!Number.isFinite(expiresAt)) {
        throw new Error('Could not determine when this guest session expires. Please sign in again.');
      }
      if (!active || run !== currentRun ||
          getCurrentFirebaseUser()?.uid !== identity.uid) return;
      if (expiresAt <= Date.now()) {
        await discardAnonymousSession();
        return;
      }
      scheduleAnonymousLogout(identity, expiresAt);
    } else {
      clearAnonymousTimer();
    }

    const passwordProvider = identity.providerId === 'password' ||
      identity.providerData?.some((provider) => provider.providerId === 'password') === true;
    if (passwordProvider && !identity.emailVerified) {
      run += 1;
      initialized = true;
      store.dispatch(authSlice.actions.clearUser());
      store.dispatch(authSlice.actions.setAuthLoading(false));
      return;
    }

    if (passwordProvider) {
      try {
        const status = await apiClient.post<{ registered: boolean }>(endpoints.accountStatus);
        if (!status.data.registered) {
          await signOutFirebaseUser();
          run += 1;
          initialized = true;
          store.dispatch(authSlice.actions.clearUser());
          store.dispatch(authSlice.actions.setAuthLoading(false));
          return;
        }
      } catch (error) {
        await signOutFirebaseUser();
        run += 1;
        initialized = true;
        store.dispatch(authSlice.actions.clearUser());
        store.dispatch(authSlice.actions.setInitializationError(errorMessage(error)));
        return;
      }
    }

    const accountChanged = store.getState().auth.user?.id !== appUser.id;
    initialized = true;
    store.dispatch(authSlice.actions.setUser(appUser));
    store.dispatch(authSlice.actions.setAuthLoading(false));
    if ((initial || accountChanged) && !identity.isAnonymous) {
      void withinBudget(prefetchLandingTabs(store.dispatch, appUser.id), appConstants.startupPrefetchBudgetMs)
        .catch((error: unknown) => {
          console.warn('[startup] Some initial tab data may not be ready yet.', error);
        });
    }
    if (active && run === currentRun) store.dispatch(authSlice.actions.setAuthLoading(false));
  }

  async function restore(): Promise<void> {
    try {
      await applyUser(await withTimeout(getAccessSession(), appConstants.requestTimeoutMs));
    } catch (error) {
      if (!active) return;
      console.warn('[startup] Firebase session restoration could not be completed.');
      store.dispatch(authSlice.actions.setInitializationError(errorMessage(error)));
    }
  }

  function start(): void {
    try {
      unsubscribeAnonymousExpiry = subscribeToAnonymousTrialExpiry((expiry) => {
        const identity = getCurrentFirebaseUser();
        if (expiry && identity?.isAnonymous && identity.uid === expiry.userId) {
          scheduleAnonymousLogout(identity, expiry.expiresAt);
        } else if (!expiry && anonymousTimerUserId) {
          clearAnonymousTimer();
        }
      });
      unsubscribeAuth = onFirebaseIdTokenChanged((identity) => {
        updateSessionSnapshot(identity);
        queueMicrotask(() => {
          void applyUser(identity).catch((error: unknown) => {
            if (active) store.dispatch(authSlice.actions.setInitializationError(errorMessage(error)));
          });
        });
      });
      const appListener = AppState.addEventListener('change', (state) => {
        if (!active || state !== 'active') return;
        void restore();
        const identity = getCurrentFirebaseUser();
        if (identity) void identity.getIdToken().catch(() => {
          console.warn('[auth] Firebase access-token refresh will retry on the next API request.');
        });
      });
      unsubscribeApp = () => appListener.remove();
      void restore();
    } catch (error) {
      console.warn('[startup] Firebase authentication configuration is missing or invalid.');
      store.dispatch(authSlice.actions.setInitializationError(errorMessage(error)));
    }
  }

  start();
  return {
    retry() {
      store.dispatch(authSlice.actions.setAuthLoading(true));
      initialized = false;
      if (!unsubscribeAuth) start();
      else void restore();
    },
    dispose() {
      active = false;
      run += 1;
      unsubscribeAuth?.();
      unsubscribeApp?.();
      unsubscribeAnonymousExpiry?.();
      clearAnonymousTimer();
    },
  };
}
