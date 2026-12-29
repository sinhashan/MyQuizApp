import assert from 'node:assert/strict';
import test from 'node:test';

import { limitedRequest } from '../src/utils/limited-request.ts';

const url = 'https://example.test/api/notifications/inbox';

function streamedRequest(method: string, chunks: Uint8Array[]): Request {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return { url, method, headers: new Headers(), body } as Request;
}

test('accepts and strips an empty streamed DELETE body', async () => {
  const request = await limitedRequest(streamedRequest('DELETE', []));

  assert.equal(request.method, 'DELETE');
  assert.equal(request.body, null);
});

test('continues rejecting non-empty bodies on methods other than POST and PATCH', async () => {
  await assert.rejects(
    limitedRequest(streamedRequest('DELETE', [new TextEncoder().encode('not empty')])),
    /This method cannot contain a request body/,
  );
});

test('preserves allowed POST request bodies', async () => {
  const body = '{"clear":true}';
  const request = await limitedRequest(streamedRequest('POST', [new TextEncoder().encode(body)]));

  assert.equal(await request.text(), body);
});
