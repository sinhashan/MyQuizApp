import type { AttemptResponse } from '../types/attempt.types';
import type { PrivateBucket } from '../types/platform';
import { errors } from '../utils/errors.ts';

const maxDecompressedBytes = 5 * 1024 * 1024;

export async function storeAttemptResponses(
  bucket: PrivateBucket,
  key: string,
  responses: AttemptResponse[],
): Promise<void> {
  const json = JSON.stringify(responses);
  const compressed = await new Response(
    new Blob([json]).stream().pipeThrough(new CompressionStream('gzip')),
  ).arrayBuffer();
  await bucket.put(key, compressed, {
    httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
  });
}

export async function loadAttemptResponses(
  bucket: PrivateBucket,
  key: string,
): Promise<AttemptResponse[]> {
  let object;
  try {
    object = await bucket.get(key);
  } catch {
    throw errors.serviceUnavailable('Attempt review storage is unavailable.');
  }
  if (!object) throw errors.serviceUnavailable('Attempt review data is unavailable.');

  let parsed: unknown;
  try {
    const compressed = await object.arrayBuffer();
    const reader = new Blob([compressed])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
      .getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxDecompressedBytes) {
        await reader.cancel();
        throw new Error('Attempt review data exceeds the size limit.');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw errors.serviceUnavailable('Stored attempt review data is invalid or unavailable.');
  }
  if (!Array.isArray(parsed)) {
    throw errors.serviceUnavailable('Stored attempt review data is invalid.');
  }
  return parsed as AttemptResponse[];
}
