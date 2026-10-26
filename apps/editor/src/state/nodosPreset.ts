import {
  compositionWithShaderParameterFields,
  getCompositionOutputRect,
  type Composition,
  type FieldDefinition,
  type FieldValue,
} from '@ograf-editor/scene-model';
import { fieldExposedToOgraf, publicDataForExport } from '@ograf-editor/codegen';
import { resolvePreviewDataRecord } from './previewData';

/** The page in a preset's files that plays the graphic. The preset's URL names it relative to the files. */
export const NODOS_RENDERER_PAGE = 'nodos.html';

/** The Nodos node class that renders a web page as a texture. */
export const NODOS_ELECTRONODE_CLASS = 'nos.app.electronode.ElectroNode';

/** Pins every ElectroNode has; a data field cannot take their names. */
export const NODOS_ELECTRONODE_PINS = [
  'URL',
  'Width',
  'Height',
  'FrameRate',
  'ShowPreview',
  'Output',
];

/** A file the preset's page needs, as Studio's server serves it to Nodos. */
export type NodosPackageFile = { path: string; base64: string };

export type NodosPresetOptions = {
  /** The name in the Nodos node menu. */
  displayName: string;
  /** The Nodos node menu category; `|` separates sub-categories. */
  category: string;
};

/**
 * The Nodos type of a field's pin: the Nodos type the field took its structure from, or else scalars and strings as they
 * are, an object or a gradient as a nos.Dict, and an array as [T] of its items' type. Nodos has no arrays of arrays, so
 * an array of arrays holds a Dict per inner array.
 */
function nodosTypeName(field: FieldDefinition): string {
  if (field.nodosType) return field.nodosType;
  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'color':
    case 'image-url':
    case 'file-path':
    case 'select':
      return 'string';
    case 'number':
    case 'percentage':
      return 'double';
    case 'integer':
    case 'duration-ms':
      return 'int';
    case 'boolean':
      return 'bool';
    case 'object':
    case 'gradient':
      return 'nos.Dict';
    case 'select-multiple':
      return '[string]';
    case 'array': {
      const items = field.items ? nodosTypeName(field.items) : 'string';
      return items.startsWith('[') ? '[nos.Dict]' : `[${items}]`;
    }
  }
}

/** The key an inner array takes in the Dict that holds it in place of an array of arrays. */
const INNER_ARRAY_KEY = 'items';

/** A field's value as its pin holds it: each array inside an array becomes a Dict with the array as its `items`. */
function nodosValue(field: FieldDefinition | null, value: FieldValue): FieldValue {
  if (!field || value === null) return value;
  if (field.type === 'array' && Array.isArray(value)) {
    const wrap = field.items?.type === 'array';
    return value.map((item) => {
      const inner = nodosValue(field.items, item);
      return wrap ? { [INNER_ARRAY_KEY]: inner } : inner;
    });
  }
  if (field.type === 'object' && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        nodosValue(
          field.properties.find((property) => property.key === key) ?? null,
          item as FieldValue,
        ),
      ]),
    );
  }
  return value;
}

/** Where a field's value holds wrapped inner arrays, for the page to unwrap them; null where it holds none. */
type WrappedArrays =
  { items: WrappedArrays | null; wrapped: boolean } | { properties: Record<string, WrappedArrays> };
function wrappedArrays(field: FieldDefinition | null): WrappedArrays | null {
  if (field?.type === 'array') {
    const items = wrappedArrays(field.items);
    const wrapped = field.items?.type === 'array';
    return items || wrapped ? { items, wrapped } : null;
  }
  if (field?.type === 'object') {
    const properties = Object.fromEntries(
      field.properties.flatMap((property) => {
        const inner = wrappedArrays(property);
        return inner ? [[property.key, inner]] : [];
      }),
    );
    return Object.keys(properties).length ? { properties } : null;
  }
  return null;
}

/** The preset's name in Nodos: its key in the node menu, unique among presets and classes. */
export function nodosPresetName(displayName: string): string {
  const slug = displayName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `ograf.${slug || 'graphic'}`;
}

/** Use the same generated fields and exposure choices as the certified OGraf schema. */
function publicNodosComposition(composition: Composition): Composition {
  const normalized = compositionWithShaderParameterFields(composition);
  return {
    ...normalized,
    dataFields: normalized.dataFields.filter(fieldExposedToOgraf),
  };
}

/** Pins must omit internal descendants as well as internal top-level fields. */
function publicNodosDefaults(composition: Composition): Record<string, FieldValue> {
  return publicDataForExport(composition, resolvePreviewDataRecord(composition, {})) as Record<
    string,
    FieldValue
  >;
}

/** Throws when an exposed field takes the name of a pin every ElectroNode has. */
function checkFieldKeys(composition: Composition): void {
  const taken = composition.dataFields.filter((field) =>
    NODOS_ELECTRONODE_PINS.includes(field.key),
  );
  if (taken.length)
    throw new Error(
      `Rename the data field${taken.length > 1 ? 's' : ''} ${taken.map((field) => `"${field.key}"`).join(', ')}: ` +
        `Nodos ElectroNodes already have pins named ${NODOS_ELECTRONODE_PINS.join(', ')}.`,
    );
}

function fieldPin(field: FieldDefinition, value: FieldValue) {
  return {
    name: field.key,
    display_name: field.label,
    ...(field.description.trim() ? { description: field.description.trim() } : {}),
    type_name: nodosTypeName(field),
    show_as: 'PROPERTY',
    can_show_as: 'INPUT_PIN_OR_PROPERTY',
    ...(value === null ? {} : { data: nodosValue(field, value) }),
  };
}

/**
 * A Nodos preset definition, as Nodos takes it in a SetNodePresetsRequest: an ElectroNode that loads the renderer page
 * at the composition's output size and frame rate, with one pin per exposed field holding its public default. URL is
 * relative to the preset's files; Studio's server, which serves them, makes it absolute before sending the preset,
 * since ElectroNode only loads absolute HTTP, HTTPS and file URLs.
 */
export function buildNodosPresetDefinition(composition: Composition, options: NodosPresetOptions) {
  composition = publicNodosComposition(composition);
  checkFieldKeys(composition);
  const defaults = publicNodosDefaults(composition);
  const output = getCompositionOutputRect(composition);
  const pin = (name: string, typeName: string, data: string | number) => ({
    name,
    type_name: typeName,
    data,
  });
  return {
    name: nodosPresetName(options.displayName),
    menu_info: { display_name: options.displayName, category: options.category },
    node: {
      class_name: NODOS_ELECTRONODE_CLASS,
      display_name: options.displayName,
      pins: [
        pin('URL', 'string', NODOS_RENDERER_PAGE),
        pin('Width', 'uint', Math.round(output.width)),
        pin('Height', 'uint', Math.round(output.height)),
        pin('FrameRate', 'uint', Math.round(composition.frameRate)),
        ...composition.dataFields.map((field) => fieldPin(field, defaults[field.key] ?? null)),
      ],
    },
  };
}

/** Serializes a value into an inline script without letting its text close the script element. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * A page that plays the package's graphic on a transparent background, the way a playout server would: it loads the
 * graphic with its public fields' default data in real time, then plays its first step. In an ElectroNode, the node's data
 * pins arrive through `window.nodos.onData`, and each change reaches the graphic through `updateAction`.
 */
export function buildNodosRendererPage(title: string, composition: Composition): string {
  composition = publicNodosComposition(composition);
  checkFieldKeys(composition);
  const output = getCompositionOutputRect(composition);
  const loadParams = {
    data: publicNodosDefaults(composition),
    renderType: 'realtime',
    renderCharacteristics: {
      resolution: { width: output.width, height: output.height },
      frameRate: composition.frameRate,
      accessToPublicInternet: false,
    },
  };
  const wrapped = Object.fromEntries(
    composition.dataFields.flatMap((field) => {
      const inner = wrappedArrays(field);
      return inner ? [[field.key, inner]] : [];
    }),
  );
  const pageTitle = title.replace(/[<&]/g, '');
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${pageTitle}</title>
    <style>
      html,
      body {
        margin: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: transparent;
      }
    </style>
  </head>
  <body>
    <script type="module">
      import Graphic from './main.js';
      const loadParams = ${scriptJson(loadParams)};
      const wrapped = ${scriptJson(wrapped)};
      const applied = structuredClone(loadParams.data);
      // Nodos has no arrays of arrays, so the pins hold each inner array in a Dict's ${INNER_ARRAY_KEY}.
      function unwrap(shape, value) {
        if (!shape || value === null || typeof value !== 'object') return value;
        if (Array.isArray(value))
          return value.map((item) => unwrap(shape.items, shape.wrapped ? item?.${INNER_ARRAY_KEY} : item));
        if (!shape.properties) return value;
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unwrap(shape.properties[key], item)]));
      }
      // The fields whose pin values differ from what the graphic shows.
      function changedData(values) {
        const data = {};
        for (const [key, pinValue] of Object.entries(values)) {
          if (!(key in applied)) continue;
          const value = unwrap(wrapped[key], pinValue);
          if (JSON.stringify(value) === JSON.stringify(applied[key])) continue;
          data[key] = value;
          applied[key] = value;
        }
        return data;
      }
      customElements.define('ograf-nodos-graphic', Graphic);
      const graphic = document.createElement('ograf-nodos-graphic');
      document.body.appendChild(graphic);
      let loaded = false;
      let pending = {};
      window.nodos?.onData((values) => {
        const data = changedData(values);
        if (!Object.keys(data).length) return;
        if (loaded) void graphic.updateAction({ data });
        else Object.assign(pending, data);
      });
      await graphic.load(loadParams);
      loaded = true;
      if (Object.keys(pending).length) await graphic.updateAction({ data: pending });
      await graphic.playAction({ delta: 1 });
    </script>
  </body>
</html>
`;
}
