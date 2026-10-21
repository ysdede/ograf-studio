import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import {
  createCustomActionDefinition,
  createRendererPluginSnapshot,
  createAsset,
  createShaderPaint,
  getElementShaderPaint,
  createFieldDefinition,
  createLayerKeyframe,
  createLayerOfKind,
  createProject,
  createTilingPattern,
  addTilingPatternLayer,
  defaultTransformFor,
  setTilingPattern,
  setLayerLighting,
  createLayerLoopClip,
  syncCompositionShaderParameterFields,
} from '@ograf-editor/scene-model';
import {
  assembleManifest,
  compileDescriptor,
  generateMainJs,
  buildExportArtifactsWithRuntime,
  buildCoordinatedExportArtifactsWithRuntime,
} from '@ograf-editor/codegen';
import { OGRAF_MANIFEST_SCHEMA_URL, type OGrafManifest } from '@ograf-editor/ograf-types';
import { importOgrafData } from './importOgraf';
import { createTransitionLogicNewsExample } from '../examples/transitionLogicNews';
import { resolveProjectSetTemplate } from './projectSet';

async function packageBytes(files: Record<string, string>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [path, contents] of Object.entries(files)) zip.file(path, contents);
  return zip.generateAsync({ type: 'uint8array' });
}

function packagedFontLicenseResources(
  artifacts: ReturnType<typeof buildExportArtifactsWithRuntime>,
) {
  const fontLicensePaths = new Set(
    (artifacts.descriptor?.fonts ?? [])
      .map((font) => font.licenseSource)
      .filter((path): path is string => typeof path === 'string'),
  );
  return artifacts.resources.filter((resource) => fontLicensePaths.has(resource.path));
}
describe('coordinated package import protection', () => {
  const manifest = {
    $schema: OGRAF_MANIFEST_SCHEMA_URL,
    id: 'news-transition-logic',
    name: 'News Transition Logic',
    main: 'main.js',
    supportsRealTime: true,
    supportsNonRealTime: true,
  };

  it('refuses the exported news runtime instead of silently recovering an empty single template', async () => {
    const set = createTransitionLogicNewsExample(1_760_000_000_000);
    const artifacts = buildCoordinatedExportArtifactsWithRuntime(
      {
        id: set.id,
        name: set.name,
        definition: set.transitionLogic!,
        componentAssets: set.componentAssets ?? [],
        templates: set.templates.map((template) => ({
          id: template.id,
          name: template.name,
          project: resolveProjectSetTemplate(set, template.id),
        })),
      },
      'export class CoordinatedGraphicElement {}',
    );
    expect(artifacts.errors).toEqual([]);
    const zip = await packageBytes({
      [artifacts.manifestFileName]: JSON.stringify(artifacts.manifest),
      'main.js': artifacts.mainJs,
    });
    await expect(importOgrafData('news.ograf.zip', zip)).rejects.toThrow(
      /coordinated playout runtime package.*original \.ogs/,
    );
  });

  it('recognizes a coordinated manifest even when main.js is not supplied', async () => {
    await expect(
      importOgrafData(
        'news.ograf.json',
        JSON.stringify({
          ...manifest,
          v_ografTransitionLogic: { version: 1 },
        }),
      ),
    ).rejects.toThrow('coordinated playout runtime package');
  });

  it.each(['const', 'let', 'var'])(
    'recognizes a %s descriptor without evaluating runtime JavaScript or preferring partial source',
    async (declaration) => {
      const partialSource = createProject({ name: 'Only one template' });
      const zip = await packageBytes({
        'news.ograf.json': JSON.stringify(manifest),
        'main.js': `throw new Error("Runtime must never execute"); ${declaration} exportedTransitionDescriptor = {};`,
        'source.ogs': JSON.stringify(partialSource),
      });
      await expect(importOgrafData('news.ograf.zip', zip)).rejects.toThrow(
        'cannot recover its complete template set',
      );
    },
  );
});

it('recovers pinned chart providers from a compiled package without executing plugin code', async () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const plugin = createRendererPluginSnapshot({
    manifest: {
      schemaVersion: 1,
      apiVersion: 1,
      kind: 'chart',
      id: 'test.chart',
      version: '1.0.0',
      name: 'Pinned Chart',
      presets: ['bar'],
      license: 'MIT',
    },
    source: 'throw new Error("Do not execute while importing"); export default {};\n',
    licenseText: 'MIT imported license\n',
  });
  const layer = createLayerOfKind('chart');
  if (layer.element.type !== 'chart') throw new Error('Expected chart');
  layer.element.provider = {
    id: plugin.manifest.id,
    version: plugin.manifest.version,
    sha256: plugin.sha256,
  };
  layer.keyframes = [createLayerKeyframe(0, defaultTransformFor('chart'))];
  composition.layers = [layer];
  composition.rendererPlugins = [plugin];
  const artifacts = buildExportArtifactsWithRuntime(
    project,
    composition,
    'class GraphicElement {}',
  );
  expect(artifacts.errors).toEqual([]);
  const files = {
    [artifacts.manifestFileName]: JSON.stringify(artifacts.manifest),
    'main.js': artifacts.mainJs,
    ...Object.fromEntries(artifacts.resources.map((resource) => [resource.path, resource.data])),
  };
  const imported = await importOgrafData('pinned-chart.ograf.zip', await packageBytes(files));
  expect(imported.mode).toBe('compiled-descriptor');
  expect(imported.project.compositions[0]!.rendererPlugins).toEqual([plugin]);
  expect(imported.project.compositions[0]!.layers[0]!.element).toMatchObject({
    type: 'chart',
    provider: { id: plugin.manifest.id, version: plugin.manifest.version, sha256: plugin.sha256 },
  });
  const sourcePath = artifacts.resources.find((resource) =>
    resource.path.endsWith('/renderer.js'),
  )!.path;
  files[sourcePath] = 'export default { changed: true };';
  await expect(
    importOgrafData('tampered-chart.ograf.zip', await packageBytes(files)),
  ).rejects.toThrow('package source differs');
});
async function importCompiledVisualRule(rule: Record<string, unknown>) {
  const project = createProject();
  const composition = project.compositions[0]!;
  composition.dataFields = ['primary', 'secondary'].map((key) =>
    createFieldDefinition('text', { key, label: key }),
  );
  const layer = createLayerOfKind('rectangle');
  layer.name = 'Rectangle 1';
  composition.layers = [layer];
  const descriptor = compileDescriptor(composition);
  (descriptor.layers[0] as any).visualRules = [rule];
  const manifest = assembleManifest(project, composition, descriptor);
  return importOgrafData(
    'visual-rule.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
}

function compiledVisualRule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'guarded-rule',
    name: 'Guarded rule',
    enabled: true,
    dataKey: 'primary',
    sourcePath: [],
    operator: 'equals',
    actions: [{ type: 'visibility', visible: false }],
    ...overrides,
  };
}

it('imports editable text with independent fill and outline shader fields', async () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const layer = createLayerOfKind('text');
  if (layer.element.type !== 'text') throw new Error('Expected text');
  layer.element.content = 'Editable OGraf Studio';
  layer.element.fill = createShaderPaint();
  layer.element.strokePaint = createShaderPaint();
  layer.element.strokeWidth = 32;
  layer.keyframes = [createLayerKeyframe(0, defaultTransformFor('text'))];
  composition.layers = [layer];
  const descriptor = compileDescriptor(composition);
  const manifest = assembleManifest(project, composition, descriptor);
  const imported = await importOgrafData(
    'editable-title.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
  const restored = imported.project.compositions[0]!;
  expect(restored.layers[0]!.element).toMatchObject({
    type: 'text',
    content: 'Editable OGraf Studio',
    strokeWidth: 32,
  });
  expect(
    restored.dataFields.filter((field) => field.generatedShaderParameter?.paintSlot === 'stroke'),
  ).toHaveLength(3);
  expect(restored.dataFields).toHaveLength(6);
  const fillIds = restored.dataFields
    .filter((field) => field.generatedShaderParameter?.paintSlot === 'fill')
    .map((field) => field.id);
  const text = restored.layers[0]!.element;
  if (text.type !== 'text') throw new Error('Expected native text');
  delete text.strokePaint;
  syncCompositionShaderParameterFields(restored);
  expect(restored.dataFields.map((field) => field.id)).toEqual(fillIds);
  expect(getElementShaderPaint(text)).toBeDefined();
});

describe('font license metadata round trip', () => {
  const license = (family: string, label: string) =>
    `Copyright 2025 The ${family} Project Authors.\nLicensed under the SIL OPEN FONT LICENSE, Version 1.1.\n${label}\n`;

  it('keeps exact font names and exact license bytes through export and import', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const families = ['Archivo Narrow', 'Barlow Condensed', 'Inter Tight', 'IBM Plex Mono'];
    const expected = new Map<string, string>();
    for (const [index, family] of families.entries()) {
      const text = `\uFEFF${license(family, `Exact license ${index}`)}`;
      expected.set(family, text);
      composition.assets.push(
        createAsset({
          id: `font-${index}`,
          name: family,
          kind: 'font',
          mimeType: 'font/woff2',
          dataUri: `data:font/woff2;base64,${Buffer.from(`font-${index}`).toString('base64')}`,
          fontFamily: family,
          licenseName: `OFL 1.1 ${index}`,
          licenseText: text,
        }),
      );
    }
    const artifacts = buildExportArtifactsWithRuntime(project, composition, '');
    const mainDescriptor =
      /const exportedDescriptor = (\{.*?\});\nconst exportedModuleBaseUrl/s.exec(artifacts.mainJs);
    expect(mainDescriptor).not.toBeNull();
    const packagedFonts = JSON.parse(mainDescriptor![1]!).fonts;
    expect(
      packagedFonts.map((font: any) => [font.family, font.licenseSource, font.licenseName]),
    ).toEqual(
      families.map((family, index) => [
        family,
        `licenses/font-${index}-LICENSE.txt`,
        `OFL 1.1 ${index}`,
      ]),
    );
    const zip = new JSZip();
    zip.file(artifacts.manifestFileName, JSON.stringify(artifacts.manifest));
    zip.file('main.js', artifacts.mainJs);
    for (const resource of artifacts.resources) {
      zip.file(resource.path, resource.data, { base64: resource.base64 });
    }
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const imported = await importOgrafData('font-license-roundtrip.ograf.zip', bytes);
    const restored = imported.project.compositions[0]!.assets.filter(
      (asset) => asset.kind === 'font',
    );
    expect(restored.map((asset) => asset.fontFamily).sort()).toEqual([...families].sort());
    for (const asset of restored) {
      expect(asset.licenseText).toBe(expected.get(asset.fontFamily!));
      expect(asset.licenseName).toMatch(/^OFL 1\.1 /);
    }
    expect(packagedFontLicenseResources(artifacts)).toHaveLength(4);
  });

  it('keeps separate license metadata for weights and distinct same-family licenses sharing font bytes', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const sharedData = 'data:font/woff2;base64,d09GMg==';
    const sourceAssets = [
      createAsset({
        id: 'regular',
        name: 'Archivo Narrow Regular',
        kind: 'font',
        mimeType: 'font/woff2',
        dataUri: sharedData,
        fontFamily: 'Archivo Narrow',
        fontWeight: '400',
        licenseText: license('Archivo Narrow', 'Regular license'),
      }),
      createAsset({
        id: 'bold',
        name: 'Archivo Narrow Bold',
        kind: 'font',
        mimeType: 'font/woff2',
        dataUri: sharedData,
        fontFamily: 'Archivo Narrow',
        fontWeight: '700',
        licenseText: license('Archivo Narrow', 'Bold license'),
      }),
    ];
    composition.assets.push(...sourceAssets);
    const artifacts = buildExportArtifactsWithRuntime(project, composition, '');
    expect(packagedFontLicenseResources(artifacts)).toHaveLength(2);
    const zip = new JSZip();
    zip.file(artifacts.manifestFileName, JSON.stringify(artifacts.manifest));
    zip.file('main.js', artifacts.mainJs);
    for (const resource of artifacts.resources)
      zip.file(resource.path, resource.data, { base64: resource.base64 });
    const imported = await importOgrafData(
      'same-font-bytes.ograf.zip',
      await zip.generateAsync({ type: 'uint8array' }),
    );
    const restored = imported.project.compositions[0]!.assets.filter(
      (asset) => asset.kind === 'font',
    );
    expect(restored.map((asset) => asset.licenseText)).toEqual(
      sourceAssets.map((asset) => asset.licenseText),
    );
  });

  it('emits one exact license for shared weights and associates each family license by path', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const sharedData = 'data:font/woff2;base64,d09GMg==';
    const text = license('Inter Tight', 'Shared family license');
    composition.assets.push(
      createAsset({
        id: 'inter-400',
        name: 'Inter Tight Regular',
        kind: 'font',
        mimeType: 'font/woff2',
        dataUri: sharedData,
        fontFamily: 'Inter Tight',
        fontWeight: '400',
        licenseText: text,
        licenseName: 'SIL OFL 1.1',
      }),
      createAsset({
        id: 'inter-700',
        name: 'Inter Tight Bold',
        kind: 'font',
        mimeType: 'font/woff2',
        dataUri: sharedData,
        fontFamily: 'Inter Tight',
        fontWeight: '700',
        licenseText: text,
        licenseName: 'SIL OFL 1.1',
      }),
    );
    const artifacts = buildExportArtifactsWithRuntime(project, composition, '');
    expect(
      packagedFontLicenseResources(artifacts).map((resource) => [resource.path, resource.data]),
    ).toEqual([
      ['licenses/inter-400-LICENSE.txt', text],
      ['licenses/inter-700-LICENSE.txt', text],
    ]);
    const descriptor = JSON.parse(
      /const exportedDescriptor = (\{.*?\});\nconst exportedModuleBaseUrl/s.exec(
        artifacts.mainJs,
      )![1]!,
    );
    expect(descriptor.fonts.map((font: any) => font.licenseSource)).toEqual([
      'licenses/inter-400-LICENSE.txt',
      'licenses/inter-700-LICENSE.txt',
    ]);
  });

  it.each([
    ['unsafe', '../licenses/font-LICENSE.txt'],
    ['missing', 'licenses/missing-LICENSE.txt'],
    ['outside licenses', 'assets/font-LICENSE.txt'],
  ])(
    'retains license bytes without family guessing for an explicit %s association',
    async (_label, licenseSource) => {
      const project = createProject();
      const composition = project.compositions[0]!;
      const descriptor = compileDescriptor(composition);
      const text = license('Barlow', 'Do not attach to Barlow Condensed');
      const data = new Uint8Array(Buffer.from('d09GMg==', 'base64'));
      (descriptor as any).fonts = [
        {
          family: 'Barlow Condensed',
          source: 'fonts/condensed.woff2',
          mimeType: 'font/woff2',
          licenseSource,
          licenseName: 'Expected exact license',
        },
      ];
      const manifest = assembleManifest(project, composition, descriptor);
      const zip = new JSZip();
      zip.file(`${manifest.id}.ograf.json`, JSON.stringify(manifest));
      zip.file('main.js', generateMainJs(descriptor, ''));
      zip.file('fonts/condensed.woff2', data);
      zip.file('licenses/font-LICENSE.txt', text);
      const imported = await importOgrafData(
        'unsafe-license-link.ograf.zip',
        await zip.generateAsync({ type: 'uint8array' }),
      );
      const restored = imported.project.compositions[0]!.assets;
      expect(restored.find((asset) => asset.kind === 'font')?.licenseText).toBeUndefined();
      expect(restored.find((asset) => asset.kind === 'source')?.licenseText).toBeUndefined();
      expect(
        restored.some(
          (asset) =>
            asset.kind === 'source' && asset.dataUri.includes(Buffer.from(text).toString('base64')),
        ),
      ).toBe(true);
      expect(imported.warnings.join('\n')).toMatch(/license/i);
    },
  );

  it('preserves legacy family inference when compiled font license fields are absent', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const descriptor = compileDescriptor(composition);
    (descriptor as any).fonts = [
      { family: 'Archivo Narrow', source: 'fonts/archivo.woff2', mimeType: 'font/woff2' },
    ];
    const text = license('Archivo Narrow', 'Legacy license');
    const manifest = assembleManifest(project, composition, descriptor);
    const zip = new JSZip();
    zip.file(`${manifest.id}.ograf.json`, JSON.stringify(manifest));
    zip.file('main.js', generateMainJs(descriptor, ''));
    zip.file('fonts/archivo.woff2', 'font-bytes');
    zip.file('licenses/legacy-LICENSE.txt', text);
    const imported = await importOgrafData(
      'legacy-license.ograf.zip',
      await zip.generateAsync({ type: 'uint8array' }),
    );
    expect(
      imported.project.compositions[0]!.assets.find((asset) => asset.kind === 'font')?.licenseText,
    ).toBe(text);
  });
});

it('preserves generated pragma field ownership through compiled package import and source removal', async () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const shader = createLayerOfKind('shader');
  const shaderPaint = getElementShaderPaint(shader.element)!;
  shaderPaint.fragmentSource = `#pragma ograf gain slider min(0.0) max(1.0) step(0.1)
const float gain = 0.5;
void mainImage(out vec4 c, in vec2 p) { c = vec4(vec3(gain), 1.0); }`;
  shader.keyframes = [createLayerKeyframe(0, defaultTransformFor('shader'))];
  composition.layers = [shader];
  const descriptor = compileDescriptor(composition);
  const manifest = assembleManifest(project, composition, descriptor);
  const imported = await importOgrafData(
    'pragma.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
  const restored = imported.project.compositions[0]!;
  expect(restored.dataFields).toHaveLength(1);
  expect(restored.dataFields[0]!.generatedShaderParameter).toMatchObject({
    layerId: shader.id,
    name: 'gain',
  });
  expect(restored.layers[0]!.bindings).toHaveLength(1);
  const element = getElementShaderPaint(restored.layers[0]!.element)!;
  if (element.type !== 'shader') throw new Error('Expected imported shader');
  element.fragmentSource = element.fragmentSource.replace(/^#pragma[^\n]*\n/, '');
  syncCompositionShaderParameterFields(restored);
  expect(restored.dataFields).toHaveLength(0);
  expect(restored.layers[0]!.bindings).toHaveLength(0);
});

it('round-trips a light controller even when no geometry instance is exported', async () => {
  const project = createProject(),
    c = project.compositions[0]!;
  const p = setTilingPattern(c, { lighting: { cycleFrames: 1200, intensity: 0.6, phase: 0.25 } });
  const layer = createLayerOfKind('rectangle');
  layer.keyframes = [createLayerKeyframe(0, defaultTransformFor('rectangle'))];
  layer.loop = createLayerLoopClip({ durationFrames: 100 });
  c.layers.push(layer);
  setLayerLighting(c, layer.id, {
    patternId: p.id,
    role: 'glow',
    phaseOffset: 0.2,
    gain: 0.7,
    cyclesPerLoop: 3,
  });
  const descriptor = compileDescriptor(c),
    manifest = assembleManifest(project, c, descriptor);
  const imported = await importOgrafData(
    'lighting.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
  const recovered = imported.project.compositions[0]!;
  expect(recovered.patterns).toEqual([p]);
  expect(recovered.layers[0]!.lighting).toEqual(layer.lighting);
  expect(recovered.layers[0]!.loop).toEqual(layer.loop);
  expect(recovered.layers[0]!.lighting).not.toHaveProperty('definition');
});

function editableFixture() {
  const project = createProject({
    name: 'Imported News Graphic',
    description: 'Round-trip fixture',
    version: '2.3.4',
    author: { name: 'Fixture Author' },
  });
  const composition = project.compositions[0]!;
  composition.width = 1280;
  composition.height = 720;
  composition.frameRate = 50;
  const text = createLayerOfKind('text');
  if (text.element.type !== 'text') throw new Error('Expected text layer.');
  text.element.content = 'Breaking News';
  text.blendMode = 'screen';
  const pose = defaultTransformFor('text');
  text.keyframes = [
    createLayerKeyframe(0, { ...pose, opacity: 0 }),
    createLayerKeyframe(12, { ...pose, opacity: 1 }),
    createLayerKeyframe(24, { ...pose, x: 600, opacity: 0 }),
  ];
  const field = createFieldDefinition('text', {
    key: 'headline',
    label: 'Headline',
    defaultValue: 'Breaking News',
    required: true,
  });
  text.bindings = [{ fieldId: field.id, targetProperty: 'content' }];

  const image = createLayerOfKind('image');
  if (image.element.type !== 'image') throw new Error('Expected image layer.');
  image.element.src =
    'data:image/svg+xml;base64,' +
    btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="red"/></svg>',
    );
  const imagePose = defaultTransformFor('image');
  image.keyframes = [
    createLayerKeyframe(0, imagePose),
    createLayerKeyframe(24, { ...imagePose, rotation: 20 }),
  ];

  composition.layers = [text, image];
  composition.dataFields = [field];
  composition.customActions = [
    createCustomActionDefinition({
      actionId: 'flash',
      name: 'Flash',
      description: 'Flash the headline',
    }),
  ];
  return { project, composition };
}

describe('best-effort OGraf import', () => {
  it('restores editable shader source and controls from a compiled package without source data', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('shader');
    const paint = getElementShaderPaint(layer.element)!;
    paint.fragmentSource = `// Preserve GLSL comments, braces { }, quotes " and newlines.
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = fragCoord / iResolution.xy;
  fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);
}`;
    paint.speed = 0.75;
    paint.resolutionScale = 0.5;
    layer.keyframes = [createLayerKeyframe(0, defaultTransformFor('shader'))];
    composition.layers = [layer];
    const descriptor = compileDescriptor(composition);
    const manifest = assembleManifest(project, composition, descriptor);
    const imported = await importOgrafData(
      'shader.ograf.zip',
      await packageBytes({
        [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
        'main.js': generateMainJs(descriptor, ''),
      }),
    );

    expect(imported.mode).toBe('compiled-descriptor');
    expect(
      imported.warnings.filter((warning) => /unsupported|shader|validation/i.test(warning)),
    ).toEqual([]);
    expect(imported.project.compositions[0]!.layers).toHaveLength(1);
    expect(imported.project.compositions[0]!.layers[0]!.element).toEqual(layer.element);
    expect(compileDescriptor(imported.project.compositions[0]!).layers[0]!.element).toEqual(
      descriptor.layers[0]!.element,
    );
  });

  it('restores one shared editable pattern from linked compiled instances', async () => {
    const project = createProject(),
      composition = project.compositions[0]!;
    const pattern = createTilingPattern();
    composition.patterns.push(pattern);
    addTilingPatternLayer(composition, pattern.id);
    addTilingPatternLayer(composition, pattern.id);
    const descriptor = compileDescriptor(composition),
      manifest = assembleManifest(project, composition, descriptor);
    const imported = await importOgrafData(
      'tiled.ograf.zip',
      await packageBytes({
        [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
        'main.js': generateMainJs(descriptor, ''),
      }),
    );
    expect(imported.project.compositions[0]!.patterns).toEqual([pattern]);
    for (const layer of imported.project.compositions[0]!.layers) {
      expect(layer.element).toMatchObject({ type: 'pattern', patternId: pattern.id });
      expect(layer.element).not.toHaveProperty('definition');
    }
  });
  it('round-trips gradient paths, fill-rule holes and source-only alpha masks', async () => {
    const project = createProject(),
      composition = project.compositions[0]!;
    const source = createLayerOfKind('path'),
      target = createLayerOfKind('text');
    if (source.element.type !== 'path') throw Error('Expected path');
    source.element.fill = {
      type: 'linear',
      angle: 90,
      stops: [
        { offset: 0, color: '#000', opacity: 0 },
        { offset: 1, color: '#fff', opacity: 1 },
      ],
    };
    source.element.fillRule = 'evenodd';
    source.isMaskOnly = true;
    target.mask = { sourceLayerId: source.id, mode: 'alpha', inverted: true };
    for (const layer of [source, target])
      layer.keyframes = [0, 12, 24].map((frame) =>
        createLayerKeyframe(frame, defaultTransformFor(layer.element.type)),
      );
    composition.layers = [source, target];
    const descriptor = compileDescriptor(composition),
      manifest = assembleManifest(project, composition, descriptor);
    const imported = await importOgrafData(
      'masked.ograf.zip',
      await packageBytes({
        [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
        'main.js': generateMainJs(descriptor, ''),
      }),
    );
    const layers = imported.project.compositions[0]!.layers;
    expect(layers[0]!.element).toMatchObject({
      type: 'path',
      fill: source.element.fill,
      fillRule: 'evenodd',
    });
    expect(layers[0]!.isMaskOnly).toBe(true);
    expect(layers[1]!.mask).toEqual(target.mask);
  });
  it('reconstructs editable layers, lifecycle, schema, actions, and embedded image data', async () => {
    const { project, composition } = editableFixture();
    const sourceText = composition.layers[0]!.element;
    if (sourceText.type !== 'text') throw new Error('Expected text layer.');
    sourceText.fontVariantNumeric = 'tabular-nums';
    const descriptor = compileDescriptor(composition);
    const legacyText = descriptor.layers[0]!.element as unknown as Record<string, unknown>;
    delete legacyText.strokeColor;
    delete legacyText.strokeWidth;
    delete descriptor.layers[0]!.animationTracks.strokeWidth;
    const manifest = assembleManifest(project, composition, descriptor);
    const zip = await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    });

    const imported = await importOgrafData('fixture.ograf.zip', zip);

    expect(imported.mode).toBe('compiled-descriptor');
    expect(imported.project).toMatchObject({
      id: project.id,
      name: project.name,
      description: project.description,
      version: project.version,
      author: project.author,
    });
    const result = imported.project.compositions[0]!;
    expect(result).toMatchObject({ width: 1280, height: 720, frameRate: 50 });
    expect(result.layers).toHaveLength(2);
    expect(result.layers[0]!.blendMode).toBe('screen');
    expect(result.layers[0]!.element).toMatchObject({
      type: 'text',
      fontVariantNumeric: 'tabular-nums',
      strokeColor: 'transparent',
      strokeWidth: 0,
    });
    expect(result.layers[0]?.keyframes.map((key) => key.frame)).toEqual([0, 12, 24]);
    expect(result.dataFields).toHaveLength(1);
    expect(result.layers[0]?.bindings[0]?.fieldId).toBe(result.dataFields[0]?.id);
    expect(result.customActions[0]).toMatchObject({ actionId: 'flash', name: 'Flash' });
    expect(result.assets).toHaveLength(1);
    expect(result.layers[1]?.element).toMatchObject({
      type: 'image',
      src: expect.stringMatching(/^asset:/),
    });
  });

  it('round-trips recursive GDD fields and editor-generated runtime collections', async () => {
    const project = createProject({ name: 'Leaderboard' });
    const composition = project.compositions[0]!;
    const field = createFieldDefinition('array', {
      key: 'leaderboard',
      constraints: { minItems: 0, maxItems: 4 },
      items: createFieldDefinition('object', {
        key: 'item',
        properties: [createFieldDefinition('text', { key: 'name', required: true })],
        defaultValue: { name: '' },
      }),
      defaultValue: [{ name: 'Ada' }],
    });
    const plate = createLayerOfKind('rectangle');
    const label = createLayerOfKind('text');
    plate.groupId = 'row';
    label.groupId = 'row';
    label.bindings = [{ fieldId: field.id, targetProperty: 'content', sourcePath: ['name'] }];
    const pose = defaultTransformFor('text');
    plate.keyframes = [createLayerKeyframe(0, defaultTransformFor('rectangle'))];
    label.keyframes = [createLayerKeyframe(0, pose)];
    composition.layers = [plate, label];
    composition.dataFields = [field];
    composition.runtimeCollections = [
      {
        id: 'leaderboard-rows',
        name: 'Leaderboard rows',
        fieldId: field.id,
        prototypeLayerIds: [plate.id, label.id],
        offsetPerItem: { x: 0, y: 72 },
        capacity: 4,
        overflow: 'truncate',
      },
    ];
    const descriptor = compileDescriptor(composition);
    const manifest = assembleManifest(project, composition, descriptor);
    const zip = await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    });

    const imported = await importOgrafData('leaderboard.ograf.zip', zip);
    const result = imported.project.compositions[0]!;
    expect(result.dataFields[0]).toMatchObject({
      key: 'leaderboard',
      type: 'array',
      constraints: { maxItems: 4 },
      items: { type: 'object', properties: [{ key: 'name', type: 'text' }] },
    });
    expect(result.layers).toHaveLength(2);
    expect(result.layers[1]!.bindings[0]!.sourcePath).toEqual(['name']);
    expect(result.runtimeCollections[0]).toMatchObject({
      id: 'leaderboard-rows',
      prototypeLayerIds: [plate.id, label.id],
      offsetPerItem: { x: 0, y: 72 },
      capacity: 4,
      overflow: 'truncate',
    });
  });

  it('imports manifest metadata, constraints, lifecycle hints, and schema without executing opaque JS', async () => {
    const manifest: OGrafManifest = {
      $schema: OGRAF_MANIFEST_SCHEMA_URL,
      id: 'third-party',
      name: 'Third Party Graphic',
      main: 'runtime.js',
      supportsRealTime: true,
      supportsNonRealTime: false,
      stepCount: 2,
      renderRequirements: [
        {
          resolution: { width: { exact: 3840 }, height: { ideal: 2160 } },
          frameRate: { exact: 59.94 },
        },
      ],
      schema: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', title: 'Title', default: 'Hello' },
          logo: { type: 'string', title: 'Logo URL', format: 'uri' },
          count: { type: 'integer', title: 'Count', default: 3 },
          theme: {
            type: 'string',
            title: 'Theme',
            description: 'Operator theme.',
            gddType: 'select',
            enum: ['news', 'sport'],
            gddOptions: { labels: { news: 'News', sport: 'Sport' } },
            default: 'news',
            maxLength: 12,
          },
          regions: {
            type: 'array',
            title: 'Regions',
            gddType: 'select-multiple',
            items: { type: 'string', enum: ['eu', 'na'] },
            gddOptions: { labels: { eu: 'Europe', na: 'North America' } },
            default: ['eu'],
          },
        },
      },
    };
    const zip = await packageBytes({
      'graphic.ograf.json': JSON.stringify(manifest),
      'runtime.js': 'export default class ThirdPartyGraphic extends HTMLElement {}',
    });

    const imported = await importOgrafData('third-party.ograf.zip', zip);

    expect(imported.mode).toBe('manifest-only');
    expect(imported.project.name).toBe('Third Party Graphic');
    const composition = imported.project.compositions[0]!;
    expect(composition).toMatchObject({ width: 3840, height: 2160, frameRate: 59.94 });
    expect(composition.layers).toEqual([]);
    expect(composition.keyframes.map((keyframe) => keyframe.role)).toEqual([
      'start',
      'step',
      'step',
      'end',
    ]);
    expect(composition.dataFields.map((field) => [field.key, field.type, field.required])).toEqual([
      ['title', 'text', true],
      ['logo', 'image-url', false],
      ['count', 'integer', false],
      ['theme', 'select', false],
      ['regions', 'select-multiple', false],
    ]);
    expect(composition.dataFields.find((field) => field.key === 'theme')).toMatchObject({
      description: 'Operator theme.',
      options: [
        { value: 'news', label: 'News' },
        { value: 'sport', label: 'Sport' },
      ],
      constraints: { maxLength: 12 },
    });
    expect(imported.warnings.join(' ')).toMatch(/opaque JavaScript visual layers/i);
  });

  it('prefers embedded editable source when a package includes it', async () => {
    const { project } = editableFixture();
    const sourceText = project.compositions[0]!.layers[0]!.element;
    if (sourceText.type !== 'text') throw new Error('Expected text layer.');
    sourceText.fontVariantNumeric = 'proportional-nums';
    const manifest: OGrafManifest = {
      $schema: OGRAF_MANIFEST_SCHEMA_URL,
      id: project.id,
      name: project.name,
      main: 'main.js',
      supportsRealTime: true,
      supportsNonRealTime: true,
    };
    const zip = await packageBytes({
      'graphic.ograf.json': JSON.stringify(manifest),
      'main.js': 'export default class Graphic {}',
      'source.ogs': JSON.stringify(project),
    });

    const imported = await importOgrafData('with-source.ograf.zip', zip);

    expect(imported.mode).toBe('embedded-project');
    expect(imported.project.compositions[0]!.layers[0]!.element).toMatchObject({
      fontVariantNumeric: 'proportional-nums',
    });
    expect(imported.project).toEqual(project);
  });

  it('rejects ambiguous packages with multiple manifests', async () => {
    const base = {
      $schema: OGRAF_MANIFEST_SCHEMA_URL,
      id: 'one',
      name: 'One',
      main: 'main.js',
      supportsRealTime: true,
      supportsNonRealTime: false,
    };
    const zip = await packageBytes({
      'one.ograf.json': JSON.stringify(base),
      'two.ograf.json': JSON.stringify({ ...base, id: 'two', name: 'Two' }),
      'main.js': '',
    });

    await expect(importOgrafData('ambiguous.zip', zip)).rejects.toThrow(
      /multiple OGraf manifests/i,
    );
  });
});

it('reimports the exact lower-third package with layout, visual rules, update transitions, and font bytes', async () => {
  const zipBytes = new Uint8Array(
    await readFile(
      new URL(
        './fixtures/Editorial-Paper---Name-line-height-diagnostic.ograf.zip',
        import.meta.url,
      ),
    ),
  );
  const zip = await JSZip.loadAsync(zipBytes);
  const imported = await importOgrafData(
    'Editorial-Paper---Name-line-height-diagnostic.ograf.zip',
    zipBytes,
  );
  const composition = imported.project.compositions[0]!;
  const descriptor = compileDescriptor(composition);
  const byId = new Map(composition.layers.map((layer) => [layer.id, layer]));
  const compiledById = new Map(descriptor.layers.map((layer) => [layer.id, layer]));
  const statusAnchor = byId.get('layer-fd817225-3fb1-41d2-9b84-f4bcbe2c9d99')!;
  const statusPlate = byId.get('layer-f75d302a-6400-4a04-a6d6-98257d66741c')!;
  const status = byId.get('layer-82731e3f-3853-4e2f-964b-22547eab7f08')!;
  const name = byId.get('layer-50b1cb5b-1adf-43da-97f5-786f37492b98')!;

  expect(composition.updateTransitionFrames).toBe(9);
  expect(composition.updateInterruption).toBe('queue');
  expect(statusAnchor.autoLayout).toMatchObject({ direction: 'vertical', align: 'end' });
  expect(statusPlate.autoLayout).toMatchObject({
    direction: 'horizontal',
    hugWidth: true,
    paddingTop: 9,
    paddingRight: 14,
    paddingBottom: 9,
    paddingLeft: 14,
  });
  expect(statusPlate.parentId).toBe(statusAnchor.id);
  expect(statusPlate.clipChildren).toBe(false);
  expect(status.parentId).toBe(statusPlate.id);
  expect(status.clipChildren).toBe(false);
  expect(status.visualRules).toHaveLength(1);
  expect(compiledById.get(status.id)?.visualRules).toMatchObject([
    {
      id: 'hide-empty-status',
      dataKey: 'status',
      sourcePath: ['label'],
      operator: 'empty',
      actions: [
        { type: 'visibility', visible: false },
        { type: 'visibility', visible: false, targetLayerId: statusPlate.id },
      ],
    },
  ]);
  expect(status.updateTransition).toMatchObject({ style: 'crossfade', durationFrames: 9 });
  expect(name.updateTransition).toMatchObject({ style: 'crossfade', durationFrames: 9 });
  expect(byId.get('layer-aed1ecc8-77af-49fa-956a-cac3a7837aee')?.updateTransition).toMatchObject({
    style: 'none',
  });
  expect(statusPlate.updateTransition).toMatchObject({ style: 'none' });

  const packageMain = await zip.file('main.js')!.async('text');
  const descriptorMatch =
    /const exportedDescriptor = (\{.*?\});\nconst exportedModuleBaseUrl/s.exec(packageMain);
  expect(descriptorMatch).not.toBeNull();
  const packageDescriptor = JSON.parse(descriptorMatch![1]!);
  const fonts = composition.assets.filter((asset) => asset.kind === 'font');
  expect(fonts).toHaveLength(packageDescriptor.fonts.length);
  for (const packagedFont of packageDescriptor.fonts) {
    const fontAsset = fonts.find((asset) => asset.fontFamily === packagedFont.family)!;
    const packagedBytes = await zip.file(packagedFont.source)!.async('uint8array');
    const embeddedBytes = Buffer.from(fontAsset.dataUri.split(',')[1]!, 'base64');
    expect(fontAsset.mimeType).toBe(packagedFont.mimeType);
    expect(fontAsset.fontWeight).toBe(packagedFont.weight);
    expect(fontAsset.fontStyle).toBe(packagedFont.style);
    expect(fontAsset.packagePath).toBe(packagedFont.source);
    expect(fontAsset.byteSize).toBe(packagedBytes.byteLength);
    expect(embeddedBytes.equals(Buffer.from(packagedBytes))).toBe(true);
    expect(fontAsset.licenseText).toContain(packagedFont.family);
    expect(fontAsset.licenseText).toContain('SIL OPEN FONT LICENSE');
  }
  expect(compileDescriptor(composition).fonts).toHaveLength(2);
  const reexported = buildExportArtifactsWithRuntime(imported.project, composition, '');
  const reexportedFonts = reexported.resources.filter((resource) =>
    resource.mimeType?.startsWith('font/'),
  );
  expect(reexportedFonts.map((resource) => resource.path).sort()).toEqual(
    packageDescriptor.fonts.map((font: any) => font.source).sort(),
  );
  expect(reexported.mainJs).toContain('__ografPackageResourceUrls');
  for (const resource of reexportedFonts) {
    const expected = await zip.file(resource.path)!.async('uint8array');
    expect(
      Buffer.from(resource.data, resource.base64 ? 'base64' : 'utf8').equals(Buffer.from(expected)),
    ).toBe(true);
  }
});

it.each(['all', 'any'] as const)(
  'drops the entire data rule when a %s condition references an unavailable field',
  async (match) => {
    const imported = await importCompiledVisualRule(
      compiledVisualRule({
        match,
        conditions: [
          {
            dataKey: 'missing',
            sourcePath: [],
            operator: 'equals',
            value: 'unavailable',
          },
        ],
      }),
    );
    const layer = imported.project.compositions[0]!.layers[0]!;
    expect(layer.visualRules).toEqual([]);
    expect(imported.warnings).toContain(
      `Layer "Rectangle 1" visual rule "Guarded rule" referenced an unavailable condition or comparison field; the entire rule was skipped.`,
    );
  },
);

it.each([
  {
    name: 'missing event guard field',
    condition: { dataKey: 'missing', sourcePath: [], operator: 'equals' },
  },
  {
    name: 'missing event guard comparison key',
    condition: {
      dataKey: 'primary',
      sourcePath: [],
      operator: 'equals',
      compareDataKey: 'missing',
      compareSourcePath: [],
    },
  },
])('drops an event rule with a $name instead of making it unconditional', async ({ condition }) => {
  const imported = await importCompiledVisualRule(
    compiledVisualRule({
      trigger: 'play',
      eventId: '',
      dataKey: '',
      sourcePath: [],
      conditions: [condition],
      match: 'all',
    }),
  );
  expect(imported.project.compositions[0]!.layers[0]!.visualRules).toEqual([]);
  expect(imported.warnings).toContain(
    `Layer "Rectangle 1" visual rule "Guarded rule" referenced an unavailable condition or comparison field; the entire rule was skipped.`,
  );
});

it('maps every valid visual-rule condition and comparison field back to editor field ids', async () => {
  const imported = await importCompiledVisualRule(
    compiledVisualRule({
      conditions: [
        {
          dataKey: 'secondary',
          sourcePath: ['label'],
          operator: 'equals',
          compareDataKey: 'primary',
          compareSourcePath: ['label'],
        },
      ],
      match: 'any',
    }),
  );
  const composition = imported.project.compositions[0]!;
  const [primary, secondary] = composition.dataFields;
  expect(composition.layers[0]!.visualRules).toMatchObject([
    {
      fieldId: primary!.id,
      conditions: [
        {
          fieldId: secondary!.id,
          sourcePath: ['label'],
          compareFieldId: primary!.id,
          compareSourcePath: ['label'],
        },
      ],
      match: 'any',
    },
  ]);
  expect(imported.warnings.some((warning) => warning.includes('visual rule'))).toBe(false);
});

it('warns and preserves layout parent when compiled layout and clip parents conflict', async () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const layoutParent = createLayerOfKind('rectangle');
  layoutParent.autoLayout = { ...layoutParent.autoLayout, direction: 'horizontal' };
  const clipParent = createLayerOfKind('rectangle');
  const child = createLayerOfKind('text');
  child.parentId = layoutParent.id;
  composition.layers = [layoutParent, clipParent, child];
  const descriptor = compileDescriptor(composition);
  const compiledChild = descriptor.layers.find((layer) => layer.id === child.id)!;
  compiledChild.layoutParentId = layoutParent.id;
  compiledChild.clipParentId = clipParent.id;
  const manifest = assembleManifest(project, composition, descriptor);
  const imported = await importOgrafData(
    'conflicting-parents.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
  const restored = imported.project.compositions[0]!;
  const restoredChild = restored.layers.find((layer) => layer.id === child.id)!;
  const restoredLayoutParent = restored.layers.find((layer) => layer.id === layoutParent.id)!;
  const restoredClipParent = restored.layers.find((layer) => layer.id === clipParent.id)!;
  expect(restoredChild.parentId).toBe(layoutParent.id);
  expect(restoredLayoutParent.clipChildren).toBe(false);
  expect(restoredClipParent.clipChildren).toBe(false);
  expect(imported.warnings).toContain(
    `Layer "${restoredChild.name}" has different layout and clipping parents; the layout parent was preserved, but this editor cannot represent the independent clipping parent.`,
  );
});

it('restores a shared layout and clipping parent as one native hierarchy', async () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const parent = createLayerOfKind('rectangle');
  parent.clipChildren = true;
  parent.autoLayout = { ...parent.autoLayout, direction: 'horizontal' };
  const child = createLayerOfKind('text');
  child.parentId = parent.id;
  composition.layers = [parent, child];
  const descriptor = compileDescriptor(composition);
  const compiledChild = descriptor.layers.find((layer) => layer.id === child.id)!;
  expect(compiledChild.clipParentId).toBe(parent.id);
  expect(compiledChild.layoutParentId).toBe(parent.id);
  const manifest = assembleManifest(project, composition, descriptor);
  const imported = await importOgrafData(
    'shared-parent.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
  const restored = imported.project.compositions[0]!;
  const restoredChild = restored.layers.find((layer) => layer.id === child.id)!;
  const restoredParent = restored.layers.find((layer) => layer.id === parent.id)!;
  expect(restoredChild.parentId).toBe(parent.id);
  expect(restoredParent.clipChildren).toBe(true);
  const recompiledChild = compileDescriptor(restored).layers.find(
    (layer) => layer.id === child.id,
  )!;
  expect(recompiledChild.clipParentId).toBe(parent.id);
  expect(recompiledChild.layoutParentId).toBe(parent.id);
  expect(
    imported.warnings.some((warning) => warning.includes('different layout and clipping parents')),
  ).toBe(false);
});

it('defaults optional hierarchy and transition fields when importing an older compiled descriptor', async () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const parent = createLayerOfKind('rectangle');
  const child = createLayerOfKind('text');
  child.parentId = parent.id;
  composition.layers = [parent, child];
  const descriptor = compileDescriptor(composition) as any;
  delete descriptor.updateTransitionFrames;
  delete descriptor.updateInterruption;
  delete descriptor.fonts;
  for (const layer of descriptor.layers) {
    delete layer.autoLayout;
    delete layer.updateTransition;
    delete layer.visualRules;
    delete layer.clipParentId;
    delete layer.layoutParentId;
  }
  const manifest = assembleManifest(project, composition, descriptor);
  const imported = await importOgrafData(
    'older-descriptor.ograf.zip',
    await packageBytes({
      [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
      'main.js': generateMainJs(descriptor, ''),
    }),
  );
  const restored = imported.project.compositions[0]!;
  expect(restored.updateTransitionFrames).toBe(0);
  expect(restored.updateInterruption).toBe('queue');
  expect(restored.layers.find((layer) => layer.id === child.id)?.parentId).toBeNull();
  expect(restored.layers.find((layer) => layer.id === parent.id)?.autoLayout.direction).toBe(
    'none',
  );
  expect(restored.layers.find((layer) => layer.id === child.id)?.updateTransition).toMatchObject({
    style: 'inherit',
    durationFrames: 0,
  });
  expect(restored.layers.find((layer) => layer.id === child.id)?.visualRules).toEqual([]);
});

async function importPackageWithFontLicenses(licenseContents: readonly string[]) {
  const project = createProject();
  const composition = project.compositions[0]!;
  const descriptor = compileDescriptor(composition);
  (descriptor as any).fonts = [
    { family: 'Barlow', source: 'fonts/barlow-regular.ttf', mimeType: 'font/ttf', weight: 400 },
    { family: 'Barlow', source: 'fonts/barlow-bold.ttf', mimeType: 'font/ttf', weight: 700 },
  ];
  const manifest = assembleManifest(project, composition, descriptor);
  const files: Record<string, string> = {
    [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
    'main.js': generateMainJs(descriptor, ''),
    'fonts/barlow-regular.ttf': 'regular-font-bytes',
    'fonts/barlow-bold.ttf': 'bold-font-bytes',
  };
  licenseContents.forEach((license, index) => {
    files[`licenses/family-${index}-LICENSE.txt`] = license;
  });
  return importOgrafData('font-licenses.ograf.zip', await packageBytes(files));
}

it('attaches byte-identical family licenses to each font and consumes duplicate package files', async () => {
  const license =
    'Copyright 2024 The Barlow Project Authors\nLicensed under the SIL OPEN FONT License, Version 1.1.';
  const imported = await importPackageWithFontLicenses([license, license]);
  const assets = imported.project.compositions[0]!.assets;
  const fonts = assets.filter((asset) => asset.kind === 'font');

  expect(fonts).toHaveLength(2);
  expect(fonts.map((asset) => asset.licenseText)).toEqual([license, license]);
  expect(fonts.map((asset) => asset.licenseName)).toEqual([
    'SIL OPEN FONT License 1.1.',
    'SIL OPEN FONT License 1.1.',
  ]);
  expect(assets.filter((asset) => asset.kind === 'source')).toHaveLength(0);
  expect(imported.warnings.some((warning) => /multiple packaged licenses/.test(warning))).toBe(
    false,
  );
});

it('retains distinct family license texts separately and preserves the ambiguity warning', async () => {
  const licenseA =
    'Copyright 2024 The Barlow Project Authors\nLicensed under the SIL OPEN FONT License, Version 1.1.';
  const licenseB = `${licenseA}\nAdditional package terms.`;
  const imported = await importPackageWithFontLicenses([licenseA, licenseB]);
  const assets = imported.project.compositions[0]!.assets;

  expect(assets.filter((asset) => asset.kind === 'font').map((asset) => asset.licenseText)).toEqual(
    [undefined, undefined],
  );
  expect(assets.filter((asset) => asset.kind === 'source')).toHaveLength(2);
  expect(
    assets
      .filter((asset) => asset.kind === 'source')
      .map((asset) => asset.packagePath)
      .sort(),
  ).toEqual(['licenses/family-0-LICENSE.txt', 'licenses/family-1-LICENSE.txt']);
  expect(
    imported.warnings.some((warning) =>
      /Font "Barlow" matched multiple packaged licenses/.test(warning),
    ),
  ).toBe(true);
});

it('keeps license ambiguity when decoded text is equal but packaged bytes differ', async () => {
  const license =
    'Copyright 2024 The Barlow Project Authors\nLicensed under the SIL OPEN FONT License, Version 1.1.';
  const imported = await importPackageWithFontLicenses([license, '\uFEFF' + license]);
  const assets = imported.project.compositions[0]!.assets;
  expect(assets.filter((asset) => asset.kind === 'font').map((asset) => asset.licenseText)).toEqual(
    [undefined, undefined],
  );
  expect(assets.filter((asset) => asset.kind === 'source')).toHaveLength(2);
  expect(
    imported.warnings.some((warning) =>
      /Font "Barlow" matched multiple packaged licenses/.test(warning),
    ),
  ).toBe(true);
});

describe('authored names across compiled export/import', () => {
  it('preserves Turkish and descriptive names for text and non-text layers', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const text = createLayerOfKind('text');
    text.name = 'İZMİR — home team name';
    const rectangle = createLayerOfKind('rectangle');
    rectangle.name = 'Primary score clip controller';
    composition.layers = [text, rectangle];
    const descriptor = compileDescriptor(composition);
    const manifest = assembleManifest(project, composition, descriptor);
    const result = await importOgrafData(
      'names.ograf.zip',
      await packageBytes({
        [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
        'main.js': generateMainJs(descriptor, ''),
      }),
    );
    expect(result.mode).toBe('compiled-descriptor');
    expect(result.warnings.some((warning) => warning.includes('layer names were absent'))).toBe(
      false,
    );
    expect(result.project.compositions[0]!.layers.map((layer) => layer.name)).toEqual([
      text.name,
      rectangle.name,
    ]);
    for (const layer of descriptor.layers) delete layer.name;
    (descriptor.layers[0] as unknown as { name: unknown }).name = 123;
    const legacy = await importOgrafData(
      'legacy-names.ograf.zip',
      await packageBytes({
        [`${manifest.id}.ograf.json`]: JSON.stringify(manifest),
        'main.js': generateMainJs(descriptor, ''),
      }),
    );
    expect(legacy.project.compositions[0]!.layers.map((layer) => layer.name)).toEqual([
      'Text',
      'Rectangle 2',
    ]);
    expect(legacy.warnings).toContain(
      'Some layer names were absent from compiled OGraf output and were reconstructed with defaults.',
    );
  });
});
