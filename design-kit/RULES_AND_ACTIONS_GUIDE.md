# Rules and actions authoring guide

This file states how to author native ordered per-layer rules and actions. This guide follows Studio source in `ograf-studio-dev`, the checked source directory for this handoff.

**Done when:** you can choose each rule trigger, condition and action, and you know the precedence and the evidence limits.

## Step 1 — Edit the rules array safely

- [ ] 1.1 Rules are native ordered per-layer authoring data.
- [ ] 1.2 `set_layer_visual_rules` replaces the complete ordered rules array on its owning layer.
- [ ] 1.3 Read the current array before you edit.
      - If it fails: a partial replacement discards rules.

## Step 2 — Choose the rule trigger

- [ ] 2.1 `trigger` may be `data`, `hover`, `click`, `double-click`, `pointer-enter`, `pointer-leave`, `play`, `step`, `stop` or `custom-action`.
- [ ] 2.2 `data` is also the legacy default value.
- [ ] 2.3 Know the data-state behavior.
      - The primary condition uses `fieldId`, `sourcePath`, `operator` and `value` or a field comparison.
      - Ordinary operators are state. Effects hold while matching, then revert.
      - The native operation is `set_layer_visual_rules.rules[]`. Current payload evaluation is native.
- [ ] 2.4 Know the data edge event behavior.
      - `changed`, `increased` and `decreased` need previous and current data.
      - The event fires on the transition. It latches state actions until replaced.
      - The native operation is the same. Runtime updates must supply the previous data.
      - Initial load alone has no previous value.
- [ ] 2.5 Know the hover state behavior.
      - A `hover` state has no primary field condition. It follows pointer hover and reverts on leave.
      - Pointer input runs in interactive real-time HTML only.
- [ ] 2.6 Know the pointer event behavior.
      - Click, double-click and pointer-enter/leave fire on the rule-owning layer.
      - They run in interactive real-time HTML only.
      - They are not Studio canvas input or non-real-time scheduled input.
- [ ] 2.7 Know the lifecycle event behavior.
      - `play` fires on the first step. `step` fires when the timeline reaches a step.
      - `stop` fires when the timeline leaves toward End.
      - `eventId` narrows a step to the exact step keyframe ID. Absent means any step.
      - `play`, `step` and `stop` are native deterministic playout triggers.
- [ ] 2.8 Know the custom-action event behavior.
      - It needs `eventId` equal to an existing public custom action ID.
      - `add_custom_action` declares an ID. `set_layer_visual_rules` listens for it.
      - Rule-originated custom actions can recursively fire rules up to a fixed runtime depth.

## Step 3 — Add conditions and operators

- [ ] 3.1 `conditions[]` adds field comparisons.
- [ ] 3.2 `match` is `all` by default, or `any`.
- [ ] 3.3 On event and hover rules, `conditions[]` guard the event.
- [ ] 3.4 A data rule's primary condition and added conditions use the same comparison model.
- [ ] 3.5 `sourcePath` and `compareSourcePath` are arrays of object-key segments.
- [ ] 3.6 An empty array means the field root.
- [ ] 3.7 Scene-model path traversal does not traverse arrays.
- [ ] 3.8 In a collection prototype, that field uses the collection's current object row.
- [ ] 3.9 Know the operator list.
      - The operators are `equals`, `not-equals`, `empty`, `not-empty`, `greater-than` and `less-than`.
      - They also include `greater-or-equal`, `less-or-equal` and `between`.
      - They also include `contains`, `not-contains`, `starts-with`, `ends-with`, `one-of` and `not-one-of`.
      - They also include `changed`, `increased` and `decreased`.
- [ ] 3.10 Numeric comparisons accept finite numbers or numeric text.
- [ ] 3.11 `between` uses an inclusive `[min,max]` pair. The evaluator normalizes reverse endpoints.
- [ ] 3.12 List operators accept an array or a comma-separated string.
- [ ] 3.13 `contains` on an array checks membership.
- [ ] 3.14 `empty` treats undefined, null, empty text and empty arrays as empty.
- [ ] 3.15 `changed`, `increased` and `decreased` require previous data.
- [ ] 3.16 They are data-trigger-only events.
- [ ] 3.17 `ignoreCase` affects text matching.
- [ ] 3.18 `between` and list comparisons use literals, not a second field.
- [ ] 3.19 For a field-to-field comparison, set `compareFieldId` and optional `compareSourcePath`.
- [ ] 3.20 The MCP schema also exposes `value`. Author only one comparison source.
- [ ] 3.21 Field IDs must resolve in the same composition.

## Step 4 — Choose actions and know the precedence

- [ ] 4.1 Actions execute in listed order.
- [ ] 4.2 Visual effects update after ordinary data bindings.
- [ ] 4.3 Layers are processed in composition order. Each layer's rules run in listed order.
- [ ] 4.4 Among matching state rules, a later state result wins on the same target property.
- [ ] 4.5 Event overrides persist until another rule replaces them.
- [ ] 4.6 An active state takes precedence over an earlier event override on the same property or visibility.
- [ ] 4.7 Removing referenced fields, layers, steps, actions or cues can prune rule references.
- [ ] 4.8 A data field used by a rule cannot be removed without `force`.
- [ ] 4.9 `visibility` needs a boolean `visible` and optional `targetLayerId` and `transitionFrames`.
      - It sets the target visibility.
- [ ] 4.10 `toggle-visibility` is for event triggers only.
      - Optional fields are `targetLayerId` and `transitionFrames`. Omit `visible`.
      - It flips the current target visibility.
      - State rules must use explicit visibility.
- [ ] 4.11 `property` needs a non-empty native `targetProperty` and a JSON `value`.
      - Optional target and transition fields apply.
      - It assigns the property.
      - Numeric and colour values interpolate for `transitionFrames`. Other values switch.
      - Property types and ranges come from the target element's native schema.
- [ ] 4.12 `custom-action` needs an `actionId` that names a declared custom action.
      - It invokes its public native action with empty payload and `skipAnimation:false`.
      - Its recursion has a fixed depth guard.
- [ ] 4.13 `shader-animation` needs a declared `actionId`.
      - It invokes that action through the same native custom-action path.
- [ ] 4.14 `play-sound` needs a `cueId` that names a native media cue.
      - It takes its active source through Media Cue runtime.
- [ ] 4.15 `take-media` needs a `cueId`. Optional `sourceId` selects a cue source.
      - It takes the selected source, otherwise the cue's active source.
- [ ] 4.16 `targetLayerId` is conditional for visual state actions. Omitted means the rule-owning layer.
- [ ] 4.17 Cross-layer targets must exist.
- [ ] 4.18 In one runtime collection prototype, a target resolves to its counterpart in that row.
- [ ] 4.19 A rule outside a collection that targets a prototype layer drives every row.
- [ ] 4.20 `transitionFrames` and `delayFrames` are frame counts against the composition frame rate.
- [ ] 4.21 One frame is `1/frameRate` seconds.
- [ ] 4.22 MCP validates these as numbers. It does not require integer or nonnegative values.
- [ ] 4.23 Authoring practice: use finite nonnegative whole frame counts.
- [ ] 4.24 Delays are event-only. The system rejects a state rule with a positive delay.
- [ ] 4.25 An event delay defers the actions, not the triggering event.
- [ ] 4.26 Pointer-triggered timing is real-time only.

## Step 5 — Define a custom action

- [ ] 5.1 A custom action definition contains `actionId`, a non-empty public ID.
- [ ] 5.2 It also contains optional `name` and optional `description`.
- [ ] 5.3 The runtime call accepts an object `payload` and an optional `skipAnimation` boolean.
- [ ] 5.4 Payload keys are runtime data keys, not declared action schema.
- [ ] 5.5 Payload is shallow-merged into the current top-level data.
- [ ] 5.6 A nested object or array replaces its whole top-level value. Send complete nested groups.
- [ ] 5.7 A rule that calls an action has no payload field.
      - It supplies `{}` with `skipAnimation:false`.
- [ ] 5.8 Duration is derived from native linked loop, text animation and media cue behavior.
      - The compiled descriptor holds it. It is not an arbitrary delay field on the rule action.
- [ ] 5.9 `skipAnimation:true` suppresses custom-action-linked loop and text playback.
      - It also suppresses lifecycle seek transitions where applicable.
      - The action's payload application, rule dispatch and media-cue trigger still occur.
- [ ] 5.10 Verify the combined behavior in the target runtime.
- [ ] 5.11 `MAX_RULE_CUSTOM_ACTION_DEPTH = 4` sets the recursion cap.
      - It sits in `packages/ograf-runtime/src/GraphicElement.ts`.
      - Rule-originated recursion stops at four nested dispatch levels.
      - Do not use recursive rules as an unbounded loop.

## Step 6 — Use the fillable card and scenario

- [ ] 6.1 Use `templates/rules-actions-fields.template.json` to capture human intent and identifiers.
      - It is not a scene schema. Translate it to native operations.
- [ ] 6.2 `templates/rules-actions-scenario.template.json` is an ordered list of `apply_operations` shapes.
      - Its `<...>` markers resolve from earlier native create operations in the test.
      - In a manually submitted batch, replace the markers with actual IDs.

## Step 7 — Know the evidence status

- [ ] 7.1 The source grounds the behavior above.
- [ ] 7.2 Native MCP authoring and canonical runtime helper tests prove the schema, atomic edits and compiled rules.
- [ ] 7.3 They also prove state restoration, event dispatch and frame conversion.
- [ ] 7.4 They do not establish live browser pointer handling or visible transitions.
- [ ] 7.5 They do not establish media decoding, audio timing or runtime schedule integration.
- [ ] 7.6 They do not establish target renderer behavior or visual quality.
- [ ] 7.7 Those stay unverified until you exercise them in the browser with captured evidence.

## Source references

- `skills/ograf-authoring/references/visual-rules.md`
- `skills/ograf-authoring/references/runtime-boundaries.md`
      - That reference file is absent in this workspace.
- `packages/scene-model/src/types.ts`, `visualRules.ts`
- `packages/agent-tools/src/schemas.ts`
- `packages/authoring-core/src/operations.ts`, `visualRules.test.ts`
- `packages/codegen/src/compileDescriptor.ts`
- `packages/ograf-runtime/src/runtimeVisualRules.ts`, `GraphicElement.ts`
- `scripts/design-kit/delivery.test.ts` exercises `remove_custom_action` linked-loop and text cleanup, and batch rollback.
- Rules and event playback evidence remains separate.
