import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { TypeSchema, type PinValue } from '@nodos/editor-sdk';
import { createFieldDefinition, createProject } from '@ograf-editor/scene-model';
import { compileDescriptor } from '@ograf-editor/codegen';
import { createProjectSet } from './projectSet';
import {
  buildNodosPresetDefinition,
  buildNodosRendererPage,
  NODOS_ELECTRONODE_CLASS,
  NODOS_RENDERER_PAGE,
  nodosPresetName,
  nodosTemplatePresetName,
} from './nodosPreset';

function composition() {
  const project = createProject();
  const main = project.compositions[0]!;
  main.width = 1920;
  main.height = 1080;
  main.frameRate = 29.97;
  return main;
}

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
type Result = { statusCode: number; statusMessage?: string };
function rendererHarness(main = composition()) {
  const graphic = {
    load: vi.fn<(params: { data: Record<string, unknown> }) => Promise<Result>>(async () => ({
      statusCode: 200,
    })),
    updateAction: vi.fn<(params: { data: Record<string, unknown> }) => Promise<Result>>(
      async () => ({ statusCode: 200 }),
    ),
    playAction: vi.fn<(params: { delta: number }) => Promise<Result>>(async () => ({
      statusCode: 200,
    })),
  };
  const errors = vi.fn();
  let receive!: (values: Record<string, unknown>) => void;
  const body = buildNodosRendererPage('Test', main)
    .match(/<script type="module">([\s\S]*?)<\/script>/)![1]!
    .replace("import Graphic from './main.js';", '');
  const execute = new Function(
    'Graphic',
    'window',
    'document',
    'customElements',
    'console',
    `return (async()=>{${body}})()`,
  );
  return {
    graphic,
    errors,
    receive: (values: Record<string, unknown>) => receive(values),
    start: () =>
      execute(
        class {},
        {
          nodos: {
            onData: (callback: typeof receive) => {
              receive = callback;
            },
          },
        },
        { createElement: () => graphic, body: { appendChild: () => undefined } },
        { define: () => undefined },
        { error: errors },
      ) as Promise<void>,
  };
}

describe('Nodos preset', () => {
  it('round-trips native Dict, typed arrays, structs and enums through the SDK without JSON strings', async () => {
    const types = new TypeSchema(
      await readFile(new URL('../../../mcp-server/src/nodos/fixtures/types.bfbs', import.meta.url)),
    );
    const main = composition();
    const point = (key: string) =>
      createFieldDefinition('object', {
        key,
        nodosType: 'demo.Vec2',
        properties: [
          createFieldDefinition('number', { key: 'x' }),
          createFieldDefinition('number', { key: 'y' }),
        ],
        defaultValue: { x: 1.5, y: -2 },
      });
    main.dataFields = [
      point('position'),
      createFieldDefinition('array', {
        key: 'points',
        items: point('point'),
        defaultValue: [{ x: 1.5, y: -2 }],
      }),
      createFieldDefinition('select', {
        key: 'trend',
        nodosType: 'demo.Trend',
        options: ['Down', 'Flat', 'Up'].map((value) => ({ value, label: value })),
        defaultValue: 'Up',
      }),
      createFieldDefinition('object', {
        key: 'settings',
        properties: [createFieldDefinition('boolean', { key: 'enabled' })],
        defaultValue: { enabled: true },
      }),
      createFieldDefinition('array', {
        key: 'matrix',
        items: createFieldDefinition('array', {
          key: 'row',
          items: createFieldDefinition('number', { key: 'cell' }),
        }),
        defaultValue: [[1, 2], [3]],
      }),
      createFieldDefinition('object', {
        key: 'quote',
        nodosType: 'demo.Quote',
        properties: [
          createFieldDefinition('text', { key: 'label' }),
          point('position'),
          createFieldDefinition('select', {
            key: 'trend',
            options: ['Down', 'Flat', 'Up'].map((value) => ({ value, label: value })),
          }),
          createFieldDefinition('array', {
            key: 'values',
            items: createFieldDefinition('number', { key: 'item' }),
          }),
        ],
        defaultValue: { label: 'BTC', position: { x: 1.5, y: -2 }, trend: 'Flat', values: [4, 5] },
      }),
    ];
    const preset = buildNodosPresetDefinition(main, {
      displayName: 'Native',
      category: 'OGraf',
    });
    const pins = preset.node.pins.slice(4);
    expect(pins.map((pin) => pin.type_name)).toEqual([
      'demo.Vec2',
      '[demo.Vec2]',
      'demo.Trend',
      'nos.Dict',
      '[nos.Dict]',
      'demo.Quote',
    ]);
    const { nodosPresetObject } = await vi.importActual<{
      nodosPresetObject(
        definition: typeof preset,
        types: TypeSchema,
      ): { node: { pins: Array<{ name: string; typeName: string; data: number[] }> } };
    }>('../../../mcp-server/src/nodos/nodosConnection');
    const wire = nodosPresetObject(preset, types);
    const incoming = Object.fromEntries(
      wire.node.pins
        .slice(4)
        .map((pin) => [pin.name, types.read(pin.typeName, new Uint8Array(pin.data))]),
    );
    expect(incoming).toEqual({
      position: { x: 1.5, y: -2 },
      points: [{ x: 1.5, y: -2 }],
      trend: 'Up',
      settings: { enabled: true },
      matrix: [{ items: [1, 2] }, { items: [3] }],
      quote: { label: 'BTC', position: { x: 1.5, y: -2 }, trend: 'Flat', values: [4, 5] },
    });
    const harness = rendererHarness(main);
    await harness.start();
    harness.receive(incoming);
    await Promise.resolve();
    expect(harness.graphic.updateAction).not.toHaveBeenCalled();
    harness.receive({
      ...incoming,
      matrix: [{ items: [4, 5] }, { items: [] }],
      position: { x: 7, y: 8 },
    });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledOnce());
    expect(harness.graphic.updateAction).toHaveBeenCalledWith({
      data: { matrix: [[4, 5], []], position: { x: 7, y: 8 } },
    });
    expect(harness.errors).not.toHaveBeenCalled();
  });

  it('unwraps nested arrays inside dictionary objects after native SDK transport', async () => {
    const main = composition();
    const array = (key: string, items: ReturnType<typeof createFieldDefinition>) =>
      createFieldDefinition('array', { key, items });
    const value = { grid: [[[1, 2], [3]], [[4]]] };
    main.dataFields = [
      createFieldDefinition('object', {
        key: 'table',
        properties: [
          array(
            'grid',
            array('plane', array('row', createFieldDefinition('number', { key: 'cell' }))),
          ),
        ],
        defaultValue: value,
      }),
    ];
    const pin = buildNodosPresetDefinition(main, { displayName: 'Deep arrays', category: 'OGraf' })
      .node.pins[4]!;
    const types = new TypeSchema(),
      incoming = types.read(pin.type_name, types.write(pin.type_name, pin.data as PinValue));
    expect(incoming).toEqual({
      grid: [{ items: [{ items: [1, 2] }, { items: [3] }] }, { items: [{ items: [4] }] }],
    });
    const harness = rendererHarness(main);
    await harness.start();
    harness.receive({ table: incoming });
    await Promise.resolve();
    expect(harness.graphic.updateAction).not.toHaveBeenCalled();
    harness.receive({ table: { grid: [{ items: [{ items: [5, 6] }] }] } });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledOnce());
    expect(harness.graphic.updateAction).toHaveBeenLastCalledWith({
      data: { table: { grid: [[[5, 6]]] } },
    });
  });

  it('filters hidden native-struct members, including array items, before updating the graphic', async () => {
    const types = new TypeSchema(
      await readFile(new URL('../../../mcp-server/src/nodos/fixtures/types.bfbs', import.meta.url)),
    );
    const main = composition();
    const point = (key: string) =>
      createFieldDefinition('object', {
        key,
        nodosType: 'demo.Vec2',
        properties: [
          createFieldDefinition('number', { key: 'x', defaultValue: 1.5 }),
          createFieldDefinition('number', { key: 'y', defaultValue: 99, exposeToOgraf: false }),
        ],
        defaultValue: { x: 1.5, y: 99 },
      });
    main.dataFields = [
      point('position'),
      createFieldDefinition('array', {
        key: 'points',
        items: point('item'),
        defaultValue: [{ x: 1.5, y: 99 }],
      }),
    ];
    const descriptor = compileDescriptor(main);
    expect(descriptor.dataDefaults).toMatchObject({ position: { y: 99 }, points: [{ y: 99 }] });
    const pins = buildNodosPresetDefinition(main, {
      displayName: 'Private',
      category: 'OGraf',
    }).node.pins.slice(4);
    expect(pins.map((pin) => pin.data)).toEqual([{ x: 1.5 }, [{ x: 1.5 }]]);
    const incoming = Object.fromEntries(
      pins.map((pin) => [
        pin.name,
        types.read(pin.type_name, types.write(pin.type_name, pin.data as PinValue)),
      ]),
    );
    expect(incoming).toEqual({ position: { x: 1.5, y: 0 }, points: [{ x: 1.5, y: 0 }] });
    const harness = rendererHarness(main);
    await harness.start();
    harness.receive({ ...incoming, position: { x: 7, y: 0 }, points: [{ x: 8, y: 0 }] });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledOnce());
    const update = harness.graphic.updateAction.mock.calls[0]![0].data;
    expect(update).toEqual({ position: { x: 7 }, points: [{ x: 8 }] });
    const { filterExposedData } = await vi.importActual<{
      filterExposedData(input: unknown, policy: unknown, current: unknown): unknown;
    }>('../../../../packages/ograf-runtime/src/dataExposure');
    expect(filterExposedData(update, descriptor.dataExposure, descriptor.dataDefaults)).toEqual({
      position: { x: 7, y: 99 },
      points: [{ x: 8, y: 99 }],
    });
  });

  it('serializes startup and subsequent updates, retaining snapshots of reused callback objects', async () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('object', {
        key: 'quote',
        properties: [createFieldDefinition('number', { key: 'price' })],
        defaultValue: { price: 0 },
      }),
    ];
    const harness = rendererHarness(main),
      load = deferred<Result>(),
      initialUpdate = deferred<Result>(),
      play = deferred<Result>();
    harness.graphic.load.mockReturnValue(load.promise);
    harness.graphic.updateAction.mockReturnValueOnce(initialUpdate.promise);
    harness.graphic.playAction.mockReturnValue(play.promise);
    const boot = harness.start();
    const reused = { quote: { price: 1 } };
    harness.receive(reused);
    reused.quote.price = 999;
    load.resolve({ statusCode: 200 });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledOnce());
    expect(harness.graphic.updateAction).toHaveBeenLastCalledWith({
      data: { quote: { price: 1 } },
    });
    const next = { quote: { price: 2 } };
    harness.receive(next);
    next.quote.price = 3;
    harness.receive(next);
    initialUpdate.resolve({ statusCode: 200 });
    await vi.waitFor(() => expect(harness.graphic.playAction).toHaveBeenCalledOnce());
    expect(harness.graphic.updateAction).toHaveBeenCalledOnce();
    play.resolve({ statusCode: 200 });
    await boot;
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledTimes(3));
    expect(harness.graphic.updateAction.mock.calls.map(([p]) => p.data)).toEqual([
      { quote: { price: 1 } },
      { quote: { price: 2 } },
      { quote: { price: 3 } },
    ]);
    harness.receive(next);
    await Promise.resolve();
    expect(harness.graphic.updateAction).toHaveBeenCalledTimes(3);
    next.quote.price = 4;
    harness.receive(next);
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledTimes(4));
    expect(harness.graphic.updateAction).toHaveBeenLastCalledWith({
      data: { quote: { price: 4 } },
    });
  });

  it('does not acknowledge failed updates and fails startup closed while allowing an update retry', async () => {
    const main = composition();
    main.dataFields = [createFieldDefinition('text', { key: 'headline', defaultValue: 'A' })];
    const harness = rendererHarness(main);
    await harness.start();
    harness.graphic.updateAction.mockResolvedValueOnce({
      statusCode: 500,
      statusMessage: 'Temporary failure',
    });
    harness.receive({ headline: 'B' });
    await vi.waitFor(() => expect(harness.errors).toHaveBeenCalledOnce());
    harness.receive({ headline: 'B' });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledTimes(2));
    expect(harness.graphic.updateAction).toHaveBeenLastCalledWith({ data: { headline: 'B' } });
    const failed = rendererHarness(main);
    failed.graphic.load.mockResolvedValue({ statusCode: 400, statusMessage: 'Cannot load' });
    await failed.start();
    failed.receive({ headline: 'later' });
    await Promise.resolve();
    expect(failed.graphic.playAction).not.toHaveBeenCalled();
    expect(failed.graphic.updateAction).not.toHaveBeenCalled();
    expect(failed.errors).toHaveBeenCalledOnce();
    const failedPlay = rendererHarness(main),
      play = deferred<Result>();
    failedPlay.graphic.playAction.mockReturnValue(play.promise);
    const boot = failedPlay.start();
    await vi.waitFor(() => expect(failedPlay.graphic.playAction).toHaveBeenCalledOnce());
    failedPlay.receive({ headline: 'Must not update a failed graphic' });
    play.resolve({ statusCode: 400, statusMessage: 'Cannot play' });
    await boot;
    await Promise.resolve();
    expect(failedPlay.graphic.updateAction).not.toHaveBeenCalled();
    expect(failedPlay.errors).toHaveBeenCalledOnce();
  });

  it('ignores hidden nested array values before decoding their native wrappers', async () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('object', {
        key: 'settings',
        properties: [
          createFieldDefinition('text', { key: 'label' }),
          createFieldDefinition('array', {
            key: 'privateMatrix',
            exposeToOgraf: false,
            items: createFieldDefinition('array', {
              key: 'row',
              items: createFieldDefinition('number', { key: 'cell' }),
            }),
          }),
        ],
        defaultValue: { label: 'Original', privateMatrix: [[99]] },
      }),
    ];
    expect(compileDescriptor(main).dataDefaults).toMatchObject({
      settings: { privateMatrix: [[99]] },
    });
    const harness = rendererHarness(main);
    await harness.start();
    harness.receive({
      settings: { label: 'Changed', privateMatrix: [{}] },
      constructor: 'ignored',
    });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledOnce());
    expect(harness.graphic.updateAction).toHaveBeenCalledWith({
      data: { settings: { label: 'Changed' } },
    });
    expect(harness.errors).not.toHaveBeenCalled();
  });

  it('normalizes safe native bigint values and rejects malformed rows, nonfinite and unsafe integer values', async () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('integer', { key: 'count', defaultValue: 0 }),
      createFieldDefinition('array', {
        key: 'matrix',
        items: createFieldDefinition('array', {
          key: 'row',
          items: createFieldDefinition('number', { key: 'cell' }),
        }),
        defaultValue: [],
      }),
    ];
    const harness = rendererHarness(main);
    await harness.start();
    harness.receive({ count: 7n });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledOnce());
    expect(harness.graphic.updateAction).toHaveBeenLastCalledWith({ data: { count: 7 } });
    for (const values of [
      { count: 9007199254740992n },
      { count: 1.5 },
      { matrix: [{}] },
      { matrix: [{ items: [Infinity] }] },
    ])
      harness.receive(values);
    expect(harness.errors).toHaveBeenCalledTimes(4);
    expect(harness.graphic.updateAction).toHaveBeenCalledOnce();
    harness.receive({ count: 8 });
    await vi.waitFor(() => expect(harness.graphic.updateAction).toHaveBeenCalledTimes(2));
    main.dataFields[0]!.defaultValue = Number.MAX_SAFE_INTEGER + 1;
    expect(() =>
      buildNodosPresetDefinition(main, { displayName: 'Unsafe', category: 'OGraf' }),
    ).toThrow('safe JSON integer');
  });
  it.each([
    ['project UUID', createProject().id],
    ['template UUID', createProjectSet('Test', createProject()).templates[0]!.id],
    ['Unicode', '時計-İstanbul-📈'],
    ['long identity', 'template-long-identity-'.repeat(1000)],
  ])('sends a bounded complete preset accepted by the server for %s', async (_label, id) => {
    const name = nodosTemplatePresetName(id);
    expect(name).toHaveLength(79);
    expect(name).toBe(`ograf.template_${createHash('sha256').update(id, 'utf8').digest('hex')}`);
    // Load the real server contract without making the editor TypeScript project own server sources.
    const { nodosSendMessageSchema } = await vi.importActual<{
      nodosSendMessageSchema: { parse(value: unknown): unknown };
    }>('../../../mcp-server/src/nodos/nodosPresets');
    const request = {
      type: 'nodos.send',
      requestId: 'contract-check',
      address: 'localhost:50052',
      preset: {
        ...buildNodosPresetDefinition(composition(), {
          displayName: 'Display name',
          category: 'OGraf',
        }),
        name,
      },
      files: [{ path: NODOS_RENDERER_PAGE, base64: 'eA==' }],
    };
    expect(nodosSendMessageSchema.parse(request)).toEqual(request);
  });
  it('gives distinct template identities distinct sync classes without slug collisions', () => {
    expect(nodosTemplatePresetName('template-a')).not.toBe(nodosTemplatePresetName('template_a'));
    expect(nodosTemplatePresetName('template-a')).toBe(nodosTemplatePresetName('template-a'));
    expect(nodosTemplatePresetName('template-a')).toMatch(/^ograf\.[A-Za-z0-9_]+$/);
  });
  it('names the preset from its display name, in the ograf namespace', () => {
    expect(nodosPresetName('Lower Third — Breaking')).toBe('ograf.Lower_Third_Breaking');
    expect(nodosPresetName('Şampiyon')).toBe('ograf.Sampiyon');
    expect(nodosPresetName('   ')).toBe('ograf.graphic');
  });

  it('defines an ElectroNode preset that loads the renderer page at the composition size', () => {
    const preset = buildNodosPresetDefinition(composition(), {
      displayName: 'Lower Third',
      category: 'OGraf|News',
    });
    expect(preset.name).toBe('ograf.Lower_Third');
    expect(preset.menu_info).toEqual({ display_name: 'Lower Third', category: 'OGraf|News' });
    expect(preset.node.class_name).toBe(NODOS_ELECTRONODE_CLASS);
    expect(preset.node.display_name).toBe('Lower Third');
    expect(preset.node.pins).toEqual([
      { name: 'URL', type_name: 'string', data: NODOS_RENDERER_PAGE },
      { name: 'Width', type_name: 'uint', data: 1920 },
      { name: 'Height', type_name: 'uint', data: 1080 },
      { name: 'FrameRate', type_name: 'uint', data: 30 },
    ]);
  });

  it('gives every data field a pin holding its default, in the Nodos type it travels as', () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('text', {
        key: 'headline',
        label: 'Headline',
        description: 'Main line',
        defaultValue: 'Breaking',
      }),
      createFieldDefinition('number', { key: 'scale', defaultValue: 1.5 }),
      createFieldDefinition('integer', { key: 'count', defaultValue: 3 }),
      createFieldDefinition('boolean', { key: 'live', defaultValue: true }),
      createFieldDefinition('select-multiple', { key: 'tags', defaultValue: ['a', 'b'] }),
      createFieldDefinition('object', {
        key: 'person',
        properties: [createFieldDefinition('text', { key: 'name' })],
        defaultValue: { name: 'Ada' },
      }),
      createFieldDefinition('array', {
        key: 'grid',
        items: createFieldDefinition('array', {
          key: 'row',
          items: createFieldDefinition('number', { key: 'cell' }),
        }),
        defaultValue: [[1, 2], [3]],
      }),
    ];
    const pins = buildNodosPresetDefinition(main, {
      displayName: 'News',
      category: 'OGraf',
    }).node.pins.slice(4);
    expect(pins).toEqual([
      {
        name: 'headline',
        display_name: 'Headline',
        description: 'Main line',
        type_name: 'string',
        show_as: 'PROPERTY',
        can_show_as: 'INPUT_PIN_OR_PROPERTY',
        data: 'Breaking',
      },
      expect.objectContaining({ name: 'scale', type_name: 'double', data: 1.5 }),
      expect.objectContaining({ name: 'count', type_name: 'int', data: 3 }),
      expect.objectContaining({ name: 'live', type_name: 'bool', data: true }),
      expect.objectContaining({
        name: 'tags',
        type_name: '[string]',
        show_as: 'PROPERTY',
        data: ['a', 'b'],
      }),
      expect.objectContaining({ name: 'person', type_name: 'nos.Dict', data: { name: 'Ada' } }),
      // Nodos has no arrays of arrays: each inner array goes in a Dict.
      expect.objectContaining({
        name: 'grid',
        type_name: '[nos.Dict]',
        data: [{ items: [1, 2] }, { items: [3] }],
      }),
    ]);
  });

  it('refuses a data field named like a pin every ElectroNode has', () => {
    const main = composition();
    main.dataFields = [createFieldDefinition('text', { key: 'Width', defaultValue: 'x' })];
    expect(() =>
      buildNodosPresetDefinition(main, { displayName: 'News', category: 'OGraf' }),
    ).toThrow(/Rename the data field "Width"/);
  });

  it('passes changed data pins to the graphic and unwraps inner arrays', () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('text', { key: 'headline', defaultValue: 'Breaking' }),
      createFieldDefinition('array', {
        key: 'grid',
        items: createFieldDefinition('array', {
          key: 'row',
          items: createFieldDefinition('number', { key: 'cell' }),
        }),
        defaultValue: [],
      }),
    ];
    const page = buildNodosRendererPage('News', main);
    expect(page).toContain('window.nodos?.onData(');
    expect(page).toContain('graphic.updateAction({ data })');
    expect(page).toContain('const wrapped = {"grid":{"items":null,"wrapped":true}};');
  });

  it('plays the graphic with its default data and keeps the data from closing the script', () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('text', { key: 'headline', defaultValue: '</script><b>' }),
    ];
    const page = buildNodosRendererPage('News', main);
    expect(page).toContain("import Graphic from './main.js';");
    expect(page).toContain('"renderType":"realtime"');
    expect(page).toContain('"resolution":{"width":1920,"height":1080}');
    expect(page).toContain('"headline":"\\u003c/script>\\u003cb>"');
    expect(page).not.toContain('</script><b>');
    expect(page).toContain('graphic.playAction({ delta: 1 })');
  });
});
