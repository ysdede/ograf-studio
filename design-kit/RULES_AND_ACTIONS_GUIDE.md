# Rules and actions authoring guide

This guide follows Studio source in `ograf-studio-dev` (the checked source directory used for this handoff). Rules are native ordered per-layer authoring data. `set_layer_visual_rules` replaces the complete ordered rules array on its owning layer; always read the current array before editing so a partial replacement does not discard rules.

## rulesActions

### Choose the rule behavior

`trigger` may be `data` (also the legacy/default value), `hover`, `click`, `double-click`, `pointer-enter`, `pointer-leave`, `play`, `step`, `stop`, or `custom-action`.

| Behavior            | Meaning and required fields                                                                                                                                                    | Native mapping and runtime boundary                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data state          | Primary condition is the rule's `fieldId`, `sourcePath`, `operator`, and `value` or field comparison. Ordinary operators are state: effects hold while matching, then revert.  | `set_layer_visual_rules.rules[]`; current payload evaluation is native.                                                                                             |
| Data edge event     | `changed`, `increased`, or `decreased` needs previous and current data; it fires on the transition and latches state actions until replaced.                                   | Same native operation. Previous data must be supplied by runtime updates; initial load alone has no previous value.                                                 |
| Hover state         | No primary field condition; `hover` state follows pointer hover and reverts on leave.                                                                                          | Pointer input runs in interactive real-time HTML only.                                                                                                              |
| Pointer events      | Click, double-click, pointer-enter/leave fire on the rule-owning layer.                                                                                                        | Interactive real-time HTML only; not Studio canvas input or non-real-time scheduled input.                                                                          |
| Lifecycle events    | `play` on first step, `step` when a step is reached, `stop` when leaving toward End. `eventId` optionally narrows a step to the exact step keyframe ID; absent means any step. | `play`, `step`, and `stop` are native deterministic playout triggers.                                                                                               |
| Custom-action event | Requires `eventId` equal to an existing public custom action ID.                                                                                                               | `add_custom_action` declares an ID; `set_layer_visual_rules` listens for it. Rule-originated custom actions can recursively fire rules up to a fixed runtime depth. |

`conditions[]` adds field comparisons. `match` is `all` by default or `any`; on event/hover rules these conditions guard the event. A data rule's primary condition and added conditions use the same comparison model. `sourcePath` and `compareSourcePath` are arrays of object-key segments (empty array means the field root); scene-model path traversal does not traverse arrays. In collection prototypes the collection's current object row is used for that field.

Operators are `equals`, `not-equals`, `empty`, `not-empty`, `greater-than`, `less-than`, `greater-or-equal`, `less-or-equal`, `between`, `contains`, `not-contains`, `starts-with`, `ends-with`, `one-of`, `not-one-of`, `changed`, `increased`, and `decreased`. Numeric comparisons accept finite numbers or numeric text. `between` uses an inclusive `[min,max]` pair (reverse endpoints are normalized by the evaluator). List operators accept an array or comma-separated string. `contains` on an array checks membership. `empty` treats undefined, null, empty text, and empty arrays as empty. `changed`/`increased`/`decreased` require previous data and are data-trigger-only; they are events. `ignoreCase` affects text matching. `between` and list comparisons use literals, not a second field. For field-to-field comparisons set `compareFieldId` and optional `compareSourcePath`; the MCP schema exposes `value` too, but author only one comparison source. Field IDs must resolve in the same composition.

## Action choices and precedence

Actions execute in listed order. Visual effects update after ordinary data bindings. Layers are processed in composition order and each layer's rules in listed order; among matching state rules, a later state result wins when setting the same target property. Event overrides persist until another rule replaces them. When a state becomes active, it takes precedence over an earlier event override on the same target property/visibility. Removing referenced fields, layers, steps, actions, or cues can prune rule references; data fields used by rules cannot be removed without `force`.

| Action              | Required / conditional inputs                                                                                   | Native result                                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visibility`        | `visible` required boolean; optional `targetLayerId`, `transitionFrames`                                        | Set target visibility.                                                                                                                                                           |
| `toggle-visibility` | Event trigger only; optional `targetLayerId`, `transitionFrames`; omit `visible`                                | Flip current target visibility. State rules must use explicit visibility.                                                                                                        |
| `property`          | `targetProperty` non-empty native element property; `value` required JSON value; optional target and transition | Assign property. Numeric and colour values interpolate for `transitionFrames`; other values switch. Property-specific types/ranges come from the target element's native schema. |
| `custom-action`     | `actionId` must be a declared custom action                                                                     | Invokes its public native action with empty payload and `skipAnimation:false`. Recursion has a fixed depth guard.                                                                |
| `shader-animation`  | `actionId` must be a declared custom action                                                                     | Invokes that action through the same native custom-action path.                                                                                                                  |
| `play-sound`        | `cueId` must name a native media cue                                                                            | Takes its active source through Media Cue runtime.                                                                                                                               |
| `take-media`        | `cueId` required; optional `sourceId` selects a cue source                                                      | Takes the selected source, otherwise the cue's active source.                                                                                                                    |

`targetLayerId` is conditional for visual state actions; omitted means the rule-owning layer. Cross-layer targets must exist. Within the same runtime collection prototype, a target resolves to its counterpart in that row. A rule outside a collection targeting a prototype layer drives every row. `transitionFrames` and `delayFrames` are frame counts relative to composition frame rate (one frame = `1/frameRate` seconds). MCP validates these as numbers but does not require integer/nonnegative values; use finite nonnegative whole frame counts as authoring practice. Delays are event-only; state rules with positive delay are rejected. Event delays defer actions, not the triggering event. Pointer-triggered timing is real-time only.

## Custom action payload, duration, and skipAnimation

A custom action definition contains `actionId` (non-empty public ID), optional `name`, and optional `description`. The runtime call accepts an object `payload` and optional `skipAnimation` boolean. Payload keys are runtime data keys, not extra declared action schema: payload is shallow-merged into current top-level data, so nested objects/arrays replace their whole top-level value; send complete nested groups. A rule calling an action has no payload field and supplies `{}` with `skipAnimation:false`.

Duration is derived from native linked loop, text animation, and media cue behavior in the compiled descriptor; it is not an arbitrary delay field on the rule action. `skipAnimation:true` suppresses custom-action-linked loop/text playback and lifecycle seek transitions where applicable, while the action's payload application, rule dispatch, and custom-action media-cue trigger still occur. Verify combined behavior in the target runtime. Rule-originated custom-action recursion is capped at four nested dispatch levels by `MAX_RULE_CUSTOM_ACTION_DEPTH = 4` in `packages/ograf-runtime/src/GraphicElement.ts`; do not use recursive rules as an unbounded loop.

## Fillable authoring card and scenario

Use `templates/rules-actions-fields.template.json` to capture human intent and identifiers. It is explicitly not a scene schema. Translate it to native operations. `templates/rules-actions-scenario.template.json` is an ordered list of actual `apply_operations` operation shapes. Its `<...>` identifier markers are resolved from earlier native create operations in the test before submission; replace them with actual IDs in a manually submitted batch.

## Evidence status

Source-grounded behavior is documented above. Native MCP authoring and canonical runtime helper tests can prove schema, atomic edits, compiled rules, state restoration, event dispatch, and frame conversion. They do not establish live browser pointer handling, visible transitions, media decoding/audio timing, runtime schedule integration, target renderer behavior, or visual quality. Those remain unverified until exercised in the actual browser/runtime with captured evidence.

## Source references

- `skills/ograf-authoring/references/visual-rules.md`
- `skills/ograf-authoring/references/runtime-boundaries.md`
- `packages/scene-model/src/types.ts`, `visualRules.ts`
- `packages/agent-tools/src/schemas.ts`
- `packages/authoring-core/src/operations.ts`, `visualRules.test.ts`
- `packages/codegen/src/compileDescriptor.ts`
- `packages/ograf-runtime/src/runtimeVisualRules.ts`, `GraphicElement.ts`

`remove_custom_action` linked-loop/text cleanup and batch rollback are additionally exercised by `scripts/design-kit/delivery.test.ts`; rules/event playback evidence remains separate.
