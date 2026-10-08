# Capabilities and limits

Scope: generated source lock, Studio 0.22.0. Read the generated schema for exact operation arguments
and the source type catalog for complete element/resource properties. This guide explains behavior;
it does not replace those machine-readable definitions.

| Domain                 | Native support                                                                                                                                                    | Boundary / proof required                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canvas                 | Width, height, FPS, background, update duration                                                                                                                   | Positive dimensions/FPS; coordinates are logical pixels, not browser screenshot pixels.                                                                             |
| Rectangle / ellipse    | Solid and linear/radial/conic fill, stroke; rectangle corner radii                                                                                                | Shape dimensions normalize to a positive minimum; use 1 px + opacity/clipping for collapsed states.                                                                 |
| Text                   | Family, size, weight, tracking, line height, alignment, baseline shift, stroke, case, min size, overflow and fitting                                              | `auto-size`, `shrink-to-fit`, `fit-to-width`, `squeeze`, `fixed` differ. FontSize in the model is not necessarily the rendered fitted size.                         |
| Image                  | Registry-backed source or supported image URL                                                                                                                     | No invented source. Aspect/crop must be inspected; add asset references once rather than duplicate base64.                                                          |
| Path                   | Editable SVG `d`, viewBox, fill rule, paint, stroke                                                                                                               | SVG import as image is not automatic decomposition into native editable path layers.                                                                                |
| Pattern                | Shared path symbols, row/sequence controls, deterministic motion, lighting links                                                                                  | Max 32 rows, 32 symbols, 64 sequence entries. Source and loop clocks have explicit rules.                                                                           |
| Image sequence         | Frames, FPS, looping                                                                                                                                              | Resource payloads and seek behavior need playback evidence; not an arbitrary video layer.                                                                           |
| Lottie                 | Complete self-contained document, Canvas renderer, alpha mattes, deterministic seek path                                                                          | External images/fonts, segmented documents and luma mattes rejected; expressions ignored with warning. No proof of original AE/SVG parity.                          |
| Paint                  | Solid, gradients, shader and Media paints; independent supported text stroke paints                                                                               | Full paint objects and valid resources are required. Browser evidence is necessary for shader/media pixels.                                                         |
| Effects                | Ordered compatibility effects and WebGL2 shader passes, per-entry blending and group materialization                                                              | New effects start bypassed; inspect blendMode/blendOpacity. Source catalog defines exact parameter limits.                                                          |
| Compositing            | Static blend mode, alpha/path masks, inverse masks, mask-only sources                                                                                             | Isolated composition blends with its own lower layers, not external video. Mask sources/cycles/type constraints apply.                                              |
| Groups                 | Persistent canvas grouping, explicit parent links/child clipping, timeline groups                                                                                 | Three different concepts. Timeline grouping does not transform or clip. Parent rotation is not inherited child rotation.                                            |
| Layout                 | Guides, constraints, safe areas, auto-layout, motion paths and path stretchInsets                                                                                 | Use authored layout modes and native runtime behavior; box metrics alone do not prove reflow or final path position.                                                |
| Brand Kit              | Typed tokens, property links, field-default links, authored style packs                                                                                           | Token values materialize; token relationships do not become a live runtime theme engine.                                                                            |
| Components / repeaters | Reusable snapshots, linked authoring refresh, finite duplication                                                                                                  | Output becomes ordinary layers/fields. No live master/instance synchronization during playout.                                                                      |
| Fields                 | 15 native types: text, textarea, number, integer, duration-ms, percentage, boolean, color, gradient, image-url, file-path, select, select-multiple, object, array | Recursive schema, required/default/options/extensions/range/length/item constraints; validate the **compiled** schema as well as source.                            |
| Bindings               | Multiple supported targets, object-key source paths, value maps                                                                                                   | Each target appears once per layer. Nested array-index traversal is unsupported. Source data overrides authored bound values.                                       |
| Collections            | Bounded object-array prototypes, offsets, stable item keys, sorting and paging                                                                                    | Capacity 1..100; source index differs from displayed slot after sorting/paging. No arbitrary flow/table/chart engine.                                               |
| Semantics              | Roles, tags, descriptions, deterministic advisory QA                                                                                                              | Authoring-only metadata. A role does not create corresponding artwork or make QA conclusive.                                                                        |
| Lifecycle              | Start → zero or more Steps → End, adjacent transitions, pausable Steps                                                                                            | Zero-Step graphics play directly to End and produce an advisory warning. Start/End are not pausable Steps. State movement does not implicitly retime property keys. |
| Animation              | Per-property numeric keys, named easing/Bézier, local loops, effect tracks, gradient offset tracks                                                                | Do not animate arbitrary text/paint strings as numeric tracks. Loop time is distinct from lifecycle position.                                                       |
| Updates                | Top-level merge; inherited/crossfade/slide per-layer update transitions                                                                                           | Nested objects replace; affected layer selection still uses the root dataKey. Verify actual update playback.                                                        |
| Actions                | Play/goto/stop/update and custom action payloads, linked loops/text/media and visual rules                                                                        | Native declarative behavior; no arbitrary designer script. Check skipAnimation, duration and repeated/backward schedules.                                           |
| Resources              | Packaged images, fonts, audio/video, CSS/source, licenses and SVG companions                                                                                      | Capture/measurement now load project fonts. Decode, CORS, audio and target-renderer compatibility need playback checks.                                             |
| Interchange            | Native `.ogs`, compiled `.ograf.zip`, source/descriptor recovery                                                                                                  | Opaque third-party modules are manifest-only. Compiled import can lose names/groups/tokens/font registrations.                                                      |
| Output gates           | Project/manifest/package/module/lifecycle certification                                                                                                           | Offline numeric checks are useful before this gate, not a substitute for browser certification of exact artifact bytes.                                             |

## Development-version additions

- **Text:** rich runs, text animation and typed shader controls supplement the existing fitting modes.
- **Animate In/Out:** set_layer_motion bakes ordinary x/y/opacity/blur keys; at least one Step is
  required. Reapplying replaces that side's keys. retime_animation_phase changes timing deliberately.
- **Visual rules:** set_layer_visual_rules supplies ordered conditions/triggers/actions. State rules
  revert when conditions cease; event results persist until replaced. Pointer rules are real-time only.
- **Media Cues:** composition-level audio/video/live playback with timeline/lifecycle/custom/manual
  triggers, optional video target, trim/speed/volume and failure policies. Current profile is real-time
  only; do not promise non-real-time media parity. See the native media-paints reference.
- **Shader paints/effects:** WebGL2 single Image pass. Paint pragmas support exposed fields and
  animation channels; shader-effect pragma controls are static. Supported channel/input limits
  and key-over-data precedence are in the native skill.
- **MCP inventory:** the current source advertises 29 tools. Tool names alone are not an API
  compatibility check. Inspect the regenerated schemas, native types and effect catalog.

## Numeric property contract

Transforms: `x`, `y`, `width`, `height`, `rotation`, `opacity`, `transformOriginX`, `transformOriginY`.
For composition-bounded glass and transparent shader overlays, read
[the upstream effects guide](UPSTREAM_EFFECTS_GUIDE.md). The generated field contract includes
native effect bounds. Backdrop radius is 0–128 px with Normal blending only; active backdrop
and shader effects require separate layers. Real viewport checks remain necessary for backdrop.

Other numeric tracks include `strokeWidth`, legacy blur/shadow parameters, `effects.ID.PARAM` and
`fill.stops[N].offset`. The generated `propertySchema` is authoritative; applicability depends on
layer kind, existing gradient stops and existing effect IDs. Easing is per incoming key; custom
Bézier overrides named easing. An explicit non-linear transition does not rewrite every track's easing.

## Authoring / runtime / visual distinctions

The `.ogs` model is the editable authority. Compilation materializes runtime visuals and drops
authoring-only organization. Numeric sampling proves specified geometric/temporal relationships;
browser measurement proves actual glyph fit with the loaded fonts; visual review assesses visual
hierarchy and resemblance; lifecycle certification checks compatible execution. None alone proves
all the others. See the numeric helpers and their source tests.

Current implementation gaps and source evidence are in
refreshed source-specific evidence and the authoring skill's
the current authoring skill references.
