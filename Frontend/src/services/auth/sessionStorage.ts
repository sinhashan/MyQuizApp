import * as SecureStore from 'expo-secure-store';

import { createChunkedStorage, type KeyValueStorage } from './chunkedStorage';

const secureStorage = createChunkedStorage({
  getItem: (key) => SecureStore.getItemAsync(toSecureStoreKey(key)),
  setItem: (key, value) => SecureStore.setItemAsync(toSecureStoreKey(key), value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }),
  removeItem: (key) => SecureStore.deleteItemAsync(toSecureStoreKey(key)),
});
export const sessionStorage: KeyValueStorage = secureStorage;

function toSecureStoreKey(key: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes: number[] = [];
  for (const character of key) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) throw new Error('Invalid Firebase storage key.');
    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  let encoded = 'firebase_';

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1] ?? 0;
    const third = bytes[index + 2] ?? 0;
    encoded += alphabet[first >> 2];
    encoded += alphabet[((first & 0x03) << 4) | (second >> 4)];
    if (index + 1 < bytes.length) {
      encoded += alphabet[((second & 0x0f) << 2) | (third >> 6)];
    }
    if (index + 2 < bytes.length) encoded += alphabet[third & 0x3f];
  }

  return encoded;
}
