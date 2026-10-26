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
  /** Only an explicit engine rejection or an unsent request proves the proposed preset was not applied. */
  outcome?: 'rejected' | 'not-sent' | 'unknown';
}

export interface NodosConnectionOptions {
  connectTimeoutMs?: number;
  requestTimeoutMs?: number;
}

type Stream = grpc.ClientDuplexStream<Uint8Array, Uint8Array>;

/** One Editor API stream to a Nodos engine, as an editor client named OGraf Studio. */
class NodosStream {
  readonly #client: grpc.Client;
  readonly #stream: Stream;
  readonly #waiting = new Map<string, (result: NodosResult) => void>();
  readonly connected: Promise<void>;
  #connectTimer: ReturnType<typeof setTimeout> | null = null;
  #rejectConnected: (error: Error) => void = () => undefined;
  closed = false;

  constructor(
    readonly address: string,
    readonly options: NodosConnectionOptions,
  ) {
    // The engine state sent on connect holds every node class, so it is far larger than gRPC's default limit.
    this.#client = new grpc.Client(address, grpc.credentials.createInsecure(), {
      'grpc.max_receive_message_length': -1,
      'grpc.max_send_message_length': -1,
    });
    try {
      this.#stream = this.#client.makeBidiStreamRequest(
        EDITOR_SERVICE_METHOD,
        (message: Uint8Array) => Buffer.from(message),
        (message: Buffer) => new Uint8Array(message),
      );
    } catch (error) {
      this.#client.close();
      throw error;
    }
    this.connected = new Promise<void>((resolve, reject) => {
      this.#rejectConnected = reject;
      const connectTimeoutMs = options.connectTimeoutMs ?? CONNECT_TIMEOUT_MS;
      this.#connectTimer = setTimeout(
        () => this.close(`Nodos at ${address} did not answer within ${connectTimeoutMs / 1000} s.`),
        connectTimeoutMs,
      );
      this.#stream.on('data', (bytes: Uint8Array) => {
        if (this.closed) return;
        let message;
        try {
          message = decodeFromEngine(bytes);
        } catch {
          this.close(`Nodos at ${address} returned an unreadable Editor API message.`);
          return;
        }
        if (message.eventType === FROM_ENGINE_CLIENT_CONNECTED) {
          if (this.#connectTimer) clearTimeout(this.#connectTimer);
          this.#connectTimer = null;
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
          message:
            message.response.message ||
            (message.response.status === 'FAILED' ? 'Nodos rejected the preset update.' : ''),
          ...(message.response.status === 'FAILED' ? { outcome: 'rejected' as const } : {}),
        });
      });
      this.#stream.on('error', (error: Error) =>
        this.close(`The connection to Nodos at ${address} failed: ${error.message}`),
      );
      this.#stream.on('end', () => this.close(`Nodos at ${address} closed the connection.`));
    });
    // A failed connection is reported to the request that waits for it.
    this.connected.catch(() => undefined);
    try {
      this.#stream.write(encodeConnectionRequest('OGraf Studio', randomUUID()));
    } catch (error) {
      this.close(error instanceof Error ? error.message : 'Could not connect to Nodos.');
    }
  }

  request(encode: (requestId: string) => Uint8Array): Promise<NodosResult> {
    if (this.closed)
      return Promise.resolve({
        ok: false,
        message: 'The Nodos connection is closed.',
        outcome: 'not-sent',
      });
    const requestId = randomUUID();
    let bytes: Uint8Array;
    try {
      bytes = encode(requestId);
    } catch (error) {
      return Promise.resolve({
        ok: false,
        message: error instanceof Error ? error.message : 'Could not encode the Nodos request.',
        outcome: 'not-sent',
      });
    }
    return new Promise<NodosResult>((resolve) => {
      const timeout = setTimeout(() => {
        this.#waiting.delete(requestId);
        resolve({
          ok: false,
          message: 'Nodos did not answer the request; its result is unknown.',
          outcome: 'unknown',
        });
      }, this.options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS);
      this.#waiting.set(requestId, (result) => {
        clearTimeout(timeout);
        resolve(result);
      });
      try {
        this.#stream.write(bytes);
      } catch (error) {
        this.close(error instanceof Error ? error.message : 'Could not send the Nodos request.');
      }
    });
  }

  close(reason = 'The Nodos connection was closed.'): void {
    if (this.closed) return;
    this.closed = true;
    if (this.#connectTimer) clearTimeout(this.#connectTimer);
    this.#connectTimer = null;
    this.#rejectConnected(new Error(reason));
    for (const answer of this.#waiting.values())
      answer({ ok: false, message: reason, outcome: 'unknown' });
    this.#waiting.clear();
    this.#stream.cancel();
    this.#client.close();
  }
}

/** Keeps one stream to the Nodos engine last used, and opens a new one when the address changes or the stream ends. */
export class NodosConnection {
  #stream: NodosStream | null = null;

  constructor(readonly options: NodosConnectionOptions = {}) {}

  get address(): string | null {
    return this.#stream && !this.#stream.closed ? this.#stream.address : null;
  }

  async setPresets(address: string, presets: NodosPresetDefinition[]): Promise<NodosResult> {
    try {
      if (this.#stream?.closed || this.#stream?.address !== address) {
        this.#stream?.close('The Nodos engine address changed.');
        this.#stream = new NodosStream(address, this.options);
      }
      const stream = this.#stream;
      await stream.connected;
      if (stream !== this.#stream || stream.closed)
        return {
          ok: false,
          message: 'The Nodos connection changed before the request was sent.',
          outcome: 'not-sent',
        };
      return stream.request((requestId) => encodeSetNodePresetsRequest(presets, requestId));
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        outcome: 'not-sent',
      };
    }
  }

  close(): void {
    this.#stream?.close();
    this.#stream = null;
  }
}
