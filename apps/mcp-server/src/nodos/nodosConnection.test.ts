import * as grpc from '@grpc/grpc-js';
import * as flatbuffers from 'flatbuffers';
import { describe, expect, it, vi } from 'vitest';
import { NodosConnection } from './nodosConnection';

type EngineStream = grpc.ServerDuplexStream<Uint8Array, Uint8Array>;
const path = '/nos.editor.EditorService/Connect';
const serialize = (value: Uint8Array) => Buffer.from(value);
const deserialize = (value: Buffer) => new Uint8Array(value);

function request(bytes: Uint8Array) {
  const bb = new flatbuffers.ByteBuffer(bytes);
  const root = bb.readInt32(0);
  const position = (slot: number) => {
    const offset = bb.__offset(root, 4 + slot * 2);
    return offset ? root + offset : 0;
  };
  return {
    kind: bb.readUint8(position(0)),
    id: Buffer.from(bytes.subarray(position(2), position(2) + 16)).toString('hex'),
  };
}

function connected() {
  const builder = new flatbuffers.Builder(64);
  builder.startObject(3);
  builder.addFieldInt8(0, 1, 0);
  builder.finish(builder.endObject());
  return builder.asUint8Array();
}

function response(id: string, status = 3) {
  const builder = new flatbuffers.Builder(128);
  builder.startObject(3);
  builder.addFieldInt8(2, status, 0);
  const body = builder.endObject();
  builder.startObject(3);
  builder.addFieldInt8(0, 44, 0);
  builder.addFieldOffset(1, body, 0);
  builder.prep(1, 16);
  for (const byte of [...Buffer.from(id, 'hex')].reverse()) builder.writeInt8(byte);
  builder.addFieldStruct(2, builder.offset(), 0);
  builder.finish(builder.endObject());
  return builder.asUint8Array();
}

async function engine(
  handle: (stream: EngineStream, message: ReturnType<typeof request>, connection: number) => void,
) {
  const server = new grpc.Server();
  const streams: EngineStream[] = [];
  server.addService(
    {
      connect: {
        path,
        requestStream: true,
        responseStream: true,
        requestSerialize: serialize,
        requestDeserialize: deserialize,
        responseSerialize: serialize,
        responseDeserialize: deserialize,
      },
    },
    {
      connect: (stream: EngineStream) => {
        streams.push(stream);
        const index = streams.length;
        stream.on('error', () => undefined);
        stream.on('data', (bytes) => handle(stream, request(bytes), index));
      },
    },
  );
  const port = await new Promise<number>((resolve, reject) =>
    server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (error, port) =>
      error ? reject(error) : resolve(port),
    ),
  );
  return { address: `127.0.0.1:${port}`, streams, close: () => server.forceShutdown() };
}

describe('Nodos Editor API connection lifecycle', () => {
  it('reconnects after a handshake timeout instead of reusing a permanently rejected promise', async () => {
    const server = await engine((stream, message, index) => {
      if (index === 1) return;
      if (message.kind === 3) stream.write(connected());
      else if (message.kind === 67) stream.write(response(message.id));
    });
    const connection = new NodosConnection({ connectTimeoutMs: 250, requestTimeoutMs: 1000 });
    try {
      const first = await connection.setPresets(server.address, []);
      expect(first).toMatchObject({ ok: false, outcome: 'not-sent' });
      expect(first.message).toContain('did not answer');
      expect(connection.address).toBeNull();
      expect(await connection.setPresets(server.address, [])).toEqual({ ok: true, message: '' });
      expect(server.streams).toHaveLength(2);
    } finally {
      connection.close();
      server.close();
    }
  });

  it('settles an old pending handshake when the engine address changes', async () => {
    const oldServer = await engine(() => undefined);
    const newServer = await engine((stream, message) => {
      if (message.kind === 3) stream.write(connected());
      else stream.write(response(message.id));
    });
    const connection = new NodosConnection({ connectTimeoutMs: 1000 });
    try {
      const old = connection.setPresets(oldServer.address, []);
      await vi.waitFor(() => expect(oldServer.streams).toHaveLength(1));
      expect((await connection.setPresets(newServer.address, [])).ok).toBe(true);
      expect(await old).toMatchObject({
        ok: false,
        outcome: 'not-sent',
        message: 'The Nodos engine address changed.',
      });
      expect(connection.address).toBe(newServer.address);
    } finally {
      connection.close();
      oldServer.close();
      newServer.close();
    }
  });

  it('settles a sent request immediately when closed and marks its outcome unknown', async () => {
    let sent = false;
    const server = await engine((stream, message) => {
      if (message.kind === 3) stream.write(connected());
      else sent = true;
    });
    const connection = new NodosConnection({ requestTimeoutMs: 5000 });
    try {
      const pending = connection.setPresets(server.address, []);
      await vi.waitFor(() => expect(sent).toBe(true));
      connection.close();
      expect(await pending).toEqual({
        ok: false,
        outcome: 'unknown',
        message: 'The Nodos connection was closed.',
      });
      expect(connection.address).toBeNull();
    } finally {
      connection.close();
      server.close();
    }
  });

  it('distinguishes explicit rejection from a request timeout and ignores a late response', async () => {
    let sequence = 0;
    let late: { stream: EngineStream; id: string } | undefined;
    const server = await engine((stream, message) => {
      if (message.kind === 3) {
        stream.write(connected());
        return;
      }
      sequence++;
      if (sequence === 1) stream.write(response(message.id, 1));
      else if (sequence === 2) late = { stream, id: message.id };
      else stream.write(response(message.id));
    });
    const connection = new NodosConnection({ requestTimeoutMs: 60 });
    try {
      expect(await connection.setPresets(server.address, [])).toEqual({
        ok: false,
        outcome: 'rejected',
        message: 'Nodos rejected the preset update.',
      });
      expect(await connection.setPresets(server.address, [])).toMatchObject({
        ok: false,
        outcome: 'unknown',
      });
      late!.stream.write(response(late!.id));
      expect(await connection.setPresets(server.address, [])).toEqual({ ok: true, message: '' });
      expect(server.streams).toHaveLength(1);
    } finally {
      connection.close();
      server.close();
    }
  });

  it('correlates concurrent request responses independently of arrival order', async () => {
    const pending: Array<{ stream: EngineStream; id: string }> = [];
    const server = await engine((stream, message) => {
      if (message.kind === 3) {
        stream.write(connected());
        return;
      }
      pending.push({ stream, id: message.id });
      if (pending.length === 2) {
        pending[1]!.stream.write(response(pending[1]!.id, 1));
        pending[0]!.stream.write(response(pending[0]!.id));
      }
    });
    const connection = new NodosConnection();
    try {
      const first = connection.setPresets(server.address, []);
      const second = connection.setPresets(server.address, []);
      expect(await first).toEqual({ ok: true, message: '' });
      expect(await second).toEqual({
        ok: false,
        outcome: 'rejected',
        message: 'Nodos rejected the preset update.',
      });
    } finally {
      connection.close();
      server.close();
    }
  });
});
