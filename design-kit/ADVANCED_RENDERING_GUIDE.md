# Advanced Rendering Contract

<a id="advancedRendering"></a>

## advancedRendering

This human-facing contract summarizes native advanced rendering features in OGraf Studio 0.22.0. Native MCP operation schemas and generated `design-kit/generated/FIELD_GUIDE.md`, `source-types.json`, `capabilities.json`, and `mcp-contracts.json` from the same source digest remain authoritative. The accompanying fields card records creative intent; it is not a second scene DSL or alternate operation schema.

### Editable paths and nine-slice stretching

`edit_path` converts supported rectangle/ellipse/path geometry or edits a static path anchor/handle. Read `ograf_inspect_scene.pathEditing` first. Point actions need the exact returned `d` in `edit.expectedD` and zero-based contour/node indices; indices can change after insert/remove. Geometry edits affect the whole animation, not one isolated frame. Conversion keeps compatible identity, transforms, paint, effects, links and loops, subject to documented corner-token and rounded-parent clipping constraints. This is not vertex morphing, text-outline conversion, image tracing, pattern-symbol editing, or Lottie decomposition.

Path `stretchInsets:{left,right,top,bottom}` defines source edge bands for nine-slice resize. Edge bands retain their source pixel sizes while the center stretches; normalize/clamp against the viewBox dimensions. It is a path element property and should be considered only for frame/background assets with appropriate interior geometry. Inspect the actual path viewBox and insets before resizing. This property does not make an image or pattern into an editable vector.

### Masks and clipping/layout

`set_layer_mask` uses `sourceLayerId` (or exact source name at the MCP boundary), `mode:"alpha"|"path"`, `inverted`, and `hideSource` (default true). `sourceLayerId:null` detaches. Alpha masks use source alpha; path masks use geometric path content and ignore source paint/effects. Inversion reverses the mask. `hideSource:true` sets `source.isMaskOnly`; that retains its availability as a mask source, whereas `isVisible:false` disables its output/source role. Detaching a mask does not automatically restore visibility; use `set_layer_flags` when the source should paint again.

A mask source must exist in the same composition, must not be a guide or unsupported element kind, cannot be the target itself, cannot form a dependency cycle, and must share runtime-collection prototype ownership with the target (both outside collections or inside the same prototype). Shader/media-rendered sources cannot supply alpha masks; geometric path mode is the alternative when supported. Text, image-sequence and Lottie are unsupported as mask sources. Layer removal must account for consumers first.

`set_layer_layout.parentId` establishes a transform parent; parent transform edits cascade to descendants. `clipChildren` clips direct children to the parent's animated, rotation-aware bounds/radius. This is a separate relationship from masks. Parent IDs must refer to an existing layer, cannot self-parent or introduce a cycle. Auto-layout and canvas constraints are additional independent layout behavior; inspect native layer state before combining them with parent clipping.

### Procedural patterns and shared lighting

`set_tiling_pattern` creates or patches a composition-level shared pattern resource; `createLayer` defaults true. Preserve the returned pattern ID and, when requested, the generated pattern-layer ID. The initial native pattern can contain defaults; do not assume an empty patch means a visually useful motif. Native defaults in `packages/scene-model/src/tiling.ts` include a seeded two-symbol O/D pattern, alternate direction, 7 rows, and deterministic row spacing; choose an explicit preset/patch for creative intent. Symbols are SVG vector records shared by instances. `set_tiling_pattern` edits the definition; the `pattern` layer references its ID. Rows, symbol definitions, sequence, row overrides, repeat/cycle settings and dimensions have bounded native schemas in generated capability data.

Shared lighting is a separate controller clock stored on the pattern, not the pattern's row-motion clock. `patch.lighting` is partial: absent fields preserve current controller values; `{}` creates enabled lighting with cycle based on one eighth of row cycle (bounded to at least one frame), phase 0 and intensity/glow/softness multipliers 1. Settings: `enabled`, `cycleFrames` 1..1,000,000, `phase` 0..1, `intensity`/`glow`/`softness` 0..4. Link an existing layer via `set_layer_lighting` and the returned pattern ID; link roles are `light` or `glow`, with phaseOffset 0..1, gain 0..4, and integer cyclesPerLoop 1..64. Links do not author beam geometry or controller GDD fields. Moving sweep layers need an infinite lifecycle loop; finite/per-Step loops are rejected. Controller intensity multiplies sampled opacity, while glow role also scales strength/softness of existing effects. It does not add glow. Unlink before removing the controller.

`ograf_sample_tracks` can inspect model-level effective numeric values, pattern row offsets, and linked-light source loop frames with `loopElapsedFrame`. This is deterministic model sampling, not rendered pixels or real-time playback evidence.

### Shader controls, animation, and data precedence

Shader paint is a complete single-pass WebGL2 paint on supported element slots, not arbitrary custom uniforms. A `#pragma ograf NAME slider|color|toggle|vector2 ...` declaration marks supported literal constants and creates a typed OGraf data field and native layer binding. Read `get_capabilities` → `shaderAnimationProperties` for actual exposed paths and ranges. Float/int/bool scalar properties and vec2/color components use `fill.parameters.NAME[.x|.y|.r|.g|.b|.a]` or text-only `strokePaint.parameters...`; each channel is independent. Use `set_property_track` for composition-frame keys and `set_layer_loop` plus `set_loop_property_track` for a local loop. Active keyed channels override runtime data for those channels only; unkeyed channels use supplied data/defaults. Int/bool keys hold; bool keys are 0/1. Shader `iTime` continues independently. Keep names and loop endpoints stable when controls are meant to survive edits.

Generated field linkage and numeric/native sampling can be checked without a browser. SVG-only output does not show shader pixels. Shader compile, WebGL2 output, exact selected mask pixels, and real-time/non-real-time renderer parity require browser capture and certification for the target profile. Do not infer those outcomes from a valid schema, generated field, or sample-tracks response.

### Lottie boundary

Lottie is an embedded `lottie` element with self-contained Bodymovin data, `speed` (default 1, minimum 0); the runtime maps absolute elapsed composition time to a wrapped source frame. The supported adapter is Canvas/lottie-web light, with a persistent player for real-time and rebuild/await behavior for changed non-real-time targets. Native inspection checks basic document shape, rejects nonempty segmented documents, luma mattes, external image paths and external font paths; expressions are warned and ignored. Embedded assets/glyphs are needed where paths would otherwise leave the document. Capability details define renderer backing limits/readiness.

A schema-valid Lottie record or deterministic frame-mapping helper does not prove the embedded data visibly renders. Browser capture should inspect actual pixels and warnings, test representative timestamps and backward seeks, then certify the exported target. Canvas results do not establish SVG, After Effects, HbbTV, or arbitrary host parity. This contract reports no Lottie playback execution.

### Known potential limitation

`design-kit/OGRAF_STUDIO_EXPERIENCE_REPORT.md` records ADV-001 as a source-traced potential limitation, not a reproduced defect: the rich/animated text path through `packages/ograf-runtime/src/shaderPaintMask.ts` expects a raw text first child, whereas rich/animated text uses span flow children. Synthetic mask tests cover a raw text node and do not establish the rich/animated shader glyph result. Reproduction requires the stated real-font browser test with native rich runs/text animation and inspection of actual mask pixels. No fix or runtime pass is implied here.

### Reviewed source references and operations

- Operation/property contracts: `packages/agent-tools/src/schemas.ts`, including `edit_path`, `set_layer_mask`, `set_layer_layout`, `set_layer_lighting`, `set_tiling_pattern`, `set_property_track`, `set_loop_property_track`, `set_layer_bindings`, `create_runtime_collection`, `add_layer`, `update_element`, and `set_layer_flags`.
- Operation dispatch, generated identifiers, and capability descriptions: `packages/agent-tools/src/toolRecords.ts`; transactions: `packages/authoring-core/src/operations.ts`, `session.ts`, `types.ts`.
- Native masks/paths/layout/patterns: `packages/scene-model/src/masking.ts`, `pathStretch.ts`, `pathEditing.ts`, `autoLayout.ts`, `clipping.ts`, `tiling.ts`, `patternLighting.ts`, `types.ts`.
- Shader fields and time/data behavior: `packages/scene-model/src/shaderFields.ts`, `shaderAnimation.ts`, `shaderParameters.ts`, `packages/ograf-runtime/src/renderElement.ts`, `runtimeBindings.ts`.
- Lottie validation/time mapping: `packages/scene-model/src/lottie.ts`; runtime renderer: `packages/ograf-runtime/src/GraphicElement.ts`, `mediaPaintRendering.ts`; capability profile: `packages/agent-tools/src/toolRecords.ts`.
- Generated source contract: `design-kit/generated/FIELD_GUIDE.md`, `source-types.json`, `capabilities.json`, `mcp-contracts.json`.
- Authoring refs: `skills/ograf-authoring/references/path-editing.md`, `shaders-and-patterns.md`, `shared-lighting.md`, `tool-workflows.md`, `runtime-boundaries.md`.
- Potential text-mask note: `design-kit/OGRAF_STUDIO_EXPERIENCE_REPORT.md`, ADV-001.

## Data-sized normalized reveal: verified native recipe

For a reveal whose distance follows the current label width, use a hug-sized rectangle as an alpha-mask source and animate two adjacent gradient-stop offsets together from 0 to 1 to 0. Keep the source and its measurement text `isVisible:true`, and hide their painting through native mask-only flags. Bind the helper and visible label to the same field and packaged font. Give source and plate matching padding and minimum width; do not animate their width, because hug layout resolves it from content. Mask the visible plate and label with that source.

Boundary: these checks establish the focused native recipe in the recorded Chromium/runtime. They do not approve replacing a pilot's composition, establish reference fidelity, validate live-editor adoption, or certify every renderer/profile. Preserve those independent gates.
