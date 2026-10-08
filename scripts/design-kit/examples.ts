import fs from 'node:fs/promises';
import path from 'node:path';
import { kitDirectory, sourceIdentity } from './kit';
import { DOMAIN_KEYS, usedDomains } from './coverage';

const { studioVersion, sourceDigest } = await sourceIdentity();
const target = { studioVersion, sourceDigest };
const key = (frame: number, value: number, easing = 'linear') => ({ frame, value, easing });
const track = (layerName: string, property: string, keys: unknown[]) => ({
  type: 'set_property_track',
  layerName,
  property,
  keys,
});
const check = (id: string, layer: string, metric: string, expected: unknown, frames = [28]) => ({
  id,
  layer,
  frames,
  metric,
  operator: 'eq',
  expected,
  tolerance: 0.001,
});
const text = (
  name: string,
  content: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fontSize: number,
) => ({
  type: 'add_layer',
  kind: 'text',
  name,
  transform: { x, y, width, height },
  element: {
    content,
    color: '#14243a',
    fontFamily: 'Arial, sans-serif',
    fontSize,
    minFontSize: fontSize * 0.75,
    fontWeight: 700,
    lineHeight: 1,
    verticalAlign: 'middle',
    autoFit: 'shrink-to-fit',
    overflowPolicy: 'ellipsis',
  },
});
const base: any = {
  formatVersion: 2,
  stage: 'example',
  delivery: {
    profile: 'dual',
    renderer: 'Studio generated Web Component; browser validation pending',
    operatorNotes: ['Contract demonstration; apply complete operator payloads to native fields.'],
  },
  target,
  brief: {
    name: 'Contract example — data-bound lower third',
    intent:
      'A small functional example demonstrating native structure, tokens, nested data and measurable motion; no reference-board fidelity claim.',
    hierarchy: ['Headline', 'Supporting role', 'Signal edge'],
    references: [],
    visualReview: [
      'Verify hierarchy over bright and dark video.',
      'Verify actual loaded font, long Turkish text and clipping during entrance.',
      'Verify update readability without unrelated layer flashes.',
    ],
    limitations: [
      'Uses an explicit system font for a dependency-free example; production fonts should be packaged.',
      'Numeric passing does not certify font rendering, visual design, or playout.',
    ],
  },
  canvas: {
    width: 1920,
    height: 1080,
    frameRate: 60,
    backgroundColor: 'transparent',
    updateTransitionFrames: 9,
  },
  lifecycle: {
    steps: ['On air'],
    transitions: [
      { durationFrames: 28, easing: 'cubic-out' },
      { durationFrames: 18, easing: 'cubic-in' },
    ],
  },
  assets: [],
  batches: [
    {
      name: 'Brand and data',
      operations: [
        { type: 'set_design_system_name', name: 'Example Paper' },
        ...[
          ['surface', '#f3f0e8'],
          ['ink', '#14243a'],
          ['signal', '#d62839'],
        ].map(([token, value]) => ({
          type: 'upsert_design_token',
          key: token,
          tokenType: 'color',
          value,
        })),
        {
          type: 'add_data_field',
          fieldType: 'object',
          key: 'identity',
          required: true,
          description: 'Send the whole object on update to preserve siblings.',
          defaultValue: { name: 'DENİZ YILMAZ', role: 'Senior Correspondent' },
          properties: [
            {
              key: 'name',
              fieldType: 'text',
              required: true,
              defaultValue: 'DENİZ YILMAZ',
              constraints: { maxLength: 32 },
            },
            {
              key: 'role',
              fieldType: 'text',
              required: true,
              defaultValue: 'Senior Correspondent',
              constraints: { maxLength: 48 },
            },
          ],
        },
      ],
    },
    {
      name: 'Native elements',
      operations: [
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'surface',
          transform: { x: 96, y: 820, width: 1050, height: 156 },
          element: { fill: '#f3f0e8' },
        },
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'edge',
          transform: { x: 96, y: 820, width: 10, height: 156 },
          element: { fill: '#d62839' },
        },
        text('headline', 'DENİZ YILMAZ', 138, 845, 750, 58, 48),
        text('role', 'Senior Correspondent', 140, 911, 740, 32, 26),
        {
          type: 'set_layer_bindings',
          layerName: 'headline',
          bindings: [{ fieldKey: 'identity', sourcePath: ['name'], targetProperty: 'content' }],
        },
        {
          type: 'set_layer_bindings',
          layerName: 'role',
          bindings: [{ fieldKey: 'identity', sourcePath: ['role'], targetProperty: 'content' }],
        },
        {
          type: 'bind_design_token',
          layerName: 'surface',
          tokenKey: 'surface',
          targetProperty: 'fill',
        },
        {
          type: 'bind_design_token',
          layerName: 'edge',
          tokenKey: 'signal',
          targetProperty: 'fill',
        },
        ...['headline', 'role'].map((layerName) => ({
          type: 'bind_design_token',
          layerName,
          tokenKey: 'ink',
          targetProperty: 'color',
        })),
      ],
    },
    {
      name: 'Grouping clipping and animation',
      operations: [
        {
          type: 'group_layers',
          layerIds: ['$layer:surface', '$layer:edge', '$layer:headline', '$layer:role'],
        },
        {
          type: 'create_timeline_group',
          name: 'Example lower third',
          layerIds: ['$layer:surface', '$layer:edge', '$layer:headline', '$layer:role'],
        },
        { type: 'set_layer_layout', layerName: 'surface', clipChildren: true },
        ...['headline', 'role'].map((layerName) => ({
          type: 'set_layer_layout',
          layerName,
          parentId: '$layer:surface',
        })),
        track('surface', 'width', [
          key(0, 1),
          key(4, 1),
          key(18, 1050, 'cubic-out'),
          key(36, 1050),
          key(46, 1, 'cubic-in'),
        ]),
        ...['surface', 'edge', 'headline', 'role'].map((layerName) =>
          track(
            layerName,
            'opacity',
            [
              key(0, 0),
              key(layerName === 'headline' ? 24 : layerName === 'role' ? 28 : 8, 1, 'cubic-out'),
              key(28, 1),
              key(46, 0, 'cubic-in'),
            ].filter((x, i, all) => all.findIndex((y) => y.frame === x.frame) === i),
          ),
        ),
        {
          type: 'set_layer_semantics',
          layerName: 'headline',
          patch: { role: 'headline', tags: ['example', 'primary'] },
        },
      ],
    },
  ],
  dataCases: [
    {
      name: 'Turkish Unicode',
      payload: { identity: { name: 'ÇAĞRI ŞİMŞEK', role: 'İstanbul — Canlı' } },
      expectedSchema: 'valid',
      bindings: [{ layer: 'headline', property: 'content', expected: 'ÇAĞRI ŞİMŞEK' }],
    },
    {
      name: 'Reject overlong name',
      payload: { identity: { name: 'N'.repeat(33), role: 'Reporter' } },
      expectedSchema: 'invalid',
    },
  ],
  checks: [
    check('panel-left-fixed', 'surface', 'x', 96, [0, 4, 8, 18, 28, 36, 46]),
    check('hold-right', 'surface', 'right', 1146),
    check('hold-width', 'surface', 'width', 1050),
    check('headline-inset', 'headline', 'x', { layer: 'surface', metric: 'x', offset: 42 }),
    check('headline-font', 'headline', 'element.fontSize', 48),
    check('headline-onair', 'headline', 'opacity', 1),
    check('end-hidden', 'headline', 'opacity', 0, [46]),
    check('collapsed-mask', 'surface', 'width', 1, [0, 46]),
  ],
};
const multi = structuredClone(base);
multi.brief.name = 'Contract example — two steps and a local loop';
multi.lifecycle = {
  steps: ['Compact', 'Expanded'],
  transitions: [
    { durationFrames: 28, easing: 'cubic-out' },
    { durationFrames: 20, easing: 'cubic-out' },
    { durationFrames: 18, easing: 'cubic-in' },
  ],
};
multi.batches = [
  {
    name: 'Counter',
    operations: [
      {
        type: 'add_data_field',
        key: 'score',
        fieldType: 'integer',
        required: true,
        defaultValue: 0,
        constraints: { minimum: 0, maximum: 999 },
      },
      text('score', '0', 96, 100, 160, 90, 64),
      {
        type: 'set_layer_bindings',
        layerName: 'score',
        bindings: [{ fieldKey: 'score', targetProperty: 'content' }],
      },
      track('score', 'opacity', [key(0, 0), key(28, 1), key(48, 1), key(66, 0)]),
      track('score', 'width', [key(0, 160), key(28, 160), key(48, 320), key(66, 320)]),
      {
        type: 'set_layer_loop',
        layerName: 'score',
        name: 'Subtle drift',
        activation: { type: 'step', stepKeyframeId: '$step:1' },
        durationFrames: 60,
        repeatCount: null,
      },
      {
        type: 'set_loop_property_track',
        layerName: 'score',
        property: 'y',
        keys: [key(0, 100), key(30, 106, 'sine-in-out'), key(60, 100, 'sine-in-out')],
      },
    ],
  },
];
multi.dataCases = [
  {
    name: 'Zero preserved',
    payload: { score: 0 },
    expectedSchema: 'valid',
    bindings: [{ layer: 'score', property: 'content', expected: '0' }],
  },
  {
    name: 'Three digits',
    payload: { score: 999 },
    expectedSchema: 'valid',
    bindings: [{ layer: 'score', property: 'content', expected: '999' }],
  },
  { name: 'Out of range', payload: { score: 1000 }, expectedSchema: 'invalid' },
];
multi.checks = [
  check('compact-width', 'score', 'width', 160),
  check('expanded-width', 'score', 'width', 320, [48]),
  check('out-hidden', 'score', 'opacity', 0, [66]),
  ...[0, 30, 60].map((elapsed) => ({
    ...check(`loop-${elapsed}`, 'score', 'y', elapsed === 30 ? 106 : 100, [48]),
    loopElapsedFrame: elapsed,
  })),
];
const collection = structuredClone(base);
collection.brief.name = 'Contract example — bounded object-array collection';
collection.brief.limitations.push(
  'Metrics below measure the authored prototype; runtime-expanded instances and active-item counts need playback checks.',
);
collection.batches = [
  {
    name: 'Prototype',
    operations: [
      {
        type: 'add_data_field',
        fieldType: 'array',
        key: 'rows',
        required: true,
        defaultValue: [
          { label: 'HOME', value: 0 },
          { label: 'AWAY', value: 12 },
        ],
        constraints: { maxItems: 3 },
        items: {
          key: 'row',
          fieldType: 'object',
          defaultValue: { label: 'TEAM', value: 0 },
          properties: [
            {
              key: 'label',
              fieldType: 'text',
              required: true,
              defaultValue: 'TEAM',
              constraints: { maxLength: 20 },
            },
            { key: 'value', fieldType: 'integer', required: true, defaultValue: 0 },
          ],
        },
      },
      text('row-label', 'TEAM', 96, 120, 320, 50, 32),
      text('row-value', '0', 430, 120, 100, 50, 40),
      {
        type: 'set_layer_bindings',
        layerName: 'row-label',
        bindings: [{ fieldKey: 'rows', sourcePath: ['label'], targetProperty: 'content' }],
      },
      {
        type: 'set_layer_bindings',
        layerName: 'row-value',
        bindings: [{ fieldKey: 'rows', sourcePath: ['value'], targetProperty: 'content' }],
      },
      // Collection and prototype bindings must be applied atomically for semantic validation.
      {
        type: 'create_runtime_collection',
        name: 'Score rows',
        fieldKey: 'rows',
        layerNames: ['row-label', 'row-value'],
        capacity: 3,
        offsetPerItem: { x: 0, y: 64 },
        overflow: 'truncate',
      },
      ...['row-label', 'row-value'].map((layerName) =>
        track(layerName, 'opacity', [key(0, 0), key(28, 1), key(46, 0)]),
      ),
    ],
  },
];
collection.dataCases = [
  {
    name: 'Two rows',
    payload: {
      rows: [
        { label: 'HOME', value: 0 },
        { label: 'AWAY', value: 999 },
      ],
    },
    expectedSchema: 'valid',
  },
  { name: 'Empty collection', payload: { rows: [] }, expectedSchema: 'valid' },
  {
    name: 'Over capacity',
    payload: { rows: Array.from({ length: 4 }, () => ({ label: 'TEAM', value: 0 })) },
    expectedSchema: 'invalid',
  },
];
collection.checks = [
  check('row-baseline-alignment', 'row-label', 'y', { layer: 'row-value', metric: 'y', offset: 0 }),
  check('column-gap', 'row-value', 'x', { layer: 'row-label', metric: 'right', offset: 14 }),
  check('row-out', 'row-label', 'opacity', 0, [46]),
];
collection.dataCases[0].bindings = [
  { layer: 'row-value', itemIndex: 0, property: 'content', expected: '0' },
  { layer: 'row-value', itemIndex: 1, property: 'content', expected: '999' },
];
collection.dataCases.forEach((test: any, i: number) => {
  test.collections = [{ name: 'Score rows', activeItems: [2, 0, 3][i] }];
});
const prototypeOperations = collection.batches[0].operations;
collection.batches = [
  { name: 'Prototype', operations: prototypeOperations.slice(0, 3) },
  {
    name: 'Bind grouped collection',
    operations: [
      { type: 'group_layers', layerIds: ['$layer:row-label', '$layer:row-value'] },
      ...prototypeOperations.slice(3),
    ],
  },
];

const development = structuredClone(base);
development.brief = {
  name: 'Contract example — 0.22 motion and visual rules',
  intent:
    'Exercise native motion presets, path progress, cross-layer data rules and effect binding without external assets.',
  hierarchy: ['Alert label', 'Path marker'],
  references: [],
  visualReview: [
    'Inspect real path placement and label readability.',
    'Check fade rhythm and shadow against a moving video bed.',
  ],
  limitations: [
    'Offline checks do not execute event rules, custom actions, media or browser rendering.',
  ],
};
development.batches = [
  {
    name: 'Fields and geometry',
    operations: [
      {
        type: 'add_data_field',
        key: 'alert',
        fieldType: 'boolean',
        required: true,
        defaultValue: false,
      },
      {
        type: 'add_data_field',
        key: 'shadow',
        fieldType: 'color',
        required: true,
        defaultValue: '#000000',
      },
      {
        ...text('status', 'LIVE', 96, 96, 300, 60, 40),
        element: { ...text('', '', 0, 0, 1, 1, 40).element, content: 'LIVE', color: '#111111' },
      },
      {
        type: 'add_layer',
        name: 'route',
        kind: 'path',
        transform: { x: 96, y: 220, width: 400, height: 100 },
        element: { d: 'M 0 50 L 100 50', viewBoxWidth: 100, viewBoxHeight: 100, fill: '#ffffff' },
      },
      {
        type: 'add_layer',
        name: 'marker',
        kind: 'rectangle',
        transform: { x: 96, y: 220, width: 20, height: 20 },
        element: { fill: '#2266ff' },
      },
    ],
  },
  {
    name: 'Motion and bindings',
    operations: [
      {
        type: 'set_layer_motion',
        layerName: 'status',
        side: 'in',
        spec: { style: 'fade', durationFrames: 28, easing: 'linear' },
      },
      {
        type: 'set_layer_motion',
        layerName: 'status',
        side: 'out',
        spec: { style: 'fade', durationFrames: 18, easing: 'linear' },
      },
      {
        type: 'set_layer_layout',
        layerName: 'marker',
        motionPath: {
          sourceLayerId: '$layer:route',
          progress: 0,
          orientToPath: false,
          offsetX: 0,
          offsetY: 0,
        },
      },
      track('marker', 'motionPathProgress', [key(0, 0), key(28, 1), key(46, 1)]),
      {
        type: 'set_layer_bindings',
        layerName: 'marker',
        bindings: [{ fieldKey: 'shadow', targetProperty: 'dropShadowColor' }],
      },
      {
        type: 'set_layer_visual_rules',
        layerName: 'marker',
        rules: [
          {
            id: 'alert-status',
            name: 'Alert changes label',
            enabled: true,
            trigger: 'data',
            fieldId: '$field:alert',
            operator: 'equals',
            value: true,
            actions: [
              {
                type: 'property',
                targetLayerId: '$layer:status',
                targetProperty: 'color',
                value: '#ff0000',
              },
            ],
          },
        ],
      },
    ],
  },
];
development.dataCases = [
  {
    name: 'Alert on',
    payload: { alert: true, shadow: '#225588' },
    expectedSchema: 'valid',
    bindings: [
      { layer: 'status', property: 'color', expected: '#ff0000' },
      { layer: 'marker', domain: 'effects', property: 'dropShadowColor', expected: '#225588' },
    ],
  },
  {
    name: 'Alert off reverts state',
    payload: { alert: false, shadow: '#000000' },
    expectedSchema: 'valid',
    bindings: [{ layer: 'status', property: 'color', expected: '#111111' }],
  },
  {
    name: 'Invalid boolean',
    payload: { alert: 'yes', shadow: '#000000' },
    expectedSchema: 'invalid',
  },
];
development.checks = [
  check('preset-in', 'status', 'opacity', 0, [0]),
  check('preset-hold', 'status', 'opacity', 1, [28]),
  check('preset-out', 'status', 'opacity', 0, [46]),
  check('path-start', 'marker', 'motionPathProgress', 0, [0]),
  check('path-middle', 'marker', 'motionPathProgress', 0.5, [14]),
  check('path-end', 'marker', 'motionPathProgress', 1, [28]),
];

const upstreamEffects = structuredClone(base);
upstreamEffects.brief = {
  name: 'Upstream effects — glass and shader overlays',
  intent:
    'Compare composition backdrop blur, transparent generative overlays and input-reading shader passes using native editable layers.',
  hierarchy: ['Glass panel', 'Overlay comparison', 'Input-reading comparison'],
  references: [],
  visualReview: [
    'Inspect the actual browser viewport: only earlier composition artwork behind the Glass panel should blur.',
    'Verify sharp panel geometry and transparent output outside authored objects.',
    'At Normal/100%, verify Generative overlay preserves the original blue artwork where shader alpha is zero.',
    'Verify Input-reading pass intentionally controls complete output alpha, unlike a generative overlay.',
    'Compare Studio and exported runtime at multiple times and backward seeks; serialized SVG capture cannot approve backdrop fidelity.',
  ],
  limitations: [
    'This source example is not visually approved or runtime certified.',
    'Backdrop blur excludes external video/checkerboard and cannot share an active shader effect on the same layer.',
    'Shader-effect pragma controls are static; they are not effect-track or runtime-binding targets.',
  ],
};
upstreamEffects.delivery.operatorNotes = [
  'stripeColor changes the first backdrop stripe; test real updates and compare effect behavior in a real viewport before delivery.',
];
delete upstreamEffects.fieldIntents;
upstreamEffects.batches = [
  {
    name: 'Independent effect surfaces',
    operations: [
      {
        type: 'add_layer',
        kind: 'rectangle',
        name: 'Backdrop artwork',
        transform: { x: 80, y: 80, width: 720, height: 420 },
        element: {
          fill: {
            type: 'linear',
            angle: 90,
            stops: [
              { offset: 0, color: '#0868B4', opacity: 1 },
              { offset: 0.5, color: '#F4D35E', opacity: 1 },
              { offset: 1, color: '#D62839', opacity: 1 },
            ],
          },
        },
      },
      ...Array.from({ length: 8 }, (_, index) => ({
        type: 'add_layer',
        kind: 'rectangle',
        name: `Backdrop stripe ${index + 1}`,
        transform: { x: 100 + index * 80, y: 100, width: 20, height: 380 },
        element: { fill: index % 2 ? '#FFFFFF' : '#14243A' },
      })),
      {
        type: 'add_layer',
        kind: 'rectangle',
        name: 'Glass panel',
        transform: { x: 180, y: 160, width: 480, height: 240 },
        element: {
          fill: 'transparent',
          borderRadius: { topLeft: 24, topRight: 24, bottomRight: 24, bottomLeft: 24 },
        },
      },
      ...['Generative overlay', 'Input-reading pass'].map((name, index) => ({
        type: 'add_layer',
        kind: 'rectangle',
        name,
        transform: { x: 940, y: 100 + index * 280, width: 660, height: 220 },
        element: {
          fill: '#0868B4',
          borderRadius: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 },
        },
      })),
    ],
  },
  {
    name: 'Activate native effects',
    operations: [
      { type: 'add_data_field', fieldType: 'color', key: 'stripeColor', defaultValue: '#14243a' },
      {
        type: 'set_layer_bindings',
        layerName: 'Backdrop stripe 1',
        bindings: [{ fieldKey: 'stripeColor', targetProperty: 'fill' }],
      },
      {
        type: 'add_effect',
        layerName: 'Glass panel',
        effectType: 'backdrop-blur',
        patch: {
          name: 'Composition glass',
          blendMode: 'normal',
          blendOpacity: 1,
          params: { radius: 12 },
        },
      },
      {
        type: 'add_effect',
        layerName: 'Generative overlay',
        effectType: 'shader',
        patch: {
          name: 'Transparent light overlay',
          blendMode: 'normal',
          blendOpacity: 1,
          shader: {
            type: 'shader',
            speed: 1,
            resolutionScale: 1,
            parameters: {},
            fragmentSource:
              'void mainImage(out vec4 c, in vec2 p) { vec2 uv = p / iResolution.xy; float a = 0.25 * smoothstep(0.5, 0.9, uv.x + 0.1 * sin(iTime)); c = vec4(1.0, 0.8, 0.3, a); }',
          },
        },
      },
      {
        type: 'add_effect',
        layerName: 'Input-reading pass',
        effectType: 'shader',
        patch: {
          name: 'Intentional alpha cut',
          blendMode: 'normal',
          blendOpacity: 1,
          shader: {
            type: 'shader',
            speed: 1,
            resolutionScale: 1,
            parameters: {},
            fragmentSource:
              'void mainImage(out vec4 c, in vec2 p) { vec2 uv = p / iResolution.xy; vec4 s = texture(iChannel0, uv); float keep = step(0.5, uv.x); c = vec4(s.rgb, s.a * keep); }',
          },
        },
      },
    ],
  },
];
upstreamEffects.dataCases = [
  {
    name: 'Dark stripe',
    payload: { stripeColor: '#14243a' },
    expectedSchema: 'valid',
    bindings: [{ layer: 'Backdrop stripe 1', property: 'fill', expected: '#14243a' }],
  },
  {
    name: 'Red stripe update',
    payload: { stripeColor: '#d62839' },
    expectedSchema: 'valid',
    bindings: [{ layer: 'Backdrop stripe 1', property: 'fill', expected: '#d62839' }],
  },
];
upstreamEffects.checks = [
  check('glass-width', 'Glass panel', 'width', 480),
  check('glass-height', 'Glass panel', 'height', 240),
  check('overlay-opacity', 'Generative overlay', 'opacity', 1),
];

await fs.mkdir(path.join(kitDirectory, 'examples'), { recursive: true });
await fs.mkdir(path.join(kitDirectory, 'templates'), { recursive: true });
for (const [name, data] of [
  ['lower-third', base],
  ['multi-step-loop', multi],
  ['data-collection', collection],
  ['development-features', development],
  ['upstream-effects', upstreamEffects],
] as const) {
  const used = usedDomains(data);
  data.domains = Object.fromEntries(
    DOMAIN_KEYS.map((domain) => [
      domain,
      used.has(domain)
        ? {
            status: 'used',
            plan: `Demonstrate the native ${domain} operations in this bounded example.`,
            acceptance: [
              'Run the native numeric/data checks; retain browser/runtime/visual/certification gates as pending.',
            ],
          }
        : {
            status: 'not-needed',
            reason: `This bounded example does not exercise ${domain}; it is not a complete production design.`,
          },
    ]),
  );
  await fs.writeFile(
    path.join(kitDirectory, 'examples', `${name}.design.json`),
    JSON.stringify(data, null, 2) + '\n',
  );
}
const template = structuredClone(base);
template.stage = 'starter';
// Keep operator update-case placeholders in the canonical generator, not only its output.
template.runtimeCases = {
  version: 1,
  updates: [
    {
      name: 'REPLACE runtime case name',
      patches: [
        {
          REPLACE_DATA_ROOT: {
            REPLACE_LEAF: 'REPLACE value',
          },
        },
      ],
      affectedLayers: ['REPLACE layer name'],
      expect: [
        {
          layer: 'REPLACE layer name',
          text: 'REPLACE expected text',
        },
      ],
    },
  ],
};
template.domains = Object.fromEntries(
  DOMAIN_KEYS.map((domain) => [
    domain,
    { status: 'blocked', gap: `REPLACE — decide ${domain}, its fields and acceptance checks` },
  ]),
);
template.delivery.renderer = 'REPLACE — intended renderer and version';
template.delivery.operatorNotes = ['REPLACE — operator controls and safe defaults'];
template.brief.name = 'REPLACE — your graphic name';
template.brief.intent = 'REPLACE — audience, program, graphic purpose and art direction';
template.brief.limitations.push(
  'This is a starter example. Replace its geometry, typography, data, motion and numeric expectations deliberately.',
);
await fs.writeFile(
  path.join(kitDirectory, 'templates/graphic.template.json'),
  JSON.stringify(template, null, 2) + '\n',
);
console.log('Wrote five executable examples and the starter template.');
