# Timeline and Motion authoring guide

This guide describes OGraf Studio 0.22.0 authoring behavior from the supplied development source. Its frame units, native operations, and runtime boundaries are part of the contract. It does not certify browser playback, live-editor scheduling, reimport fidelity, or a released build.

## timelineMotion

### Lifecycle ruler

A composition has one ordered lifecycle: `Start`, one or more `Step` states, then `End`. Only Steps are pausable OGraf states; transitions connect adjacent states. Transition durations are integer frames at the composition's `frameRate`. The first state starts at frame 0 and each following state's frame is the cumulative duration of transitions before it. Map requested seconds to the frame ruler by computing `seconds * frameRate`; preserve the exact fractional result while deciding intent. If the request names a specific sampled instant, choose the nearest frame; if motion must finish no later than a deadline, use floor; if it must cover at least a duration, use ceil. Record the chosen integer and rounding rule. For example, 0.48 s at 25 fps maps exactly to frame 12. A frame value is not a timecode or a millisecond value.

Generic property tracks use absolute composition frames and belong to one layer and one property. Keys are independently timed, sorted by frame, and evaluated between keys. The destination key controls incoming easing; a custom cubic Bezier curve on that key overrides its named preset. Core tracks retain at least one key. Do not assume every named preset is monotonic: back and elastic easing may overshoot. Width and height remain positive under authoring validation.

| Intent                          | Native operation          | Required values                                                                            |
| ------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------ |
| Set one absolute key            | `set_property_key`        | layer ID, property, nonnegative integer frame, finite numeric value; optional easing/curve |
| Replace/merge an absolute track | `set_property_track`      | layer ID, property, nonempty key list; optional `replace` (defaults true)                  |
| Change easing on a key          | `set_property_key_easing` | layer ID, property, existing property-key ID, easing; optional curve or null to clear      |
| Remove a key                    | `remove_property_key`     | layer ID, property, existing key ID; rejected if it would remove the last key              |
| Set transition timing           | `set_transition`          | existing transition ID; optional nonnegative integer frame duration and easing             |

For `set_property_key`, `frame` is clamped to the current composition range by the core. Track-setting operations also resolve frames against that range and reject duplicate resolved frames. `set_transition` changes lifecycle ruler positions but never retimes property keys. Existing absolute keys stay at their old frame numbers, even when a Step moves or the keys fall after the new End; the operation emits warnings for keys aligned with moved lifecycle frames or outside the new composition duration. Review those warnings and deliberately move/rewrite affected keys with a separate property-track operation. Do not treat successful transition editing as a motion-preserving retime. Runtime `goToTime()` and scheduled replay still need target-runtime evidence.

### Lifecycle references and holds

Design-kit batches address objects symbolically. Names resolve to the current session's native IDs
at each batch boundary, before any operation in that batch runs — create an object in an earlier
batch than the batch that references it. The complete vocabulary:

`$layer:<name>`, `$field:<key>`, `$pattern:<name>`, `$component:<name>`, `$timeline:<name>`,
`$collection:<name>`, `$cue:<name>`, `$token:<key>`, `$group:<name>`, `$step:<index>`,
`$transition:<index>`, `$anchor:start`, `$anchor:end`, and `$keyframe:<name>` for a uniquely named
keyframe. Every reference is a `$prefix:value` string, and any `$prefix:value` string must resolve:
an unknown or misspelled reference fails immediately instead of reaching the MCP as a literal.

Use `$anchor:start`, `$anchor:end` or `$keyframe:<name>` to address Start and End. They carry no
`$step:` index, so without these aliases a package cannot name them at all.

The lifecycle ruler is a cumulative chain of transition durations: each state sits at the sum of the
durations before it, and `set_transition` is what positions it. Setting `$transition:0..n` to 28, 18
and 24 gives Start 0, first Step 28, last Step 46, End 70. A `move_lifecycle_keyframe` whose frame
contradicts that chain does not survive, so set the transition durations and then read the resulting
`transitionFrames` out of the validation report instead of assuming a move landed. Keys left behind
by a lifecycle edit are listed in `operationWarnings`; review them and re-key deliberately.

`retime_animation_phase` (`phase`: `in`, `on-air`, `out`) retimes the corresponding transition
duration. It does not reposition Step or End keyframes, so it cannot create or remove a hold on its
own.

`set_property_track` rejects multiple keys that resolve to one frame. Input frames map onto the
lifecycle ruler, so two distinct input frames can land on the same resolved frame, and a key placed
past the last Step can collapse onto `End`. Place keys inside the intended step window.

## Animate In and Animate Out

`set_layer_motion` bakes a preset into ordinary `x`, `y`, `opacity`, and (where applicable) `blur` tracks. It needs Start, at least one Step, and End. In occupies Start through the first Step; Out occupies the last Step through End. The first Step's pose for In and last Step's pose for Out are preserved. Duration is integer frames and must fit entirely in its window. Slide distance is composition pixels. Direction is left/right/up/down for Slide and Fly. Focus requires the layer's built-in blur effect. Fade needs no direction. The default inward/outward easing is cubic-out/cubic-in.

Applying a preset replaces the selected side's keys for the properties it writes inside that side's window. It can overwrite hand-authored animation in that window. Inspect the tracks first. `spec: null` clears that side's motion to a hold/cut. Preset metadata is authoring-only; exported behavior is the baked tracks.

## Local loop clips

`set_layer_loop` creates or updates a layer-local clip. Its `durationFrames` is a positive integer, keys use local frames `0..durationFrames`, `phaseOffsetFrames` is an integer, and `repeatCount` is a positive integer or null for infinite repetition. Activation is exactly one of:

- `{ "type": "lifecycle" }`: follow the composition lifecycle clock.
- `{ "type": "step", "stepKeyframeId": "..." }`: activate at a real Step keyframe ID.
- `{ "type": "customAction", "customActionId": "..." }`: activate from a declared custom action ID.

`set_loop_property_track` writes a nonempty property track on that local ruler; it is not an absolute composition track. `remove_layer_loop` deletes the clip. Shortening a clip below any existing key is rejected atomically. Keep infinite-loop endpoints visually seamless when the loop is visible at wrap. Local loop evaluation shares the deterministic OGraf clock; do not infer proof from mutable browser timer ticks or let a loop trigger lifecycle actions itself.

## Update transitions and interruption

Composition `updateTransitionFrames` is measured in composition frames. `updateInterruption` selects `queue` or `replace`. Each layer separately stores `updateTransition` style (`inherit`, `none`, `crossfade`, or a directional slide), duration, and distance. Update transitions concern `updateAction` data changes; they are not Start/Step/End transitions and do not create lifecycle states. The runtime chooses changed bound layers by top-level data root key, so sibling nested bindings can animate together. `updateAction` shallow-merges top-level values; a supplied nested object replaces that whole object. Send the complete nested object when sibling values must persist. Runtime interruption timing and layer locality require playback evidence.

## Motion paths and grouping

A motion-path link is layer data (`sourceLayerId`, normalized `progress` 0..1, `orientToPath`, `offsetX`, `offsetY`) and applies to a target layer. The source must provide an editable path with at least two points. Path points are mapped through source dimensions, transform origin, and rotation; target offset is in composition pixels. `motionPathProgress` is an animatable property, so animate it with the generic per-property track operations. The sampler approximates cubic path length using 24 subdivisions per segment. Static sampling/unit tests do not establish editor or browser rendered fidelity.

Keep organizational concepts distinct: `groupId`/persistent canvas groups affect group-aware authoring operations; `parentId` clipping only masks direct children; timeline folders are editor-only organization; neither a timeline folder nor canvas group adds an OGraf lifecycle state or makes layer animation tracks shared. Layers keep their own keys and paint/runtime order.

## Fillable request card

Use [`templates/timeline-motion-fields.template.json`](templates/timeline-motion-fields.template.json) as the human-input card. It separates intent from the raw operation payloads in [`templates/timeline-motion-scenario.template.json`](templates/timeline-motion-scenario.template.json); the card is not a scene DSL.

Fields include the scene/composition identity, frame rate and desired time-to-frame inputs, target layer IDs, lifecycle landmarks and transitions, properties and units, easing or curve, preset side/style/direction/distance, local-loop activation/duration/repeat behavior, update-transition policy, motion-path source/target/progress, and expected warnings. IDs are supplied by a current native project read; do not invent them. Conditional fields apply only when their corresponding operation is chosen. The native Zod schemas in `packages/agent-tools/src/schemas.ts` and authoring types in `packages/authoring-core/src/types.ts` are authoritative for payload shape.

## Evidence boundary and reviewed operations

Reviewed native operations: `set_composition` (frame rate/global update settings), `set_transition`, `set_layer_layout` (per-layer update transition, motion-path link, group and parent IDs), `set_layer_motion`, `set_property_key`, `set_property_track`, `set_property_key_easing`, `remove_property_key`, `set_layer_loop`, `set_loop_property_track`, `remove_layer_loop`, `stagger_property_track`, and `duplicate_group` (offset handling). There is no separate `set_layer_motion_path`; use `set_layer_layout.motionPath` for the link and property-track operations for `motionPathProgress`. Duplicate-group frame offsets fail atomically if any shifted key leaves the composition; they do not clamp. Recheck the current operation catalog before use.

The authored-source evidence is supported by tests of native atomic authoring and numeric scene-model sampling in `scripts/design-kit/timeline-motion.test.ts`. The linked lower-third evidence now measures public non-realtime scheduling and seeks on the exact retained ZIP, including IN geometry and direct scheduled STOP. It does not establish real-time or target broadcast timing, interruption behavior, reference motion approval, or every operation above. Actual editorial UI export/reimport evidence is linked separately in reports/fixed-editorial-execution-summary-20261002.json; those sampled comparisons do not certify every motion feature.

## Lifecycle and property-key surgery

Lifecycle keyframe IDs are stable selectors. Rename changes the label only and rejects a blank name. `move_lifecycle_keyframe` moves a non-initial keyframe by changing adjacent transition durations; the request is rounded and clamped to the legal interval that preserves at least one frame per adjacent transition. It does not move layer property keys at the old frame. Inspect returned warnings: keys can remain at the old authored frame, and moving End earlier can strand keys beyond the new composition end. `remove_lifecycle_step` accepts only role `step`; it deletes adjacent transitions and inserts a replacement transition whose duration is their sum, preserving the outgoing easing when available. Property keys at the removed step's former frame remain authored and trigger a warning. Start and End cannot be removed through this operation.

`retime_animation_phase` supports `in`, `on-air`, `out`, and `entire`. It scales transition durations and layer animation keys in the selected interval, shifts later keys when the interval length changes, and returns a warning with the count of retimed property keys. Read warnings and inspect the compiled descriptor after retiming; do not assume the operation only alters lifecycle transition timing.

Source: `packages/agent-tools/src/schemas.ts` (lifecycle operations around 561–587); `packages/authoring-core/src/operations.ts` (around 1045–1115); `packages/scene-model/src/lifecycleRetime.ts`; `packages/scene-model/src/animationRetime.ts`; tests: `packages/scene-model/src/animationRetime.test.ts` and `scripts/design-kit/native-surgery.test.ts`.

`move_property_key` identifies one layer, native animatable property, and keyframe ID. The requested composition frame is normalized by `frameInComposition`; moving onto a frame already occupied by another key on that same property track fails atomically. Successful moves sort the track and synchronize the aggregate key representation. It does not move keys on other properties. Verify both native tracks and compiled `animationTracks` after a move.

Source: `packages/agent-tools/src/schemas.ts` (`move_property_key` around 1240); `packages/authoring-core/src/operations.ts` (around 2248–2270); `scripts/design-kit/native-surgery.test.ts`.

Retiming rounds absolute keys to integer frames. Distinct authored poses or property keys can collapse onto the same frame during compression, producing `validation.valid:false`. The native-surgery regression reproduces this with a seeded pose at frame 30 and an opacity endpoint at 32 compressed to frame 1. Run a dry-run and inspect validation before apply; choose a feasible duration or deliberately redesign the keys. The builder rejects invalid dry-run results before applying. The regression separately verifies a valid 32-to-64-frame retime and unchanged local authored keys when removing a Step. This is a model/compilation test, not playback evidence.

## Scheduled STOP is an action transition

A plain composition-frame capture or `sample_tracks(frame)` does not execute an operator action schedule. Current `stopAction` snapshots the current source pose and End pose, then interpolates directly between them. It deliberately avoids passing through later Step states. Intermediate per-property keys on the authored OUT ruler are therefore not guaranteed to control the scheduled STOP pose. For each property, the last key at or before End supplies the easing/curve for the whole direct transition. See `GraphicElement.ts` direct lifecycle transition and schedule paths, and `loopRendering.ts` incomingProgress/interpolateCompiledLayerVisualState.

Declare the intended STOP behavior before authoring: direct endpoint interpolation, or a requirement to preserve intermediate authored OUT poses. The latter needs an explicitly verified supported route or a recorded product gap; authoring those keys alone is insufficient. Record the action schedule, source and target states, duration, requested timestamp and normalized action progress. A nominal composition-frame label is neither an observed internal cursor nor an oracle for the final direct-transition DOM. Do not substitute current implementation behavior for approved motion intent.

### Public STOP and authored OUT phases

The direct exit deliberately skips intervening global Step states. Its endpoint interpolation also discards interior property phases. Do not promise phased OUT from a valid track/model alone, substitute sequential host calls as an undocumented workaround, or claim a motion gate passed from settled End transparency. A correction must preserve intermediate-Step skipping, live loop exit, skipAnimation, updates, repeated/backward seek and public realtime/scheduled action behavior. The regression fixture is retained outside default test discovery until a tested correction can make it pass.

### Authored final-Step OUT correction — 2026-10-02

### Fresh authored OUT package: UI adoption and numeric track parity — 2026-10-02

### Capture a transition while its public API call is pending

The verified native lower-third runtime resolves playAction and stopAction after their transitions finish. If a recorder awaits that response and then waits to capture a midpoint, it records a settled frame. Start the call without awaiting its completion in the browser, retain its pending/result/error state and start/end performance timestamps, capture while pending, then await completion and validate the response. Keep the observer bounded and record dropped samples.

For new designs, use the [reusable realtime matte probe](BROWSER_PROBE.md). It verifies exact retained native inputs, keeps each attempt distinct, and records pending transition captures plus valid updates on black/white/checker. Historical workspace recipes remain artifact-specific evidence. Video cadence, visual approval and representative footage are separate gates.

## Primary text reveal: clip controller and measured aperture

If the brief requires a clip reveal, opacity tracks alone do not fulfill it. Use a native transparent rectangle with `clipChildren:true`, assign the intended text child’s `parentId` to that controller, and animate the controller aperture with ordinary property tracks. Keep the child’s authored font, textbox, baseline and binding intact. The declared direction, timing/easing and HOLD/OUT behavior require their own reference authority. The design-kit `$layer:` aliases resolve to returned stable native IDs; direct MCP callers must use actual IDs.

Inspect three distinct representations: `.ogs` child `parentId` and parent `clipChildren`; compiled child `clipParentId`; rendered child `clipPath`. They are not interchangeable fields. Compare both authoring topology and recompiled export topology. Verify the clip is partially closed during reveal and fully clear at HOLD, then inspect pixels for glyph bearings, baseline shifts and intentional clipping.

A transparent controller’s measured DOMRect can be integer-sized while the child’s sampled mask path is fractional (score diagnostic F14:87px controller bounds versus86.559px mask extent). The collector reads DOMRect directly; this is not report formatting. Check mask extent against sampled clip transforms with the path’s0.001px serialization precision, and retain controller DOM bounds separately. Native/imported raster equality verifies that pair’s output; it does not prove source-motion fidelity or frame-accurate scheduling.

Fill `clipRevealRequirements` in the [motion input card](templates/timeline-motion-fields.template.json) whenever the brief specifies a clip/mask reveal. Assign one requirement ID per target, reference and approval status, direction/anchor, opacity policy and prohibited alternatives. This is a conditional human decision/review gate; the input card is not parsed as native scene data and does not enforce choreography automatically. Map each completed entry to native operations plus explicit topology, track and rendered evidence before calling the requirement satisfied.

### Creating a controller before linking children

Design-kit symbolic references resolve at the start of each batch. If a controller is newly
created in batch1, assign child `parentId: "$layer:controller-name"` in batch2. The controller
must already exist before that second batch is resolved. Creating and referencing it inside
one batch fails with `Unresolved design reference`; moving only the operation later in the
same batch does not help. Raw MCP callers instead retain the creation result's native ID and
use it in the next request. Declare `advancedRendering` as `used` when using native parent clipping.

A [worked raw-native IN/HOLD/OUT recipe](templates/clip-reveal-operation.template.json)
and [selector, lifecycle and batch instructions](templates/CLIP_REVEAL_RECIPE.md) are available.
Replace every native-ID placeholder and geometry/frame value deliberately. The scenario wrapper
is documentation; send only the supported request fields to MCP. The example itself is not a
production design or evidence of visual fidelity.
