# Paint and Effects Contract

<a id="paintEffects"></a>

## paintEffects

This guide is a human authoring contract for paint, outlines, compositing, and layer effects in OGraf Studio 0.22.0. The native operation schemas and generated field guide remain authoritative. Do not interpret this guide or its companion cards as a second scene DSL. Operation names, enums, native element types, validation, generated data fields, and runtime behavior remain linked to `design-kit/generated/FIELD_GUIDE.md` and `design-kit/generated/source-types.json` from the same source revision.

### Paint on elements

`update_element.patch.fill` accepts a non-empty solid color string or a strict gradient object. A gradient is `{type:"linear"|"radial"|"conic", angle:<finite degrees>, stops:[{offset:0..1,color:<string>,opacity:0..1}, ...]}` and requires at least two stops. `angle` is ignored for radial gradients. Rectangle, ellipse, path and text use paint fills; path also has a native stroke color and width. For other element kinds the generated `elementSchemas` say whether fill is a shader/media paint or omitted; do not assume every element accepts ordinary fill.

Text has an independent optional shader `strokePaint`; absent means its `strokeColor` is used. A solid/gradient outline is not represented by `strokePaint`: set `strokeColor` and `strokeWidth`. Shader stroke is clipped to glyph stroke alpha. Text `strokeWidth` must be nonzero to see it. `strokeWidth` is numeric and animatable; colors and gradient stop colors are not animation tracks.

`fill.stops[N].offset` is a numeric animatable property on supported rectangle/ellipse gradient layers. It is zero-based and must point to an existing stop; it animates stop position, not stop color or stop count. Re-read the current layer paint before targeting an index.

Shader fill and shader outline are specialized paint contracts, not gradients. The `shaders` capability (also in `elements`) publishes supported element kinds, GLSL source/parameter rules, generated field bindings, and runtime profile. Pragma-declared fill and text-outline shader controls automatically expose typed OGraf fields and paths such as `fill.parameters.NAME`; use exact paths from `shaderAnimationProperties`. They do not turn arbitrary shader source/uniforms into general paint inputs.

### Layer blending

`set_layer_flags.blendMode` sets layer blending; `reorder_layers` changes paint order and does not set blending. supported native values are `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, and `exclusion` (consult the generated operation contract for the exact mutation surface). This is static composition-local blending against lower composition layers, not against an external video bed. Do not confuse it with effect `blendMode`, whose separate enum is `normal`, `screen`, `add`, `multiply`, `overlay`, `darken`, `lighten` and blends one effect's output with its input.

### Effect stack

`add_effect`, `update_effect`, `duplicate_effect`, `remove_effect`, and `reorder_effects` operate on an ordered stack within one layer. Available types are `blur`, `drop-shadow`, `box-shadow`, `glow`, `brightness`, `contrast`, `saturate`, `hue-rotate`, and `shader`; duplicates are allowed except enabled box shadows, up to 16 entries including compatibility blur/shadow slots. New entries are bypassed (`enabled:false`). The catalog defaults and ranges below come from `packages/scene-model/src/effectStack.ts`; confirm current runtime capabilities before depending on a numeric boundary.

| Type                           | Parameters / defaults                                                  | Bounds                                                       |
| ------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| blur                           | radius 8                                                               | 0–256                                                        |
| drop-shadow                    | offsetX 8, offsetY 8, radius 12, color `#000000`, opacity 0.65         | offsets −2048…2048; radius 0–256; opacity 0–1                |
| box-shadow                     | offsetX 0, offsetY 5, blur 18, spread 0, color `#000000`, opacity 0.14 | offsets −2048…2048; blur 0–256; spread −256…256; opacity 0–1 |
| glow                           | radius 12, color `#a8d8ff`, opacity 0.5                                | radius 0–256; opacity 0–1                                    |
| brightness, contrast, saturate | amount 1                                                               | 0–4; 1 is neutral                                            |
| hue-rotate                     | angle 0                                                                | −3600…3600 degrees                                           |
| shader                         | no catalog params                                                      | separate shader paint schema                                 |

Set `enabled:true` or provide an effect `blendMode` to activate an effect; `enabled:false` explicitly keeps it bypassed. `blendOpacity` is 0..1. Bypass preserves effect settings, keys, and links. Effect blend settings are static; numeric effect parameters can have independent lifecycle keys, local loop tracks, and bindings when supported by the returned property paths. Glow/shadow blend their generated contribution, while adjustment effects blend their processed image. Effect order changes output: glow followed by blur also blurs the halo.

`add_effect` results provide the generated effect ID, layer ID, and exact `properties` paths (for example `effects.<returned-id>.radius`). IDs are local to a layer and remain stable through rename/reorder. Use those returned paths and IDs; never predict IDs or parameter properties. `reorder_effects.effectIds` must contain every current ID exactly once, in desired top-to-bottom order. `duplicate_effect` creates fresh effect/key IDs while copying supported tracks and bindings.

Shader effects are post-process stack entries with a complete shader paint in `patch.shader`. Their `iChannel0` is reserved for the flattened incoming layer image after preceding effects; `inputImage` is rejected. Shader effect controls are stored but are not effect-track or runtime-binding targets. WebGL2 execution and shader pixels require browser runtime inspection/capture and certification; schema acceptance or source inspection does not establish successful GLSL compilation or playback.

CSS `box-shadow` is a native border-box paint stage. Insert at `index:0`; no entry may precede an enabled box shadow, even if bypassed. At most one box shadow may be enabled, its effect blend mode must be `normal`, and enabled shader effects cannot coexist. Later ordinary filter stages process the combined box/shadow paint. `blendOpacity` scales the generated shadow contribution. Inset is unsupported. Animate/bind returned `blur`, `spread`, offsets and opacity paths; bind color through its returned path. Fill the [native operation template](templates/css-box-shadow.operation.template.json), replacing its inspected panel name. See the [native operation example and renderer boundary](../skills/ograf-authoring/references/effects-stack.md#css-box-shadow).

### Bindings, animation, masks, and evidence

Native field-to-layer bindings use `set_layer_bindings` and `fieldKey`/`fieldId` plus a supported `targetProperty`; use existing fields and the exact target vocabulary in the generated MCP contract. `set_property_track` addresses numeric layer properties, including `strokeWidth`, supported gradient stop offsets, shader paint channels, and returned numeric effect parameter paths. Use `set_loop_property_track` for local ambient motion. Confirm target existence and ranges against the current native project/capability response; a string matching the property pattern alone does not prove the target exists.

Masks are a separate advanced-rendering boundary. `set_layer_mask` references a source layer and does not make paint/effects a mask DSL. Path masks ignore paint and effects. A layer with an enabled shader effect cannot be an alpha-mask source. Layer blend, effect blend, and mask semantics must not be substituted for each other.

Keep evidence levels separate: schema/source review establishes accepted native shapes and documented semantics; an MCP mutation test establishes authoring and atomic validation against the connected host; style review establishes intended visual design only; browser capture/render/inspection establishes observed preview pixels; runtime/certification against the target profile is required to claim playback/export behavior. This contract does not claim a playback run.

### Reviewed source references

- Native operation and property schemas: `packages/agent-tools/src/schemas.ts` (`gradientPaintSchema`, `propertySchema`, effect schemas, layer schemas, operation union).
- Native paint, effect types, defaults, ranges, maximum stack size and IDs: `packages/scene-model/src/types.ts`, `packages/scene-model/src/effectStack.ts`, `packages/scene-model/src/effectRendering.ts`.
- Transactional mutation and validation: `packages/authoring-core/src/types.ts` and authoring session implementation in `packages/authoring-core/src/`.
- MCP operation/result IDs and capability descriptions: `packages/agent-tools/src/toolRecords.ts`; MCP dispatch: `apps/mcp-server/src/`.
- Generated native field contracts: `design-kit/generated/FIELD_GUIDE.md`, `source-types.json`, `mcp-contracts.json`, `capabilities.json`.
- Runtime paint/effect composition and data overrides: `packages/ograf-runtime/src/renderElement.ts`, `packages/scene-model/src/effectRendering.ts`.
- Authoring workflows and boundaries: `skills/ograf-authoring/references/effects-stack.md`, `shaders-and-patterns.md`, and `path-editing.md`.

### Native validation gate

Inspect `validation.valid` and errors as well as MCP transport errors. Some schema-valid effect tracks (out-of-range numeric keys or a syntactically matching but missing effect parameter) return an invalid projected project instead of throwing. Use dry-run and reject that projection before live apply. Native exceptions roll back the whole batch; a transport-success response is not acceptance. The kit numeric/schema report requires native validation to pass.

### Rebuilding a CSS shadow reference

Native shadow radius uses the returned effect property path and native renderer semantics. A CSS box-shadow blur value is not a pixel-equivalence guarantee for the native CSS drop-shadow path, whose output follows the layer silhouette. Record reference shadow type, offset, color, opacity and blur alongside the native effect, then compare full rendered alpha and RGBA. Separate shadow contribution from glyph fitting/color by retaining unchanged baselines and a diagnostic no-shadow control.

### Fill the shadow reference input card before authoring

The human-fillable [paint/effects input card](templates/paint-effects-fields.template.json) now has conditional shadowReference and shadowAcceptance records. Supply the authoritative reference/hash, silhouette semantics, canvas units, offset/blur/spread/inset/color/opacity, exact layer and native-support decision before selecting an effect. Supply identified master/export bytes, renderer, frame/payload/background, rendered measurements and review decision for acceptance.

These are review metadata, not new native effect properties or an operation schema. The card itself does not enforce requiredWhen in the design validator. Carry the result into the existing paintEffects domain plan and acceptance requirements; unresolved reproduction requirements must remain explicit. Current native box-shadow maps spread to `patch.params.spread` and blur to `patch.params.blur`; inset remains unsupported. Never pass reference metadata directly as an operation.

### Bound path paint requires SVG/pixel evidence
