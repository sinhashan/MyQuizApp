import assert from 'node:assert/strict';
import test from 'node:test';

import { supportedFirebaseProvider } from '../src/utils/auth-provider.ts';

test('accepts Google, email/password, and anonymous providers and rejects other providers', () => {
  assert.equal(supportedFirebaseProvider('google.com'), 'google.com');
  assert.equal(supportedFirebaseProvider('anonymous'), 'anonymous');
  assert.equal(supportedFirebaseProvider('password'), 'password');
  assert.equal(supportedFirebaseProvider('phone'), null);
});
