# Lifecycle compiled-field decision draft

This draft records the proposed compiled status and evidence for 19 lifecycle fields.

**Done when:** a reviewer accepts or rejects every proposed decision in this draft.

Draft only; this file does not update `FIELD_COVERAGE_RESULT.json`.
Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.

These 19 fields are compiled output.
An operator must not duplicate these fields into a design template.
The canonical authoring source is the scene-model `Composition`/`Layer` lifecycle and animation data.
`compileDescriptor` converts that source into the runtime contract.
The hashes below bind each proposed decision to the current AST field signature.
That signature comes from `FIELD_COVERAGE_RESULT.json`.

The status proposed for every listed identity is `compiler-managed-output`.
That classification means the compiler generates the representation from native authoring inputs.
It does not mean that runtime behavior is proved.
The repository test references below identify source assertions, not a test run.
They do not identify production evidence.
The run captured for this draft covers the new compiler test and the codegen TypeScript check only.

## `CompiledLayerPropertyKeyframe` (5)

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, section "Lifecycle ruler".
That section covers absolute frames, independent property tracks, destination easing, and an optional Bezier curve.
Source: `packages/codegen/src/compileDescriptor.ts`.
`compileLayer.animationTracks` maps resolved property keys.
The code spreads each key into the output.

| Identity                               | Signature SHA-256                                                  | Concrete test assertion and limit                                                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CompiledLayerPropertyKeyframe.id`     | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | `packages/codegen/src/compiledLifecycleContract.test.ts`, test "projects pose and property keys independently of lifecycle frames", asserts exact sorted output IDs `x-early` and `x-late`. The older `compileDescriptor.test.ts` fixture had IDs. That fixture did not assert them. |
| `CompiledLayerPropertyKeyframe.frame`  | `538fe670060b6fa20cc272578e6a35a06d02c6079c85c0c5e0d6e29ea1310636` | The new test asserts property frames `[5, 24]` from deliberately reversed source order. This exercises resolver sorting. Frames are distinct from lifecycle positions `[0, 12, 30]`. The test does not cover all property families.                                                  |
| `CompiledLayerPropertyKeyframe.value`  | `75616d83538956ea1a92fdce20999b64f8f2d158355ec6ca48f38702ced8ec36` | The new test asserts values `33` and `640` in sorted output. This is one explicit x-track fixture, not every animation property.                                                                                                                                                     |
| `CompiledLayerPropertyKeyframe.easing` | `e11f6716895e2e91eca2d4a4c3af8cf5ece53304bb353c1e727cb588ba688d37` | The new test asserts `quad-out` and `linear` on corresponding output keys. The test does not exercise runtime interpolation.                                                                                                                                                         |
| `CompiledLayerPropertyKeyframe.curve`  | `c4accfb64e6c1180df7bd1712af61b83f7b639c051b892eb9982ed5c74fed9ad` | The new test asserts the complete curve on `x-late`. The test asserts the curve association with that key. The test does not establish browser interpolation.                                                                                                                        |

## `CompiledLayerKeyframe` (4)

Guides: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, section "Lifecycle ruler".
Guides: `design-kit/VISUAL_STRUCTURE_GUIDE.md`, layer transform authoring.
Source: `packages/codegen/src/compileDescriptor.ts`.
`compileLayer.keyframes` projects each native layer pose key.

| Identity                          | Signature SHA-256                                                  | Concrete test assertion and limit                                                                                                                                                                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CompiledLayerKeyframe.id`        | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | `packages/codegen/src/compiledLifecycleContract.test.ts` runs the test "projects pose and property keys independently of lifecycle frames". That test asserts exact output IDs `pose-late` and `pose-early` in authored order. Existing `compileDescriptor.test.ts` uses IDs. That test does not assert them. |
| `CompiledLayerKeyframe.frame`     | `538fe670060b6fa20cc272578e6a35a06d02c6079c85c0c5e0d6e29ea1310636` | The new test asserts `[21, 3]`, distinct from lifecycle boundaries. It documents that the compiler projection preserves authored pose-key order. The older test checks frames `[2, 19]`.                                                                                                                      |
| `CompiledLayerKeyframe.transform` | `8171f8e27a48b215a289cc6cf951d3fe46997a01deb81f253f8e887d86fe9104` | The new test compares full output transforms with native key transforms after `createLayerKeyframe` normalization. The codegen projection is a direct pass-through. This does not claim compile-time normalization.                                                                                           |
| `CompiledLayerKeyframe.easing`    | `e11f6716895e2e91eca2d4a4c3af8cf5ece53304bb353c1e727cb588ba688d37` | The new test asserts exact `ease-out`/`quad-in` association with both output poses. The older test separately checks the second key easing. Neither test establishes rendered interpolation.                                                                                                                  |

## `CompiledKeyframe` (3)

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, sections "Lifecycle ruler" and "Lifecycle and property-key surgery".
Source: `packages/codegen/src/compileDescriptor.ts`.
`computeKeyframeFrames` supplies cumulative frame positions.
The step, start, and end projections use the resulting role and IDs.

| Identity                 | Signature SHA-256                                                  | Concrete test assertion and limit                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CompiledKeyframe.id`    | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | New `packages/codegen/src/compiledLifecycleContract.test.ts` runs the test "derives lifecycle positions and projects transition/action identities for the runtime". That test asserts exact start, step, and end IDs. It does not prove ID uniqueness outside this fixture. |
| `CompiledKeyframe.frame` | `538fe670060b6fa20cc272578e6a35a06d02c6079c85c0c5e0d6e29ea1310636` | The new test asserts cumulative `[0, 11, 34]`. Existing `packages/codegen/src/compileDescriptor.test.ts` runs "compiles explicit lifecycle boundaries separately from pausable steps". That test asserts `[0, 10, 30]`. These are compiler fixtures, not playback timing.   |
| `CompiledKeyframe.role`  | `1226ab0176909803e2b69e4f0450d0d8a2bd7b9c6ce8b971a370d2a58d6357e9` | The new test asserts all three `start`, `step`, and `end` roles in the output. The existing lifecycle test separately checks step IDs and count. That test also checks start and end IDs. The record makes no live playout claim.                                           |

## `CompiledTransition` (4)

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, sections "Lifecycle ruler" and "Set transition timing".
Source: `packages/codegen/src/compileDescriptor.ts`.
The top-level transition projection deliberately omits the native transition ID.

| Identity                            | Signature SHA-256                                                  | Concrete test assertion and limit                                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CompiledTransition.fromKeyframeId` | `1e22358a6500589478e77a6e70c652c77f412b8114364e003ea121eae2f4d01c` | New `packages/codegen/src/compiledLifecycleContract.test.ts` asserts an exact source selector on each projected transition. That test covers a two-transition fixture only. |
| `CompiledTransition.toKeyframeId`   | `106983e589b032729ebc17cdfdc2277c5d44cc0c76729e7a9c6e94429d497e71` | The same exact projection assertion checks both destination selectors. The test does not exercise invalid or missing references. Validation is separate.                    |
| `CompiledTransition.durationFrames` | `aed8d904efff15292329fa03cfe00720cdf6a14eb4974d12a9df40a4aea522d5` | The same test asserts `11` and `23`. The compiled keyframe positions show that those durations accumulate. This is not a browser clock measurement.                         |
| `CompiledTransition.easing`         | `e11f6716895e2e91eca2d4a4c3af8cf5ece53304bb353c1e727cb588ba688d37` | The same test asserts that `ease-in` and `ease-out` survive projection. The test does not prove the runtime visual easing curve.                                            |

## `CompiledCustomActionRef` (3)

Guide: `design-kit/RULES_AND_ACTIONS_GUIDE.md`, Step 5 "Define a custom action".
Source: `packages/codegen/src/compileDescriptor.ts`.
`customActions` maps `actionId` to the public `id`.
The code copies `name`.
The code derives the maximum linked text, loop, or media duration.

| Identity                                 | Signature SHA-256                                                  | Concrete test assertion and limit                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CompiledCustomActionRef.id`             | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | New `packages/codegen/src/compiledLifecycleContract.test.ts` asserts that `actionId: take-live` becomes public `id: take-live`. The fixture editor-internal definition ID is different. Existing compiler test action fixtures assert public IDs for typewriter and word-reveal actions. This compiler test gives no event-dispatch proof.                                                                                                                               |
| `CompiledCustomActionRef.name`           | `5926229d7a2fefdf6466fc8cbdb96eff8012f3f2d476a42931bf72d0634edd54` | The new test asserts that the authored name `Take live` is present in the compiled ref. Existing typewriter and reveal tests do not assert action name. This is source compilation evidence only.                                                                                                                                                                                                                                                                        |
| `CompiledCustomActionRef.durationFrames` | `aed8d904efff15292329fa03cfe00720cdf6a14eb4974d12a9df40a4aea522d5` | The new test asserts zero for an unlinked declared action. `packages/codegen/src/compileDescriptor.test.ts` runs "publishes typewriter replay duration on its OGraf custom action". It also runs "carries a word reveal preset and its replay duration into playout". Both tests assert positive text-animation-derived durations, `18` and `16`. These tests do not cover loop-derived duration branches. These tests do not cover media-cue-derived duration branches. |

## Review boundary

The guide references describe native authoring, units, and intended semantics.
The compiler tests prove their fixture assertions only.
They do not prove current runtime or browser scheduling.
They do not prove visual easing.
They do not prove export or reimport fidelity.
They do not prove a production release.
The new key assertions consume `createLayerKeyframe` output.
That factory normalizes its transform.
The new key assertions also consume an intentionally reversed property track.
The `getResolvedLayerAnimationTracks` path sorts the keys.
`compileDescriptor` does not otherwise normalize pose transforms.
It does not normalize explicitly authored property values, easing, or curve.
The exact lifecycle projection test also checks transition serialization.
That test also checks the custom-action ID and name.
No creative template field is required for these compiled outputs.
Authors edit upstream lifecycle, pose keys, property keys, transitions, and `CustomActionDefinition`.
Authors make those edits through native scene authoring.
