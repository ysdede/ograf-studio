import { create } from 'zustand';

const STORAGE_KEY = 'ograf-studio:map-server:v1';
/** The shared map server for templates (Linux host zdaidev); the Server field overrides it. */
export const DEFAULT_MAP_SERVER = 'http://zdaidev.local:7681';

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
  /** Persisted per browser profile; the deployment target moves between hosts. */
  address: string;
  /** Held in memory only: never stored, logged or put in a URL; cleared when the address changes. */
  token: string;
  needsToken: boolean;
  setAddress: (address: string) => void;
  setToken: (token: string) => void;
}

function loadAddress(): string {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as {
      address?: unknown;
    } | null;
    return typeof saved?.address === 'string' && saved.address ? saved.address : DEFAULT_MAP_SERVER;
  } catch {
    return DEFAULT_MAP_SERVER;
  }
}

export const useMapServer = create<MapServerState>((set, get) => ({
  address: typeof window === 'undefined' ? DEFAULT_MAP_SERVER : loadAddress(),
  token: '',
  needsToken: false,
  setAddress: (address) => {
    const next = address.trim().replace(/\/+$/, '');
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ address: next }));
    } catch {
      // Private windows may refuse storage; the address still applies to this session.
    }
    // A token belongs to one server: never send it to another one.
    if (next !== get().address) set({ address: next, token: '', needsToken: false });
    else set({ needsToken: false });
  },
  setToken: (token) => set({ token: token.trim(), needsToken: false }),
}));

async function call<T>(
  op: string,
  init: { method?: 'GET' | 'POST' | 'PUT'; json?: unknown; zip?: Blob } = {},
): Promise<T> {
  const { address, token } = useMapServer.getState();
  const headers: Record<string, string> = { 'X-OGraf-Map-Relay': '1', 'X-Map-Server': address };
  if (token) headers['X-Map-Server-Token'] = token;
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
            ? 'Studio’s server has no map relay. Restart it from this version.'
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
  fonts: () => call<{ fonts: MapFont[] }>('fonts').then((body) => body.fonts ?? []),
  validateSlot: (manifest: unknown) =>
    call<ValidateSlotResult>('validate-slot', { json: manifest }),
  fill: (request: unknown) => call<FillResponse>('fill', { json: request }),
  register: (templateId: string, zip: Blob) =>
    call<RegisterResult>(`templates/${encodeURIComponent(templateId)}`, { method: 'PUT', zip }),
  deskUrl: () => `${useMapServer.getState().address}/desk`,
};
