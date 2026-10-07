# Lifecycle compiled-field decision draft

Draft only; this file does not update `FIELD_COVERAGE_RESULT.json`. These 19 fields are compiled output, not values an operator should duplicate into a design template. The canonical authoring source is the scene-model `Composition`/`Layer` lifecycle and animation data. `compileDescriptor` converts that source into the runtime contract. The hashes below bind each proposed decision to the current AST field signature from `FIELD_COVERAGE_RESULT.json`.

Status proposed for every listed identity: `compiler-managed-output`. That classification means the compiled representation is generated from native authoring inputs; it does not mean runtime behavior is proved. Repository test references below identify source assertions, not a test run or production evidence. The run captured for this draft is limited to the new compiler test and the codegen TypeScript check.

## `CompiledLayerPropertyKeyframe` (5)

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, section “Lifecycle ruler” (absolute frames, independent property tracks, destination easing, optional Bezier curve). Source: `packages/codegen/src/compileDescriptor.ts`, `compileLayer.animationTracks` maps resolved property keys and spreads each key into output.

| Identity | Signature SHA-256 | Concrete test assertion and limit |
| --- | --- | --- |
| `CompiledLayerPropertyKeyframe.id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | `packages/codegen/src/compiledLifecycleContract.test.ts`, “projects pose and property keys independently of lifecycle frames,” asserts exact sorted output IDs `x-early`, `x-late`. The older `compileDescriptor.test.ts` fixture had IDs but did not assert them. |
| `CompiledLayerPropertyKeyframe.frame` | `538fe670060b6fa20cc272578e6a35a06d02c6079c85c0c5e0d6e29ea1310636` | The new test asserts property frames `[5, 24]` from deliberately reversed source order, exercising resolver sorting. Frames are distinct from lifecycle positions `[0, 12, 30]`; it does not cover all property families. |
| `CompiledLayerPropertyKeyframe.value` | `75616d83538956ea1a92fdce20999b64f8f2d158355ec6ca48f38702ced8ec36` | The new test asserts values `33` and `640` in sorted output; this is one explicit x-track fixture, not every animation property. |
| `CompiledLayerPropertyKeyframe.easing` | `e11f6716895e2e91eca2d4a4c3af8cf5ece53304bb353c1e727cb588ba688d37` | The new test asserts `quad-out` and `linear` on corresponding output keys. It does not exercise runtime interpolation. |
| `CompiledLayerPropertyKeyframe.curve` | `c4accfb64e6c1180df7bd1712af61b83f7b639c051b892eb9982ed5c74fed9ad` | The new test asserts the complete curve on `x-late` and its association with that key; it does not establish browser interpolation. |

## `CompiledLayerKeyframe` (4)

Guides: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, “Lifecycle ruler”; `design-kit/VISUAL_STRUCTURE_GUIDE.md`, layer transform authoring. Source: `packages/codegen/src/compileDescriptor.ts`, `compileLayer.keyframes` projects each native layer pose key.

| Identity | Signature SHA-256 | Concrete test assertion and limit |
| --- | --- | --- |
| `CompiledLayerKeyframe.id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | `packages/codegen/src/compiledLifecycleContract.test.ts`, “projects pose and property keys independently of lifecycle frames,” asserts exact output IDs `pose-late` and `pose-early` in authored order. Existing `compileDescriptor.test.ts` uses IDs but does not assert them. |
| `CompiledLayerKeyframe.frame` | `538fe670060b6fa20cc272578e6a35a06d02c6079c85c0c5e0d6e29ea1310636` | The new test asserts `[21, 3]`, distinct from lifecycle boundaries; it documents that the compiler projection preserves authored pose-key order. The older test checks frames `[2, 19]`. |
| `CompiledLayerKeyframe.transform` | `8171f8e27a48b215a289cc6cf951d3fe46997a01deb81f253f8e887d86fe9104` | The new test compares full output transforms with native key transforms after `createLayerKeyframe` normalization. The codegen projection itself is a direct pass-through; this does not claim compile-time normalization. |
| `CompiledLayerKeyframe.easing` | `e11f6716895e2e91eca2d4a4c3af8cf5ece53304bb353c1e727cb588ba688d37` | The new test asserts exact `ease-out`/`quad-in` association with both output poses. The older test separately checks the second key easing. Neither establishes rendered interpolation. |

## `CompiledKeyframe` (3)

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, “Lifecycle ruler” and “Lifecycle and property-key surgery.” Source: `packages/codegen/src/compileDescriptor.ts`, `computeKeyframeFrames` supplies cumulative frame positions; step/start/end projections use the resulting role/IDs.

| Identity | Signature SHA-256 | Concrete test assertion and limit |
| --- | --- | --- |
| `CompiledKeyframe.id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | New `packages/codegen/src/compiledLifecycleContract.test.ts`, “derives lifecycle positions and projects transition/action identities for the runtime” asserts exact start/step/end IDs. It does not prove ID uniqueness outside this fixture. |
| `CompiledKeyframe.frame` | `538fe670060b6fa20cc272578e6a35a06d02c6079c85c0c5e0d6e29ea1310636` | New test asserts cumulative `[0, 11, 34]`. Existing `packages/codegen/src/compileDescriptor.test.ts`, “compiles explicit lifecycle boundaries separately from pausable steps,” asserts `[0, 10, 30]`. These are compiler fixtures, not playback timing. |
| `CompiledKeyframe.role` | `1226ab0176909803e2b69e4f0450d0d8a2bd7b9c6ce8b971a370d2a58d6357e9` | New test asserts all three `start`, `step`, and `end` roles in the output. Existing lifecycle test separately checks step IDs/count and start/end IDs. No live playout claim. |

## `CompiledTransition` (4)

Guide: `design-kit/TIMELINE_AND_MOTION_GUIDE.md`, “Lifecycle ruler” and “Set transition timing.” Source: `packages/codegen/src/compileDescriptor.ts`, top-level transition projection deliberately omits the native transition ID.

| Identity | Signature SHA-256 | Concrete test assertion and limit |
| --- | --- | --- |
| `CompiledTransition.fromKeyframeId` | `1e22358a6500589478e77a6e70c652c77f412b8114364e003ea121eae2f4d01c` | New `packages/codegen/src/compiledLifecycleContract.test.ts` asserts exact source selector on each projected transition. It tests a two-transition fixture only. |
| `CompiledTransition.toKeyframeId` | `106983e589b032729ebc17cdfdc2277c5d44cc0c76729e7a9c6e94429d497e71` | Same exact projection assertion checks both destination selectors. It does not exercise invalid/missing references; validation is separate. |
| `CompiledTransition.durationFrames` | `aed8d904efff15292329fa03cfe00720cdf6a14eb4974d12a9df40a4aea522d5` | Same test asserts `11` and `23`; compiled keyframe positions show those durations accumulate. Not a browser clock measurement. |
| `CompiledTransition.easing` | `e11f6716895e2e91eca2d4a4c3af8cf5ece53304bb353c1e727cb588ba688d37` | Same test asserts `ease-in` and `ease-out` survive projection. It does not prove the runtime's visual easing curve. |

## `CompiledCustomActionRef` (3)

Guide: `design-kit/RULES_AND_ACTIONS_GUIDE.md`, “Custom action payload, duration, and skipAnimation.” Source: `packages/codegen/src/compileDescriptor.ts`, `customActions` maps `actionId` to public `id`, copies `name`, and derives the maximum linked text/loop/media duration.

| Identity | Signature SHA-256 | Concrete test assertion and limit |
| --- | --- | --- |
| `CompiledCustomActionRef.id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | New `packages/codegen/src/compiledLifecycleContract.test.ts` asserts `actionId: take-live` becomes public `id: take-live`; fixture's editor-internal definition ID is different. Existing compiler test action fixtures assert public IDs for typewriter/word-reveal actions. No event-dispatch proof from this compiler test. |
| `CompiledCustomActionRef.name` | `5926229d7a2fefdf6466fc8cbdb96eff8012f3f2d476a42931bf72d0634edd54` | New test asserts the authored name `Take live` is present in the compiled ref. Existing typewriter/reveal tests do not assert action name. This is source compilation evidence only. |
| `CompiledCustomActionRef.durationFrames` | `aed8d904efff15292329fa03cfe00720cdf6a14eb4974d12a9df40a4aea522d5` | New test asserts zero for an unlinked declared action. `packages/codegen/src/compileDescriptor.test.ts`, “publishes typewriter replay duration on its OGraf custom action” and “carries a word reveal preset and its replay duration into playout,” assert positive text-animation-derived durations (18 and 16). These do not cover loop- or media-cue-derived duration branches. |

## Review boundary

The guide references describe native authoring, units, and intended semantics. The compiler tests prove only their fixture assertions; they do not prove current runtime/browser scheduling, visual easing, export/reimport fidelity, or a production release. The new key assertions consume `createLayerKeyframe` output, whose factory normalizes its transform, and an intentionally reversed property track, whose `getResolvedLayerAnimationTracks` path sorts keys. `compileDescriptor` does not otherwise normalize pose transforms or explicitly authored property values/easing/curve. The exact lifecycle projection test also checks transition serialization and custom-action ID/name. No creative template field is required for these compiled outputs; authors edit upstream lifecycle, pose/property keys, transitions, and `CustomActionDefinition` through native scene authoring.
