# Capabilities and limits

This file states the capabilities and the limits of the generated source lock. It describes the Studio 0.22.0 review; the current source lock declares 0.23.0-rc.1. Re-check a capability against the current lock before you rely on it.

**Done when:** you can name each capability and each limit, and you know where the machine-readable definitions live.

Read the generated schema for the exact operation arguments. Read `design-kit/generated/source-types.json` for complete element and resource properties. This file explains behavior; it does not replace those machine-readable definitions.

## Capabilities — what is available

- [ ] 1. The Canvas supports width, height, FPS, background and update duration.
- [ ] 2. Rectangle and ellipse support solid, linear, radial and conic fill and stroke.
- [ ] 3. Rectangles support corner radii.
- [ ] 4. Text supports family, size, weight, tracking, line height, alignment, baseline shift, stroke, case, min size, overflow and fitting.
- [ ] 5. Image supports a registry-backed source or a supported image URL.
- [ ] 6. Path supports editable SVG `d`, viewBox, fill rule, paint and stroke.
- [ ] 7. Pattern supports shared path symbols, row and sequence controls, deterministic motion and lighting links.
- [ ] 8. An image sequence supports frames, FPS and looping.
- [ ] 9. Lottie supports a complete self-contained document, the Canvas renderer, alpha mattes and a deterministic seek path.
- [ ] 10. Paint supports solid, gradient, shader and Media paints.
- [ ] 11. Supported text stroke paints are independent.
- [ ] 12. Effects support ordered compatibility effects and WebGL2 shader passes, per-entry blending and group materialization.
- [ ] 13. Compositing supports static blend mode, alpha and path masks, inverse masks and mask-only sources.
- [ ] 14. Groups support persistent canvas grouping, explicit parent links, child clipping and timeline groups.
- [ ] 15. Layout supports guides, constraints, safe areas, auto-layout, motion paths and path stretchInsets.
- [ ] 16. Brand Kit supports typed tokens, property links, field-default links and authored style packs.
- [ ] 17. Components and repeaters support reusable snapshots, linked authoring refresh and finite duplication.
- [ ] 18. Fields have 15 native types. The types are text, textarea, number, integer, duration-ms, percentage, boolean, color, gradient, image-url, file-path, select, select-multiple, object and array.
- [ ] 19. Bindings support multiple targets, object-key source paths and value maps.
- [ ] 20. Collections support bounded object-array prototypes, offsets, stable item keys, sorting and paging.
- [ ] 21. Semantics support roles, tags, descriptions and deterministic advisory QA.
- [ ] 22. The lifecycle runs from Start through zero or more Steps to End. Its transitions are adjacent, and its Steps are pausable.
- [ ] 23. Animation supports per-property numeric keys, named easing/Bézier, local loops, effect tracks and gradient offset tracks.
- [ ] 24. Updates support top-level merge and inherited, crossfade and slide per-layer update transitions.
- [ ] 25. Actions support play, goto, stop and update, custom action payloads, linked loops, text and media, and visual rules.
- [ ] 26. Resources cover packaged images, fonts, audio/video, CSS/source, licenses and SVG companions.
- [ ] 27. Capture and measurement now load project fonts.
- [ ] 28. Interchange covers native `.ogs`, compiled `.ograf.zip` and source/descriptor recovery.
- [ ] 29. Output gates cover project, manifest, package, module and lifecycle certification.

### Development-version additions

- [ ] 30. The development version adds rich runs, text animation and typed shader controls to Text. These features supplement the existing fitting modes.
- [ ] 31. `set_layer_motion` bakes ordinary x, y, opacity and blur keys.
- [ ] 32. `retime_animation_phase` changes timing deliberately.
- [ ] 33. `set_layer_visual_rules` supplies ordered conditions, triggers and actions.
- [ ] 34. Media Cues give composition-level audio, video and live playback.
- [ ] 35. Media Cue triggers are timeline, lifecycle, custom and manual.
- [ ] 36. Media Cues add an optional video target, trim, speed, volume and failure policies.
- [ ] 37. Shader paints and effects use a single WebGL2 Image pass.
- [ ] 38. Paint pragmas support exposed fields and animation channels.
- [ ] 39. The current source advertises 29 tools in its MCP inventory.

### Numeric property contract

- [ ] 40. Transforms are `x`, `y`, `width`, `height`, `rotation`, `opacity`, `transformOriginX` and `transformOriginY`.
- [ ] 41. The generated field contract includes native effect bounds.
- [ ] 42. Other numeric tracks include `strokeWidth`, legacy blur/shadow parameters, `effects.ID.PARAM` and `fill.stops[N].offset`.
- [ ] 43. The generated `propertySchema` is authoritative.
- [ ] 44. Easing is per incoming key; custom Bézier overrides named easing.

### Authoring / runtime / visual distinctions

- [ ] 45. The `.ogs` model is the editable authority.
- [ ] 46. Numeric sampling proves specified geometric and temporal relationships.
- [ ] 47. Browser measurement proves actual glyph fit with the loaded fonts.
- [ ] 48. Visual review assesses visual hierarchy and resemblance.
- [ ] 49. Lifecycle certification checks compatible execution.

## Limits — what is not available, or what needs proof

- [ ] 1. Canvas dimensions and FPS must be positive.
- [ ] 2. Canvas coordinates are logical pixels, not browser screenshot pixels.
- [ ] 3. Shape dimensions normalize to a positive minimum.
- [ ] 4. Collapsed states use 1 px with opacity or clipping.
- [ ] 5. The fitting modes `auto-size`, `shrink-to-fit`, `fit-to-width`, `squeeze` and `fixed` differ.
- [ ] 6. The model FontSize and the rendered fitted size can differ.
- [ ] 7. Do not invent an image source.
- [ ] 8. Inspect aspect and crop.
- [ ] 9. Add asset references once; do not duplicate base64.
- [ ] 10. SVG import as image does not automatically decompose into native editable path layers.
- [ ] 11. The pattern limit is 32 rows, 32 symbols and 64 sequence entries.
- [ ] 12. Source and loop clocks have explicit rules.
- [ ] 13. Resource payloads and seek behavior need playback evidence.
- [ ] 14. An image sequence is not an arbitrary video layer.
- [ ] 15. The Lottie import rejects external images, fonts, segmented documents and luma mattes.
- [ ] 16. The Canvas renderer ignores expressions and reports a warning.
- [ ] 17. No proof of original AE/SVG parity exists.
- [ ] 18. Paint requires full paint objects and valid resources.
- [ ] 19. Shader and media pixels need browser evidence.
- [ ] 20. New effects start bypassed.
- [ ] 21. Inspect `blendMode` and `blendOpacity`.
- [ ] 22. The source catalog defines the exact parameter limits.
- [ ] 23. An isolated composition blends with its own lower layers, not external video.
- [ ] 24. Mask source, cycle and type constraints apply.
- [ ] 25. These are three different concepts.
- [ ] 26. Timeline grouping does not transform or clip.
- [ ] 27. Parent rotation is not inherited child rotation.
- [ ] 28. Use authored layout modes and native runtime behavior.
- [ ] 29. Box metrics alone do not prove reflow or final path position.
- [ ] 30. Token values materialize.
- [ ] 31. Token relationships do not become a live runtime theme engine.
- [ ] 32. Component output becomes ordinary layers and fields.
- [ ] 33. No live master/instance synchronization happens during playout.
- [ ] 34. The field schema is recursive.
- [ ] 35. Field constraints cover required, default, options, extensions, range, length and item.
- [ ] 36. Validate the **compiled** schema as well as the source.
- [ ] 37. Each binding target appears once per layer.
- [ ] 38. Studio does not support nested array-index traversal.
- [ ] 39. Source data overrides authored bound values.
- [ ] 40. Collection capacity is 1..100.
- [ ] 41. The source index differs from the displayed slot after sorting or paging.
- [ ] 42. No arbitrary flow, table or chart engine exists.
- [ ] 43. Semantic metadata is authoring-only.
- [ ] 44. A role does not create corresponding artwork or make QA conclusive.
- [ ] 45. Zero-Step graphics play directly to End and produce an advisory warning.
- [ ] 46. Start and End are not pausable Steps.
- [ ] 47. State movement does not implicitly retime property keys.
- [ ] 48. Do not animate arbitrary text or paint strings as numeric tracks.
- [ ] 49. Loop time is distinct from lifecycle position.
- [ ] 50. Nested objects replace on update.
- [ ] 51. Affected layer selection still uses the root dataKey.
- [ ] 52. Verify actual update playback.
- [ ] 53. Behavior is native and declarative; no arbitrary designer script exists.
- [ ] 54. Check `skipAnimation`, duration and repeated/backward schedules.
- [ ] 55. Decode, CORS, audio and target-renderer compatibility need playback checks.
- [ ] 56. Opaque third-party modules are manifest-only.
- [ ] 57. Compiled import can lose names, groups, tokens and font registrations.
- [ ] 58. Offline numeric checks are useful before this gate. They are not a substitute for browser certification of exact artifact bytes.

### Development-version additions

- [ ] 59. The Animate In/Out operation requires at least one Step.
- [ ] 60. Reapplying replaces that side's keys.
- [ ] 61. State rules revert when conditions cease.
- [ ] 62. Event results persist until replaced.
- [ ] 63. Pointer rules are real-time only.
- [ ] 64. The current Media Cues profile is real-time only.
- [ ] 65. Do not promise non-real-time media parity.
- [ ] 66. See the native media-paints reference, `skills/ograf-authoring/references/media-paints.md`.
- [ ] 67. Shader-effect pragma controls are static.
- [ ] 68. The native skill, `skills/ograf-authoring/SKILL.md`, holds supported channel/input limits and key-over-data precedence.
- [ ] 69. Tool names alone are not an API compatibility check.
- [ ] 70. Inspect the regenerated schemas, native types and effect catalog.

### Numeric property contract

- [ ] 71. For composition-bounded glass and transparent shader overlays, read [the upstream effects guide](UPSTREAM_EFFECTS_GUIDE.md).
- [ ] 72. Backdrop radius is 0–128 px with Normal blending only.
- [ ] 73. Active backdrop and shader effects require separate layers.
- [ ] 74. Backdrop still needs real viewport checks.
- [ ] 75. Applicability depends on layer kind, existing gradient stops and existing effect IDs.
- [ ] 76. An explicit non-linear transition does not rewrite every track's easing.

### Authoring / runtime / visual distinctions

- [ ] 77. Compilation materializes runtime visuals and drops authoring-only organization.
- [ ] 78. None alone proves all the others.
- [ ] 79. See the numeric helpers and their source tests in `scripts/design-kit/`.
- [ ] 80. Current implementation gaps and source evidence are in the refreshed source-specific evidence and the current authoring skill references. See `design-kit/generated/EVIDENCE_MATRIX.md` and `skills/ograf-authoring/references/`.
