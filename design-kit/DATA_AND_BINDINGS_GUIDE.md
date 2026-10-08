# Feature-family contract

## data

## Evidence boundary and source of truth

This handoff is for the current `ograf-studio-dev` source reviewed on 2026-10-01. Native declarations and in-memory MCP tests establish authoring/model/compiler/runtime-helper behavior only. They do not prove operator UI behavior, live browser update timing, certified exports, or downstream playout compatibility.

**Cards collect human intent; native MCP operations remain the only scene definition.** Do not invent a parallel field schema or binding DSL. Use `data-fields.template.json` to decide what operators need, then translate those choices into the documented `add_data_field`, `update_data_field`, `remove_data_field`, `set_layer_binding(s)`, and (where appropriate) runtime collection operations. `data-scenario.template.json` is a worked native operation and payload example; substitute real scene IDs/selectors and revise it for the actual composition.

Canonical sources in the reviewed dev checkout:

- Native types and field contract: `packages/scene-model/src/types.ts` (`FieldType`, `FieldDefinition`, `FieldSchemaInput`, `LayerBinding`).
- Defaults and recursive field creation: `packages/scene-model/src/factory.ts` (`defaultOptionsForFieldType`, `defaultConstraintsForFieldType`, `defaultValueForFieldType`, `createFieldDefinitionFromInput`).
- MCP operation input: `packages/agent-tools/src/schemas.ts` (`fieldTypeSchema`, `fieldValueSchema`, `fieldSchemaInputSchema`, `fieldConstraintsSchema`, `layerBindingSchema`, and the four field/binding operation variants around lines 1272–1324).
- Mutation and reference cleanup: `packages/authoring-core/src/operations.ts` (`add_data_field`, `update_data_field`, `remove_data_field`, `set_layer_binding(s)`, around lines 2303–2537).
- Nested source lookup: `packages/scene-model/src/fieldSchema.ts` (`valueAtSourcePath`, `fieldDefinitionAtPath`, `listFieldLeafPaths`).
- Compiled operator schema: `packages/codegen/src/compileDataSchema.ts` (`propertyFor`, `compileDataSchema`).
- Compiled binding conversion: `packages/codegen/src/compileDescriptor.ts` (maps field IDs to payload keys and carries `sourcePath`/`valueMap`).
- Render-time binding: `packages/ograf-runtime/src/runtimeBindings.ts`; element value application: `packages/scene-model/src/boundPaint.ts`.
- Editor preview semantics: `apps/editor/src/state/dataBinding.ts`.

Use `ograf_get_capabilities` (`sections: ["bindings"]`) and the matching generated contracts in the same source checkout before authoring. If live capabilities, generated field guide, and source disagree, stop and reconcile the version first.

## Native field types, schema, and defaults

`FieldDefinition` is recursive: every node has an ID/key/label/description/type/default/required/options/constraints/extensions/properties/items. MCP inputs are ID-optional; native creation supplies IDs for the root and nested children. Key uniqueness is native at the top level and among sibling object properties. Keep keys stable after bindings are authored; payloads use field **keys**, while native bindings store field **IDs**.

When omitted, source defaults are: text/textarea/image-url/file-path `""`; number/integer/duration-ms/percentage `0`; boolean `false`; color `#ffffff`; gradient a native default gradient; select/select-multiple have one `option` choice and default to its value/empty selection; object `{}`; array `[]` with an object item schema. Defaults are schema annotations and editor test defaults. `GraphicElement.load` does not fill missing payload data from JSON Schema `default`.

| Type              | Compiled payload shape                                   | Native default constraints / decisions                                                                                                           |
| ----------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `text`            | string; optional `minLength`, `maxLength`, `pattern`     | Single-line operator text. Set explicit lengths/pattern when required.                                                                           |
| `textarea`        | string; same string constraints                          | Multi-line input; the schema itself does not prove renderer fit.                                                                                 |
| `number`          | number                                                   | No implicit bounds. Set `minimum`, `maximum`, and positive finite `step` when meaningful.                                                        |
| `integer`         | integer                                                  | Defaults to `step: 1`; set explicit range.                                                                                                       |
| `duration-ms`     | integer, GDD type `duration-ms`                          | Defaults to `step: 1`; units are milliseconds, not frames.                                                                                       |
| `percentage`      | number, GDD type `percentage`                            | Defaults to 0..100 with step 1; if custom constraints are passed, specify the intended range explicitly.                                         |
| `boolean`         | boolean                                                  | Preserve `false` distinctly from missing.                                                                                                        |
| `color`           | lowercase `#rrggbb` string                               | Compiled schema enforces six lower-case hex digits. Do not promise alpha unless a generated shader parameter declares vec4.                      |
| `gradient`        | object `{type, angle, stops[]}`                          | Native compiled shape requires type linear/radial/conic, numeric angle, >=2 stops; each stop has offset 0..1, color string, opacity 0..1.        |
| `image-url`       | string, GDD type `file-path/image-path`                  | `fileExtensions` are emitted as GDD metadata; the JSON Schema currently does not validate URL syntax or extension.                               |
| `file-path`       | string, GDD type `file-path`                             | Same distinction: extension allowlist is metadata, not compiled path validation.                                                                 |
| `select`          | string enum of `options[].value`                         | Each option is `{value,label}`. Supply a default from the declared values.                                                                       |
| `select-multiple` | array of strings, each enum constrained                  | `minItems`/`maxItems` can constrain selection count. Supply only declared values in defaults and payloads.                                       |
| `object`          | object with recursive `properties` and nested `required` | Every child is another native FieldSchemaInput. Complete object replacement is safest for updates.                                               |
| `array`           | array with recursive `items` when present                | Default constraints `minItems:0,maxItems:12`; native maxItems input limit is 100. Array schema support does not imply array-index binding paths. |

Every field may be optional or required. At root, `required:true` adds the key to the compiled schema's required list; nested property required flags do likewise inside that object. Type declarations are not nullable unions: `null` is allowed through the generic native input value schema, but compiled field schemas normally reject it by type. Null does not mean omission at runtime.

Constraints compile as follows: `minLength/maxLength` → string limits; `minimum/maximum` → numeric limits; `pattern` → regex; `step` → JSON Schema `multipleOf`; `minItems/maxItems` → array limits. These generic constraints are not all applicable to all field types. MCP validates constraint value shapes; use compile-and-AJV checks for the actual output. JSON Schema defaults do not automatically repair invalid defaults or payloads. Current compiler output does not generally set `additionalProperties:false`, so do not promise rejection of unknown object members unless a downstream validator adds that policy.

`options` carry enumerated choices and human labels for select controls. `fileExtensions` carry path-control hints. For both, compiled validation is exactly what `compileDataSchema` emits; metadata presence alone is not enforcement. Test defaults and representative payloads against that compiled schema.

## Add, update, remove, and reference cleanup

- `add_data_field`: provide `fieldType` and unique `key`; optional `label`, `description`, `defaultValue`, `required`, `options`, `constraints`, `fileExtensions`, recursive `properties`/`items`. Omitted values are filled by `createFieldDefinition`. Record the actual returned field ID; never invent IDs.
- `update_data_field`: the public MCP selector normalizer resolves exactly one `fieldId` or unique `fieldKey` to the native field ID; prefer the returned ID for stable edits. Patch supplied properties only. Changing `fieldType` resets unspecified type-specific options/constraints/extensions/default/nested definitions to the new type defaults. Changing `key` preserves the field ID, and bindings continue to follow that ID while compiled payload key changes. Changing a default or type detaches a `defaultTokenId` unless an explicit token link is supplied. If a field drives a runtime collection, it must remain an object-item array and its maxItems/capacity remain coupled.
- `remove_data_field`: select the actual ID. Without `force:true`, removal is rejected while a layer binding, visual-rule reference, or runtime collection consumes the field. With force, those references are cleared atomically; inspect operation summary and resulting composition for `clearedBindings` and removed collection references. Shader-generated fields are removed through their source declaration, not this operation.
- `set_layer_binding(s)`: use exactly one `fieldId` or `fieldKey` in each binding and exactly one layer selector (`layerId` or `layerName`). A binding contains `targetProperty`, optional `sourcePath` (nonempty string segments), and optional `valueMap`. `set_layer_binding` replaces one binding or clears it with `binding:null`; `set_layer_bindings` replaces the complete binding list. Duplicate target properties on one layer are rejected. A missing field reference is rejected.

Operation names and fields come from the running MCP schema, but existence checks are not a substitute for checking target compatibility. The Editor derives choices per element (for example text content/color; shape/path/pattern fill; image URL; shader controls and effect parameters where available). The renderer applies values through native element-property logic. Read capabilities and inspect the actual target, especially for gradient/shader/media paints and effect targets. Do not bind unsupported frame/transform/media internals by guessing a target string.

## Binding source paths, array boundaries, and value maps

`sourcePath` is a string array of object property keys, not a dotted string and not an array-index language. For `{person:{name:"Ada"}}`, a field rooted at `person` uses `sourcePath:["name"]`; an empty path reads the root field value. Traversal stops when a segment is absent, an intermediate value is null/non-object, or an array is encountered. `fieldDefinitionAtPath` validates only object properties. `listFieldLeafPaths` deliberately does not walk array item schemas as binding paths.

For runtime collections, each object item is selected by the collection machinery first, then a layer binding's source path resolves inside that selected object. The array's schema can recursively describe objects/arrays, but ordinary bindings do not gain arbitrary `rows[0].label` traversal. Array items need a native runtime collection for repeated visual instances; a scalar or nested array is not automatically rendered as rows. Editor preview's array convenience reads the first item; that is not a promise of ordinary runtime array binding. See the repetition/layout contract for capacity, sorting, paging, and collection ownership.

`valueMap` is a map from `String(sourceValue)` to a replacement string/number/boolean/gradient. It is useful for categorical enum values, including booleans (`false` → key `"false"`) and numbers (`0` → key `"0"`). Runtime uses nullish fallback, so mapped `false`, `0`, and `""` remain valid replacements. Avoid object/array source values as map keys; their string coercion is not a stable semantic mapping. Type-check mapped output against the binding target; the map schema itself is broad.

## Missing, null, empty, zero, and false

These states are distinct and should be represented by explicit cases:

- **Missing/undefined path:** runtime skips that binding, leaving the authored target value in place. It does not inject the field default. Use an explicit operator/controller preflight policy for required omissions.
- **Null:** a terminal null is a supplied value; ordinary element binding applies native conversion (for text content this becomes the string `"null"`). It is not the same as missing. The compiled schema rejects null for ordinary non-nullable field types, but generic runtime `load/update` does not universally AJV-validate the payload, so preflight must enforce that contract.
- **Empty string / empty array / empty object:** supplied values, not missing. A string binding can display empty text; arrays/objects may not be meaningful ordinary binding targets. Constraints can reject empty strings/selections where configured.
- **Zero:** valid numeric/integer/duration/percentage values when in range. Do not use truthiness to substitute defaults; zero is passed through and converted at the target.
- **False:** valid boolean; `valueMap` can deliberately map it to a visual label/value. Do not collapse false into missing.

`load` uses supplied data. `update` shallow-merges root payload keys. Sending `{person:{name:"Ada"}}` after a prior `{person:{name:"Ada",role:"Host"}}` replaces the whole `person` object and removes `role`; send the complete top-level object to preserve siblings. Binding animation/update selection is rooted in the data key, not an individual nested leaf, so two leaf bindings of the same root may animate together. Static native/runtime helper tests do not prove live visual timing, target isolation, or fades; keep that gate separate.

## Verification workflow and limits

1. Read current project composition, revision, field definitions, binding IDs and target layers.
2. Capture operator intent in the human card, including units, safe/default/missing policy, constraints, enumeration labels, and whether arrays need repeated rendering.
3. Translate to native MCP operations. Apply at current `expectedRevision`; inspect generated IDs and the complete resulting fields/bindings.
4. Compile `compileDataSchema(composition)` and validate representative payloads with the same JSON Schema semantics. Include boundary, missing, null, empty, zero, false and invalid cases as applicable. Test compiled bindings with `compileDescriptor` + `resolveBoundElement` and actual native values.
5. Exercise add/update/remove through MCP, including unknown selectors/references, duplicate targets, blocked removal, forced cleanup, and rename/type-change behavior.
6. Separately verify editor previews, runtime updates, actual render/fitting, artifact certification, and playout integration when those claims matter.

The accompanying regression suite is a source test over a fresh in-memory MCP host/session and the canonical compiler/runtime helpers. It does not write to a user's `editor` session or prove browser/playout behavior.

### Native identity during compilation

Compiled visual layers retain native IDs but omit authoring names/semantics. Build a name-to-ID map from the authored composition before sampling compiled bindings; collection instances identify their prototype by `collectionItem.prototypeLayerId` and their displayed position by `slot`. Do not query compiled layer names or confuse a slot with a source array index.

## Positive native defaults and type changes

Use extension names such as `png` or `svg`, without a leading dot, in `fileExtensions`; native project validation rejects `.png`. Recursive object defaults must contain their required child properties, including the object schema used for array items. Child-level defaults do not populate a missing required property in the object default. Text fixtures must specify a compatible `minFontSize` when lowering authored size below the native default. The MCP regression requires every positive batch to return `validation.valid:true`. It exercises field-key rename and array-to-object-to-text resets, stable scalar binding/ID after integer-to-text conversion, the new compiled payload schema, and full rollback when a collection field is changed away from object-item array data.

## Choose update domains before binding layers

Native UPDATE selection uses the supplied top-level keys. Supplying an unchanged key can animate its bound layers; a complete packet containing every root can therefore animate unchanged widgets. Nested source paths select values, not independent animation domains. Cross-layer rules can also add targets: inspect the canonical runtime rule dependencies when defining locality.

For a scorebug, separate independently changing scores from identity/game data:

```json
{
  "scoreHome": { "value": 68 },
  "scoreAway": { "value": 62 },
  "teams": {
    "home": { "code": "RIV", "name": "Riverton" },
    "away": { "code": "LAK", "name": "Lakeside" }
  },
  "game": { "period": "4TH", "clock": "6:32" }
}
```

This is an illustration of domain structure, not a substitute for the actual complete compiled GDD dataset (including required colors, logos, status, possession or theme). Bind the home score to native root field `scoreHome`, sourcePath `["value"]`; bind away score to `scoreAway`. Put team names/colors under `teams` and clock/period under `game`. Preserve declared numeric bounds and all representative/adversarial cases.

After a complete initial load, send only the complete changed root:

```json
{ "scoreHome": { "value": 69 } }
```

The runtime shallow-merges root values. Omitted roots survive; supplied object roots replace the entire previous object. Sending only `teams.home` inside `teams` loses omitted siblings. Do not duplicate scores inside the identity object or promise locality when sending every root. Root packets are not complete GDD initial payloads. Validate either the changed root against its canonical compiled property schema or the merged complete state against the canonical compiled GDD schema before calling a bare runtime API; native updateAction is not a general GDD validator.

Measure locality separately from data correctness and opacity-cascade agreement: unchanged layer text, color, opacity, transform and bounds should remain stable at the same composition position through UPDATE. Exercise home-only and away-only updates, zeros, maximum values, repeat/rapid updates and backward seek. Retain the raw packet as evidence; derive expected bound text from the merged state without changing the packet or selecting every merged key for animation.

## Solid-fill runtime update diagnostics

The certified native probe records computed background color/image on runtime content and checks bound rectangle/ellipse fills against the canonical binding resolver. The current measured scope is six-digit solid hex colors. Initial, updated and backward-repeat samples must match exactly; a color-only update does not need changed text to demonstrate its measured fill change. Changed binding targets outside text content and supported solid fills remain unverified and fail this diagnostic. Gradients, shaders, missing measurements and no-op payloads cannot establish a verified visual change. DOM paint assertions do not replace raster/reference review or certification. Historical probe reports retain their original results.
