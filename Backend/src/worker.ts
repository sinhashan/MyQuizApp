import { createServer } from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import { createApp } from './app';
import { validateBindings, withBindings, type Bindings } from './config/env';
import { AppError, errors } from './utils/errors';
import { verifyAssetUrl, verifyBookAssetUrl } from './utils/media';
import { limitedRequest } from './utils/limited-request';
import { checkReadiness } from './services/readiness.service';
import { cleanupExpiredAttemptResponses } from './services/attempt-response-cleanup.service';
import { cleanupCompletedSocialChallenges } from './services/social-challenge-cleanup.service';
import { cleanupExpiredNotifications } from './services/notification-inbox.service';

createServer(createApp()).listen(8080);
async function serveAsset(request: Request, bindings: Bindings): Promise<Response> {
  if (request.method !== 'GET') throw errors.notFound();
  const key = await verifyAssetUrl(new URL(request.url), bindings.ASSET_SIGNING_SECRET);
  if (key.startsWith('All_Exam_Mock_Test/')) {
    if (!bindings.MOCK_TEST_BUCKET) throw errors.serviceUnavailable('The mock test bucket is not configured.');
    return streamAsset(request, bindings, bindings.MOCK_TEST_BUCKET, key);
  }
  return streamAsset(request, bindings, bindings.CONTENT_BUCKET, key);
}
async function serveBookAsset(request: Request, bindings: Bindings): Promise<Response> {
  if (request.method !== 'GET') throw errors.notFound();
  const key = await verifyBookAssetUrl(new URL(request.url), bindings.ASSET_SIGNING_SECRET);
  if (!bindings.ALL_BOOKS_BUCKET) throw errors.serviceUnavailable('The study library bucket is not configured.');
  return streamAsset(request, bindings, bindings.ALL_BOOKS_BUCKET, key);
}
async function streamAsset(
  request: Request,
  bindings: Bindings,
  bucket: Bindings['CONTENT_BUCKET'],
  key: string,
): Promise<Response> {
  const isPdf = /\.pdf$/i.test(key);
  const rangeHeader = isPdf ? request.headers.get('range') : null;
  let object;
  let totalSize: number | undefined;
  let range: { offset: number; length: number } | undefined;
  if (isPdf) {
    let metadata;
    try { metadata = await bucket.head(key); }
    catch { throw errors.serviceUnavailable('Asset storage is unavailable.'); }
    if (!metadata) throw errors.notFound('PDF was not found.');
    totalSize = metadata.size;
    if (totalSize < 1 || totalSize > 100 * 1024 * 1024) {
      throw errors.serviceUnavailable('PDF is empty or exceeds the size limit.');
    }
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (!match || (!match[1] && !match[2])) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${totalSize}` } });
      }
      let start: number;
      let end: number;
      if (!match[1]) {
        const suffixLength = Number(match[2]);
        if (!Number.isSafeInteger(suffixLength) || suffixLength < 1) {
          return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${totalSize}` } });
        }
        start = Math.max(0, totalSize - suffixLength);
        end = totalSize - 1;
      } else {
        start = Number(match[1]);
        end = match[2] ? Number(match[2]) : totalSize - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 ||
            end < start || start >= totalSize) {
          return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${totalSize}` } });
        }
        end = Math.min(end, totalSize - 1);
      }
      range = { offset: start, length: end - start + 1 };
    }
  }
  try {
    object = range
      ? await bucket.get(key, { range })
      : await bucket.get(key);
  }
  catch { throw errors.serviceUnavailable('Asset storage is unavailable.'); }
  if (!object) throw errors.notFound(isPdf ? 'PDF was not found.' : 'Image was not found.');
  if (!isPdf && object.size > 10 * 1024 * 1024) throw errors.serviceUnavailable('Image exceeds the size limit.');
  const extension = key.split('.').pop()!.toLowerCase();
  const types: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' };
  const headers = new Headers({
    'Content-Type': isPdf ? 'application/pdf' : types[extension] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  });
  if (isPdf && totalSize !== undefined) {
    const fileName = key.split('/').at(-1)!;
    headers.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Content-Length', String(range?.length ?? object.size));
    if (range) {
      headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${totalSize}`);
      return new Response(object.body, { status: 206, headers });
    }
  }
  return new Response(object.body, { headers });
}
export default {
  async fetch(request: Request, bindings: Bindings): Promise<Response> {
    const requestId = crypto.randomUUID();
    const origin = request.headers.get('origin');
    let allowedOrigin = false;
    let response: Response;
    try {
      validateBindings(bindings);
      const allowed = bindings.CORS_ORIGINS.split(',').map((value) => value.trim());
      allowedOrigin = Boolean(origin && allowed.includes(origin));
      if (origin && !allowedOrigin) throw errors.forbidden('Origin is not allowed.');
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      let limit;
      try { limit = await bindings.IP_RATE_LIMITER.limit({ key: `ip:${ip}` }); }
      catch { throw errors.serviceUnavailable('Request limiter is unavailable.'); }
      if (!limit.success) throw errors.tooManyRequests();
      if (request.method === 'OPTIONS') {
        const method = request.headers.get('Access-Control-Request-Method') ?? '';
        const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') ?? '').toLowerCase().split(',').map((header) => header.trim()).filter(Boolean);
        if (!allowedOrigin || !['GET', 'POST', 'PATCH', 'DELETE'].includes(method) ||
            requestedHeaders.some((header) => !['authorization', 'content-type'].includes(header))) {
          throw errors.forbidden('Invalid CORS preflight.');
        }
        response = new Response(null, { status: 204 });
      } else {
        const limited = await limitedRequest(request);
        const headers = new Headers(limited.headers);
        headers.set('X-Request-Id', requestId);
        const forwarded = new Request(limited, { headers });
        response = await withBindings(bindings, () =>
          new URL(request.url).pathname === '/api/assets'
            ? serveAsset(forwarded, bindings)
            : new URL(request.url).pathname === '/api/book-assets'
              ? serveBookAsset(forwarded, bindings)
            : new URL(request.url).pathname === '/api/ready' && request.method === 'GET'
              ? checkReadiness().then((result) => Response.json(result))
              : handleAsNodeRequest(8080, forwarded));
      }
    } catch (error) {
      const safe = error instanceof AppError ? error : errors.internal();
      console.error(JSON.stringify({ event: 'request_error', requestId,
        code: error instanceof AppError ? safe.code : 'internal', status: safe.status }));
      response = Response.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status });
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Request-Id', requestId);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'no-referrer');
    const isPdfAsset = response.headers.get('Content-Type') === 'application/pdf';
    if (isPdfAsset) {
      headers.delete('X-Frame-Options');
      headers.set('Content-Security-Policy',
        `default-src 'none'; frame-ancestors 'self' ${bindings.CORS_ORIGINS.split(',').map((value) => value.trim()).join(' ')}`);
      headers.set('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range');
    } else {
      headers.set('X-Frame-Options', 'DENY');
      headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }
    headers.set('Vary', 'Origin');
    if (bindings.ENVIRONMENT !== 'development') headers.set('Strict-Transport-Security', 'max-age=31536000');
    if (allowedOrigin && origin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE');
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      headers.set('Access-Control-Max-Age', '600');
    }
    console.log(JSON.stringify({ event: 'request', requestId, method: request.method,
      status: response.status }));
    return new Response(response.body, { status: response.status, headers });
  },
  async scheduled(controller: { cron: string; scheduledTime: number }, bindings: Bindings): Promise<void> {
    try {
      const cleaned = await cleanupExpiredAttemptResponses(bindings.DB, bindings.CONTENT_BUCKET);
      console.log(JSON.stringify({
        event: 'attempt_response_cleanup',
        cron: controller.cron,
        cleaned,
      }));
    } catch (error) {
      console.error(JSON.stringify({
        event: 'attempt_response_cleanup_failed',
        cron: controller.cron,
        message: error instanceof Error ? error.message : 'Unknown cleanup error.',
      }));
      throw error;
    }
    try {
      const cleaned = await cleanupCompletedSocialChallenges(bindings.DB);
      console.log(JSON.stringify({
        event: 'completed_social_challenge_cleanup',
        cron: controller.cron,
        cleaned,
      }));
    } catch (error) {
      console.error(JSON.stringify({
        event: 'completed_social_challenge_cleanup_failed',
        cron: controller.cron,
        message: error instanceof Error ? error.message : 'Unknown cleanup error.',
      }));
      throw error;
    }
    try {
      const cleaned = await cleanupExpiredNotifications(bindings.DB);
      console.log(JSON.stringify({
        event: 'notification_inbox_cleanup',
        cron: controller.cron,
        cleaned,
      }));
    } catch (error) {
      console.error(JSON.stringify({
        event: 'notification_inbox_cleanup_failed',
        cron: controller.cron,
        message: error instanceof Error ? error.message : 'Unknown notification cleanup error.',
      }));
      throw error;
    }
  },
};
