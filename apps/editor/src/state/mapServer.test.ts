import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function freshStore() {
  const storage = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  });
  vi.resetModules();
  return (await import('./mapServer')).useMapServer;
}

describe('map server connection', () => {
  it('drops the token when the address changes, so it never reaches another server', async () => {
    const store = await freshStore();
    store.getState().setAddress('http://a.example:7681');
    store.getState().setToken('secret-a');
    store.getState().setAddress('http://a.example:7681/');
    expect(store.getState().token).toBe('secret-a');
    store.getState().setAddress('http://b.example:7681');
    expect(store.getState()).toMatchObject({ address: 'http://b.example:7681', token: '' });
  });
});
