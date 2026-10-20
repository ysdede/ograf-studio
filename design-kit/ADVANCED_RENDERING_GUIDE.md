# Advanced rendering contract

<a id="advancedRendering"></a>

This human-facing contract states the native advanced rendering features of OGraf Studio 0.22.0.

**Done when:** a reader can name each advanced feature, its exact parameters and its evidence limit.

## Step 1 — Use the authoritative sources

- [ ] 1.1 The native MCP operation schemas stay authoritative.
- [ ] 1.2 `design-kit/generated/FIELD_GUIDE.md` stays authoritative.
- [ ] 1.3 `design-kit/generated/source-types.json` stays authoritative.
- [ ] 1.4 `design-kit/generated/capabilities.json` stays authoritative.
- [ ] 1.5 `design-kit/generated/mcp-contracts.json` stays authoritative.
- [ ] 1.6 Those four generated files come from the same source digest.
- [ ] 1.7 The accompanying fields card records creative intent.
- [ ] 1.8 The fields card is not a second scene DSL or an alternate operation schema.

## Step 2 — Edit paths and nine-slice stretching

- [ ] 2.1 `edit_path` converts supported rectangle/ellipse/path geometry.
- [ ] 2.2 `edit_path` also edits a static path anchor or handle.
- [ ] 2.3 Read `ograf_inspect_scene.pathEditing` first.
- [ ] 2.4 Point actions need the exact returned `d` in `edit.expectedD`.
- [ ] 2.5 Point actions need zero-based contour and node indices.
- [ ] 2.6 These indices can change after an insert or a remove. - If it fails: read the indices again after the edit.
- [ ] 2.7 Geometry edits affect the whole animation, not one isolated frame.
- [ ] 2.8 Conversion keeps compatible identity, transforms, paint, effects, links and loops.
- [ ] 2.9 Conversion obeys documented corner-token and rounded-parent clipping constraints.
- [ ] 2.10 This is not vertex morphing.
- [ ] 2.11 It is not text-outline conversion.
- [ ] 2.12 It is not image tracing.
- [ ] 2.13 It is not pattern-symbol editing.
- [ ] 2.14 It is not Lottie decomposition.
- [ ] 2.15 Path `stretchInsets:{left,right,top,bottom}` defines source edge bands for nine-slice resize.
- [ ] 2.16 Edge bands keep their source pixel sizes while the center stretches.
- [ ] 2.17 Normalize and clamp the bands against the viewBox dimensions.
- [ ] 2.18 `stretchInsets` is a path element property.
- [ ] 2.19 Consider `stretchInsets` only for frame/background assets with appropriate interior geometry.
- [ ] 2.20 Inspect the actual path viewBox and insets before a resize.
- [ ] 2.21 This property does not make an image or pattern into an editable vector.

## Step 3 — Mask a layer

- [ ] 3.1 `set_layer_mask` uses `sourceLayerId`, or the exact source name at the MCP boundary.
- [ ] 3.2 `set_layer_mask` uses `mode:"alpha"|"path"`.
- [ ] 3.3 `set_layer_mask` uses `inverted`.
- [ ] 3.4 `set_layer_mask` uses `hideSource`, which defaults to true.
- [ ] 3.5 `sourceLayerId:null` detaches the mask.
- [ ] 3.6 Alpha masks use the source alpha.
- [ ] 3.7 Path masks use geometric path content.
- [ ] 3.8 Path masks ignore source paint and effects.
- [ ] 3.9 Inversion reverses the mask.
- [ ] 3.10 `hideSource:true` sets `source.isMaskOnly`.
- [ ] 3.11 `isMaskOnly` keeps the source available as a mask source.
- [ ] 3.12 `isVisible:false` disables the source output and source role.
- [ ] 3.13 Detaching a mask does not automatically restore visibility.
- [ ] 3.14 Use `set_layer_flags` when the source must paint again.

## Step 4 — Check the mask-source rules

- [ ] 4.1 A mask source must exist in the same composition.
- [ ] 4.2 A mask source must not be a guide or an unsupported element kind.
- [ ] 4.3 A mask source cannot be the target itself.
- [ ] 4.4 A mask source cannot form a dependency cycle.
- [ ] 4.5 The source and the target share runtime-collection prototype ownership.
- [ ] 4.6 Both must sit outside collections, or inside the same prototype.
- [ ] 4.7 Shader and media-rendered sources cannot supply alpha masks.
- [ ] 4.8 Geometric path mode is the alternative when supported.
- [ ] 4.9 Text, image-sequence and Lottie are unsupported as mask sources.
- [ ] 4.10 Layer removal must account for consumers first. - If it fails: check the source against steps 4.1 to 4.6.

## Step 5 — Set layout and parent clipping

- [ ] 5.1 `set_layer_layout.parentId` establishes a transform parent.
- [ ] 5.2 Parent transform edits cascade to descendants.
- [ ] 5.3 `clipChildren` clips direct children to the parent's animated, rotation-aware bounds/radius.
- [ ] 5.4 Clipping is a separate relationship from masks.
- [ ] 5.5 Parent IDs must refer to an existing layer.
- [ ] 5.6 A parent ID cannot self-parent or introduce a cycle.
- [ ] 5.7 Auto-layout and canvas constraints are additional independent layout behavior.
- [ ] 5.8 Inspect native layer state before combining them with parent clipping.

## Step 6 — Create a procedural tiling pattern

- [ ] 6.1 `set_tiling_pattern` creates or patches a composition-level shared pattern resource.
- [ ] 6.2 `createLayer` defaults to true.
- [ ] 6.3 Preserve the returned pattern ID.
- [ ] 6.4 Preserve the generated pattern-layer ID when requested.
- [ ] 6.5 The initial native pattern can contain defaults.
- [ ] 6.6 Do not assume an empty patch means a visually useful motif.
- [ ] 6.7 Native defaults live in `packages/scene-model/src/tiling.ts`.
- [ ] 6.8 Those defaults include a seeded two-symbol O/D pattern.
- [ ] 6.9 They include alternate direction, 7 rows and deterministic row spacing.
- [ ] 6.10 Choose an explicit preset or patch for creative intent.
- [ ] 6.11 Symbols are SVG vector records shared by instances.
- [ ] 6.12 `set_tiling_pattern` edits the definition.
- [ ] 6.13 The `pattern` layer references that ID.
- [ ] 6.14 Rows, symbol definitions, sequence, row overrides, repeat/cycle settings and dimensions have bounded native schemas in generated capability data.

## Step 7 — Link shared lighting

- [ ] 7.1 Shared lighting is a separate controller clock stored on the pattern.
- [ ] 7.2 It is not the pattern's row-motion clock.
- [ ] 7.3 `patch.lighting` is partial: absent fields keep current controller values.
- [ ] 7.4 `{}` creates enabled lighting.
- [ ] 7.5 That lighting uses a cycle of one eighth of the row cycle.
- [ ] 7.6 The cycle is bounded to at least one frame.
- [ ] 7.7 That lighting uses phase 0 and intensity/glow/softness multipliers of 1.
- [ ] 7.8 The settings are `enabled`.
- [ ] 7.9 `cycleFrames` ranges from 1 to 1,000,000.
- [ ] 7.10 `phase` ranges from 0 to 1.
- [ ] 7.11 `intensity`, `glow` and `softness` range from 0 to 4.
- [ ] 7.12 Link an existing layer with `set_layer_lighting` and the returned pattern ID.
- [ ] 7.13 Link roles are `light` or `glow`.
- [ ] 7.14 A link has `phaseOffset` 0..1, `gain` 0..4 and integer `cyclesPerLoop` 1..64.
- [ ] 7.15 Links do not author beam geometry or controller GDD fields.
- [ ] 7.16 A moving sweep layer needs an infinite lifecycle loop.
- [ ] 7.17 The runtime rejects finite and per-Step loops.
- [ ] 7.18 Controller intensity multiplies sampled opacity.
- [ ] 7.19 The glow role also scales strength and softness of existing effects.
- [ ] 7.20 The glow role does not add glow.
- [ ] 7.21 Unlink before removing the controller.

## Step 8 — Sample tracks without a browser

- [ ] 8.1 `ograf_sample_tracks` can inspect model-level effective numeric values.
- [ ] 8.2 It can inspect pattern row offsets.
- [ ] 8.3 It can inspect linked-light source loop frames with `loopElapsedFrame`.
- [ ] 8.4 This is deterministic model sampling.
- [ ] 8.5 It is not rendered pixels or real-time playback evidence.

## Step 9 — Control a shader and its data precedence

- [ ] 9.1 Shader paint is a complete single-pass WebGL2 paint on supported element slots.
- [ ] 9.2 It is not arbitrary custom uniforms.
- [ ] 9.3 A `#pragma ograf NAME slider|color|toggle|vector2 ...` declaration marks supported literal constants.
- [ ] 9.4 The declaration creates a typed OGraf data field.
- [ ] 9.5 The declaration creates a native layer binding.
- [ ] 9.6 Read `get_capabilities` → `shaderAnimationProperties` for actual exposed paths and ranges.
- [ ] 9.7 Float/int/bool scalar properties and vec2/color components use `fill.parameters.NAME[.x|.y|.r|.g|.b|.a]`.
- [ ] 9.8 Text-only stroke properties use `strokePaint.parameters...`.
- [ ] 9.9 Each channel is independent.
- [ ] 9.10 Use `set_property_track` for composition-frame keys.
- [ ] 9.11 Use `set_layer_loop` plus `set_loop_property_track` for a local loop.
- [ ] 9.12 Active keyed channels override runtime data for those channels only.
- [ ] 9.13 Unkeyed channels use supplied data or defaults.
- [ ] 9.14 Integer and boolean keys hold.
- [ ] 9.15 Boolean keys are 0 or 1.
- [ ] 9.16 Shader `iTime` continues independently.
- [ ] 9.17 Keep names and loop endpoints stable when controls must survive edits.

## Step 10 — Respect the shader evidence limits

- [ ] 10.1 You can check generated field linkage and numeric/native sampling without a browser.
- [ ] 10.2 SVG-only output does not show shader pixels.
- [ ] 10.3 Shader compile, WebGL2 output, exact selected mask pixels and real-time parity require browser capture.
- [ ] 10.4 Non-real-time renderer parity also requires browser capture.
- [ ] 10.5 Those checks require certification for the target profile.
- [ ] 10.6 Do not infer those outcomes from a valid schema or a generated field.
- [ ] 10.7 Do not infer them from a sample-tracks response.

## Step 11 — Use the Lottie element

- [ ] 11.1 Lottie is an embedded `lottie` element with self-contained Bodymovin data.
- [ ] 11.2 The element has `speed`, default 1 and minimum 0.
- [ ] 11.3 The runtime maps absolute elapsed composition time to a wrapped source frame.
- [ ] 11.4 The supported adapter is Canvas/lottie-web light.
- [ ] 11.5 Real-time playback uses a persistent player.
- [ ] 11.6 Changed non-real-time targets use a rebuild and await behavior.
- [ ] 11.7 Native inspection checks the basic document shape.
- [ ] 11.8 It rejects nonempty segmented documents.
- [ ] 11.9 It rejects luma mattes.
- [ ] 11.10 It rejects external image paths and external font paths.
- [ ] 11.11 It warns on expressions and ignores them.
- [ ] 11.12 Embedded assets and glyphs are needed where paths would otherwise leave the document.
- [ ] 11.13 Capability details define renderer backing limits and readiness.

## Step 12 — Respect the Lottie evidence limits

- [ ] 12.1 A schema-valid Lottie record does not prove the embedded data visibly renders.
- [ ] 12.2 A deterministic frame-mapping helper does not prove visible rendering.
- [ ] 12.3 Browser capture inspects actual pixels and warnings.
- [ ] 12.4 Test representative timestamps and backward seeks.
- [ ] 12.5 Then certify the exported target.
- [ ] 12.6 Canvas results do not establish SVG, After Effects, HbbTV or arbitrary host parity.
- [ ] 12.7 This contract reports no Lottie playback execution.

## Step 13 — Treat ADV-001 as an untested limitation

- [ ] 13.1 `design-kit/OGRAF_STUDIO_EXPERIENCE_REPORT.md` records ADV-001 as a source-traced potential limitation. - Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- [ ] 13.2 ADV-001 is not a reproduced defect.
- [ ] 13.3 The rich/animated text path runs through `packages/ograf-runtime/src/shaderPaintMask.ts`.
- [ ] 13.4 That path expects a raw text first child.
- [ ] 13.5 Rich/animated text uses span flow children.
- [ ] 13.6 Synthetic mask tests cover a raw text node.
- [ ] 13.7 They do not establish the rich/animated shader glyph result.
- [ ] 13.8 Reproduction requires the stated real-font browser test.
- [ ] 13.9 That test uses native rich runs and text animation.
- [ ] 13.10 It requires inspection of actual mask pixels.
- [ ] 13.11 This contract implies no fix and no runtime pass.

## Step 14 — Build the verified data-sized normalized reveal

- [ ] 14.1 Use this for a reveal whose distance follows the current label width.
- [ ] 14.2 Use a hug-sized rectangle as an alpha-mask source.
- [ ] 14.3 Animate two adjacent gradient-stop offsets together from 0 to 1 to 0.
- [ ] 14.4 Keep the source and its measurement text `isVisible:true`.
- [ ] 14.5 Hide their painting through native mask-only flags.
- [ ] 14.6 Bind the helper and the visible label to the same field and packaged font.
- [ ] 14.7 Give the source and the plate matching padding and minimum width.
- [ ] 14.8 Do not animate their width, because hug layout resolves it from content.
- [ ] 14.9 Mask the visible plate and label with that source.

## Step 15 — Respect the reveal boundary

- [ ] 15.1 These checks establish the focused native recipe in the recorded Chromium/runtime.
- [ ] 15.2 They do not approve replacing a pilot's composition.
- [ ] 15.3 They do not establish reference fidelity.
- [ ] 15.4 They do not validate live-editor adoption.
- [ ] 15.5 They do not certify every renderer or profile.
- [ ] 15.6 Preserve those independent gates.

## Source references

- Operation/property contracts: `packages/agent-tools/src/schemas.ts`, including `edit_path`, `set_layer_mask`, `set_layer_layout`, `set_layer_lighting`, `set_tiling_pattern`, `set_property_track`, `set_loop_property_track`, `set_layer_bindings`, `create_runtime_collection`, `add_layer`, `update_element` and `set_layer_flags`.
- Operation dispatch, generated identifiers and capability descriptions: `packages/agent-tools/src/toolRecords.ts`; transactions: `packages/authoring-core/src/operations.ts`, `session.ts`, `types.ts`.
- Native masks/paths/layout/patterns: `packages/scene-model/src/masking.ts`, `pathStretch.ts`, `pathEditing.ts`, `autoLayout.ts`, `clipping.ts`, `tiling.ts`, `patternLighting.ts`, `types.ts`.
- Shader fields and time/data behavior: `packages/scene-model/src/shaderFields.ts`, `shaderAnimation.ts`, `shaderParameters.ts`, `packages/ograf-runtime/src/renderElement.ts`, `runtimeBindings.ts`.
- Lottie validation/time mapping: `packages/scene-model/src/lottie.ts`; runtime renderer: `packages/ograf-runtime/src/GraphicElement.ts`, `mediaPaintRendering.ts`; capability profile: `packages/agent-tools/src/toolRecords.ts`.
- Generated source contract: `design-kit/generated/FIELD_GUIDE.md`, `source-types.json`, `capabilities.json`, `mcp-contracts.json`.
- Authoring refs: `skills/ograf-authoring/references/path-editing.md`, `shaders-and-patterns.md`, `shared-lighting.md`, `tool-workflows.md`, `runtime-boundaries.md`. - The first four exist in this workspace. - Only `runtime-boundaries.md` is absent here. Four other kit documents cite it; none can open it.
- Potential text-mask note: `design-kit/OGRAF_STUDIO_EXPERIENCE_REPORT.md`, ADV-001. - Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
