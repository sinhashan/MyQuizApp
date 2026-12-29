import type { NextFunction, Response } from 'express';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';

import { getBindings } from '../config/env';
import type { AuthenticatedRequest } from '../types/express.d';
import type { AuthUser } from '../types/auth.types';
import { errors } from '../utils/errors';
import { supportedFirebaseProvider } from '../utils/auth-provider';

interface AnonymousSessionRow {
  expires_at: number;
}

const firebaseKeys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
  { timeoutDuration: 10_000 },
);

function getVerifiedAvatarUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function verifyFirebaseToken(token: string): Promise<AuthUser> {
  const projectId = getBindings().FIREBASE_PROJECT_ID;
  const issuer = `https://securetoken.google.com/${projectId}`;
  let algorithm: string;
  try {
    algorithm = decodeProtectedHeader(token).alg ?? '';
  } catch {
    throw errors.unauthorized('Invalid access token.');
  }
  if (algorithm !== 'RS256') throw errors.unauthorized('Unsupported access token algorithm.');

  try {
    const { payload } = await jwtVerify(token, firebaseKeys, {
      issuer,
      audience: projectId,
      algorithms: ['RS256'],
      requiredClaims: ['iss', 'aud', 'exp', 'iat', 'auth_time', 'sub', 'user_id', 'firebase'],
    });
    const now = Math.floor(Date.now() / 1000);
    const firebase = payload.firebase;
    const provider = typeof firebase === 'object' && firebase !== null &&
      'sign_in_provider' in firebase ? firebase.sign_in_provider : undefined;
    const supportedProvider = supportedFirebaseProvider(provider);
    if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128 ||
        /[\0-\x20\x7f]/.test(payload.sub) || payload.user_id !== payload.sub ||
        typeof payload.iat !== 'number' || !Number.isInteger(payload.iat) || payload.iat > now + 60 ||
        typeof payload.auth_time !== 'number' || !Number.isInteger(payload.auth_time) ||
        payload.auth_time > now + 60 ||
        !supportedProvider) {
      throw errors.unauthorized('Invalid Firebase identity.');
    }
    const avatarUrl = getVerifiedAvatarUrl(payload.picture);
    return {
      id: payload.sub,
      provider: supportedProvider,
      ...(avatarUrl ? { avatarUrl } : {}),
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') throw error;
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : '';
    if ([
      'ERR_JWT_EXPIRED',
      'ERR_JWT_CLAIM_VALIDATION_FAILED',
      'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
      'ERR_JOSE_ALG_NOT_ALLOWED',
      'ERR_JWS_INVALID',
      'ERR_JWT_INVALID',
      'ERR_JWKS_NO_MATCHING_KEY',
    ].includes(code)) {
      throw errors.unauthorized('Invalid access token.');
    }

    throw errors.serviceUnavailable('Authentication verification is unavailable.');
  }
}

async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
  allowUnregisteredAnonymous: boolean,
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ') || header.length > 16_384) {
      throw errors.unauthorized('Missing or invalid access token.');
    }
    const token = header.slice(7);
    req.user = await verifyFirebaseToken(token);
    let limit;
    try {
      limit = await getBindings().USER_RATE_LIMITER.limit({ key: `user:${req.user.id}` });
    } catch {
      throw errors.serviceUnavailable('Request limiter is unavailable.');
    }
    if (!limit.success) throw errors.tooManyRequests();

    if (req.user.provider === 'anonymous' && !allowUnregisteredAnonymous) {
      const session = await getBindings().DB.prepare(
        'SELECT expires_at FROM anonymous_device_sessions WHERE user_id=?',
      ).bind(req.user.id).first<AnonymousSessionRow>();
      if (!session || session.expires_at <= Math.floor(Date.now() / 1000)) {
        throw errors.anonymousSessionExpired();
      }
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  return authenticate(req, res, next, false);
}

export function requireAnonymousEnrollmentAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  return authenticate(req, res, next, true);
}
