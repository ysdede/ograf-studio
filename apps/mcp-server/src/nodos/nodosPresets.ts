import type { AddressInfo } from 'node:net';
import type { Server as HttpServer } from 'node:http';
import { extname } from 'node:path';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  NodosConnection,
  type NodosPresetDefinition,
  type NodosResult,
  type NodosTypeList,
} from './nodosConnection';

/** The page in a template's files that the preset's ElectroNode loads. Its URL pin names it relative to the files. */
const URL_PIN = 'URL';

const pinSchema = z.object({
  name: z.string().min(1),
  type_name: z.string().min(1),
  display_name: z.string().optional(),
  description: z.string().optional(),
  show_as: z.enum(['PROPERTY', 'OUTPUT_PIN', 'INPUT_PIN']).optional(),
  can_show_as: z
    .enum([
      'PROPERTY_ONLY',
      'OUTPUT_PIN_ONLY',
      'OUTPUT_PIN_OR_PROPERTY',
      'INPUT_PIN_ONLY',
      'INPUT_PIN_OR_PROPERTY',
      'INPUT_OUTPUT',
      'INPUT_OUTPUT_PROPERTY',
    ])
    .optional(),
  data: z.unknown().optional(),
});

const presetSchema = z.object({
  name: z
    .string()
    .regex(/^[A-Za-z0-9_.]+$/, 'A preset name holds only letters, digits, dots and underscores.'),
  menu_info: z.object({ display_name: z.string(), category: z.string() }),
  node: z.object({
    class_name: z.string().min(1),
    display_name: z.string().optional(),
    pins: z.array(pinSchema),
  }),
});

const fileSchema = z.object({
  path: z
    .string()
    .min(1)
    .refine(
      (path) => !path.startsWith('/') && !path.split('/').includes('..'),
      'A file path must stay inside the template.',
    ),
  base64: z.string(),
});

/** The editor asks to set a template as a Nodos preset, with the files its page needs. */
export const nodosSendMessageSchema = z.object({
  type: z.literal('nodos.send'),
  requestId: z.string(),
  address: z.string().min(1),
  preset: presetSchema,
  files: z.array(fileSchema),
});
export type NodosSendMessage = z.infer<typeof nodosSendMessageSchema>;

/**
 * Sets templates as Nodos presets and serves their files, which ElectroNodes load over HTTP from this server at
 * /nodos/<preset name>/. Sending a template again replaces its files and updates the preset, so the nodes made from it
 * take the new template.
 */
export class NodosPresetHost {
  readonly #packages = new Map<string, Map<string, Buffer>>();

  constructor(
    readonly httpServer: HttpServer,
    readonly connection: Pick<
      NodosConnection,
      'setPresets' | 'types' | 'onTypes' | 'close'
    > = new NodosConnection(),
  ) {}

  install(app: Express): void {
    app.get('/nodos/:preset/*path', (request: Request, response: Response) => {
      const files = this.#packages.get(String(request.params.preset));
      const segments = request.params.path;
      const path = Array.isArray(segments) ? segments.join('/') : String(segments ?? '');
      const data = files?.get(path);
      if (!data) return response.status(404).send('Not found.');
      response.type(extname(path) || 'application/octet-stream');
      // A template sent again replaces its files under the same address.
      response.setHeader('Cache-Control', 'no-store');
      return response.send(data);
    });
  }

  async send(message: NodosSendMessage): Promise<NodosResult> {
    const preset: NodosPresetDefinition = structuredClone(message.preset);
    const urlPin = preset.node.pins.find((pin) => pin.name === URL_PIN);
    if (!urlPin || typeof urlPin.data !== 'string')
      return { ok: false, message: `The preset has no ${URL_PIN} pin naming its page.` };
    const files = new Map(
      message.files.map((file) => [file.path, Buffer.from(file.base64, 'base64')]),
    );
    if (!files.has(urlPin.data))
      return { ok: false, message: `The template's files do not include ${urlPin.data}.` };
    this.#packages.set(preset.name, files);
    urlPin.data = `${this.#baseUrl()}/nodos/${encodeURIComponent(preset.name)}/${urlPin.data}`;
    return this.connection.setPresets(message.address, [preset]);
  }

  /** Calls `listener` with the engine's types each time the engine sends them. */
  onTypes(listener: (address: string, types: NodosTypeList) => void): void {
    this.connection.onTypes = listener;
  }

  /** The structs, tables and enums of the Nodos engine at this address, for fields to take as their types. */
  types(address: string): Promise<({ ok: true } & NodosTypeList) | NodosResult> {
    return this.connection.types(address);
  }

  close(): void {
    this.connection.close();
  }

  #baseUrl(): string {
    const { port } = this.httpServer.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }
}
