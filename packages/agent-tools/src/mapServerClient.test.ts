import { describe, expect, it, vi } from 'vitest';
import { createProject, materializeMapSlot, readMapSlotBlock } from '@ograf-editor/scene-model';
import {
  callMapServer,
  configuredMapServer,
  mapFillCaptureData,
  mapFocus,
  mapSlotStarterSummaries,
} from './mapServerClient';

const env = { OGRAF_MAP_SERVER: 'http://maps.example:7681/', OGRAF_MAP_SERVER_TOKEN: 'secret' };

describe('map server client for MCP tools', () => {
  it('calls the host server with the host token in the Authorization header only', async () => {
    const fetcher = vi.fn(async () => new Response('{"looks":[]}', { status: 200 }));
    await callMapServer('/v1/looks', {}, env, fetcher as unknown as typeof fetch);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://maps.example:7681/v1/looks');
    expect(url).not.toContain('secret');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer secret' });
    expect(init.redirect).toBe('manual');
  });

  it('refuses redirects and explains a missing token without echoing one', async () => {
    const redirect = vi.fn(async () => new Response(null, { status: 302 }));
    await expect(
      callMapServer('/v1/looks', {}, env, redirect as unknown as typeof fetch),
    ).rejects.toThrow(/redirect/);
    const denied = vi.fn(async () => new Response('{}', { status: 401 }));
    const error = await callMapServer(
      '/v1/looks',
      {},
      env,
      denied as unknown as typeof fetch,
    ).catch((cause: Error) => cause);
    expect(String(error)).toMatch(/OGRAF_MAP_SERVER_TOKEN/);
    expect(String(error)).not.toContain('secret');
  });

  it('tries again only when the name did not resolve, and says so when it never does', async () => {
    vi.useFakeTimers();
    try {
      const unresolved = () =>
        Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
      const flaky = vi
        .fn()
        .mockRejectedValueOnce(unresolved())
        .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
      const answer = callMapServer('/v1/looks', {}, env, flaky as unknown as typeof fetch);
      await vi.runAllTimersAsync();
      await expect(answer).resolves.toEqual({ ok: true });
      expect(flaky).toHaveBeenCalledTimes(2);

      const never = vi.fn().mockImplementation(() => Promise.reject(unresolved()));
      const failed = callMapServer('/v1/looks', {}, env, never as unknown as typeof fetch);
      const checked = expect(failed).rejects.toThrow(/did not resolve \(ENOTFOUND\).*IP address/);
      await vi.runAllTimersAsync();
      await checked;
      expect(never).toHaveBeenCalledTimes(3);

      const refused = vi
        .fn()
        .mockRejectedValue(
          Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }),
        );
      await expect(
        callMapServer('/v1/looks', {}, env, refused as unknown as typeof fetch),
      ).rejects.toThrow('unreachable (ECONNREFUSED)');
      expect(refused).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects a server address with credentials', () => {
    expect(() => configuredMapServer({ OGRAF_MAP_SERVER: 'http://u:p@maps.example' })).toThrow();
    expect(configuredMapServer({})).toBe('http://zdaidev.local:7681');
  });

  it('reads "lat, lon" and places', () => {
    expect(mapFocus('51.5, -0.12')).toEqual({ lat: 51.5, lon: -0.12 });
    expect(mapFocus(' Leeds ')).toEqual({ place: 'Leeds' });
  });

  it('turns a fill into capture data with derived geometry and the ready gate', () => {
    const composition = createProject().compositions[0]!;
    const starter = mapSlotStarterSummaries().find((entry) => entry.id === 'incident-fs')!;
    expect(starter.rings).toBe(3);
    materializeMapSlot(composition, {
      box: [0, 0, 1920, 1080],
      pins: 1,
      labels: 2,
      rings: 1,
      callout: { size: [300, 100] },
      readyGate: true,
    });
    const slot = readMapSlotBlock(composition)!.slots[0]!;
    const data = mapFillCaptureData(
      composition,
      slot.id,
      { mapPin1X: 500, mapPin1Y: 400, mapPin1On: 1, mapRing1R: 100, mapRing1On: 1 },
      true,
    );
    expect(data).toMatchObject({ mapPin1X: 500, mapReady: 1, mapRing1D: 200 });
    expect(data.mapPin1BoxX).toBeLessThan(500);
  });
});
