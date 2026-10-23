import { randomUUID } from 'node:crypto';
import * as grpc from '@grpc/grpc-js';
import {
  decodeFromEngine,
  encodeConnectionRequest,
  encodeSetNodePresetsRequest,
  FROM_ENGINE_CLIENT_CONNECTED,
  FROM_ENGINE_RESPONSE,
  type NodosPresetDefinition,
} from './editorApi';

const EDITOR_SERVICE_METHOD = '/nos.editor.EditorService/Connect';
const CONNECT_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 15_000;

export interface NodosResult {
  ok: boolean;
  message: string;
}

type Stream = grpc.ClientDuplexStream<Uint8Array, Uint8Array>;

/** One Editor API stream to a Nodos engine, as an editor client named OGraf Studio. */
class NodosStream {
  readonly #client: grpc.Client;
  readonly #stream: Stream;
  readonly #waiting = new Map<string, (result: NodosResult) => void>();
  readonly connected: Promise<void>;
  closed = false;

  constructor(readonly address: string) {
    // The engine state sent on connect holds every node class, so it is far larger than gRPC's default limit.
    this.#client = new grpc.Client(address, grpc.credentials.createInsecure(), {
      'grpc.max_receive_message_length': -1,
      'grpc.max_send_message_length': -1,
    });
    this.#stream = this.#client.makeBidiStreamRequest(
      EDITOR_SERVICE_METHOD,
      (message: Uint8Array) => Buffer.from(message),
      (message: Buffer) => new Uint8Array(message),
    );
    this.connected = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () =>
          reject(
            new Error(`Nodos at ${address} did not answer within ${CONNECT_TIMEOUT_MS / 1000} s.`),
          ),
        CONNECT_TIMEOUT_MS,
      );
      this.#stream.on('data', (bytes: Uint8Array) => {
        const message = decodeFromEngine(bytes);
        if (message.eventType === FROM_ENGINE_CLIENT_CONNECTED) {
          clearTimeout(timeout);
          resolve();
          return;
        }
        if (
          message.eventType !== FROM_ENGINE_RESPONSE ||
          !message.instigatorId ||
          !message.response
        )
          return;
        const answer = this.#waiting.get(message.instigatorId);
        if (!answer || message.response.status === 'STARTED') return;
        this.#waiting.delete(message.instigatorId);
        answer({
          ok: message.response.status !== 'FAILED',
          message: message.response.message,
        });
      });
      const end = (reason: string) => {
        clearTimeout(timeout);
        this.close();
        reject(new Error(reason));
        for (const answer of this.#waiting.values()) answer({ ok: false, message: reason });
        this.#waiting.clear();
      };
      this.#stream.on('error', (error: Error) =>
        end(`The connection to Nodos at ${address} failed: ${error.message}`),
      );
      this.#stream.on('end', () => end(`Nodos at ${address} closed the connection.`));
    });
    // A failed connection is reported to the request that waits for it.
    this.connected.catch(() => undefined);
    this.#stream.write(encodeConnectionRequest('OGraf Studio', randomUUID()));
  }

  request(encode: (requestId: string) => Uint8Array): Promise<NodosResult> {
    const requestId = randomUUID();
    return new Promise<NodosResult>((resolve) => {
      const timeout = setTimeout(() => {
        this.#waiting.delete(requestId);
        resolve({ ok: false, message: 'Nodos did not answer the request.' });
      }, REQUEST_TIMEOUT_MS);
      this.#waiting.set(requestId, (result) => {
        clearTimeout(timeout);
        resolve(result);
      });
      this.#stream.write(encode(requestId));
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.#stream.cancel();
    this.#client.close();
  }
}

/** Keeps one stream to the Nodos engine last used, and opens a new one when the address changes or the stream ends. */
export class NodosConnection {
  #stream: NodosStream | null = null;

  get address(): string | null {
    return this.#stream && !this.#stream.closed ? this.#stream.address : null;
  }

  async setPresets(address: string, presets: NodosPresetDefinition[]): Promise<NodosResult> {
    if (this.#stream?.closed || this.#stream?.address !== address) {
      this.#stream?.close();
      this.#stream = new NodosStream(address);
    }
    const stream = this.#stream;
    try {
      await stream.connected;
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    return stream.request((requestId) => encodeSetNodePresetsRequest(presets, requestId));
  }

  close(): void {
    this.#stream?.close();
    this.#stream = null;
  }
}
