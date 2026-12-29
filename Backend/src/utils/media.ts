import { datasetRoots } from '../config/exam-registry.ts';
import { errors } from './errors.ts';

export function validateDataObjectKey(key: string): string {
  if (key.length > 1000 || !datasetRoots.some((root) => key.startsWith(root)) ||
      key.split('/').some((part) => !part || part === '.' || part === '..' || /[\\\0-\x1f\x7f]/.test(part))) {
    throw errors.badRequest('Invalid data object path.');
  }
  return key;
}
const bookAssetRoots = ['ALL_Books_Data/', 'All_Exam_Data/'];
export function validateBookObjectKey(key: string): string {
  if (key.length > 1000 || !bookAssetRoots.some((prefix) => key.startsWith(prefix)) ||
      key.split('/').some((part) => !part || part === '.' || part === '..' || /[\\\0-\x1f\x7f]/.test(part))) {
    throw errors.badRequest('Invalid book asset path.');
  }
  return key;
}
function validateImageKey(key: string): void {
  validateDataObjectKey(key);
  if (!/\.(png|jpe?g|webp|gif|avif)$/i.test(key)) throw errors.badRequest('Unsupported image object.');
}
function validatePdfKey(key: string): void {
  validateDataObjectKey(key);
  const isNotesPdf = /^Phy_Chem_Math_Bio_Notes\/(BIOLOGY|CHEMISTRY|MATHEMATICS|PHYSICS)\/[^/]+\.pdf$/i.test(key);
  const isSyllabusPdf = /^Syllabus\/[^/]+\.pdf$/i.test(key);
  const isNcertExercisePdf =
    /^NCERT_Data\/NCERT_Exercise_Questions\/(Chemistry|physics|biology|maths)\/class-(11|12)\/chapter-\d{1,3}\.pdf$/i.test(key);
  if (!isNotesPdf && !isSyllabusPdf && !isNcertExercisePdf) {
    throw errors.badRequest('Unsupported PDF object.');
  }
}
let cachedKey: { secret: string; key: Promise<CryptoKey> } | undefined;
const maxAssetLinkLifetimeSeconds = 24 * 60 * 60;
async function importKey(secret: string) {
  if (secret.length < 32) throw errors.serviceUnavailable('Asset signing is not configured.');
  if (cachedKey?.secret === secret) return cachedKey.key;
  const key = crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']).catch((error: unknown) => {
    if (cachedKey?.key === key) cachedKey = undefined;
    throw error;
  });
  cachedKey = { secret, key };
  return key;
}
function payload(key: string, expires: number): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`asset-v1\n${expires}\n${key}`);
}
function bookPayload(key: string, expires: number): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`book-asset-v1\n${expires}\n${key}`);
}
function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
export async function signAssetKey(
  key: string, origin: string, secret: string, now = Date.now(), lifetimeSeconds = 300,
): Promise<string> {
  if (/\.(png|jpe?g|webp|gif|avif)$/i.test(key)) validateImageKey(key);
  else validatePdfKey(key);
  if (!Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds < 1 ||
      lifetimeSeconds > maxAssetLinkLifetimeSeconds) {
    throw errors.badRequest('Invalid asset link lifetime.');
  }
  const expires = Math.floor(now / 1000) + lifetimeSeconds;
  const signature = await crypto.subtle.sign('HMAC', await importKey(secret), payload(key, expires));
  const url = new URL('/api/assets', origin);
  url.searchParams.set('key', key);
  url.searchParams.set('expires', String(expires));
  url.searchParams.set('signature', hex(signature));
  return url.toString();
}
export async function verifyAssetUrl(url: URL, secret: string, now = Date.now()): Promise<string> {
  const key = url.searchParams.get('key') ?? '';
  const expiresString = url.searchParams.get('expires') ?? '';
  const expires = Number(expiresString);
  const signature = url.searchParams.get('signature') ?? '';
  if ([...url.searchParams.keys()].length !== 3 || !/^\d{10}$/.test(expiresString) ||
      expires <= Math.floor(now / 1000) || expires > Math.floor(now / 1000) + maxAssetLinkLifetimeSeconds ||
      !/^[a-f0-9]{64}$/.test(signature)) throw errors.forbidden('Invalid or expired asset link.');
  try {
    if (/\.(png|jpe?g|webp|gif|avif)$/i.test(key)) validateImageKey(key);
    else validatePdfKey(key);
  } catch { throw errors.forbidden('Invalid asset link.'); }
  const valid = await crypto.subtle.verify('HMAC', await importKey(secret),
    Uint8Array.from(signature.match(/../g)!, (byte) => Number.parseInt(byte, 16)), payload(key, expires));
  if (!valid) throw errors.forbidden('Invalid asset link.');
  return key;
}

export async function signBookAssetKey(
  key: string, origin: string, secret: string, now = Date.now(), lifetimeSeconds = 3600,
): Promise<string> {
  validateBookObjectKey(key);
  if (!/\.(pdf|png|jpe?g|webp|gif|avif)$/i.test(key) ||
      !Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds < 1 ||
      lifetimeSeconds > maxAssetLinkLifetimeSeconds) {
    throw errors.badRequest('Invalid book asset link.');
  }
  const expires = Math.floor(now / 1000) + lifetimeSeconds;
  const signature = await crypto.subtle.sign('HMAC', await importKey(secret), bookPayload(key, expires));
  const url = new URL('/api/book-assets', origin);
  url.searchParams.set('key', key);
  url.searchParams.set('expires', String(expires));
  url.searchParams.set('signature', hex(signature));
  return url.toString();
}

export async function verifyBookAssetUrl(url: URL, secret: string, now = Date.now()): Promise<string> {
  const key = url.searchParams.get('key') ?? '';
  const expiresString = url.searchParams.get('expires') ?? '';
  const expires = Number(expiresString);
  const signature = url.searchParams.get('signature') ?? '';
  if ([...url.searchParams.keys()].length !== 3 || !/^\d{10}$/.test(expiresString) ||
      expires <= Math.floor(now / 1000) || expires > Math.floor(now / 1000) + maxAssetLinkLifetimeSeconds ||
      !/^[a-f0-9]{64}$/.test(signature)) throw errors.forbidden('Invalid or expired book asset link.');
  try {
    validateBookObjectKey(key);
    if (!/\.(pdf|png|jpe?g|webp|gif|avif)$/i.test(key)) throw new Error();
  } catch {
    throw errors.forbidden('Invalid book asset link.');
  }
  const valid = await crypto.subtle.verify('HMAC', await importKey(secret),
    Uint8Array.from(signature.match(/../g)!, (byte) => Number.parseInt(byte, 16)),
    bookPayload(key, expires));
  if (!valid) throw errors.forbidden('Invalid book asset link.');
  return key;
}
