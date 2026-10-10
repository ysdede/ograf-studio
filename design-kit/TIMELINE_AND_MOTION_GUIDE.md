# Timeline and motion authoring guide

This file gives the OGraf Studio 0.22.0 timeline and motion rules from the supplied development source.

**Done when:** you authored the lifecycle, tracks, loops and motion settings through the Studio MCP and reviewed every returned warning.

## Contract boundary

- [ ] 1. Treat the frame units, native operations and runtime boundaries as part of the contract.
- [ ] 2. Do not treat this guide as certification of browser playback, live-editor scheduling, reimport fidelity or a released build.

## timelineMotion

### Lifecycle ruler

- [ ] 3. Give each composition one ordered lifecycle.
      - The order is `Start`, one or more `Step` states, then `End`.
      - Only `Step` states are pausable OGraf states.
      - Transitions connect adjacent states.
- [ ] 4. Set each transition duration to an integer frame count at the composition's `frameRate`.
- [ ] 5. Start the first state at frame 0.
      - Each following state's frame is the sum of transition durations before it.
- [ ] 6. Map requested seconds to the frame ruler.
      - Compute `seconds * frameRate`.
      - Keep the exact fractional result while you decide the intent.
- [ ] 7. Choose the frame from the request intent.
      - For a named sampled instant: use the nearest frame.
      - For motion that must finish by a deadline: use floor.
      - For motion that must cover at least a duration: use ceil.
      - Record the chosen integer and the rounding rule.
- [ ] 8. Check the mapping example.
      - 0.48 s at 25 fps maps exactly to frame 12.
- [ ] 9. Treat a frame value as neither a timecode nor a millisecond value.
- [ ] 10. Keep generic property tracks on absolute composition frames.
      - One track belongs to one layer and one property.
- [ ] 11. Time keys independently, sort them by frame, and evaluate between keys.
      - The destination key controls the incoming easing.
      - A custom cubic Bezier curve on that key overrides its named preset.
- [ ] 12. Keep at least one key on every core track.
- [ ] 13. Do not assume every named preset is monotonic.
      - Back and elastic easing can overshoot.
- [ ] 14. Keep width and height positive.
      - Authoring validation enforces this.
- [ ] 15. Use `set_property_key` to set one absolute key.
      - Run: call `set_property_key` through the Studio MCP.
      - Supply the layer ID, the property, a nonnegative integer frame and a finite numeric value.
      - Supply an optional easing or curve.
- [ ] 16. Use `set_property_track` to replace or merge an absolute track.
      - Run: call `set_property_track` through the Studio MCP.
      - Supply the layer ID, the property and a nonempty key list.
      - Supply an optional `replace` flag. It defaults to true.
- [ ] 17. Use `set_property_key_easing` to change the easing on a key.
      - Run: call `set_property_key_easing` through the Studio MCP.
      - Supply the layer ID, the property, an existing property-key ID and the easing.
      - Supply an optional curve, or null to clear the curve.
- [ ] 18. Use `remove_property_key` to remove a key.
      - Run: call `remove_property_key` through the Studio MCP.
      - Supply the layer ID, the property and an existing key ID.
      - If it fails: the operation rejects a removal of the last key.
- [ ] 19. Use `set_transition` to set transition timing.
      - Run: call `set_transition` through the Studio MCP.
      - Supply an existing transition ID.
      - Supply an optional nonnegative integer frame duration and easing.
- [ ] 20. Know that the core clamps a `set_property_key` `frame` to the current composition range.
- [ ] 21. Know that track-setting operations resolve frames against that range.
      - They reject duplicate resolved frames.
- [ ] 22. Remember that `set_transition` changes lifecycle ruler positions. It never retimes property keys.
- [ ] 23. Keep existing absolute keys at their old frame numbers.
      - A Step move does not change them.
      - Keys that fall after the new End also stay put.
- [ ] 24. Read the warnings from that operation.
      - It warns for keys aligned with moved lifecycle frames.
      - It warns for keys outside the new composition duration.
- [ ] 25. Review those warnings and move or rewrite the affected keys.
      - Use a separate property-track operation.
- [ ] 26. Do not treat successful transition editing as a motion-preserving retime.
- [ ] 27. Treat runtime `goToTime()` and scheduled replay as unproven.
      - They need target-runtime evidence.

### Lifecycle references and holds

- [ ] 28. Address objects symbolically in design-kit batches.
      - Names resolve to the current session's native IDs at each batch boundary.
      - Resolution happens before any operation in that batch runs.
- [ ] 29. Create an object in an earlier batch than the batch that references it.
- [ ] 30. Use the complete reference vocabulary:
      - `$layer:<name>`, `$field:<key>`, `$pattern:<name>`, `$component:<name>`, `$timeline:<name>`, `$collection:<name>`, `$cue:<name>`, `$token:<key>`, `$group:<name>`, `$step:<index>`, `$transition:<index>`, `$anchor:start`, `$anchor:end`.
      - `$keyframe:<name>` addresses a uniquely named keyframe.
      - Every reference is a `$prefix:value` string.
- [ ] 31. Make every `$prefix:value` string resolve.
      - An unknown or misspelled reference fails immediately.
      - It never reaches the MCP as a literal.
- [ ] 32. Address Start and End with `$anchor:start`, `$anchor:end` or `$keyframe:<name>`.
      - These aliases carry no `$step:` index.
      - Without them a package cannot name Start or End at all.
- [ ] 33. Read the lifecycle ruler as a cumulative chain of transition durations.
      - Each state sits at the sum of the durations before it.
      - `set_transition` is what positions it.
- [ ] 34. Check the chain example.
      - Setting `$transition:0..n` to 28, 18 and 24 gives Start 0.
      - It gives first Step 28, last Step 46 and End 70.
- [ ] 35. Do not rely on a `move_lifecycle_keyframe` frame that contradicts the chain.
      - Such a move does not survive.
- [ ] 36. Set the transition durations first.
      - Then read the resulting `transitionFrames` from the validation report.
      - Do not assume a move landed.
- [ ] 37. Read `operationWarnings` for keys left behind by a lifecycle edit.
      - Review them and re-key deliberately.
- [ ] 38. Use `retime_animation_phase` to retime the corresponding transition duration.
      - Run: call `retime_animation_phase` through the Studio MCP.
      - Its `phase` values are `in`, `on-air` and `out`.
      - It does not reposition Step or End keyframes.
      - It cannot create or remove a hold on its own.
- [ ] 39. Do not let `set_property_track` resolve two keys to one frame.
      - It rejects multiple keys that resolve to one frame.
      - Input frames map onto the lifecycle ruler.
      - Two distinct input frames can land on the same resolved frame.
- [ ] 40. Keep every key inside the intended step window.
      - A key placed past the last Step can collapse onto `End`.
      - If it fails: place the key inside the intended step window.

## Animate In and Animate Out

- [ ] 41. Use `set_layer_motion` to bake a preset into ordinary tracks.
      - Run: call `set_layer_motion` through the Studio MCP.
      - It writes `x`, `y` and `opacity` tracks.
      - It writes a `blur` track where applicable.
- [ ] 42. Provide Start, at least one Step, and End before you bake.
      - `In` occupies Start through the first Step.
      - `Out` occupies the last Step through End.
      - The first Step's pose for `In` and last Step's pose for `Out` are preserved.
- [ ] 43. Set the duration to an integer frame count that fits entirely in its window.
- [ ] 44. Set the slide distance in composition pixels.
- [ ] 45. Set the direction to left, right, up or down for Slide and Fly.
- [ ] 46. Give the layer its built-in blur effect for Focus.
- [ ] 47. Set no direction for Fade.
- [ ] 48. Use the default inward/outward easing: cubic-out/cubic-in.
- [ ] 49. Inspect the tracks before you apply a preset.
      - Applying a preset replaces the selected side's keys for the properties it writes.
      - It replaces them inside that side's window.
      - It can overwrite hand-authored animation in that window.
- [ ] 50. Use `spec: null` to clear that side's motion to a hold or cut.
- [ ] 51. Treat preset metadata as authoring-only.
      - The exported behavior is the baked tracks.

## Local loop clips

- [ ] 52. Use `set_layer_loop` to create or update a layer-local clip.
      - Run: call `set_layer_loop` through the Studio MCP.
      - `durationFrames` is a positive integer.
      - Keys use local frames `0..durationFrames`.
      - `phaseOffsetFrames` is an integer.
      - `repeatCount` is a positive integer or null for infinite repetition.
- [ ] 53. Choose exactly one activation:
      - `{ "type": "lifecycle" }`: follow the composition lifecycle clock.
      - `{ "type": "step", "stepKeyframeId": "..." }`: activate at a real Step keyframe ID.
      - `{ "type": "customAction", "customActionId": "..." }`: activate from a declared custom action ID.
- [ ] 54. Use `set_loop_property_track` to write a nonempty property track.
      - Run: call `set_loop_property_track` through the Studio MCP.
      - The track uses the local ruler, not an absolute composition track.
- [ ] 55. Use `remove_layer_loop` to delete the clip.
      - Run: call `remove_layer_loop` through the Studio MCP.
- [ ] 56. Do not shorten a clip below any existing key.
      - The operation rejects it atomically.
      - If it fails: keep the clip length at or above the existing key.
- [ ] 57. Keep infinite-loop endpoints visually seamless at wrap.
      - Do this when the loop is visible at wrap.
- [ ] 58. Treat local loop evaluation as part of the deterministic OGraf clock.
      - Do not infer proof from mutable browser timer ticks.
      - Do not let a loop trigger lifecycle actions itself.

## Update transitions and interruption

- [ ] 59. Measure composition `updateTransitionFrames` in composition frames.
- [ ] 60. Set `updateInterruption` to `queue` or `replace`.
- [ ] 61. Store each layer's `updateTransition` style, duration and distance separately.
      - The style is `inherit`, `none`, `crossfade` or a directional slide.
- [ ] 62. Treat update transitions as `updateAction` data changes.
      - They are not Start/Step/End transitions.
      - They do not create lifecycle states.
- [ ] 63. Know that the runtime chooses changed bound layers by top-level data root key.
      - Sibling nested bindings can animate together.
- [ ] 64. Know that `updateAction` shallow-merges top-level values.
      - A supplied nested object replaces that whole object.
- [ ] 65. Send the complete nested object when sibling values must persist.
- [ ] 66. Treat runtime interruption timing and layer locality as unproven.
      - They need playback evidence.

## Motion paths and grouping

- [ ] 67. Treat a motion-path link as layer data on a target layer.
      - The link fields are `sourceLayerId`, `orientToPath`, `offsetX` and `offsetY`.
      - The link has a normalized `progress` of 0..1.
- [ ] 68. Give the source layer an editable path with at least two points.
- [ ] 69. Know that path points map through source dimensions, transform origin and rotation.
- [ ] 70. Set the target offset in composition pixels.
- [ ] 71. Animate `motionPathProgress` with the generic per-property track operations.
      - `motionPathProgress` is an animatable property.
- [ ] 72. Know that the sampler approximates cubic path length.
      - It uses 24 subdivisions per segment.
- [ ] 73. Do not treat static sampling or unit tests as editor or browser rendered fidelity.
- [ ] 74. Keep these organizational concepts distinct:
      - `groupId` and persistent canvas groups affect group-aware authoring operations.
      - `parentId` clipping masks direct children only.
      - Timeline folders are editor-only organization.
      - Neither a timeline folder nor a canvas group adds an OGraf lifecycle state.
      - Neither one makes layer animation tracks shared.
- [ ] 75. Keep each layer's own keys and paint/runtime order.

## Fillable request card

- [ ] 76. Use `templates/timeline-motion-fields.template.json` as the human-input card.
      - It separates intent from the raw operation payloads.
      - The raw payloads live in `templates/timeline-motion-scenario.template.json`.
      - The card is not a scene DSL.
- [ ] 77. Fill these card fields:
      - the scene/composition identity and frame rate.
      - the desired time-to-frame inputs.
      - the target layer IDs.
      - the lifecycle landmarks and transitions.
      - the properties and units.
      - the easing or curve.
      - the preset side, style, direction and distance.
      - the local-loop activation, duration and repeat behavior.
      - the update-transition policy.
      - the motion-path source, target and progress.
      - the expected warnings.
- [ ] 78. Get every ID from a current native project read.
      - Do not invent an ID.
- [ ] 79. Fill a conditional field only when you choose its operation.
- [ ] 80. Check the authoritative payload shape.
      - Use the native Zod schemas in `packages/agent-tools/src/schemas.ts`.
      - Use the authoring types in `packages/authoring-core/src/types.ts`.

## Evidence boundary and reviewed operations

- [ ] 81. Rely only on these reviewed native operations:
      - `set_composition` (frame rate and global update settings).
      - `set_transition`.
      - `set_layer_layout` (per-layer update transition, motion-path link, group and parent IDs).
      - `set_layer_motion`, `set_property_key`, `set_property_track`.
      - `set_property_key_easing`, `remove_property_key`.
      - `set_layer_loop`, `set_loop_property_track`, `remove_layer_loop`.
      - `stagger_property_track`.
      - `duplicate_group` (offset handling).
- [ ] 82. Use `set_layer_layout.motionPath` for the motion-path link.
      - There is no separate `set_layer_motion_path`.
      - Animate `motionPathProgress` with the property-track operations.
- [ ] 83. Do not expect duplicate-group frame offsets to clamp.
      - They fail atomically if any shifted key leaves the composition.
      - If it fails: verify every shifted key stays inside the composition.
- [ ] 84. Recheck the current operation catalog before use.
- [ ] 85. Read the authored-source evidence.
      - Tests of native atomic authoring and numeric scene-model sampling live in `scripts/design-kit/timeline-motion.test.ts`.
- [ ] 86. Read the linked lower-third evidence.
      - It measures public non-realtime scheduling and seeks on the exact retained ZIP.
      - It includes IN geometry and direct scheduled STOP.
- [ ] 87. Do not read that evidence as real-time or target broadcast timing.
      - It does not establish interruption behavior, reference motion approval or every operation above.
- [ ] 88. Read the editorial UI export/reimport evidence separately.
      - It is linked in `reports/fixed-editorial-execution-summary-20261002.json`.
      - Those sampled comparisons do not certify every motion feature.

## Lifecycle and property-key surgery

- [ ] 89. Use lifecycle keyframe IDs as stable selectors.
      - Rename changes the label only.
      - Rename rejects a blank name.
- [ ] 90. Use `move_lifecycle_keyframe` to move a non-initial keyframe.
      - Run: call `move_lifecycle_keyframe` through the Studio MCP.
      - It changes adjacent transition durations.
      - The request is rounded and clamped to a legal interval.
      - That interval preserves at least one frame per adjacent transition.
- [ ] 91. Know that `move_lifecycle_keyframe` does not move layer property keys at the old frame.
- [ ] 92. Inspect the returned warnings.
      - Keys can remain at the old authored frame.
      - Moving End earlier can strand keys beyond the new composition end.
- [ ] 93. Use `remove_lifecycle_step` on role `step` only.
      - Run: call `remove_lifecycle_step` through the Studio MCP.
      - It deletes adjacent transitions.
      - It inserts a replacement transition whose duration is their sum.
      - It preserves the outgoing easing when available.
- [ ] 94. Expect property keys at the removed step's former frame to remain authored.
      - They trigger a warning.
- [ ] 95. Do not remove Start or End through this operation.
- [ ] 96. Use `retime_animation_phase` with `in`, `on-air`, `out` or `entire`.
      - Run: call `retime_animation_phase` through the Studio MCP.
      - It scales transition durations and layer animation keys in the selected interval.
      - It shifts later keys when the interval length changes.
      - It returns a warning with the count of retimed property keys.
- [ ] 97. Read the warnings and inspect the compiled descriptor after retiming.
      - Do not assume the operation only alters lifecycle transition timing.
- [ ] 98. Read these lifecycle-surgery sources:
      - `packages/agent-tools/src/schemas.ts` (lifecycle operations around 561–587).
      - `packages/authoring-core/src/operations.ts` (around 1045–1115).
      - `packages/scene-model/src/lifecycleRetime.ts`.
      - `packages/scene-model/src/animationRetime.ts`.
      - Tests: `packages/scene-model/src/animationRetime.test.ts` and `scripts/design-kit/native-surgery.test.ts`.
- [ ] 99. Use `move_property_key` to identify one layer, native animatable property and keyframe ID.
      - Run: call `move_property_key` through the Studio MCP.
- [ ] 100. Know that `frameInComposition` normalizes the requested composition frame.
      - Moving onto a frame already occupied by another key on that track fails atomically.
      - Successful moves sort the track.
      - They synchronize the aggregate key representation.
      - The operation does not move keys on other properties.
      - If it fails: move the key to a free frame on that track.
- [ ] 101. Verify both native tracks and compiled `animationTracks` after a move.
- [ ] 102. Read these `move_property_key` sources:
      - `packages/agent-tools/src/schemas.ts` (`move_property_key` around 1240).
      - `packages/authoring-core/src/operations.ts` (around 2248–2270).
      - `scripts/design-kit/native-surgery.test.ts`.
- [ ] 103. Expect retiming to round absolute keys to integer frames.
      - Distinct authored poses or property keys can collapse onto the same frame.
      - That compression produces `validation.valid:false`.
- [ ] 104. Read the native-surgery regression.
      - It reproduces this with a seeded pose at frame 30.
      - It uses an opacity endpoint at 32 compressed to frame 1.
- [ ] 105. Run a dry-run and inspect validation before apply.
- [ ] 106. Choose a feasible duration or deliberately redesign the keys.
      - The builder rejects invalid dry-run results before applying.
- [ ] 107. Read the second regression result.
      - It verifies a valid 32-to-64-frame retime.
      - It verifies unchanged local authored keys when removing a Step.
- [ ] 108. Treat this as a model/compilation test, not playback evidence.

## Scheduled STOP is an action transition

- [ ] 109. Know that a plain composition-frame capture does not run an operator action schedule.
      - `sample_tracks(frame)` also does not run the schedule.
- [ ] 110. Know that current `stopAction` snapshots the current source pose and End pose.
      - It interpolates directly between them.
      - It deliberately avoids passing through later Step states.
- [ ] 111. Do not expect intermediate per-property keys on the authored OUT ruler to control the scheduled STOP pose.
      - For each property, the last key at or before End supplies the easing/curve.
      - That easing/curve applies to the whole direct transition.
- [ ] 112. Read `GraphicElement.ts` for the direct lifecycle transition and schedule paths.
      - Read `loopRendering.ts` for incomingProgress and interpolateCompiledLayerVisualState.
- [ ] 113. Declare the intended STOP behavior before authoring.
      - It is direct endpoint interpolation, or a requirement to preserve intermediate authored OUT poses.
- [ ] 114. Treat the preserve-intermediate requirement as needing more than keys.
      - It needs an explicitly verified supported route or a recorded product gap.
      - Authoring those keys alone is insufficient.
- [ ] 115. Record the action schedule.
      - Record the source and target states, the duration, the requested timestamp and the normalized action progress.
- [ ] 116. Do not treat a nominal composition-frame label as an observed internal cursor.
      - Do not treat it as an oracle for the final direct-transition DOM.
- [ ] 117. Do not substitute current implementation behavior for approved motion intent.

### Public STOP and authored OUT phases

- [ ] 118. Know that the direct exit deliberately skips intervening global Step states.
      - Its endpoint interpolation also discards interior property phases.
- [ ] 119. Do not promise phased OUT from a valid track or model alone.
- [ ] 120. Do not substitute sequential host calls as an undocumented workaround.
- [ ] 121. Do not claim a motion gate passed from settled End transparency.
- [ ] 122. Make any correction preserve these behaviors:
      - intermediate-Step skipping, live loop exit, skipAnimation and updates.
      - repeated/backward seek and public realtime/scheduled action behavior.
- [ ] 123. Expect the regression fixture to stay outside default test discovery.
      - It stays there until a tested correction can make it pass.

### Authored final-Step OUT correction — 2026-10-02

### Fresh authored OUT package: UI adoption and numeric track parity — 2026-10-02

### Capture a transition while its public API call is pending

- [ ] 124. Know that the verified native lower-third runtime resolves playAction and stopAction after their transitions finish.
- [ ] 125. Do not await that response and then wait to capture a midpoint.
      - That records a settled frame.
- [ ] 126. Start the call without awaiting its completion in the browser.
- [ ] 127. Retain its pending/result/error state.
      - Retain the start and end performance timestamps.
- [ ] 128. Capture while the call is pending.
      - Then await completion and validate the response.
- [ ] 129. Keep the observer bounded and record dropped samples.
- [ ] 130. For new designs, use the reusable realtime matte probe in `BROWSER_PROBE.md`.
      - It verifies exact retained native inputs and keeps each attempt distinct.
      - It records pending transition captures and valid updates on black/white/checker.
- [ ] 131. Treat historical workspace recipes as artifact-specific evidence.
- [ ] 132. Treat video cadence, visual approval and representative footage as separate gates.

## Primary text reveal: clip controller and measured aperture

- [ ] 133. Use a native transparent rectangle with `clipChildren:true` for a clip reveal.
      - Opacity tracks alone do not fulfill a clip-reveal brief.
- [ ] 134. Assign the intended text child's `parentId` to that controller.
- [ ] 135. Animate the controller aperture with ordinary property tracks.
- [ ] 136. Keep the child's authored font, textbox, baseline and binding intact.
- [ ] 137. Give the declared direction, timing/easing and HOLD/OUT behavior their own reference authority.
- [ ] 138. Know that the design-kit `$layer:` aliases resolve to returned stable native IDs.
      - Direct MCP callers must use actual IDs.
- [ ] 139. Inspect three distinct representations:
      - `.ogs` child `parentId` and parent `clipChildren`.
      - compiled child `clipParentId`.
      - rendered child `clipPath`.
      - They are not interchangeable fields.
- [ ] 140. Compare both authoring topology and recompiled export topology.
- [ ] 141. Verify the clip is partially closed during reveal and fully clear at HOLD.
- [ ] 142. Inspect pixels for glyph bearings, baseline shifts and intentional clipping.
- [ ] 143. Know that a transparent controller's measured DOMRect can be integer-sized.
      - The child's sampled mask path can be fractional.
      - Score diagnostic F14: 87px controller bounds versus 86.559px mask extent.
- [ ] 144. Know that the collector reads DOMRect directly.
      - This is not report formatting.
- [ ] 145. Check mask extent against sampled clip transforms.
      - Use the path's 0.001px serialization precision.
      - Retain controller DOM bounds separately.
- [ ] 146. Know that native/imported raster equality verifies that pair's output.
      - It does not prove source-motion fidelity or frame-accurate scheduling.
- [ ] 147. Fill `clipRevealRequirements` in the motion input card for a clip/mask reveal brief.
      - The card is `templates/timeline-motion-fields.template.json`.
- [ ] 148. Assign one requirement ID per target.
      - Also assign the reference and approval status, direction/anchor, opacity policy and prohibited alternatives.
- [ ] 149. Treat this as a conditional human decision/review gate.
      - The input card is not parsed as native scene data.
      - It does not enforce choreography automatically.
- [ ] 150. Map each completed entry to native operations before you call the requirement satisfied.
      - Add explicit topology, track and rendered evidence.

### Creating a controller before linking children

- [ ] 151. Resolve design-kit symbolic references at the start of each batch.
- [ ] 152. Create a controller in batch1, then assign child `parentId: "$layer:controller-name"` in batch2.
      - The controller must already exist before that second batch is resolved.
- [ ] 153. Do not create and reference a controller inside one batch.
      - It fails with `Unresolved design reference`.
      - Moving only the operation later in the same batch does not help.
      - If it fails: move the controller creation to an earlier batch.
- [ ] 154. For raw MCP callers, retain the creation result's native ID.
      - Use it in the next request.
- [ ] 155. Declare `advancedRendering` as `used` when you use native parent clipping.
- [ ] 156. Use the available worked recipe and instructions:
      - A worked raw-native IN/HOLD/OUT recipe: `templates/clip-reveal-operation.template.json`.
      - Selector, lifecycle and batch instructions: `templates/CLIP_REVEAL_RECIPE.md`.
- [ ] 157. Replace every native-ID placeholder and geometry/frame value deliberately.
- [ ] 158. Know that the scenario wrapper is documentation.
      - Send only the supported request fields to MCP.
- [ ] 159. Treat the example as neither a production design nor evidence of visual fidelity.
