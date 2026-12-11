import { create } from 'zustand';

export interface MapServerProblem {
  status: number;
  detail: string;
  errors: string[];
}

export class MapServerError extends Error {
  readonly problem: MapServerProblem;
  constructor(problem: MapServerProblem) {
    super(problem.detail);
    this.problem = problem;
  }
}

interface MapServerState {
  /** The base the host relays to, for display and the desk link; set by each relayed call. */
  address: string;
  /** Held in memory only: never stored, logged or put in a URL; dropped when the base changes. */
  token: string;
  needsToken: boolean;
  setToken: (token: string) => void;
}

/** The base the token was entered for; empty while the host has not named one yet. */
let tokenBase = '';
/** The one config request in flight, so calls made together ask the host only once. */
let config: Promise<string> | undefined;

const NO_RELAY = 'Studio’s server has no map relay. Restart it from this version.';

function noRelay(): MapServerError {
  return new MapServerError({ status: 404, detail: NO_RELAY, errors: [] });
}

function adopt(base: string): void {
  const previous = useMapServer.getState().address;
  if (previous === base) return;
  useMapServer.setState({
    address: base,
    // A token belongs to one server: never send it to another one.
    ...(previous ? { token: '', needsToken: false } : {}),
  });
}

async function readConfig(): Promise<string> {
  let response: Response;
  try {
    response = await fetch('/api/map-server/config', {
      headers: { 'X-OGraf-Map-Relay': '1' },
    });
  } catch {
    throw new MapServerError({
      status: 0,
      detail: 'Studio’s server is not running, so it cannot reach the map server.',
      errors: [],
    });
  }
  if (!response.ok) {
    if (response.status === 404) throw noRelay();
    throw new MapServerError({
      status: response.status,
      detail: `HTTP ${response.status}`,
      errors: [],
    });
  }
  const body = (await response.json().catch(() => null)) as { base?: unknown } | null;
  const base = typeof body?.base === 'string' ? body.base.trim().replace(/\/+$/, '') : '';
  if (!base) throw noRelay();
  adopt(base);
  return base;
}

/**
 * The host's configured map server. Every relayed call asks, so a host that moved is noticed;
 * calls made together share one request.
 */
function configuredBase(): Promise<string> {
  if (config) return config;
  const pending = readConfig().finally(() => {
    if (config === pending) config = undefined;
  });
  config = pending;
  return pending;
}

export const useMapServer = create<MapServerState>((set, get) => ({
  address: '',
  token: '',
  needsToken: false,
  setToken: (token) => {
    tokenBase = get().address;
    set({ token: token.trim(), needsToken: false });
  },
}));

async function call<T>(
  op: string,
  init: { method?: 'GET' | 'POST' | 'PUT'; json?: unknown; zip?: Blob } = {},
): Promise<T> {
  const base = await configuredBase();
  const token = useMapServer.getState().token;
  let sendToken = '';
  if (token) {
    if (!tokenBase) tokenBase = base;
    if (tokenBase === base) sendToken = token;
    else useMapServer.setState({ token: '', needsToken: false });
  }
  const headers: Record<string, string> = { 'X-OGraf-Map-Relay': '1' };
  if (sendToken) headers['X-Map-Server-Token'] = sendToken;
  if (init.json !== undefined) headers['Content-Type'] = 'application/json';
  if (init.zip) headers['Content-Type'] = 'application/zip';
  let response: Response;
  try {
    response = await fetch(`/api/map-server/${op}`, {
      method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
      headers,
      ...(init.json !== undefined ? { body: JSON.stringify(init.json) } : {}),
      ...(init.zip ? { body: init.zip } : {}),
    });
  } catch {
    throw new MapServerError({
      status: 0,
      detail: 'Studio’s server is not running, so it cannot reach the map server.',
      errors: [],
    });
  }
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    if (response.status === 401) useMapServer.setState({ needsToken: true });
    const problem = (body ?? {}) as { detail?: unknown; title?: unknown; errors?: unknown };
    throw new MapServerError({
      status: response.status,
      detail:
        response.status === 401
          ? 'The map server needs its token.'
          : response.status === 404 && !body
            ? NO_RELAY
            : String(problem.detail ?? problem.title ?? `HTTP ${response.status}`),
      errors: Array.isArray(problem.errors) ? problem.errors.map(String) : [],
    });
  }
  return body as T;
}

export interface MapLook {
  id: string;
  title?: string;
  /** A look that fixes its own window projection; the server refuses it in a slot. */
  view?: unknown;
  /** `natural-earth` draws the whole world; the others need street tiles. */
  fields?: { renderer?: string };
}

/** Where a look can draw: Natural Earth everywhere, street looks only where the server has tiles. */
export function lookCoverage(look: MapLook, streetAreas: readonly string[]): string {
  if (look.fields?.renderer === 'natural-earth') return 'World · Natural Earth';
  return streetAreas.length ? streetAreas.join(' · ') : 'Street tiles';
}
export interface MapFont {
  id: string;
  font: string;
  characters: number;
}
export interface ValidateSlotResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  blockAt?: string;
  slots?: Array<{ id: string; box: number[]; fields: number }>;
}
export interface FillResponse {
  id: string;
  slot: string;
  data: Record<string, string | number>;
  warnings: string[];
  prepared: boolean;
  attribution: string;
  camera: Record<string, unknown>;
}
export interface RegisterResult {
  id: string;
  warnings?: string[];
  links?: Record<string, string>;
  package?: Record<string, string>;
}

/** A place name, or "lat, lon" as map apps copy it. */
export function parseFocus(text: string): { place: string } | { lon: number; lat: number } {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (match) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180) return { lon, lat };
  }
  return { place: text.trim() };
}

export const mapServer = {
  /** Looks a slot can use: Web Mercator ones, without a fixed window of their own. */
  looks: () =>
    call<{ looks: MapLook[] }>('looks').then((body) =>
      (body.looks ?? []).filter((look) => !look.view),
    ),
  /**
   * Areas with street tiles, one name per area ("london-wide" folds into "london"). A set that
   * covers the globe is named with the last zoom the server draws from it, one level past its
   * deepest tiles, as it only serves country-scale pictures.
   */
  streetAreas: () =>
    call<{
      collections?: Array<{
        id: string;
        maxzoom?: number;
        extent?: { spatial?: { bbox?: number[][] } };
      }>;
    }>('collections').then((body) => [
      ...new Set(
        (body.collections ?? []).map((set) => {
          const box = set.extent?.spatial?.bbox?.[0];
          const global = box && box[2]! - box[0]! >= 359;
          return global && set.maxzoom !== undefined
            ? `${set.id} ≤ z${set.maxzoom + 1}`
            : set.id.replace(/-wide$/, '');
        }),
      ),
    ]),
  fonts: () => call<{ fonts: MapFont[] }>('fonts').then((body) => body.fonts ?? []),
  validateSlot: (manifest: unknown) =>
    call<ValidateSlotResult>('validate-slot', { json: manifest }),
  fill: (request: unknown) => call<FillResponse>('fill', { json: request }),
  register: (templateId: string, zip: Blob) =>
    call<RegisterResult>(`templates/${encodeURIComponent(templateId)}`, { method: 'PUT', zip }),
  deskUrl: async () => {
    const base = useMapServer.getState().address || (await configuredBase());
    return `${base}/desk`;
  },
};
