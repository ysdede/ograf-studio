import express, { type Express, type Request, type Response } from 'express';

/** The broadcast map server accepts an OGraf package of up to 64 MB. */
const PACKAGE_LIMIT = '64mb';
const TIMEOUT_MS = 180_000;
const TEMPLATE_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/**
 * The map server's fixed routes Studio uses. The relay calls them from this process, so the
 * map server sees a non-browser caller and needs no browser origin listed; a remote map server
 * still needs its token, which the editor holds in memory and sends per request.
 */
const ROUTES: Record<string, { method: 'GET' | 'POST'; path: string }> = {
  health: { method: 'GET', path: '/v1/health' },
  looks: { method: 'GET', path: '/v1/looks' },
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

async function relay(
  request: Request,
  response: Response,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: { bytes: Blob | string; type: string },
) {
  if (!sameOrigin(request)) return response.status(403).json({ detail: 'Not allowed.' });
  const base = mapServerBase(request.get('X-Map-Server'));
  if (!base) return response.status(400).json({ detail: 'Set the map server address.' });
  const token = request.get('X-Map-Server-Token');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = body.type;
  let upstream: globalThis.Response;
  try {
    upstream = await fetch(`${base}${path}`, {
      method,
      headers,
      ...(body ? { body: body.bytes } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : 'unreachable';
    return response.status(502).json({ detail: `The map server at ${base} is ${reason}.` });
  }
  const text = await upstream.text();
  response.status(upstream.status);
  response.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/json');
  response.setHeader('Cache-Control', 'no-store');
  return response.send(text);
}

export function installMapServerRelay(app: Express): void {
  for (const [name, route] of Object.entries(ROUTES)) {
    const handler = (request: Request, response: Response) =>
      relay(
        request,
        response,
        route.method,
        route.path,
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
      return relay(request, response, 'PUT', `/v1/ograf/templates/${id}`, {
        bytes: new Blob([new Uint8Array(request.body)]),
        type: 'application/zip',
      });
    },
  );
}
