# Feature-family data and bindings contract

This file states the data-field and layer-binding contract for the reviewed `ograf-studio-dev` source.

**Done when:** every required data field and binding exists natively, and its compiled-schema evidence is recorded.

## Step 1 — Evidence boundary and source of truth

- [ ] 1.1 State the evidence boundary.
      - This handoff covers the current `ograf-studio-dev` source reviewed on 2026-10-01.
      - Native declarations and in-memory MCP tests establish authoring, model, compiler and runtime-helper behavior only.
      - They do not prove operator UI behavior or live browser update timing.
      - They do not prove certified exports or downstream playout compatibility.
- [ ] 1.2 Keep the card and the native scene separate.
      - Cards collect human intent.
      - Native MCP operations remain the only scene definition.
      - Do not invent a parallel field schema or a binding DSL.
- [ ] 1.2b Read the required key list from the task contract.
      - This guide is task-independent: it does not name the keys.
      - The contract in `agent-task.md` names the exact keys this task requires.
      - Each required key must exist as a data field with a binding.
      - A renamed or "equivalent" key set does not satisfy the contract.
- [ ] 1.3 Translate the input card into native operations.
      - Use `data-fields.template.json` to decide what operators need.
      - Translate those choices into the documented native operations.
      - The operations are `add_data_field`, `update_data_field` and `remove_data_field`.
      - The operations also include `set_layer_binding(s)`.
      - Where appropriate, they include runtime collection operations.
      - `data-scenario.template.json` is a worked native operation and payload example.
      - Substitute real scene IDs and selectors, then revise it for the actual composition.
- [ ] 1.4 Read the canonical sources in the reviewed dev checkout.
      - `packages/scene-model/src/types.ts` defines the native types and field contract.
      - It defines `FieldType`, `FieldDefinition`, `FieldSchemaInput` and `LayerBinding`.
      - `packages/scene-model/src/factory.ts` defines the defaults and recursive field creation.
      - It defines `defaultOptionsForFieldType`, `defaultConstraintsForFieldType`, `defaultValueForFieldType` and `createFieldDefinitionFromInput`.
      - `packages/agent-tools/src/schemas.ts` defines the MCP operation input.
      - It defines `fieldTypeSchema`, `fieldValueSchema`, `fieldSchemaInputSchema`, `fieldConstraintsSchema` and `layerBindingSchema`.
      - It defines the four field and binding operation variants around lines 1272–1324.
      - `packages/authoring-core/src/operations.ts` defines mutation and reference cleanup.
      - It defines `add_data_field`, `update_data_field`, `remove_data_field` and `set_layer_binding(s)`.
      - Those operations sit around lines 2303–2537.
      - `packages/scene-model/src/fieldSchema.ts` defines the nested source lookup.
      - It defines `valueAtSourcePath`, `fieldDefinitionAtPath` and `listFieldLeafPaths`.
      - `packages/codegen/src/compileDataSchema.ts` defines the compiled operator schema.
      - It defines `propertyFor` and `compileDataSchema`.
      - `packages/codegen/src/compileDescriptor.ts` defines the compiled binding conversion.
      - It maps field IDs to payload keys and carries `sourcePath` and `valueMap`.
      - Render-time binding sits in `packages/ograf-runtime/src/runtimeBindings.ts`.
      - Element value application sits in `packages/scene-model/src/boundPaint.ts`.
      - Editor preview semantics sit in `apps/editor/src/state/dataBinding.ts`.
- [ ] 1.5 Reconcile the version before you author.
      - Use `ograf_get_capabilities` with `sections: ["bindings"]`.
      - Use the matching generated contracts in the same source checkout.
      - If live capabilities, the generated field guide and source disagree: stop.
      - Reconcile the version first.

## Step 2 — Native field types, schema and defaults

- [ ] 2.1 Know the recursive field definition.
      - `FieldDefinition` is recursive.
      - Every node has an ID, key, label, description, type, default, required, options, constraints, extensions, properties and items.
      - MCP inputs are ID-optional.
      - Native creation supplies IDs for the root and nested children.
      - Key uniqueness is native at the top level and among sibling object properties.
      - Keep keys stable after you author bindings.
      - Payloads use field **keys**.
      - Native bindings store field **IDs**.
- [ ] 2.2 Know the source defaults for omitted values.
      - text/textarea/image-url/file-path default to `""`.
      - number/integer/duration-ms/percentage default to `0`.
      - boolean defaults to `false`; color defaults to `#ffffff`.
      - gradient defaults to a native default gradient.
      - select/select-multiple have one `option` choice.
      - They default to that value or an empty selection.
      - object defaults to `{}`.
      - array defaults to `[]` with an object item schema.
      - The defaults are schema annotations and editor test defaults.
      - `GraphicElement.load` does not fill missing payload data from JSON Schema `default`.
- [ ] 2.3 Use the field-type table.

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

- [ ] 2.4 Know the optional and required behavior.
      - Every field can be optional or required.
      - At root, `required:true` adds the key to the compiled schema's required list.
      - Nested property required flags do the same inside that object.
      - Type declarations are not nullable unions.
      - `null` is allowed through the generic native input value schema.
      - Compiled field schemas reject `null` for ordinary non-nullable field types.
      - Null does not mean omission at runtime.
- [ ] 2.5 Know how constraints compile.
      - `minLength`/`maxLength` → string limits.
      - `minimum`/`maximum` → numeric limits.
      - `pattern` → regex.
      - `step` → JSON Schema `multipleOf`.
      - `minItems`/`maxItems` → array limits.
      - These generic constraints are not all applicable to all field types.
      - MCP validates constraint value shapes.
      - Use compile-and-AJV checks for the actual output.
      - JSON Schema defaults do not automatically repair invalid defaults or payloads.
      - Current compiler output does not set `additionalProperties:false` in the general case.
      - Do not promise rejection of unknown object members unless a downstream validator adds that policy.
- [ ] 2.6 Know the options and file extensions.
      - `options` carry enumerated choices and human labels for select controls.
      - `fileExtensions` carry path-control hints.
      - For both, compiled validation is exactly what `compileDataSchema` emits.
      - Metadata presence alone is not enforcement.
      - Test defaults and representative payloads against that compiled schema.

## Step 3 — Add, update, remove and reference cleanup

- [ ] 3.1 Add a data field.
      - Provide `fieldType` and a unique `key`.
      - Optional inputs are `label`, `description`, `defaultValue`, `required`, `options`, `constraints` and `fileExtensions`.
      - Optional inputs also include recursive `properties` and `items`.
      - Omitted values are filled by `createFieldDefinition`.
      - Record the actual returned field ID.
      - Never invent IDs.
- [ ] 3.2 Update a data field.
      - The public MCP selector normalizer resolves exactly one `fieldId` or unique `fieldKey` to the native field ID.
      - Prefer the returned ID for stable edits.
      - Patch supplied properties only.
      - A `fieldType` change resets unspecified type-specific options, constraints, extensions, default and nested definitions.
      - Those resets use the new type defaults.
      - A `key` change preserves the field ID.
      - Bindings continue to follow that ID while the compiled payload key changes.
      - A default or type change detaches a `defaultTokenId` unless you supply an explicit token link.
      - If a field drives a runtime collection, it must remain an object-item array.
      - Its maxItems and capacity remain coupled.
- [ ] 3.3 Remove a data field.
      - Select the actual ID.
      - Without `force:true`, removal is rejected while a layer binding consumes the field.
      - Removal is also rejected while a visual-rule reference or runtime collection consumes the field.
      - With force, those references are cleared atomically.
      - Inspect the operation summary and resulting composition for `clearedBindings`.
      - Inspect also for removed collection references.
      - Shader-generated fields are removed through their source declaration, not this operation.
- [ ] 3.4 Set the layer bindings.
      - Use exactly one `fieldId` or `fieldKey` in each binding.
      - Use exactly one layer selector: `layerId` or `layerName`.
      - A binding contains `targetProperty`, optional `sourcePath` and optional `valueMap`.
      - The `sourcePath` segments are nonempty strings.
      - `set_layer_binding` replaces one binding or clears it with `binding:null`.
      - `set_layer_bindings` replaces the complete binding list.
      - Duplicate target properties on one layer are rejected.
      - A missing field reference is rejected.
- [ ] 3.5 Check the target compatibility.
      - Operation names and fields come from the running MCP schema.
      - Existence checks are not a substitute for checking target compatibility.
      - The Editor derives choices per element.
      - Examples are text content/color, shape/path/pattern fill and image URL.
      - Examples also include shader controls and effect parameters where available.
      - The renderer applies values through native element-property logic.
      - Read capabilities and inspect the actual target.
      - Inspect especially gradient, shader and media paints, and effect targets.
      - Do not bind unsupported frame, transform or media internals by guessing a target string.

## Step 4 — Binding source paths, array boundaries and value maps

- [ ] 4.1 Know what `sourcePath` is.
      - `sourcePath` is a string array of object property keys.
      - It is not a dotted string and not an array-index language.
      - For `{person:{name:"Ada"}}`, a field rooted at `person` uses `sourcePath:["name"]`.
      - An empty path reads the root field value.
      - Traversal stops when a segment is absent.
      - Traversal also stops when an intermediate value is null or non-object.
      - Traversal also stops when an array is encountered.
      - `fieldDefinitionAtPath` validates only object properties.
      - `listFieldLeafPaths` deliberately does not walk array item schemas as binding paths.
- [ ] 4.2 Know the array boundaries.
      - For runtime collections, the collection machinery selects each object item first.
      - Then a layer binding's source path resolves inside that selected object.
      - The array's schema can recursively describe objects and arrays.
      - Ordinary bindings do not gain arbitrary `rows[0].label` traversal.
      - Array items need a native runtime collection for repeated visual instances.
      - A scalar or nested array is not automatically rendered as rows.
      - The Editor preview's array convenience reads the first item.
      - That is not a promise of ordinary runtime array binding.
      - See the repetition/layout contract in `REPETITION_AND_LAYOUT_GUIDE.md` for capacity, sorting, paging and collection ownership.
- [ ] 4.3 Know how `valueMap` works.
      - `valueMap` is a map from `String(sourceValue)` to a replacement value.
      - The replacement can be a string, number, boolean or gradient.
      - It is useful for categorical enum values.
      - Booleans map as `false` → key `"false"`, and numbers map as `0` → key `"0"`.
      - Runtime uses nullish fallback.
      - Mapped `false`, `0` and `""` remain valid replacements.
      - Avoid object or array source values as map keys.
      - Their string coercion is not a stable semantic mapping.
      - Type-check mapped output against the binding target.
      - The map schema itself is broad.

## Step 5 — Missing, null, empty, zero and false

- [ ] 5.1 Treat these states as distinct.
      - These states are distinct.
      - Represent each with an explicit case.
- [ ] 5.2 Handle a missing or undefined path.
      - Runtime skips that binding.
      - The authored target value stays in place.
      - Runtime does not inject the field default.
      - Use an explicit operator or controller preflight policy for required omissions.
- [ ] 5.3 Handle null.
      - A terminal null is a supplied value.
      - Ordinary element binding applies native conversion.
      - For text content this becomes the string `"null"`.
      - It is not the same as missing.
      - The compiled schema rejects null for ordinary non-nullable field types.
      - Generic runtime `load/update` does not universally AJV-validate the payload.
      - Preflight must enforce that contract.
- [ ] 5.4 Handle empty string, empty array and empty object.
      - These are supplied values, not missing.
      - A string binding can display empty text.
      - Arrays and objects may not be meaningful ordinary binding targets.
      - Constraints can reject empty strings or selections where configured.
- [ ] 5.5 Handle zero.
      - Zero is valid for numeric, integer, duration and percentage fields when in range.
      - Do not use truthiness to substitute defaults.
      - Zero is passed through and converted at the target.
- [ ] 5.6 Handle false.
      - False is a valid boolean.
      - `valueMap` can deliberately map it to a visual label or value.
      - Do not collapse false into missing.
- [ ] 5.7 Know how `load` and `update` merge.
      - `load` uses supplied data.
      - `update` shallow-merges root payload keys.
      - A payload `{person:{name:"Ada"}}` after a prior `{person:{name:"Ada",role:"Host"}}` replaces the whole `person` object.
      - That update also removes `role`.
      - Send the complete top-level object to preserve siblings.
      - Binding animation and update selection are rooted in the data key.
      - They are not rooted in an individual nested leaf.
      - Two leaf bindings of the same root can animate together.
      - Static native and runtime helper tests do not prove live visual timing, target isolation or fades.
      - Keep that gate separate.

## Step 6 — Verification workflow and limits

- [ ] 6.1 Read the current project state.
      - Read the current project composition, revision, field definitions, binding IDs and target layers.
- [ ] 6.2 Capture the operator intent in the human card.
      - Include units, safe/default/missing policy, constraints and enumeration labels.
      - Include whether arrays need repeated rendering.
- [ ] 6.3 Translate to native MCP operations.
      - Apply at the current `expectedRevision`.
      - Inspect generated IDs and the complete resulting fields and bindings.
- [ ] 6.4 Compile and validate representative payloads.
      - Compile with `compileDataSchema(composition)`.
      - Validate representative payloads with the same JSON Schema semantics.
      - Include boundary, missing, null, empty, zero, false and invalid cases as applicable.
      - Test compiled bindings with `compileDescriptor` and `resolveBoundElement`.
      - Test them with actual native values.
- [ ] 6.5 Exercise add, update and remove through MCP.
      - Include unknown selectors and references, duplicate targets and blocked removal.
      - Include forced cleanup and rename or type-change behavior.
- [ ] 6.6 Verify the live gates separately.
      - Verify editor previews, runtime updates, actual render and fitting and artifact certification separately.
      - Verify playout integration separately when those claims matter.
- [ ] 6.7 Know the regression suite limits.
      - The accompanying regression suite is a source test.
      - It runs over a fresh in-memory MCP host and session.
      - It uses the canonical compiler and runtime helpers.
      - It does not write to a user's `editor` session.
      - It does not prove browser or playout behavior.

## Step 7 — Native identity during compilation

- [ ] 7.1 Build a name-to-ID map before sampling compiled bindings.
      - Compiled visual layers retain native IDs but omit authoring names and semantics.
      - Build the map from the authored composition.
- [ ] 7.2 Identify the collection instances.
      - Collection instances identify their prototype by `collectionItem.prototypeLayerId`.
      - They identify their displayed position by `slot`.
      - Do not query compiled layer names.
      - Do not confuse a slot with a source array index.

## Step 8 — Positive native defaults and type changes

- [ ] 8.1 Use extension names without a leading dot.
      - Use names such as `png` or `svg` in `fileExtensions`.
      - Native project validation rejects `.png`.
      - Recursive object defaults must contain their required child properties.
      - This includes the object schema used for array items.
      - Child-level defaults do not populate a missing required property in the object default.
- [ ] 8.2 Set a compatible `minFontSize` in text fixtures.
      - Specify a compatible `minFontSize` when you lower authored size below the native default.
- [ ] 8.3 Know what the MCP regression requires.
      - The MCP regression requires every positive batch to return `validation.valid:true`.
      - It exercises field-key rename and array-to-object-to-text resets.
      - It exercises stable scalar binding and ID after integer-to-text conversion.
      - It exercises the new compiled payload schema.
      - It exercises full rollback when a collection field changes away from object-item array data.

## Step 9 — Choose update domains before binding layers

- [ ] 9.1 Select update domains by top-level key.
      - Native UPDATE selection uses the supplied top-level keys.
      - An unchanged supplied key can animate its bound layers.
      - A complete packet containing every root can animate unchanged widgets.
      - Nested source paths select values, not independent animation domains.
      - Cross-layer rules can also add targets.
      - Inspect the canonical runtime rule dependencies when you define locality.
- [ ] 9.2 Separate the independently changing scores from identity and game data.
      - For a scorebug, separate independently changing scores from identity and game data.
      - This example shows domain structure only.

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

- [ ] 9.3 Read the scorebug example as structure only.
      - This is an illustration of domain structure.
      - It is not a substitute for the actual complete compiled GDD dataset.
      - The complete dataset includes required colors, logos, status, possession or theme.
      - Bind the home score to native root field `scoreHome`, with sourcePath `["value"]`.
      - Bind the away score to `scoreAway`.
      - Put team names and colors under `teams`.
      - Put clock and period under `game`.
      - Preserve declared numeric bounds and all representative and adversarial cases.
- [ ] 9.4 Send only the complete changed root after an initial load.
      - After a complete initial load, send only the complete changed root.

```json
{ "scoreHome": { "value": 69 } }
```

      - The runtime shallow-merges root values.
      - Omitted roots survive.
      - A supplied object root replaces the entire previous object.
      - A packet that sends only `teams.home` inside `teams` loses omitted siblings.
      - Do not duplicate scores inside the identity object.
      - Do not promise locality when you send every root.
      - Root packets are not complete GDD initial payloads.
      - Validate the changed root against its canonical compiled property schema.
      - Or validate the merged complete state against the canonical compiled GDD schema before a bare runtime call.
      - Native updateAction is not a general GDD validator.
- [ ] 9.5 Measure locality separately.
      - Measure locality separately from data correctness and opacity-cascade agreement.
      - Keep unchanged layer text, color, opacity, transform and bounds stable through UPDATE.
      - Keep them stable at the same composition position.
      - Exercise home-only and away-only updates, zeros, maximum values, repeat and rapid updates and backward seek.
      - Retain the raw packet as evidence.
      - Derive expected bound text from the merged state.
      - Do not change the packet.
      - Do not select every merged key for animation.

## Step 10 — Solid-fill runtime update diagnostics

- [ ] 10.1 Know the certified native probe.
      - The certified native probe records computed background color and image on runtime content.
      - It checks bound rectangle and ellipse fills against the canonical binding resolver.
      - The current measured scope is six-digit solid hex colors.
      - Initial, updated and backward-repeat samples must match exactly.
      - A color-only update does not need changed text to demonstrate its measured fill change.
- [ ] 10.2 Know what fails this diagnostic.
      - Changed binding targets outside text content and supported solid fills remain unverified.
      - Those targets fail this diagnostic.
      - Gradients, shaders, missing measurements and no-op payloads cannot establish a verified visual change.
      - DOM paint assertions do not replace raster or reference review or certification.
      - Historical probe reports retain their original results.
