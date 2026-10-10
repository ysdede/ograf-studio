# Compiled graphic descriptor decision draft

This draft proposes `compiler-managed-output` for all 18 `CompiledGraphicDescriptor` fields.

**Done when:** the reader knows the proposed decision, its evidence and its boundary for each of the 18 fields.

This document is a draft. It changes no coverage baseline, decision file, schema or canonical source.
The compiler derives this package contract from native `Composition`, `Asset`, `MediaCue`, `RuntimeCollectionDefinition`, lifecycle, layer and `CustomActionDefinition` inputs.
Authors must not duplicate the compiled descriptor in a design template.
Every signature hash was captured with current `inventoryCompiledFields` over `packages/ograf-types/src/descriptor.ts`.

Compiler source: `packages/codegen/src/compileDescriptor.ts`.
Top-level projection occurs in the returned descriptor.
The cited compiler and runtime suites test focused nested conversion.
Guides describe native authoring and semantic boundaries.
Vitest source references are not live browser evidence or production certification.

## Composition settings and optional arrays

Guide: `design-kit/VISUAL_STRUCTURE_GUIDE.md`, composition and paint-order sections.
Guide: `design-kit/ASSETS_AND_MEDIA_GUIDE.md`, font and media sections.
New fixture: `packages/codegen/src/compiledGraphicContract.test.ts`, "projects composition settings and asset dependencies with empty optional collections."
That fixture checks all settings, queue fallback and font resource projection.
It also checks empty optional arrays, lifecycle list derivation and empty custom actions.
It does not prove an exported font file exists.
It does not prove an exported font file renders.

| Identity | Signature SHA-256 | Exact assertion and limit |
| --- | --- | --- |
| `CompiledGraphicDescriptor.width` | `49aac30ba1b8344a3871c171e2e54a5b40e978c60937b43f6b9f292c694df2d8` | New fixture asserts 1440 from the source composition. `compileDescriptor.test.ts` has the test "carries composition settings through to the descriptor." That test checks width 1280. These are source values only, not rendered canvas pixels. |
| `CompiledGraphicDescriptor.height` | `c0107887812a2113a34b39451b28b58d464c9ae5ddf8093ad4524b33a1d177c2` | New fixture asserts 900. The existing composition-settings test checks 720. Neither proves browser viewport sizing. |
| `CompiledGraphicDescriptor.backgroundColor` | `070f58ec3ca6fb5fcddaff6809803b6b2efa1be8aa8db849be4baf971814d054` | New fixture asserts the descriptor retains `#101820`. No color rendering claim. |
| `CompiledGraphicDescriptor.frameRate` | `8cdcaf6bbd4fa5668e2d9b50412956d2d0a73a0afabac0483a3cd2b20fca0dae` | New fixture asserts 30. The existing composition-settings test asserts 50. They cover compiler projection, not actual scheduler frequency. |
| `CompiledGraphicDescriptor.updateTransitionFrames` | `b6b00545f356f0d1a3659927c2655c40e7833995644754b745e3de711b20df01` | New fixture asserts that the compiler projects 9. Runtime interruption timing remains unverified. |
| `CompiledGraphicDescriptor.updateInterruption` | `f8c5386952c062f54149db9c24da8493d05c94e29c080481aeac32d8c82d00c0` | New fixture deliberately supplies missing legacy input (`undefined`). It asserts the compiler default `'queue'`. It does not exercise runtime queue/replace timing. |
| `CompiledGraphicDescriptor.fonts` | `95b82f8f5be6ea994e32390d5217fa9bac4aeaeaedcf910adb93faba61a798f3` | New fixture asserts one font descriptor derived from a font Asset. That descriptor includes family, source, MIME and face metadata, and a license link. `packages/ograf-runtime/src/documentFonts.test.ts` checks face registration descriptors. `packages/codegen/src/exportedResources.test.ts` covers exported asset paths. The new compiler assertion does not read packaged font bytes. It does not prove glyph rendering. |
| `CompiledGraphicDescriptor.mediaCues` | `b83b0a96c8503a4741b63c18635416195b71fdab05ebd1ab8f0173d0f7cd8ed6` | New fixture asserts empty cue output on a composition without cues. `compileDescriptor.test.ts` has the test "compiles Media Cues and materializes the active video source onto its target layer." That test asserts asset URL resolution in compiled cue data and materialized fill. `packages/codegen/src/exportedResources.test.ts` has the test "packages Media Cue sources once and resolves them in the exported descriptor." That test checks export rewriting. No media decode or audio timing claim. |
| `CompiledGraphicDescriptor.layers` | `007abdd9a028865a72c39ea7892be7bb60c22df3f06344cf17bcedb8f4217de2` | New fixture asserts the empty list when no native layers exist. `compileDescriptor.test.ts` has the test "excludes guide layers from the compiled output." That test checks guide pruning. `compiledCollectionContract.test.ts` checks prototype layers move under collection output. Other compiler tests cover concrete layer members. They do not cover every member at top level. |
| `CompiledGraphicDescriptor.collections` | `67ac2099cc3d026639fa1df7c55101fe83a706a5b85570e5562af9bb3beaa9c5` | New fixture asserts an empty list when no collections are authored. `packages/codegen/src/compiledCollectionContract.test.ts` asserts full collection option projection and prototype selection. `packages/ograf-runtime/src/runtimeCollections.test.ts` covers bounded expansion and row selection. No browser layout or fit claim. |
| `CompiledGraphicDescriptor.paintOrder` | `c24a9d2d496b204a84bb80b8e3680fda8cd4f1dee122061cc2f4b702793dfe61` | New fixture asserts empty output when no layers or collections exist. `compiledCollectionContract.test.ts` asserts mixed ordinary-layer and collection ordering. That ordering has one collection entry at the prototype position. It does not establish browser compositing. |

## Lifecycle and action projections

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, "Lifecycle ruler."
Custom action guidance: `design-kit/RULES_AND_ACTIONS_GUIDE.md`, "Custom action payload, duration, and skipAnimation."
New fixture `packages/codegen/src/compiledLifecycleContract.test.ts` has the test "derives lifecycle positions and projects transition/action identities for the runtime."
That test checks exact keyframe, transition and action projections.
It also checks the derived positions.
Its other test checks independent layer-key and property tracks.
Those tracks are nested fields, not descriptor top-level arrays.

| Identity | Signature SHA-256 | Exact assertion and limit |
| --- | --- | --- |
| `CompiledGraphicDescriptor.keyframes` | `fd4e473a28f17796ec54769e78ba1e8a6971942494c7345b363207ad4566fab6` | New lifecycle compiler test asserts exact start, step and end IDs, roles and cumulative frame positions. Existing `compileDescriptor.test.ts` has the test "compiles explicit lifecycle boundaries separately from pausable steps." That test asserts the step list, step count and frames `[0,10,30]`. These are compiler fixtures, not runtime playback. |
| `CompiledGraphicDescriptor.transitions` | `76cf00edad76a962e4436c4fe619630e305b7e83b269c3ea43d605858e83bccf` | New lifecycle test asserts exact endpoints, durations and easing. It includes the omission of native transition IDs. It does not prove rendered transition curves. |
| `CompiledGraphicDescriptor.stepKeyframeIds` | `ee2679f6527c825eea3aa09e2035cd9de9ac3c272b6905e0c6cddab4da20d55d` | New graphic fixture derives the default Step ID from its composition. It asserts that default Step ID. Existing explicit lifecycle test asserts a named Step ID. The zero-step test asserts an empty list. No navigation event proof. |
| `CompiledGraphicDescriptor.stepCount` | `83fa66426354ff3fdff9ca1f04960c5f674559d3a2d27e9b516cc88a3a1f86a0` | New fixture asserts 1. `compileDescriptor.test.ts` has the test "supports an explicit zero-step graphic." That test asserts 0. These cover projection and count cases only. |
| `CompiledGraphicDescriptor.startKeyframeId` | `8f0aefbc85b5f0a5c18140614814bb14321dd3ef79c9affbb51943752691af64` | New graphic fixture asserts the first native Start ID. Existing explicit lifecycle test also checks the start boundary ID. The test "rejects a descriptor without both lifecycle boundaries" separately covers invalid boundary rejection. |
| `CompiledGraphicDescriptor.endKeyframeId` | `6df092f0b7d2885aaad209886919ca8109322a0997c6782f32b04da978cf2484` | New fixture asserts the native End ID. Existing explicit lifecycle test checks that End ID. The boundary rejection test covers its absence. No stop-scheduling proof. |
| `CompiledGraphicDescriptor.customActions` | `1f1af4032f670b7b85ba0b95cbaf20856eec5fbdeca02a9860da3dcbbb37c511` | New fixture asserts empty output with no actions. `compiledLifecycleContract.test.ts` asserts action ID, action name and zero duration. `compileDescriptor.test.ts` has the test "publishes typewriter replay duration on its OGraf custom action." It has the test "carries a word reveal preset and its replay duration into playout." Both tests check positive text-derived durations. Loop-derived and media-derived action durations remain a separate source assertion gap. |

## Evidence boundary

`compileDescriptor` generates optional descriptor members as empty arrays for absent fonts, cues, layers, collections and paint-order entries.
`updateInterruption` falls back to `queue`.
New fixture assertions are source compilation checks.
Specialized codegen and runtime tests provide narrower field-family assertions as named above.
No cited test proves current browser appearance or live-editor timing.
No cited test proves imported-package reimport equivalence.
No cited test proves actual font decoding or media decoding.
No cited test proves released-build behavior.
No creative template field is warranted for the compiled descriptor.
Operators author source composition settings, assets, cues, layers, collections, lifecycle and actions through native interfaces.
