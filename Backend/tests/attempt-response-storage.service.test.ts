import assert from 'node:assert/strict';
import test from 'node:test';

import { loadAttemptResponses, storeAttemptResponses } from '../src/services/attempt-response-storage.service.ts';
import type { BucketMetadata, BucketObject, PrivateBucket } from '../src/types/platform.ts';
import type { AttemptResponse } from '../src/types/attempt.types.ts';

class FakeBucket implements PrivateBucket {
  readonly objects = new Map<string, Uint8Array>();
  lastPutMetadata: BucketMetadata['httpMetadata'];

  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Blob | ReadableStream<Uint8Array> | string,
    options?: { httpMetadata?: { contentType?: string; contentEncoding?: string } },
  ): Promise<BucketMetadata> {
    const bytes = typeof value === 'string'
      ? new TextEncoder().encode(value)
      : value instanceof Blob
        ? new Uint8Array(await value.arrayBuffer())
        : value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : ArrayBuffer.isView(value)
            ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
            : new Uint8Array(await new Response(value).arrayBuffer());
    this.objects.set(key, bytes);
    this.lastPutMetadata = options?.httpMetadata;
    return { key, etag: 'etag', version: 'version', size: bytes.byteLength, httpMetadata: options?.httpMetadata };
  }

  async get(key: string): Promise<BucketObject | null> {
    const bytes = this.objects.get(key);
    if (!bytes) return null;
    return {
      key, etag: 'etag', version: 'version', size: bytes.byteLength,
      body: new Blob([bytes]).stream(),
      arrayBuffer: async () => bytes.slice().buffer,
    };
  }

  async head(key: string): Promise<BucketMetadata | null> {
    const bytes = this.objects.get(key);
    return bytes ? { key, etag: 'etag', version: 'version', size: bytes.byteLength } : null;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async list(): Promise<{ objects: BucketMetadata[]; truncated: boolean }> {
    return { objects: [], truncated: false };
  }
}

test('attempt responses round-trip through gzip-compressed private object storage', async () => {
  const bucket = new FakeBucket();
  const responses: AttemptResponse[] = [{
    questionIndex: 0,
    questionId: 'question-1',
    selectedOption: '42',
    isCorrect: true,
    markedForReview: false,
    visited: true,
  }];

  await storeAttemptResponses(bucket, 'attempt-responses/test.json.gz', responses);

  assert.equal(bucket.lastPutMetadata?.contentEncoding, 'gzip');
  assert.deepEqual(
    await loadAttemptResponses(bucket, 'attempt-responses/test.json.gz'),
    responses,
  );
});
