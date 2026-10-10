# Paint and Effects Contract

<a id="paintEffects"></a>

This file is a human authoring contract for paint, outlines, compositing, and layer effects in OGraf Studio 0.22.0.

**Done when:** each paint, outline, compositing, and effect decision matches the native schemas and passes the validation gate.

## Steps

### Authority and scope

- [ ] 1. Treat the native operation schemas and the generated field guide as authoritative.
- [ ] 2. Do not read this guide or its companion cards as a second scene DSL.
- [ ] 3. Keep operation names, enums, native element types, validation, generated data fields, and runtime behavior bound to the generated sources.
      - Sources: `design-kit/generated/FIELD_GUIDE.md` and `design-kit/generated/source-types.json`.
      - Both sources come from the same source revision.

### Paint fills and strokes on elements

- [ ] 4. Accept a non-empty solid color string in `update_element.patch.fill`.
- [ ] 5. Accept a strict gradient object in `update_element.patch.fill`.
      - A gradient is `{type:"linear"|"radial"|"conic", angle:<finite degrees>, stops:[{offset:0..1,color:<string>,opacity:0..1}, ...]}`.
      - A gradient requires at least two stops.
      - `angle` is ignored for radial gradients.
- [ ] 6. Use paint fills for rectangle, ellipse, path and text elements.
- [ ] 7. Use the native stroke color and width on path elements.
- [ ] 8. Read the generated `elementSchemas` to learn whether an element fill is shader or media paint, or omitted.
- [ ] 9. Do not assume every element accepts an ordinary fill.
- [ ] 10. Use the independent optional shader `strokePaint` on text.
      - When `strokePaint` is absent, OGraf uses its `strokeColor`.
- [ ] 11. Set `strokeColor` and `strokeWidth` for a solid or gradient outline.
      - A solid or gradient outline is not represented by `strokePaint`.
- [ ] 12. Expect the shader stroke to clip to glyph stroke alpha.
- [ ] 13. Set text `strokeWidth` to a nonzero value to see the stroke.
- [ ] 14. Treat `strokeWidth` as a numeric animatable property.
- [ ] 15. Do not treat colors or gradient stop colors as animation tracks.
- [ ] 16. Target `fill.stops[N].offset` on supported rectangle and ellipse gradient layers.
      - It is a numeric animatable property.
      - It is zero-based and must point to an existing stop.
      - It animates stop position, not stop color or stop count.
- [ ] 17. Re-read the current layer paint before you target an index.
- [ ] 18. Treat shader fill and shader outline as specialized paint contracts, not gradients.
- [ ] 19. Read the `shaders` capability for supported element kinds, GLSL source and parameter rules, generated field bindings, and runtime profile.
      - The `shaders` capability is also in `elements`.
- [ ] 20. Use the typed OGraf fields and paths that pragma-declared fill and text-outline shader controls expose.
      - Example path: `fill.parameters.NAME`.
      - Use the exact paths from `shaderAnimationProperties`.
- [ ] 21. Do not treat arbitrary shader source or uniforms as general paint inputs.

### Layer blending

- [ ] 22. Set layer blending with `set_layer_flags.blendMode`.
- [ ] 23. Use `reorder_layers` to change paint order only.
- [ ] 24. `reorder_layers` does not set layer blending.
- [ ] 25. Use these supported native blend values: `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, and `exclusion`.
      - Consult the generated operation contract for the exact mutation surface.
- [ ] 26. Treat layer blending as static blending inside the composition, against lower composition layers.
- [ ] 27. Do not treat layer blending as blending against an external video bed.
- [ ] 28. Do not confuse layer blending with effect `blendMode`.
      - The effect `blendMode` enum is `normal`, `screen`, `add`, `multiply`, `overlay`, `darken`, `lighten`.
      - Effect `blendMode` blends one effect's output with its input.

### Effect stack

- [ ] 29. Operate on one ordered stack within one layer with `add_effect`, `update_effect`, `duplicate_effect`, `remove_effect`, and `reorder_effects`.
- [ ] 30. Choose from these available effect types: `blur`, `drop-shadow`, `box-shadow`, `glow`, `brightness`, `contrast`, `saturate`, `hue-rotate`, and `shader`.
- [ ] 31. Allow duplicate effects, except enabled box shadows.
- [ ] 32. Limit the stack to 16 entries, including compatibility blur and shadow slots.
- [ ] 33. Expect new entries to start bypassed with `enabled:false`.
- [ ] 34. Read catalog defaults and ranges from `packages/scene-model/src/effectStack.ts`.
- [ ] 35. Confirm current runtime capabilities before you depend on a numeric boundary.

| Type                           | Parameters / defaults                                                  | Bounds                                                       |
| ------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| blur                           | radius 8                                                               | 0–256                                                        |
| drop-shadow                    | offsetX 8, offsetY 8, radius 12, color `#000000`, opacity 0.65         | offsets −2048…2048; radius 0–256; opacity 0–1                |
| box-shadow                     | offsetX 0, offsetY 5, blur 18, spread 0, color `#000000`, opacity 0.14 | offsets −2048…2048; blur 0–256; spread −256…256; opacity 0–1 |
| glow                           | radius 12, color `#a8d8ff`, opacity 0.5                                | radius 0–256; opacity 0–1                                    |
| brightness, contrast, saturate | amount 1                                                               | 0–4; 1 is neutral                                            |
| hue-rotate                     | angle 0                                                                | −3600…3600 degrees                                           |
| shader                         | no catalog params                                                      | separate shader paint schema                                 |

- [ ] 36. Activate an effect with `enabled:true` or an effect `blendMode`.
- [ ] 37. Use `enabled:false` to keep an effect explicitly bypassed.
      - Bypass preserves effect settings, keys, and links.
- [ ] 38. Set `blendOpacity` between 0 and 1.
- [ ] 39. Treat effect blend settings as static.
- [ ] 40. Give numeric effect parameters independent lifecycle keys, local loop tracks, and bindings when the returned property paths support them.
- [ ] 41. Expect glow and shadow effects to blend their generated contribution.
- [ ] 42. Expect adjustment effects to blend their processed image.
- [ ] 43. Change the output with effect order.
- [ ] 44. Glow followed by blur also blurs the halo.
- [ ] 45. Read the generated effect ID, layer ID, and exact `properties` paths from `add_effect` results.
      - Example path: `effects.<returned-id>.radius`.
- [ ] 46. Treat IDs as local to a layer and stable through rename and reorder.
- [ ] 47. Use the returned paths and IDs.
- [ ] 48. Never predict IDs or parameter properties.
- [ ] 49. Put every current ID in `reorder_effects.effectIds` exactly once, in desired top-to-bottom order.
- [ ] 50. Expect `duplicate_effect` to create fresh effect and key IDs.
      - It copies supported tracks and bindings.
- [ ] 51. Treat shader effects as post-process stack entries with a complete shader paint in `patch.shader`.
- [ ] 52. Reserve `iChannel0` for the flattened incoming layer image after preceding effects.
- [ ] 53. Reject `inputImage`.
- [ ] 54. Treat shader effect controls as stored values that are not effect-track or runtime-binding targets.
- [ ] 55. Require both browser runtime inspection and capture, plus certification, for WebGL2 execution and shader pixels.
- [ ] 56. Do not treat schema acceptance or source inspection as proof of successful GLSL compilation or playback.

### CSS box-shadow

- [ ] 57. Treat CSS `box-shadow` as a native border-box paint stage.
- [ ] 58. Insert it at `index:0`.
- [ ] 59. Do not place any entry before an enabled box shadow, even a bypassed one.
- [ ] 60. Enable at most one box shadow.
- [ ] 61. Set its effect blend mode to `normal`.
- [ ] 62. Do not enable shader effects together with it.
- [ ] 63. Let later ordinary filter stages process the combined box and shadow paint.
- [ ] 64. Scale the generated shadow contribution with `blendOpacity`.
- [ ] 65. Do not use inset.
      - Inset is unsupported.
- [ ] 66. Animate or bind the returned `blur`, `spread`, offset, and opacity paths.
- [ ] 67. Bind color through its returned path.
- [ ] 68. Fill the native operation template `templates/css-box-shadow.operation.template.json`.
      - Replace its inspected panel name.
- [ ] 69. Read the native operation example and renderer boundary in `../skills/ograf-authoring/references/effects-stack.md#css-box-shadow`.

### Bindings, animation, masks, and evidence

- [ ] 70. Use `set_layer_bindings` with `fieldKey` or `fieldId` and a supported `targetProperty` for native field-to-layer bindings.
- [ ] 71. Use existing fields and the exact target vocabulary in the generated MCP contract.
- [ ] 72. Address numeric layer properties with `set_property_track`.
- [ ] 73. Address `strokeWidth`, supported gradient stop offsets, shader paint channels, and returned numeric effect parameter paths.
- [ ] 74. Use `set_loop_property_track` for local ambient motion.
- [ ] 75. Confirm target existence and ranges against the current native project or capability response.
- [ ] 76. Do not treat a string that only matches the property pattern as proof the target exists.
- [ ] 77. Treat masks as a separate advanced-rendering boundary.
- [ ] 78. `set_layer_mask` references a source layer.
- [ ] 79. `set_layer_mask` does not make paint or effects a mask DSL.
- [ ] 80. Expect path masks to ignore paint and effects.
- [ ] 81. Do not use a layer with an enabled shader effect as an alpha-mask source.
- [ ] 82. Do not substitute layer blend, effect blend, and mask semantics for each other.
- [ ] 83. Keep evidence levels separate.
      - Schema and source review establishes accepted native shapes and documented semantics.
      - An MCP mutation test establishes authoring and atomic validation against the connected host.
      - Style review establishes intended visual design only.
      - Browser capture, render, and inspection establishes observed preview pixels.
      - Runtime certification against the target profile is required to claim playback or export behavior.
- [ ] 84. Do not claim a playback run in this contract.

### Reviewed source references

- [ ] 85. Read the reviewed source references before you author.
      - Native operation and property schemas: `packages/agent-tools/src/schemas.ts` (`gradientPaintSchema`, `propertySchema`, effect schemas, layer schemas, operation union).
      - Native paint, effect types, defaults, ranges, maximum stack size and IDs: `packages/scene-model/src/types.ts`, `packages/scene-model/src/effectStack.ts`, `packages/scene-model/src/effectRendering.ts`.
      - Transactional mutation and validation: `packages/authoring-core/src/types.ts` and the authoring session implementation in `packages/authoring-core/src/`.
      - MCP operation and result IDs and capability descriptions: `packages/agent-tools/src/toolRecords.ts`; MCP dispatch: `apps/mcp-server/src/`.
      - Generated native field contracts: `design-kit/generated/FIELD_GUIDE.md`, `source-types.json`, `mcp-contracts.json`, `capabilities.json`.
      - Runtime paint and effect composition and data overrides: `packages/ograf-runtime/src/renderElement.ts`, `packages/scene-model/src/effectRendering.ts`.
      - Authoring workflows and boundaries: `skills/ograf-authoring/references/effects-stack.md`, `shaders-and-patterns.md`, and `path-editing.md`.

### Native validation gate

- [ ] 86. Inspect `validation.valid` and errors as well as MCP transport errors.
- [ ] 87. Expect some schema-valid effect tracks to return an invalid projected project instead of throwing.
      - Examples: out-of-range numeric keys, or a syntactically matching but missing effect parameter.
- [ ] 88. Use dry-run and reject that projection before a live apply.
- [ ] 89. Expect native exceptions to roll back the whole batch.
- [ ] 90. Do not treat a transport-success response as acceptance.
- [ ] 91. Pass native validation before the kit numeric or schema report is valid.

### Rebuilding a CSS shadow reference

- [ ] 92. Use the returned effect property path and native renderer semantics for native shadow radius.
- [ ] 93. Do not treat a CSS box-shadow blur value as a pixel-equivalence guarantee.
      - The native CSS drop-shadow path follows the layer silhouette.
- [ ] 94. Record reference shadow type, offset, color, opacity and blur next to the native effect.
- [ ] 95. Compare full rendered alpha and RGBA.
- [ ] 96. Separate the shadow contribution from glyph fitting and color.
      - Retain unchanged baselines and a diagnostic no-shadow control.

### Shadow reference input card

- [ ] 97. Note that the human-fillable paint and effects input card now has conditional `shadowReference` and `shadowAcceptance` records.
      - Card path: `templates/paint-effects-fields.template.json`.
- [ ] 98. Supply the authoritative reference and hash, silhouette semantics, canvas units, offset, blur, spread, inset, color, and opacity.
- [ ] 99. Supply the exact layer and native-support decision before you select an effect.
- [ ] 100. Supply identified master and export bytes, renderer, frame, payload, background, rendered measurements, and the review decision for acceptance.
- [ ] 101. Treat these as review metadata only, not new native effect properties or an operation schema.
- [ ] 102. Do not expect the card itself to enforce requiredWhen in the design validator.
- [ ] 103. Carry the result into the existing paintEffects domain plan and acceptance requirements.
- [ ] 104. Keep unresolved reproduction requirements explicit.
- [ ] 105. Map native box-shadow spread to `patch.params.spread` and blur to `patch.params.blur`.
- [ ] 106. Keep inset unsupported.
- [ ] 107. Never pass reference metadata directly as an operation.

### Bound path paint

- [ ] 108. Require SVG or pixel evidence for bound path paint.
