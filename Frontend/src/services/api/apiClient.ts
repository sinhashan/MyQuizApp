import axios, { AxiosError, isAxiosError, type AxiosInstance } from 'axios';

import { appConstants } from '../../constants/appConstants';
import { discardAnonymousSession } from '../auth/anonymousSession';
import {
  currentSessionUserId,
  currentSessionRevision,
  getAccessSession,
  getAccessToken,
  updateSessionSnapshot,
} from '../auth/session';
import { getCurrentFirebaseUser } from '../firebase';

declare module 'axios' {
  interface AxiosRequestConfig<D> {
    authRetry?: boolean;
    authUserId?: string;
    authRevision?: number;
  }
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: appConstants.apiUrl,
  timeout: appConstants.requestTimeoutMs,
});

apiClient.interceptors.request.use(async (config) => {
  const expectedUserId = config.authUserId ?? currentSessionUserId();
  const expectedRevision = config.authRevision ?? currentSessionRevision();
  const configured = new URL(appConstants.apiUrl);
  const target = new URL(config.url ?? '', `${appConstants.apiUrl.replace(/\/+$/, '')}/`);
  const development = typeof __DEV__ !== 'undefined' && __DEV__;
  if (
    target.origin !== configured.origin ||
    (configured.protocol !== 'https:' && !(development && configured.protocol === 'http:'))
  ) throw new Error('API requests must use the configured secure backend origin.');

  const session = await getAccessSession();
  if (expectedUserId && (
    session?.uid !== expectedUserId || currentSessionRevision() !== expectedRevision
  )) throw new AxiosError('The account changed before this request could be sent.', 'ERR_CANCELED', config);
  const requestRevision = currentSessionRevision();
  config.authUserId = session?.uid;
  config.authRevision = requestRevision;
  const token = session ? await getAccessToken() : null;
  if (session && (
    currentSessionUserId() !== session.uid || currentSessionRevision() !== requestRevision
  )) throw new AxiosError('The account changed before this request could be sent.', 'ERR_CANCELED', config);
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  else config.headers.delete('Authorization');
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    if (
      response.config.authUserId &&
      (response.config.authUserId !== currentSessionUserId() ||
        response.config.authRevision !== currentSessionRevision())
    ) {
      throw new AxiosError('The account changed during this request.', 'ERR_CANCELED', response.config);
    }
    return response;
  },
  async (error: unknown) => {
    if (!isAxiosError(error)) throw error;
    const request = error.config;
    const responseData: unknown = error.response?.data;
    const errorCode = typeof responseData === 'object' &&
      responseData !== null &&
      'error' in responseData &&
      typeof responseData.error === 'object' &&
      responseData.error !== null &&
      'code' in responseData.error
      ? responseData.error.code
      : null;
    if (errorCode === 'anonymous_session_expired' && request?.authUserId) {
      const current = getCurrentFirebaseUser();
      if (current?.isAnonymous && current.uid === request.authUserId) {
        try {
          await discardAnonymousSession();
          updateSessionSnapshot(null);
        } catch (signOutError) {
          console.error('[auth] Could not end the expired guest session.', signOutError);
        }
      }
      throw error;
    }
    if (
      error.response?.status !== 401 || !request ||
      request.authRetry || !request.authUserId ||
      request.authUserId !== currentSessionUserId() ||
      request.authRevision !== currentSessionRevision()
    ) throw error;

    request.authRetry = true;
    try {
      const current = await getAccessSession();
      if (!current || current.uid !== request.authUserId) {
        throw new Error('The signed-in account changed. Please retry.');
      }
      const latestToken = await getAccessToken();
      const token = request.headers.get('Authorization') === `Bearer ${latestToken}`
        ? await getAccessToken(true)
        : latestToken;
      if (currentSessionUserId() !== request.authUserId ||
          currentSessionRevision() !== request.authRevision) {
        throw new Error('The signed-in account changed. Please retry.');
      }
      request.headers.set('Authorization', `Bearer ${token}`);
      return apiClient(request);
    } catch (refreshError) {
      console.warn('[auth] Access-token refresh failed.');
      throw refreshError;
    }
  },
);
