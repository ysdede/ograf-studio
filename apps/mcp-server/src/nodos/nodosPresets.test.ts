import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { TypeSchema } from '@nodos/editor-sdk';
import { describe, expect, it } from 'vitest';
import { nodosPresetObject, type NodosPresetDefinition, type NodosResult } from './nodosConnection';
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
    types: async () => ({ ok: true as const, objects: [], enums: [] }),
    onTypes: null,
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

describe('Nodos preset objects', () => {
  it('writes each pin value as its Nodos type', () => {
    const types = new TypeSchema();
    const object = nodosPresetObject(
      {
        ...preset,
        node: {
          ...preset.node,
          pins: [
            ...preset.node.pins,
            { name: 'person', type_name: 'nos.Dict', data: { name: 'Ada', tags: ['a', 'b'] } },
          ],
        },
      },
      types,
    );
    expect(object.name).toBe('ograf.Lower_Third');
    expect(object.menuInfo?.category).toBe('OGraf');
    const pins = object.node!.pins;
    expect(pins.map((pin) => pin.typeName)).toEqual(['string', 'uint', 'string', 'nos.Dict']);
    expect(pins[1]!.data).toEqual([0x80, 0x07, 0, 0]);
    expect(types.read('nos.Dict', new Uint8Array(pins[3]!.data))).toEqual({
      name: 'Ada',
      tags: ['a', 'b'],
    });
  });

  it('refuses a value that does not fit its pin type', () => {
    expect(() =>
      nodosPresetObject(
        {
          ...preset,
          node: { ...preset.node, pins: [{ name: 'n', type_name: 'uint', data: 'x' }] },
        },
        new TypeSchema(),
      ),
    ).toThrow(/needs a number/);
  });
});
