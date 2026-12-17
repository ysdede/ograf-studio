import { afterEach, describe, expect, it, vi } from 'vitest';

interface Call {
  url: string;
  init: RequestInit | undefined;
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function freshMapServer(handler: Handler) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  });
  vi.resetModules();
  const module = await import('./mapServer');
  return { mapServer: module.mapServer, useMapServer: module.useMapServer, calls };
}

const looksCalls = (calls: Call[]) => calls.filter((call) => call.url === '/api/map-server/looks');

describe('map server connection', () => {
  it('asks the host for its map server before every call and sends no address of its own', async () => {
    const { mapServer, calls } = await freshMapServer((url) =>
      url === '/api/map-server/config'
        ? json({ base: 'http://map.example:7681' })
        : json({ looks: [] }),
    );

    await mapServer.looks();
    await mapServer.looks();
    expect(calls.map((request) => request.url)).toEqual([
      '/api/map-server/config',
      '/api/map-server/looks',
      '/api/map-server/config',
      '/api/map-server/looks',
    ]);
    for (const request of looksCalls(calls)) {
      const headers = new Headers(request.init?.headers);
      expect(headers.get('X-OGraf-Map-Relay')).toBe('1');
      expect(headers.has('X-Map-Server')).toBe(false);
    }
  });

  it('sends the token to the base it was entered for', async () => {
    const { mapServer, useMapServer, calls } = await freshMapServer((url) =>
      url === '/api/map-server/config'
        ? json({ base: 'http://a.example:7681' })
        : json({ looks: [] }),
    );
    await mapServer.looks();
    useMapServer.getState().setToken('secret-a');
    await mapServer.looks();
    expect(new Headers(looksCalls(calls)[1]!.init?.headers).get('X-Map-Server-Token')).toBe(
      'secret-a',
    );
  });

  it('drops the token when the host names another server', async () => {
    let configs = 0;
    const { mapServer, useMapServer, calls } = await freshMapServer((url) => {
      if (url !== '/api/map-server/config') return json({ looks: [] });
      configs += 1;
      return json({ base: configs === 1 ? 'http://a.example:7681' : 'http://b.example:7681' });
    });
    await mapServer.looks();
    useMapServer.getState().setToken('secret-a');

    // The host restarted with another OGRAF_MAP_SERVER: the token must not travel there.
    await mapServer.looks();
    expect(useMapServer.getState()).toMatchObject({
      address: 'http://b.example:7681',
      token: '',
      needsToken: false,
    });
    expect(looksCalls(calls)).toHaveLength(2);
    expect(new Headers(looksCalls(calls)[1]!.init?.headers).has('X-Map-Server-Token')).toBe(false);
  });

  it('sends a token entered before the host named its base', async () => {
    const { mapServer, useMapServer, calls } = await freshMapServer((url) =>
      url === '/api/map-server/config'
        ? json({ base: 'http://a.example:7681' })
        : json({ looks: [] }),
    );
    useMapServer.getState().setToken('secret');
    await mapServer.looks();
    expect(new Headers(calls[1]!.init?.headers).get('X-Map-Server-Token')).toBe('secret');
  });

  it('asks for the token when the map server refuses it', async () => {
    const { mapServer, useMapServer } = await freshMapServer((url) =>
      url === '/api/map-server/config'
        ? json({ base: 'http://map.example:7681' })
        : json({ detail: 'Unauthorized' }, 401),
    );
    await expect(mapServer.looks()).rejects.toThrow('The map server needs its token.');
    expect(useMapServer.getState().needsToken).toBe(true);
  });

  it('explains a host without the config route', async () => {
    const { mapServer } = await freshMapServer(() => new Response('Not Found', { status: 404 }));
    await expect(mapServer.looks()).rejects.toThrow(
      'Studio’s server has no map relay. Restart it from this version.',
    );
  });

  it('links to the desk of the configured base', async () => {
    const { mapServer, calls } = await freshMapServer(() =>
      json({ base: 'http://map.example:7681' }),
    );
    expect(await mapServer.deskUrl()).toBe('http://map.example:7681/desk');
    expect(await mapServer.deskUrl()).toBe('http://map.example:7681/desk');
    expect(calls).toHaveLength(1);
  });

  it('names a global tile set with the zoom the server draws from it', async () => {
    const { mapServer } = await freshMapServer((url) =>
      url === '/api/map-server/config'
        ? json({ base: 'http://map.example:7681' })
        : json({
            collections: [
              { id: 'world', maxzoom: 7, extent: { spatial: { bbox: [[-180, -85, 180, 85]] } } },
              { id: 'london-wide', maxzoom: 17 },
              { id: 'london', maxzoom: 17 },
            ],
          }),
    );
    expect(await mapServer.streetAreas()).toEqual(['world ≤ z8', 'london']);
  });
});
