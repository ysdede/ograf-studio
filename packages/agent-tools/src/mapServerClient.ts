import {
  MAP_SLOT_STARTERS,
  mapSlotDerivedValues,
  mapSlotReadyKey,
  readMapSlotBlock,
  type Composition,
} from '@ograf-editor/scene-model';

/** The shared map server for templates (Linux host zdaidev), unless the host sets OGRAF_MAP_SERVER. */
export const DEFAULT_MAP_SERVER = 'http://zdaidev.local:7681';
export const MAP_TEMPLATE_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const TIMEOUT_MS = 180_000;

/** The host's map server as an origin plus optional base path; never with credentials. */
export function configuredMapServer(env: Record<string, string | undefined> = process.env): string {
  const source = env.OGRAF_MAP_SERVER?.trim() || DEFAULT_MAP_SERVER;
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    throw new Error('OGRAF_MAP_SERVER is not a URL.');
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('OGRAF_MAP_SERVER must be an http(s) origin without credentials or query.');
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

const UNRESOLVED = new Set(['ENOTFOUND', 'EAI_AGAIN']);

function networkErrorCode(error: unknown): string {
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  return typeof cause?.code === 'string' ? cause.code : '';
}

/**
 * fetch, tried again when the host name did not resolve: nothing was sent, so any method is safe to
 * repeat. Windows resolves .local names over mDNS and now and then misses one.
 */
export async function fetchMapServer(
  url: string,
  init: RequestInit,
  fetcher: typeof fetch = fetch,
  attempts = 3,
): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetcher(url, init);
    } catch (error) {
      if (attempt >= attempts || !UNRESOLVED.has(networkErrorCode(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
}

/** Why a map server call got no answer, in words a person can act on. */
export function mapServerFetchFailure(base: string, error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError')
    return `The map server at ${base} timed out.`;
  const code = networkErrorCode(error);
  if (UNRESOLVED.has(code))
    return `The map server name in ${base} did not resolve (${code}). Set OGRAF_MAP_SERVER to the server's IP address.`;
  return `The map server at ${base} is unreachable${code ? ` (${code})` : ''}.`;
}

export interface MapServerCall {
  method?: 'GET' | 'POST' | 'PUT';
  json?: unknown;
  zip?: Uint8Array;
}

/**
 * Calls the host's map server. The token comes only from the host's OGRAF_MAP_SERVER_TOKEN and
 * goes only in the Authorization header; redirects are refused so it never reaches another host.
 */
export async function callMapServer<T>(
  path: string,
  init: MapServerCall = {},
  env: Record<string, string | undefined> = process.env,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const base = configuredMapServer(env);
  const token = env.OGRAF_MAP_SERVER_TOKEN?.trim();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.json !== undefined) headers['Content-Type'] = 'application/json';
  if (init.zip) headers['Content-Type'] = 'application/zip';
  let response: Response;
  try {
    response = await fetchMapServer(
      `${base}${path}`,
      {
        method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
        headers,
        ...(init.json !== undefined ? { body: JSON.stringify(init.json) } : {}),
        ...(init.zip ? { body: new Blob([new Uint8Array(init.zip)]) } : {}),
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      fetcher,
    );
  } catch (error) {
    throw new Error(mapServerFetchFailure(base, error));
  }
  if (response.status >= 300 && response.status < 400)
    throw new Error(`The map server at ${base} answered with a redirect; it is not followed.`);
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    if (response.status === 401)
      throw new Error(
        `The map server at ${base} needs its token. Start Studio's host with OGRAF_MAP_SERVER_TOKEN set; never pass the token to a tool.`,
      );
    const problem = (body ?? {}) as { detail?: unknown; title?: unknown; errors?: unknown };
    const errors = Array.isArray(problem.errors) ? problem.errors.map(String) : [];
    throw new Error(
      [String(problem.detail ?? problem.title ?? `HTTP ${response.status}`), ...errors].join('\n'),
    );
  }
  return body as T;
}

/** Starters an agent can pass to add_map_slot. */
export function mapSlotStarterSummaries() {
  return MAP_SLOT_STARTERS.map((starter) => ({
    id: starter.id,
    name: starter.name,
    box: starter.options.box,
    looks: starter.options.looks ?? [],
    pins: starter.options.pins ?? 1,
    labels: starter.options.labels ?? 6,
    rings: starter.options.rings ?? 0,
    callout: Boolean(starter.options.callout),
    edge: starter.options.edge ?? 'hard',
  }));
}

/** Areas with street tiles, one name per area ("london-wide" folds into "london"). */
export function streetAreas(body: {
  collections?: Array<{
    id: string;
    maxzoom?: number;
    extent?: { spatial?: { bbox?: number[][] } };
  }>;
}): string[] {
  return [
    ...new Set(
      (body.collections ?? []).map((set) => {
        const box = set.extent?.spatial?.bbox?.[0];
        const global = box && box[2]! - box[0]! >= 359;
        return global && set.maxzoom !== undefined
          ? `${set.id} ≤ z${set.maxzoom + 1}`
          : set.id.replace(/-wide$/, '');
      }),
    ),
  ];
}

/** A place name, or "lat, lon" as map apps copy it. */
export function mapFocus(text: string): { place: string } | { lon: number; lat: number } {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (match) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180) return { lon, lat };
  }
  return { place: text.trim() };
}

/** The composition's map slot with this id, or its first one. */
export function mapSlotOf(composition: Composition, slotId: string | undefined) {
  const block = readMapSlotBlock(composition);
  if (!block?.slots.length)
    throw new Error('This template has no map slot. Add one with the add_map_slot operation.');
  const slot = slotId ? block.slots.find((entry) => entry.id === slotId) : block.slots[0];
  if (!slot)
    throw new Error(
      `No map slot "${slotId}". Slots: ${block.slots.map((entry) => entry.id).join(', ')}.`,
    );
  return slot;
}

/**
 * Fill data as ograf_capture dataOverrides: the fill's fields, the geometry the slot's Function
 * derives from them (Studio's canvas runs no Functions), and the ready gate when prepared.
 */
export function mapFillCaptureData(
  composition: Composition,
  slotId: string,
  data: Record<string, string | number>,
  prepared: boolean,
): Record<string, string | number> {
  const block = readMapSlotBlock(composition);
  const slot = block?.slots.find((entry) => entry.id === slotId);
  const ready = slot ? mapSlotReadyKey(composition, slot) : null;
  const keyById = new Map(composition.dataFields.map((field) => [field.id, field.key]));
  const derived: Record<string, number> = {};
  for (const [id, value] of Object.entries(mapSlotDerivedValues(composition, data))) {
    const key = keyById.get(id);
    if (key) derived[key] = value;
  }
  return { ...data, ...derived, ...(ready ? { [ready]: prepared ? 1 : 0 } : {}) };
}
