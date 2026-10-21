import { afterEach, expect, it, vi } from 'vitest';
import { createId } from './id';

afterEach(() => vi.unstubAllGlobals());

it('creates unique RFC4122 v4 IDs on LAN HTTP without crypto.randomUUID', () => {
  const secureRandom = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  vi.stubGlobal('crypto', { getRandomValues: secureRandom });
  const ids = Array.from({ length: 100 }, () => createId('layer'));
  expect(new Set(ids).size).toBe(100);
  for (const id of ids)
    expect(id).toMatch(/^layer-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
});

it('preserves native UUID generation when available', () => {
  const randomUUID = vi.fn(() => '7a4fcb31-4559-44af-b65b-354663aa9f30');
  vi.stubGlobal('crypto', { randomUUID });
  expect(createId('item')).toBe('item-7a4fcb31-4559-44af-b65b-354663aa9f30');
  expect(randomUUID).toHaveBeenCalledOnce();
});
