import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import * as flatbuffers from 'flatbuffers';
import { describe, expect, it } from 'vitest';
import {
  decodeFromEngine,
  encodeSetNodePresetsRequest,
  FROM_ENGINE_RESPONSE,
  pinValueBytes,
  type NodosPresetDefinition,
} from './editorApi';
import type { NodosResult } from './nodosConnection';
import { NodosPresetHost, type NodosSendMessage } from './nodosPresets';

const preset: NodosPresetDefinition = {
  name: 'ograf.Lower_Third',
  menu_info: { display_name: 'Lower Third', category: 'OGraf' },
  node: {
    class_name: 'nos.app.electronode.ElectroNode',
    display_name: 'Lower Third',
    pins: [
      { name: 'URL', type_name: 'string', data: 'nodos.html' },
      { name: 'Width', type_name: 'uint', data: 1920 },
      {
        name: 'headline',
        type_name: 'string',
        display_name: 'Headline',
        show_as: 'PROPERTY',
        can_show_as: 'INPUT_PIN_OR_PROPERTY',
        data: 'Breaking',
      },
    ],
  },
};

const base64 = (text: string) => Buffer.from(text).toString('base64');

function sendMessage(overrides: Partial<NodosSendMessage> = {}): NodosSendMessage {
  return {
    type: 'nodos.send',
    requestId: 'request-1',
    address: 'localhost:50052',
    preset,
    files: [
      { path: 'nodos.html', base64: base64('<!doctype html><title>Lower Third</title>') },
      { path: 'assets/logo.svg', base64: base64('<svg/>') },
    ],
    ...overrides,
  };
}

async function startHost() {
  const sent: Array<{ address: string; presets: NodosPresetDefinition[] }> = [];
  const connection = {
    setPresets: async (address: string, presets: NodosPresetDefinition[]): Promise<NodosResult> => {
      sent.push({ address, presets });
      return { ok: true, message: 'Set 1 node presets.' };
    },
    close: () => undefined,
  };
  const app = express();
  const httpServer = createServer(app);
  const host = new NodosPresetHost(httpServer, connection);
  host.install(app);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const stop = () =>
    new Promise<void>((resolve, reject) =>
      httpServer.close((error) => (error ? reject(error) : resolve())),
    );
  return { host, sent, port, stop };
}

describe('Nodos presets', () => {
  it('points the preset at the files this server serves and sends it', async () => {
    const { host, sent, port, stop } = await startHost();
    try {
      expect(await host.send(sendMessage())).toEqual({ ok: true, message: 'Set 1 node presets.' });
      expect(sent).toHaveLength(1);
      expect(sent[0]!.address).toBe('localhost:50052');
      const url = sent[0]!.presets[0]!.node.pins[0]!.data;
      expect(url).toBe(`http://127.0.0.1:${port}/nodos/ograf.Lower_Third/nodos.html`);
      expect(preset.node.pins[0]!.data).toBe('nodos.html');

      const page = await fetch(String(url));
      expect(page.headers.get('content-type')).toContain('text/html');
      expect(page.headers.get('cache-control')).toBe('no-store');
      expect(await page.text()).toContain('Lower Third');
      const asset = await fetch(`http://127.0.0.1:${port}/nodos/ograf.Lower_Third/assets/logo.svg`);
      expect(asset.headers.get('content-type')).toContain('image/svg+xml');
      expect((await fetch(`http://127.0.0.1:${port}/nodos/ograf.Other/nodos.html`)).status).toBe(
        404,
      );
    } finally {
      await stop();
    }
  });

  it('replaces the files of a template sent again', async () => {
    const { host, port, stop } = await startHost();
    try {
      await host.send(sendMessage());
      await host.send(
        sendMessage({
          files: [{ path: 'nodos.html', base64: base64('<title>Version 2</title>') }],
        }),
      );
      const page = await fetch(`http://127.0.0.1:${port}/nodos/ograf.Lower_Third/nodos.html`);
      expect(await page.text()).toContain('Version 2');
      const asset = await fetch(`http://127.0.0.1:${port}/nodos/ograf.Lower_Third/assets/logo.svg`);
      expect(asset.status).toBe(404);
    } finally {
      await stop();
    }
  });

  it('refuses a preset whose page is not among its files', async () => {
    const { host, sent, stop } = await startHost();
    try {
      const result = await host.send(sendMessage({ files: [] }));
      expect(result.ok).toBe(false);
      expect(result.message).toContain('nodos.html');
      expect(sent).toHaveLength(0);
    } finally {
      await stop();
    }
  });
});

describe('Nodos Editor API messages', () => {
  it('stores pin values as Nodos does', () => {
    expect([...pinValueBytes('string', 'Hi')]).toEqual([72, 105, 0]);
    expect([...pinValueBytes('uint', 1920)]).toEqual([0x80, 0x07, 0, 0]);
    expect([...pinValueBytes('bool', true)]).toEqual([1]);
    expect(pinValueBytes('double', 1.5)).toHaveLength(8);
  });

  it('sends the presets as a SetNodePresetsRequest with the request id', () => {
    const bytes = encodeSetNodePresetsRequest([preset], '00112233-4455-6677-8899-aabbccddeeff');
    const bb = new flatbuffers.ByteBuffer(bytes);
    const root = bb.readInt32(0);
    const field = (table: number, slot: number) => {
      const offset = bb.__offset(table, 4 + slot * 2);
      return offset ? table + offset : 0;
    };
    expect(bb.readUint8(field(root, 0))).toBe(67);
    const idStart = field(root, 2);
    expect(Buffer.from(bb.bytes().subarray(idStart, idStart + 16)).toString('hex')).toBe(
      '00112233445566778899aabbccddeeff',
    );
    const request = bb.__indirect(field(root, 1));
    const presets = bb.__vector(request + bb.__offset(request, 4));
    const definition = bb.__indirect(presets);
    expect(bb.__string(field(definition, 0))).toBe('ograf.Lower_Third');
    const node = bb.__indirect(field(definition, 2));
    expect(bb.__string(field(node, 2))).toBe('nos.app.electronode.ElectroNode');
  });

  it('reads the status and message of an engine response to a request', () => {
    const builder = new flatbuffers.Builder(256);
    const text = builder.createString('Node preset Lower is named like a node class.');
    builder.startObject(3);
    builder.addFieldOffset(1, text, 0);
    const log = builder.endObject();
    builder.startObject(2);
    builder.addFieldOffset(0, log, 0);
    const received = builder.endObject();
    builder.startObject(3);
    builder.addFieldOffset(1, received, 0);
    builder.addFieldInt8(2, 1, 0);
    const response = builder.endObject();
    builder.startObject(3);
    builder.addFieldInt8(0, FROM_ENGINE_RESPONSE, 0);
    builder.addFieldOffset(1, response, 0);
    builder.prep(1, 16);
    for (let i = 15; i >= 0; i--) builder.writeInt8(i);
    builder.addFieldStruct(2, builder.offset(), 0);
    builder.finish(builder.endObject());

    const message = decodeFromEngine(builder.asUint8Array());
    expect(message.eventType).toBe(FROM_ENGINE_RESPONSE);
    expect(message.instigatorId).toBe('00010203-0405-0607-0809-0a0b0c0d0e0f');
    expect(message.response).toEqual({
      status: 'FAILED',
      message: 'Node preset Lower is named like a node class.',
    });
  });
});
