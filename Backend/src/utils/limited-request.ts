import { AppError, errors } from './errors.ts';

const maxRequestBytes = 1024 * 1024;

export async function limitedRequest(request: Request, timeoutMs = 10_000): Promise<Request> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxRequestBytes)) {
    throw new AppError('Request body exceeds the size limit.', 413, 'payload_too_large');
  }
  if (request.headers.has('content-encoding')) {
    throw errors.badRequest('Compressed request bodies are not supported.');
  }
  if (!request.body) return request;

  const acceptsBody = request.method === 'POST' || request.method === 'PATCH';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new AppError('Request body upload timed out.', 408, 'request_timeout')),
      timeoutMs,
    );
  });
  try {
    while (true) {
      const chunk = await Promise.race([reader.read(), deadline]);
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxRequestBytes) {
        throw new AppError('Request body exceeds the size limit.', 413, 'payload_too_large');
      }
      chunks.push(chunk.value);
    }
  } catch (error) {
    void reader.cancel().catch(() => console.warn('[request] Input stream cancellation failed.'));
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  if (!acceptsBody) {
    if (size > 0) throw errors.badRequest('This method cannot contain a request body.');
    return new Request(request.url, { method: request.method, headers: request.headers });
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Request(request.url, { method: request.method, headers: request.headers, body });
}
