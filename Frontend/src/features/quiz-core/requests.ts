export function createSingleflight<Value>() {
  const flights = new Map<string, Promise<Value>>();
  return {
    run(key: string, load: () => Promise<Value>): Promise<Value> {
      const pending = flights.get(key);
      if (pending) return pending;
      const request = Promise.resolve().then(load).finally(() => {
        if (flights.get(key) === request) flights.delete(key);
      });
      flights.set(key, request);
      return request;
    },
    forget(key: string) {
      flights.delete(key);
    },
    clear() {
      flights.clear();
    },
  };
}
