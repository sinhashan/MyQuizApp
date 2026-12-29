import { AsyncLocalStorage } from 'node:async_hooks';
import { errors } from '../utils/errors.ts';
import type { D1Database, PrivateBucket, RateLimiter } from '../types/platform';

export interface Bindings {
  DB: D1Database;
  CONTENT_BUCKET: PrivateBucket;
  MOCK_TEST_BUCKET?: PrivateBucket;
  ALL_BOOKS_BUCKET?: PrivateBucket;
  IP_RATE_LIMITER: RateLimiter;
  USER_RATE_LIMITER: RateLimiter;
  ENVIRONMENT: 'development' | 'staging' | 'production';
  FIREBASE_PROJECT_ID: string;
  FCM_SERVICE_ACCOUNT_JSON?: string;
  ADMIN_PUBLISH_TOKEN?: string;
  CORS_ORIGINS: string;
  SERVER_URL: string;
  R2_BUCKET_NAME: string;
  ASSET_SIGNING_SECRET: string;
}

const context = new AsyncLocalStorage<Bindings>();

export function getBindings(): Bindings {
  const bindings = context.getStore();
  if (!bindings) throw errors.serviceUnavailable('Worker bindings are unavailable.');
  return bindings;
}

export function withBindings<T>(bindings: Bindings, run: () => T): T {
  return context.run(bindings, run);
}

export function validateBindings(bindings: Bindings): void {
  try {
    if (!['development', 'staging', 'production'].includes(bindings.ENVIRONMENT) ||
        typeof bindings.DB?.prepare !== 'function' ||
        typeof bindings.CONTENT_BUCKET?.get !== 'function' ||
        typeof bindings.CONTENT_BUCKET?.head !== 'function' ||
        typeof bindings.CONTENT_BUCKET?.put !== 'function' ||
        typeof bindings.CONTENT_BUCKET?.delete !== 'function' ||
        (bindings.ALL_BOOKS_BUCKET !== undefined &&
          (typeof bindings.ALL_BOOKS_BUCKET?.get !== 'function' ||
           typeof bindings.ALL_BOOKS_BUCKET?.head !== 'function' ||
           typeof bindings.ALL_BOOKS_BUCKET?.list !== 'function')) ||
        (bindings.MOCK_TEST_BUCKET !== undefined &&
          (typeof bindings.MOCK_TEST_BUCKET?.get !== 'function' ||
           typeof bindings.MOCK_TEST_BUCKET?.head !== 'function' ||
           typeof bindings.MOCK_TEST_BUCKET?.list !== 'function')) ||
        typeof bindings.IP_RATE_LIMITER?.limit !== 'function' ||
        typeof bindings.USER_RATE_LIMITER?.limit !== 'function' ||
        !/^[a-z0-9][a-z0-9-]{4,28}[a-z0-9]$/.test(bindings.FIREBASE_PROJECT_ID) ||
        (bindings.FCM_SERVICE_ACCOUNT_JSON !== undefined && bindings.FCM_SERVICE_ACCOUNT_JSON.length > 16_384) ||
        (bindings.ADMIN_PUBLISH_TOKEN !== undefined &&
          (bindings.ADMIN_PUBLISH_TOKEN.length < 32 || bindings.ADMIN_PUBLISH_TOKEN.includes('REPLACE'))) ||
        !bindings.R2_BUCKET_NAME ||
        !bindings.ASSET_SIGNING_SECRET || bindings.ASSET_SIGNING_SECRET.length < 32 ||
        bindings.ASSET_SIGNING_SECRET.includes('REPLACE')) throw new Error();
    const server = new URL(bindings.SERVER_URL);
    if ((bindings.ENVIRONMENT !== 'development' && server.protocol !== 'https:') ||
        server.username || server.password || server.pathname !== '/' || server.search || server.hash ||
        bindings.SERVER_URL.includes('REPLACE')) throw new Error();
    const origins = bindings.CORS_ORIGINS.split(',').map((value) => value.trim());
    if (!origins.length || origins.some((origin) => {
      const url = new URL(origin);
      return url.origin !== origin || origin.includes('REPLACE') ||
        (bindings.ENVIRONMENT !== 'development' && url.protocol !== 'https:') ||
        !['http:', 'https:'].includes(url.protocol);
    })) throw new Error();
  } catch {
    throw errors.serviceUnavailable('Critical Worker configuration is missing or invalid.');
  }
}
