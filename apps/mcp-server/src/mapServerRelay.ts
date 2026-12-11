import express, { type Express, type Request, type Response } from 'express';

/** The broadcast map server accepts an OGraf package of up to 64 MB. */
const PACKAGE_LIMIT = '64mb';
const TIMEOUT_MS = 180_000;
const TEMPLATE_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/**
 * The shared map server for templates (Linux host zdaidev). The relay is the one place that
 * names it: the editor reads the address from `GET /api/map-server/config`.
 */
export const DEFAULT_MAP_SERVER = 'http://zdaidev.local:7681';

/**
 * The map server's fixed routes Studio uses. The relay calls them from this process, so the
 * map server sees a non-browser caller and needs no browser origin listed; a remote map server
 * still needs its token, which the editor holds in memory and sends per request.
 */
const ROUTES: Record<string, { method: 'GET' | 'POST'; path: string }> = {
  health: { method: 'GET', path: '/v1/health' },
  looks: { method: 'GET', path: '/v1/looks' },
  collections: { method: 'GET', path: '/v1/collections' },
  fonts: { method: 'GET', path: '/v1/ograf/fonts' },
  templates: { method: 'GET', path: '/v1/ograf/templates' },
  'validate-slot': { method: 'POST', path: '/v1/ograf/validate-slot' },
  fill: { method: 'POST', path: '/v1/ograf/fill' },
};

function sameOrigin(request: Request): boolean {
  // Custom header blocks cross-origin HTML forms; this route grants no CORS.
  if (request.get('X-OGraf-Map-Relay') !== '1') return false;
  const origin = request.get('Origin');
  return (
    (!origin || origin === `${request.protocol}://${request.get('host')}`) &&
    request.get('Sec-Fetch-Site') !== 'cross-site'
  );
}

/** The configured map server, as an origin plus optional base path; never with credentials. */
export function mapServerBase(value: string | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** The relay's target is the host's setting, never something a request names. */
function resolveMapServer(configured: string | undefined): string {
  const source = configured?.trim() || process.env.OGRAF_MAP_SERVER?.trim() || DEFAULT_MAP_SERVER;
  const base = mapServerBase(source);
  if (!base)
    throw new Error(
      'OGRAF_MAP_SERVER must be an http or https origin with an optional base path, without ' +
        'credentials, query or fragment.',
    );
  return base;
}

interface Target {
  base: string;
  timeoutMs: number;
}

async function relay(
  request: Request,
  response: Response,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  target: Target,
  body?: { bytes: Blob | string; type: string },
) {
  if (!sameOrigin(request)) return response.status(403).json({ detail: 'Not allowed.' });
  // The editor's in-memory token wins; otherwise the host's own, which never leaves this process
  // except as the Authorization header to the host-configured server.
  const token = request.get('X-Map-Server-Token') || process.env.OGRAF_MAP_SERVER_TOKEN?.trim();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = body.type;
  let upstream: globalThis.Response;
  try {
    upstream = await fetch(`${target.base}${path}`, {
      method,
      headers,
      ...(body ? { body: body.bytes } : {}),
      // A redirect would send the caller's token wherever the map server points; never follow it.
      redirect: 'manual',
      signal: AbortSignal.timeout(target.timeoutMs),
    });
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : 'unreachable';
    return response.status(502).json({ detail: `The map server at ${target.base} is ${reason}.` });
  }
  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel().catch(() => {});
    return response.status(502).json({
      detail: `The map server at ${target.base} answered with a redirect; the relay does not follow redirects.`,
    });
  }
  const text = await upstream.text();
  response.status(upstream.status);
  response.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/json');
  response.setHeader('Cache-Control', 'no-store');
  return response.send(text);
}

export interface MapServerRelayOptions {
  /** The map server, as an origin plus optional base path; defaults to OGRAF_MAP_SERVER. */
  mapServer?: string;
  /** How long one upstream call may take; 180 s unless a test needs less. */
  timeoutMs?: number;
}

export function installMapServerRelay(app: Express, options: MapServerRelayOptions = {}): void {
  const target: Target = {
    base: resolveMapServer(options.mapServer),
    timeoutMs: options.timeoutMs ?? TIMEOUT_MS,
  };
  // The editor never names a server itself: it asks the host which one it relays to.
  app.get('/api/map-server/config', (request: Request, response: Response) => {
    if (!sameOrigin(request)) return response.status(403).json({ detail: 'Not allowed.' });
    response.setHeader('Cache-Control', 'no-store');
    return response.json({ base: target.base });
  });
  for (const [name, route] of Object.entries(ROUTES)) {
    const handler = (request: Request, response: Response) =>
      relay(
        request,
        response,
        route.method,
        route.path,
        target,
        route.method === 'POST'
          ? { bytes: JSON.stringify(request.body ?? {}), type: 'application/json' }
          : undefined,
      );
    if (route.method === 'GET') app.get(`/api/map-server/${name}`, handler);
    else app.post(`/api/map-server/${name}`, handler);
  }
  app.put(
    '/api/map-server/templates/:templateId',
    express.raw({ type: ['application/zip', 'application/octet-stream'], limit: PACKAGE_LIMIT }),
    (request: Request, response: Response) => {
      const id = String(request.params.templateId ?? '');
      if (!TEMPLATE_ID.test(id))
        return response.status(400).json({ detail: 'Template id: a-z, 0-9, ".", "_" or "-".' });
      if (!Buffer.isBuffer(request.body) || request.body.length === 0)
        return response.status(400).json({ detail: 'Send the exported package zip.' });
      return relay(request, response, 'PUT', `/v1/ograf/templates/${id}`, target, {
        bytes: new Blob([new Uint8Array(request.body)]),
        type: 'application/zip',
      });
    },
  );
}
