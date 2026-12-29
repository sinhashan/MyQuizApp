import { getBindings } from '../config/env.ts';
import { errors } from '../utils/errors.ts';
import { validateDataObjectKey, signAssetKey } from '../utils/media.ts';
import type { PrivateBucket } from '../types/platform';
export { validateDataObjectKey } from '../utils/media.ts';

const caches = new WeakMap<PrivateBucket, Map<string, { value: unknown; expiresAt: number; bytes: number }>>();
const pendingReads = new WeakMap<PrivateBucket, Map<string, Promise<unknown>>>();
const cacheMaxBytes = 16 * 1024 * 1024;
export async function getR2JsonObject(key: string, maxBytes = 5 * 1024 * 1024): Promise<unknown> {
  validateDataObjectKey(key);
  if (!key.endsWith('.json') || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 20 * 1024 * 1024) {
    throw errors.badRequest('Invalid JSON object request.');
  }
  const bucket = getBindings().CONTENT_BUCKET;
  let pending = pendingReads.get(bucket);
  if (!pending) { pending = new Map(); pendingReads.set(bucket, pending); }
  const requestKey = `${maxBytes}:${key}`;
  const existing = pending.get(requestKey);
  if (existing) return existing;
  const read = loadR2JsonObject(bucket, key, maxBytes);
  pending.set(requestKey, read);
  try { return await read; }
  finally { pending.delete(requestKey); }
}
async function loadR2JsonObject(bucket: PrivateBucket, key: string, maxBytes: number): Promise<unknown> {
  let cache = caches.get(bucket);
  if (!cache) { cache = new Map(); caches.set(bucket, cache); }
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.bytes > maxBytes) throw errors.serviceUnavailable('Data object exceeds the size limit.');
    cache.delete(key);
    cache.set(key, cached);
    return cached.value;
  }
  try {
    const object = await bucket.get(key);
    if (!object) throw errors.notFound('This content file has not been uploaded to storage.');
    if (object.size < 1 || object.size > maxBytes) throw errors.serviceUnavailable('Data object is empty or exceeds the size limit.');
    const bytes = await object.arrayBuffer();
    if (bytes.byteLength > maxBytes) throw errors.serviceUnavailable('Data object exceeds the size limit.');
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    cache.delete(key);
    cache.set(key, { value, expiresAt: Date.now() + 300_000, bytes: bytes.byteLength });
    // Parsed JSON can substantially exceed its UTF-8 size in an isolate's heap.
    let totalBytes = [...cache.values()].reduce((sum, entry) => sum + entry.bytes * 4, 0);
    while (cache.size > 100 || totalBytes > cacheMaxBytes) {
      const oldest = cache.keys().next().value!;
      totalBytes -= cache.get(oldest)!.bytes * 4;
      cache.delete(oldest);
    }
    return value;
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') throw error;
    if (error instanceof SyntaxError) throw errors.serviceUnavailable('Data storage returned invalid JSON.');
    throw errors.serviceUnavailable('Unable to load valid data from storage.');
  }
}

export function createSignedImageUrl(key: string, lifetimeSeconds = 300): Promise<string> {
  if (!/\.(png|jpe?g|webp|gif|avif)$/i.test(key)) {
    throw errors.serviceUnavailable('Data contains an unsupported private image path.');
  }
  const bindings = getBindings();
  return signAssetKey(key, bindings.SERVER_URL, bindings.ASSET_SIGNING_SECRET, Date.now(), lifetimeSeconds);
}

export function createSignedPdfUrl(
  key: string,
  lifetimeSeconds = 3600,
  requestOrigin?: string,
): Promise<string> {
  const bindings = getBindings();
  const origin = bindings.ENVIRONMENT === 'development' && requestOrigin
    ? requestOrigin
    : bindings.SERVER_URL;
  return signAssetKey(key, origin, bindings.ASSET_SIGNING_SECRET, Date.now(), lifetimeSeconds);
}

function getR2ObjectKey(value: string): string | undefined {
  let url: URL;
  try { url = new URL(value); } catch { return undefined; }
  if (!url.hostname.endsWith('.r2.cloudflarestorage.com')) return undefined;
  if (url.protocol !== 'https:' ||
      url.hostname !== `${getBindings().R2_BUCKET_NAME}.r2.cloudflarestorage.com` ||
      url.username || url.password || url.search || url.hash) {
    throw errors.serviceUnavailable('Data contains an unsupported private asset URL.');
  }
  try { return validateDataObjectKey(decodeURIComponent(url.pathname.slice(1))); }
  catch { throw errors.serviceUnavailable('Data contains an invalid private asset path.'); }
}

export function signPrivateImageUrls(value: unknown, lifetimeSeconds = 300): Promise<unknown> {
  const signed = new Map<string, Promise<string>>();
  async function visit(item: unknown): Promise<unknown> {
    if (typeof item === 'string') {
      const key = getR2ObjectKey(item);
      if (!key) return item;
      let url = signed.get(key);
      if (!url) { url = createSignedImageUrl(key, lifetimeSeconds); signed.set(key, url); }
      return url;
    }
    if (Array.isArray(item)) return Promise.all(item.map(visit));
    if (item === null || typeof item !== 'object') return item;
    return Object.fromEntries(await Promise.all(Object.entries(item).map(async ([key, child]) => [key, await visit(child)])));
  }
  return visit(value);
}
