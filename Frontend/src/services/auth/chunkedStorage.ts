export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

interface Manifest {
  version: 1;
  generation: string;
  count: number;
}

function parseManifest(raw: string | null): Manifest | null {
  if (raw === null) return null;
  const value: unknown = JSON.parse(raw);
  if (
    typeof value !== 'object' || value === null ||
    !('version' in value) || value.version !== 1 ||
    !('generation' in value) || typeof value.generation !== 'string' ||
    !/^[a-z0-9-]+$/.test(value.generation) ||
    !('count' in value) || typeof value.count !== 'number' ||
    !Number.isInteger(value.count) || value.count < 1 || value.count > 128
  ) {
    throw new Error('Stored authentication data is invalid.');
  }
  return { version: 1, generation: value.generation, count: value.count };
}

// Small chunks avoid historical iOS Keychain limits; publishing the manifest
// last means readers never observe a partially written session.
export function createChunkedStorage(storage: KeyValueStorage): KeyValueStorage {
  const pending = new Map<string, Promise<unknown>>();
  let generation = 0;
  const chunkKey = (key: string, manifest: Manifest, index: number) =>
    `${key}.${manifest.generation}.${index}`;

  async function locked<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = pending.get(key) ?? Promise.resolve();
    const next = previous.then(work, work);
    pending.set(key, next);
    try {
      return await next;
    } finally {
      if (pending.get(key) === next) pending.delete(key);
    }
  }

  async function removeChunks(key: string, manifest: Manifest): Promise<void> {
    await Promise.all(
      Array.from({ length: manifest.count }, (_, index) =>
        storage.removeItem(chunkKey(key, manifest, index))),
    );
  }

  return {
    getItem: (key) => locked(key, async () => {
      const manifest = parseManifest(await storage.getItem(key));
      if (!manifest) return null;
      const parts = await Promise.all(
        Array.from({ length: manifest.count }, (_, index) =>
          storage.getItem(chunkKey(key, manifest, index))),
      );
      if (parts.some((part) => part === null)) {
        throw new Error('Stored authentication data is incomplete.');
      }
      return parts.join('');
    }),
    setItem: (key, value) => locked(key, async () => {
      if (value.length > 65_536) throw new Error('Authentication data is too large.');
      const previous = parseManifest(await storage.getItem(key));
      const parts: string[] = [];
      for (let start = 0; start < value.length;) {
        let end = Math.min(start + 512, value.length);
        const last = value.charCodeAt(end - 1);
        const following = value.charCodeAt(end);
        if (end < value.length && last >= 0xD800 && last <= 0xDBFF &&
          following >= 0xDC00 && following <= 0xDFFF) end -= 1;
        parts.push(value.slice(start, end));
        start = end;
      }
      if (parts.length === 0) parts.push('');
      if (parts.length > 128) throw new Error('Authentication data is too large.');
      let nextGeneration: string;
      do {
        nextGeneration = `${Date.now().toString(36)}-${(++generation).toString(36)}`;
      } while (nextGeneration === previous?.generation);
      const manifest: Manifest = {
        version: 1,
        generation: nextGeneration,
        count: parts.length,
      };
      const written: string[] = [];
      try {
        for (let index = 0; index < manifest.count; index += 1) {
          const destination = chunkKey(key, manifest, index);
          written.push(destination);
          await storage.setItem(destination, parts[index]);
        }
        await storage.setItem(key, JSON.stringify(manifest));
      } catch (error) {
        const cleanup = await Promise.allSettled(written.map((part) => storage.removeItem(part)));
        if (cleanup.some((result) => result.status === 'rejected')) {
          console.error('[auth-storage] Failed to clean up an incomplete secure write.');
        }
        throw error;
      }
      if (previous) await removeChunks(key, previous);
    }),
    removeItem: (key) => locked(key, async () => {
      const manifest = parseManifest(await storage.getItem(key));
      await storage.removeItem(key);
      if (manifest) await removeChunks(key, manifest);
    }),
  };
}
