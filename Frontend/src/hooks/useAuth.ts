import { useCallback, useState } from 'react';

import { useAppDispatch, useAppSelector } from '../redux/hooks';
import authSlice from '../redux/slices/authSlice';
import type { SocialProfile } from '../types/auth.types';
import {
  checkEmailVerified as apiCheckEmailVerified,
  forgotPassword as apiForgotPassword,
  getGuestRemainingMinutes as apiGetGuestRemainingMinutes,
  getSocialProfile as apiGetSocialProfile,
  loginWithEmail as apiLoginWithEmail,
  loginWithAnonymous as apiLoginWithAnonymous,
  loginWithGoogle as apiLoginWithGoogle,
  logout as apiLogout,
  resendVerificationEmail as apiResendVerificationEmail,
  saveSocialProfile as apiSaveSocialProfile,
  signUpWithEmail as apiSignUpWithEmail,
  updateProfile as apiUpdateProfile,
  errorMessage,
} from '../services/auth.service';
import { updateSessionSnapshot } from '../services/auth/session';
import { getCurrentFirebaseUser } from '../services/firebase';
import { cachedIdentity } from '../services/auth/identity';

export interface AuthActions {
  loginWithGoogle: (idToken?: string) => Promise<void>;
  loginWithAnonymous: () => Promise<void>;
  loginWithEmail: (fields: { email: string; password: string }) => Promise<{ emailVerified: boolean }>;
  signUpWithEmail: (fields: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
    phone: string;
  }) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  checkEmailVerified: () => Promise<boolean>;
  forgotPassword: (email: string) => Promise<void>;
  getGuestRemainingMinutes: () => Promise<number | null>;
  logout: () => Promise<void>;
  updateProfile: (fields: { name: string }) => Promise<void>;
  getSocialProfile: () => Promise<SocialProfile | null>;
  saveSocialProfile: (profile: SocialProfile | null) => Promise<SocialProfile | null>;
}

export function useAuth() {
  const dispatch = useAppDispatch();
  const auth = useAppSelector((state) => state.auth);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    setError(null);
    try {
      return await work();
    } catch (failure) {
      setError(errorMessage(failure));
      throw failure;
    }
  }, []);

  const loginWithGoogle = useCallback(
    (idToken?: string) => run(() => apiLoginWithGoogle(idToken ?? '')),
    [run],
  );
  const loginWithAnonymous = useCallback(
    () => run(() => apiLoginWithAnonymous()),
    [run],
  );
  const loginWithEmail = useCallback(
    (fields: { email: string; password: string }) => run(async () => {
      const result = await apiLoginWithEmail(fields);
      if (result.emailVerified) {
        const identity = getCurrentFirebaseUser();
        if (identity) {
          updateSessionSnapshot(identity);
          dispatch(authSlice.actions.setUser(cachedIdentity(identity)));
        }
      }
      return result;
    }),
    [dispatch, run],
  );
  const signUpWithEmail = useCallback(
    (fields: {
      name: string;
      email: string;
      password: string;
      confirmPassword: string;
      phone: string;
    }) => run(() => apiSignUpWithEmail(fields)),
    [run],
  );
  const resendVerificationEmail = useCallback(
    () => run(() => apiResendVerificationEmail()),
    [run],
  );
  const checkEmailVerified = useCallback(
    () => run(async () => {
      const verified = await apiCheckEmailVerified();
      if (verified) {
        const identity = getCurrentFirebaseUser();
        if (identity) dispatch(authSlice.actions.setUser(cachedIdentity(identity)));
      }
      return verified;
    }),
    [dispatch, run],
  );
  const forgotPassword = useCallback(
    (email: string) => run(() => apiForgotPassword(email)),
    [run],
  );
  const getGuestRemainingMinutes = useCallback(
    () => run(() => apiGetGuestRemainingMinutes()),
    [run],
  );
  const logout = useCallback(() => run(async () => {
    await apiLogout();
    updateSessionSnapshot(null);
    dispatch(authSlice.actions.clearUser());
  }), [dispatch, run]);
  const updateProfile = useCallback(
    (fields: { name: string }) => run(async () => {
      const user = await apiUpdateProfile(fields);
      dispatch(authSlice.actions.setUser(user));
    }),
    [dispatch, run],
  );
  const getSocialProfile = useCallback(() => run(apiGetSocialProfile), [run]);
  const saveSocialProfile = useCallback(
    (profile: SocialProfile | null) => run(() => apiSaveSocialProfile(profile)),
    [run],
  );

  return {
    ...auth,
    error,
    loginWithGoogle,
    loginWithAnonymous,
    loginWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    checkEmailVerified,
    forgotPassword,
    getGuestRemainingMinutes,
    logout,
    updateProfile,
    getSocialProfile,
    saveSocialProfile,
  };
}
