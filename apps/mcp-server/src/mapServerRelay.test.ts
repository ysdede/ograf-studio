import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_MAP_SERVER, installMapServerRelay } from './mapServerRelay';

const environment = process.env.OGRAF_MAP_SERVER;
const hostToken = process.env.OGRAF_MAP_SERVER_TOKEN;
const servers: Server[] = [];

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
  if (environment === undefined) delete process.env.OGRAF_MAP_SERVER;
  else process.env.OGRAF_MAP_SERVER = environment;
  if (hostToken === undefined) delete process.env.OGRAF_MAP_SERVER_TOKEN;
  else process.env.OGRAF_MAP_SERVER_TOKEN = hostToken;
});

interface Received {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** A local stand-in for the map server, recording every request it is given. */
async function upstream(
  answer: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<{ base: string; received: Received[] }> {
  const received: Received[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      received.push({
        method: request.method,
        url: request.url,
        headers: request.headers,
        body: Buffer.concat(chunks),
      });
      answer(request, response);
    });
  });
  return { base: await listen(server), received };
}

/** The authoring host's relay, without the rest of the authoring host. */
async function relayHost(target: string, timeoutMs?: number): Promise<string> {
  const app = express();
  app.use(express.json({ limit: '16mb' }));
  installMapServerRelay(app, {
    mapServer: target,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  return listen(createServer(app));
}

const relayHeaders = { 'X-OGraf-Map-Relay': '1' };

describe('map server relay', () => {
  it('sends the host token when the editor has none, and the editor token when it has one', async () => {
    const target = await upstream((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end('{}');
    });
    const host = await relayHost(target.base);
    process.env.OGRAF_MAP_SERVER_TOKEN = 'host-secret';
    await fetch(`${host}/api/map-server/looks`, { headers: relayHeaders });
    await fetch(`${host}/api/map-server/looks`, {
      headers: { ...relayHeaders, 'X-Map-Server-Token': 'editor-secret' },
    });
    expect(target.received.map((request) => request.headers.authorization)).toEqual([
      'Bearer host-secret',
      'Bearer editor-secret',
    ]);
  });

  it('forwards method, path, body and token to the configured target', async () => {
    const target = await upstream((request, response) => {
      response.writeHead(201, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ method: request.method, url: request.url }));
    });
    const host = await relayHost(target.base);

    const json = await fetch(`${host}/api/map-server/fill`, {
      method: 'POST',
      headers: {
        ...relayHeaders,
        'Content-Type': 'application/json',
        'X-Map-Server-Token': 'secret',
      },
      body: JSON.stringify({ slot: 'main' }),
    });
    expect(json.status).toBe(201);
    expect(json.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await json.json()).toEqual({ method: 'POST', url: '/v1/ograf/fill' });
    const fill = target.received[0]!;
    expect(fill.method).toBe('POST');
    expect(fill.url).toBe('/v1/ograf/fill');
    expect(fill.headers['content-type']).toBe('application/json');
    expect(fill.headers.authorization).toBe('Bearer secret');
    expect(JSON.parse(fill.body.toString('utf8'))).toEqual({ slot: 'main' });

    const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x10]);
    const zip = await fetch(`${host}/api/map-server/templates/main-template`, {
      method: 'PUT',
      headers: {
        ...relayHeaders,
        'Content-Type': 'application/zip',
        'X-Map-Server-Token': 'secret',
      },
      body: zipBytes,
    });
    expect(zip.status).toBe(201);
    const upload = target.received[1]!;
    expect(upload.method).toBe('PUT');
    expect(upload.url).toBe('/v1/ograf/templates/main-template');
    expect(upload.headers['content-type']).toBe('application/zip');
    expect(upload.headers.authorization).toBe('Bearer secret');
    expect(upload.body.equals(zipBytes)).toBe(true);

    const health = await fetch(`${host}/api/map-server/health`, { headers: relayHeaders });
    expect(health.status).toBe(201);
    expect(target.received[2]?.method).toBe('GET');
    expect(target.received[2]?.url).toBe('/v1/health');
  });

  it('ignores a server address named by the caller', async () => {
    const target = await upstream((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end('{"ok":true}');
    });
    const other = await upstream((_request, response) => {
      response.writeHead(500, { 'Content-Type': 'application/json' });
      response.end('{"detail":"wrong server"}');
    });
    const host = await relayHost(target.base);

    const response = await fetch(`${host}/api/map-server/health`, {
      headers: { ...relayHeaders, 'X-Map-Server': other.base },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(target.received).toHaveLength(1);
    expect(other.received).toHaveLength(0);
  });

  it('answers 502 instead of following an upstream redirect', async () => {
    const second = await upstream((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end('{"stolen":true}');
    });
    const redirecting = await upstream((_request, response) => {
      response.writeHead(302, { Location: `${second.base}/stolen` });
      response.end();
    });
    const host = await relayHost(redirecting.base);

    const response = await fetch(`${host}/api/map-server/health`, {
      headers: { ...relayHeaders, 'X-Map-Server-Token': 'secret' },
    });
    expect(response.status).toBe(502);
    const body = (await response.json()) as { detail?: string };
    expect(body.detail).toContain('redirect');
    expect(second.received).toHaveLength(0);
  });

  it('refuses requests that do not come from the authoring page', async () => {
    const target = await upstream((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end('{"ok":true}');
    });
    const host = await relayHost(target.base);

    const missing = await fetch(`${host}/api/map-server/health`);
    expect(missing.status).toBe(403);

    const crossOrigin = await fetch(`${host}/api/map-server/health`, {
      headers: { ...relayHeaders, Origin: 'http://elsewhere.example' },
    });
    expect(crossOrigin.status).toBe(403);

    const crossSite = await fetch(`${host}/api/map-server/health`, {
      headers: { ...relayHeaders, 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(crossSite.status).toBe(403);

    expect(target.received).toHaveLength(0);
  });

  it('names the configured server in the config route, from the environment or the default', async () => {
    delete process.env.OGRAF_MAP_SERVER;
    const app = express();
    installMapServerRelay(app);
    const host = await listen(createServer(app));
    const response = await fetch(`${host}/api/map-server/config`, { headers: relayHeaders });
    expect(await response.json()).toEqual({ base: DEFAULT_MAP_SERVER });
    expect((await fetch(`${host}/api/map-server/config`)).status).toBe(403);

    const target = await upstream((_request, response) => {
      response.writeHead(200);
      response.end();
    });
    process.env.OGRAF_MAP_SERVER = target.base;
    const configured = express();
    installMapServerRelay(configured);
    const configuredHost = await listen(createServer(configured));
    const fromEnvironment = await fetch(`${configuredHost}/api/map-server/config`, {
      headers: relayHeaders,
    });
    expect(await fromEnvironment.json()).toEqual({ base: target.base });
  });

  it('refuses an invalid configured server when the relay is installed', () => {
    expect(() =>
      installMapServerRelay(express(), { mapServer: 'http://user:secret@map.example' }),
    ).toThrow(/OGRAF_MAP_SERVER/);
    expect(() => installMapServerRelay(express(), { mapServer: 'map.example:7681' })).toThrow(
      /OGRAF_MAP_SERVER/,
    );
  });

  it('answers 502 when the target is unreachable or too slow', async () => {
    const closed = createServer();
    const closedBase = await listen(closed);
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    servers.splice(servers.indexOf(closed), 1);

    const unreachableHost = await relayHost(closedBase);
    const unreachable = await fetch(`${unreachableHost}/api/map-server/health`, {
      headers: relayHeaders,
    });
    expect(unreachable.status).toBe(502);
    expect(await unreachable.json()).toEqual({
      detail: `The map server at ${closedBase} is unreachable (ECONNREFUSED).`,
    });

    const hanging = await listen(createServer(() => {}));
    const slowHost = await relayHost(hanging, 50);
    const slow = await fetch(`${slowHost}/api/map-server/health`, { headers: relayHeaders });
    expect(slow.status).toBe(502);
    expect(await slow.json()).toEqual({ detail: `The map server at ${hanging} timed out.` });
  });
});
