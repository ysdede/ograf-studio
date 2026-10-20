# CompiledLayer field decision draft

This file records a proposed status for each `CompiledLayer` field.

**Done when:** Root approves each signature-bound decision and reference in the canonical decision report.

Draft only. These entries are not approved baseline decisions. The current `inventoryCompiledFields`
output produces the signatures below. That output covers `CompiledLayer` in
`packages/ograf-types/src/descriptor.ts`. A signature change requires review. The test and guide
references are source pointers. They do not certify that a packaged renderer, browser, or production
export was executed.

## Decisions

Each decision records one `CompiledLayer` member. Each decision names its options and its proposed
status.

### `id`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48`
- **Evidence:**
  - `compileDescriptor.ts` copies `layer.id`.
  - `compiledLayerContract.test.ts` checks identity on its ordinary child.
  - `VISUAL_STRUCTURE_GUIDE.md` describes layers and hierarchy.
- **Limits:**
  - Does not establish downstream identity stability across editing sessions.

### `isVisible`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `d9358f2df4553513583d3bda391b9b12259cf9f7a3e3d84560a8145c2ab1acfa`
- **Evidence:**
  - `compileDescriptor.ts` copies visibility.
  - The fixture checks the factory default `true`.
  - `VISUAL_STRUCTURE_GUIDE.md` describes layer visibility.
- **Limits:**
  - No runtime visibility sampling assertion here.

### `blendMode`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `103eee87083de8cfed0b2e7394704c63c3a93bb0618103fb6616f8e9fb05186c`
- **Evidence:**
  - `compileDescriptor.test.ts` asserts `multiply`.
    - Test title: "compiles only clipping parent relationships and preserves gradient paint"
  - `PAINT_AND_EFFECTS_GUIDE.md` documents blend modes.
- **Limits:**
  - Does not verify browser compositing or every blend mode.

### `element`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `aaa6cb4798312f1732ea40ef268f6687d7114c27ab523304f19ced4cd7898ac7`
- **Evidence:**
  - `compileDescriptor.ts` resolves media, shader migration, assets, and patterns.
  - `compileDescriptor.test.ts` has focused assertions.
    - Test title: "preserves shader source and playback controls in the compiled and exported descriptor"
    - Test title: "compiles Media Cues and materializes the active video source onto its target layer"
    - Test title: "compiles only clipping parent relationships and preserves gradient paint"
  - `ELEMENTS_GUIDE.md` describes native element authoring.
- **Limits:**
  - The cited fixtures cover specialized transforms only.
  - This draft makes no exhaustive element-family claim.

### `effects`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `aee2e140d2d9d7801d12ff50f7431bed8278be62e50069e863acedd8d2327e5b`
- **Evidence:**
  - `compileDescriptor.test.ts` checks blur and shadow enablement.
    - Test title: "carries layer effects into the runtime descriptor"
  - `PAINT_AND_EFFECTS_GUIDE.md` documents effect authoring.
- **Limits:**
  - Does not cover every ordered effect-stack branch or renderer output.

### `keyframes`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `295bcf4253ba4f24ef96a91773196e3346e1b2edb6270e65e0ff0b5c5f50f8fc`
- **Evidence:**
  - `compiledLifecycleContract.test.ts` asserts key identities, frames, transforms, easing, and authored order.
    - Test title: "projects pose and property keys independently of lifecycle frames"
  - `TIMELINE_AND_MOTION_GUIDE.md` covers pose keys.
- **Limits:**
  - This draft makes no exhaustive transform interpolation or runtime seeking claim.

### `animationTracks`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `75276a90241740fff79ee741759df1988f798e8e0fd6e35abcba4e03e77660eb`
- **Evidence:**
  - The same lifecycle fixture asserts sorted independent property keys.
  - It also asserts custom curve retention.
  - `compileDescriptor.test.ts` has a focused assertion.
    - Test title: "preserves independent property keys and custom curves in the runtime descriptor"
- **Limits:**
  - The new focused fixture asserts only the `x` track.
  - It does not exercise every animatable property.

### `loop`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `6eceda6ff187a8ea35acbe60ec679af7549b7175e9cccabc818358d1fb5a5486`
- **Evidence:**
  - `compileDescriptor.ts` clones clip, activation and tracks, or emits null.
  - `compiledLayerContract.test.ts` asserts the absent-value null default.
  - `TIMELINE_AND_MOTION_GUIDE.md` describes local clips.
- **Limits:**
  - The new fixture does not assert a populated loop copy.
  - Runtime loop execution is outside this candidate's claim.

### `lighting`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `b648f1a966e28b59189c879521ca5e589d5af06f633d4c3e9fc4e8809ab01fbb`
- **Evidence:**
  - `compileDescriptor.ts` resolves a link's pattern definition.
  - `packages/ograf-runtime/src/patternLighting.test.ts` passes `compileDescriptor(c).layers[0]` into runtime sampling.
    - Test title: "synchronizes original curves and glow while leaving row offsets and paint intact"
  - `ADVANCED_RENDERING_GUIDE.md` documents pattern lighting.
- **Limits:**
  - The cited assertion exercises the compiled descriptor downstream.
  - It does not directly compare the resolved `lighting.definition` object.
  - This draft adds no new direct assertion here.

### `bindings`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `c2e334a243a7b5a80fb0695acd0885e59ff3135e05247921b4d3e8f6053cb7a3`
- **Evidence:**
  - `compileDescriptor.test.ts` tests field ID to `dataKey`.
  - The same test removes a missing field.
  - The same test covers multiple bindings.
  - `DATA_AND_BINDINGS_GUIDE.md` explains IDs and public keys.
- **Limits:**
  - Does not prove live binding application in the packaged runtime.

### `binding`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `unsupported-internal`
- **Signature SHA-256:** `4aed870847d655bfeb16c2cc209d7464311cce0f55a6581f7ef45650e386d7a4`
- **Evidence:**
  - A descriptor comment labels this data as legacy editor output before document v11.
  - `packages/scene-model/src/migrations.test.ts` proves source reference to migration normalization.
    - Test title: "migrates the legacy singular layer binding into the ordered binding list"
  - Runtime and export adapters retain a compatibility fallback.
  - The current compiler writes plural `bindings` only.
- **Limits:**
  - This singular output member represents no current native editor authoring input.
  - Do not request this member in templates.
  - Compatibility use is not a claim that this compiler emits it.

### `visualRules`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `fe44ecf3d07c1783ddecfe21c1c6d52e3de8c2bfe0962fdf1786cd4eda119e37`
- **Evidence:**
  - `compiledVisualRulesContract.test.ts` checks field ID resolution, conditions, and options.
  - It checks pruning for missing fields and omitted guide targets.
  - `RULES_AND_ACTIONS_GUIDE.md` describes authoring.
- **Limits:**
  - Does not verify runtime event timing or action execution.

### `clipParentId`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `6a9805786b7f9bd848789a9e10fb73cb731b9ae1360c8406f72f56a1480000af`
- **Evidence:**
  - `compiledLayerContract.test.ts` checks the clipping relation is kept.
  - It checks an ordinary relation is null.
  - `compileDescriptor.test.ts` also asserts the clipping ID.
    - Test title: "compiles only clipping parent relationships and preserves gradient paint"
  - `VISUAL_STRUCTURE_GUIDE.md` distinguishes clipping from grouping.
- **Limits:**
  - This draft makes no mask or clipping pixel output claim.

### `layoutParentId`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `70502cc602722db8eddc8418b010561d746defc0e15be67bc6ff5360de95525d`
- **Evidence:**
  - `compiledLayerContract.test.ts` checks the active flow parent is retained.
  - It checks a direction `none` parent is null.
  - Existing `compileDescriptor.test.ts` checks the active parent.
    - Test title: "retains only active Auto layout parent relationships for runtime flow"
  - `REPETITION_AND_LAYOUT_GUIDE.md` covers flow layout.
- **Limits:**
  - No runtime layout geometry assertion in this compiler fixture.

### `autoLayout`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `393d693155438eedb33795723469698a64639f1ca909ec1d248d29a3496d0b1c`
- **Evidence:**
  - `compiledLayerContract.test.ts` verifies direction and numeric normalization.
  - The normalization maps `2.6` to `3` and `3.4` to `3`.
  - The existing active-layout compiler test checks authored flow settings.
- **Limits:**
  - This is compiler projection and normalization evidence.
  - It is not proof of all flow arrangements or renderer geometry.

### `updateTransition`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `c27f2699a9b18a8edad4d6a6f57cfe63859f0e5fd9164cf72deabb0417323fd5`
- **Evidence:**
  - `compiledLayerContract.test.ts` verifies the compiler fallback when the native property is absent.
  - The fallback value is `{ style: 'inherit', durationFrames: 0, distance: 24 }`.
  - `TIMELINE_AND_MOTION_GUIDE.md` describes update transitions.
- **Limits:**
  - No populated transition conversion or runtime animation assertion in this fixture.

### `motionPath`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `ae9303a735574ddb15148e1df4bd5d039e32d3a20b6aff4ab8dd07ee8fe5ca65`
- **Evidence:**
  - `compiledLayerContract.test.ts` verifies a path with an existing source is retained.
  - It verifies a missing source becomes null.
  - `TIMELINE_AND_MOTION_GUIDE.md` describes motion paths.
- **Limits:**
  - Does not verify path-following runtime sampling or path geometry.

### `isMaskOnly`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `bfb1443a1b8ac5687f4c6038b4eb1413d48866fc0c4d02ceeca428384ff0dece`
- **Evidence:**
  - `compiledLayerContract.test.ts` checks the default value false.
  - It checks an explicit value true.
  - `ADVANCED_RENDERING_GUIDE.md` documents mask-only layers.
- **Limits:**
  - No renderer suppression behavior is asserted here.

### `mask`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `c44671a0d5f9845e8aeec6eb6c7dec5c4502ae3397e3f554282f2272eb3f0038`
- **Evidence:**
  - `compiledLayerContract.test.ts` checks the null default.
  - It checks preservation of a populated alpha mask record.
  - `ADVANCED_RENDERING_GUIDE.md` describes masks.
- **Limits:**
  - Does not prove alpha or path matte rendering.
  - Does not prove source existence validation.

### `collectionItem`

- **Options:** `compiler-managed-output`, `unsupported-internal`
- **Proposed status:** `compiler-managed-output`
- **Signature SHA-256:** `d2b370e5b77294db443228dd2c83319a3038280bb092832ae8dbfca6c115c04a`
- **Evidence:**
  - This member is runtime expansion metadata.
  - It is not a native layer authoring value.
  - `packages/ograf-runtime/src/runtimeCollections.ts` adds it.
  - `packages/ograf-runtime/src/runtimeCollections.test.ts` asserts expanded slot identity and offset.
    - Test title: "creates bounded item-major layers with remapped clipping, paths, and offsets"
  - `compiledLayerContract.test.ts` checks ordinary compiler output omits it.
  - `REPETITION_AND_LAYOUT_GUIDE.md` describes native prototype authoring.
- **Limits:**
  - `compileDescriptor` does not emit it for a normal layer.
  - The runtime helper test is not browser or production execution evidence.

## Review limits

- The compiled layer is a projected public representation.
- The compiler does not copy some native authoring fields as independent members.
- Those fields are general `parentId`, `groupId`, and constraints.
- Specialized relations appear above.
- `binding` is an explicit legacy declaration for older descriptors.
- The current compiler's native authoring path uses ordered `bindings`.
- Migration normalizes old singular input.
- `collectionItem` describes expanded runtime rows.
- Do not promote `collectionItem` to an author-fill instruction.
- This list is a review map and a proposed classification only.
- Root must approve signature-bound decisions and references in the canonical decision report.
- Root does that approval separately.
