# Create a native OGraf Studio design package

This file lists the art-direction constraints for editable OGraf Studio broadcast graphics.

**Done when:** `design-workspaces/<name>` holds a filled `graphic.design.json`, the supporting `assets/` files and `BRIEF.md`.

## Scope

- [ ] 1. Design editable broadcast graphics for the exact Studio implementation supplied in this repository.
- [ ] 2. Work inside `design-workspaces/<name>`.
- [ ] 3. Use the local authoring skill and a verified MCP connection.
- [ ] 4. Fill `graphic.design.json` from the starter.
- [ ] 5. Place the supporting files under `assets`.
- [ ] 6. Write `BRIEF.md`. It explains the art direction and the unresolved requirements.
- [ ] 7. A reference image is useful art direction.
- [ ] 8. A reference image is not an editable deliverable.
- [ ] 9. A reference image does not establish numeric geometry or motion timing.

## Read before you author

- [ ] 10. Read `AUTHORING_PROTOCOL.md`.
- [ ] 11. Read `generated/feature-index.json`.
- [ ] 12. Read `CAPABILITIES_AND_LIMITS.md`.
- [ ] 13. Read `DESIGN_REVIEW_CHECKLIST.md`.
- [ ] 14. Read the generated capabilities (`generated/capabilities.json`).
- [ ] 15. Read the matching sections of `generated/source-types.json`.
- [ ] 16. Use `generated/design-package.schema.json`.
- [ ] 17. Use the native operation schemas in `generated/mcp-contracts.json`.
- [ ] 18. Copy the target version and digest from `generated/source-lock.json`.

## Operational path

- [ ] 19. Use the Studio MCP for the operational path.
- [ ] 20. Read `README.md` and `START-HERE.md` for the MCP path.
- [ ] 21. The canonical helper is `scripts/design-kit/probe-launcher.ts`.
- [ ] 22. The helper accepts your filled design.
- [ ] 23. The helper does not require a persistent open editor.
- [ ] 24. The helper cannot run in this workspace: `node_modules/tsx` is absent.
- [ ] 25. Read `BROWSER_PROBE.md` before execution.
- [ ] 26. Verify any inherited MCP tool endpoint separately.

## External connected folder

- [ ] 27. In an external connected folder, read its `AGENTS.md`.
- [ ] 28. Check the connected folder with the `info`, `check-lock`, `diagnose` and `validate` operations.
- [ ] 29. The design and assets remain under the connected Studio source root.
- [ ] 30. Use the printed canonical paths for relative kit references.
- [ ] 31. Never copy a stale skill or contract.
- [ ] 32. Never import a file outside that MCP workspace.

## Family guides

- [ ] 33. Use the twelve family guides and the templates. The guides are:
      `VISUAL_STRUCTURE_GUIDE.md` (structure), `ELEMENTS_GUIDE.md` (elements),
      `TYPOGRAPHY_GUIDE.md` (typography), `PAINT_AND_EFFECTS_GUIDE.md` (paints/effects),
      `BRAND_KIT_GUIDE.md` (Brand Kit), `DATA_AND_BINDINGS_GUIDE.md` (data),
      `REPETITION_AND_LAYOUT_GUIDE.md` (repetition/layout), `TIMELINE_AND_MOTION_GUIDE.md` (motion),
      `RULES_AND_ACTIONS_GUIDE.md` (rules/actions), `ASSETS_AND_MEDIA_GUIDE.md` (assets/media),
      `ADVANCED_RENDERING_GUIDE.md` (advanced rendering), `DELIVERY_GUIDE.md` (delivery).
      Open the guides that match your graphic's families by name; a lower third needs at least
      typography, colour/brand and motion.
- [ ] 34. The twelve guides cover structure, elements, typography, paints/effects, and Brand Kit.
- [ ] 35. They also cover data, repetition/layout, motion, rules/actions, and assets/media.
- [ ] 36. They also cover advanced rendering and delivery.
- [ ] 37. The card records the choices.
- [ ] 38. Only canonical native operations create scene data.

## Reference authority

- [ ] 39. Read `REFERENCE_AUTHORITY_GUIDE.md` when written specifications, component code and reference images disagree.
- [ ] 40. Record a per-feature authority decision and any unresolved visual approval.
- [ ] 41. Do not silently omit a treatment absent from a layer table.

## Author the design

- [ ] 42. For reference-image, raster or showcase tasks, first read `OUTPUT_QUALITY_WORKFLOW.md`.
- [ ] 43. Fill the quality section in `templates/mockup-and-native-brief.template.md`.
- [ ] 44. Use the existing asset intent and visual/artifact evidence fields.
- [ ] 45. Check the final used-crop pixels and the decoded video.
- [ ] 46. Do not check only thumbnail appearance or certification.
- [ ] 47. Keep inferred typography and motion explicit.
- [ ] 48. Keep reconstructed photography explicit.
- [ ] 49. Retain the native master.
- [ ] 50. Disclose any external media composition.
- [ ] 51. State audience, broadcast use, hierarchy, mood, information density and visual references.
- [ ] 52. Do not treat a theme as a palette swap if the reference requires a different composition.
- [ ] 53. Choose the exact logical canvas dimensions and FPS.
- [ ] 54. Specify all intended layer x/y/width/height as native authoring operations.
- [ ] 55. Specify typography, paint, opacity, paint order, masks and groups as native authoring operations.
- [ ] 56. Define Brand Kit tokens and explicitly link the supported properties.
- [ ] 57. Distinguish authored theme variants from operator-controlled fields.
- [ ] 58. Declare dependencies. Do not assume a `theme` select field changes fonts, colors and geometry automatically.
- [ ] 59. Check for supplied local font and license resources.
- [ ] 60. Verify the actual bytes and the exact face metadata.
- [ ] 61. Supply real assets with filenames, SHA-256 and provenance or license information.
- [ ] 62. Register fonts with exact family, weights and styles.
- [ ] 63. Do not leave imaginary filenames, empty logos or missing portraits while claiming reference fidelity.
- [ ] 64. State any allowed fallback and its effect on the design.
- [ ] 65. Define operator fields, defaults, descriptions, constraints and every binding target or source path.
- [ ] 66. Supply representative, empty or missing, zero, boundary and over-limit payload cases.
- [ ] 67. Use lowercase six-digit hex for ordinary color fields.
- [ ] 68. Follow the compiled schema for shader vec4 colors.
- [ ] 69. A nested object update replaces the whole nested object.
- [ ] 70. Design Start, one or more pausable Steps, End, and every adjacent transition in integer frames.
- [ ] 71. Specify independent property tracks, reveal or clipping, ordering, easing and loops.
- [ ] 72. Newly created layers are visible by default.
- [ ] 73. Author transparent or offscreen Start and End when required.
- [ ] 74. Specify the hold behavior and the updates.
- [ ] 75. Do not promise leaf-only fades for shared root object fields.
- [ ] 76. Do not promise arbitrary scripts, automatic array layouts or implicit live theme switching.
- [ ] 77. Native custom actions can apply payloads and trigger linked loops, text, rules and Media Cues.
- [ ] 78. Specify the exact contract of those custom actions.
- [ ] 79. If a requirement is unsupported, list it as blocked with a concrete alternative.
- [ ] 80. Fill the numeric checks from the intended geometry and the actual model metrics.
- [ ] 81. Include padding and alignment, safe-area intent, entrance/hold/exit endpoints and motion invariants across several frames.
- [ ] 82. Keep tolerances small and stated in the metric's units.
- [ ] 83. Never increase tolerances to hide a defect.
- [ ] 84. Fill all twelve `domains` rows (v3; legacy v2 remains readable).
- [ ] 85. Give each row `used` with plan and acceptance requirements, `not-needed` with a reason, or `blocked` with the exact gap.
- [ ] 86. Complete the detailed checklist too.
- [ ] 87. Choose the real delivery profile or renderer and the operator notes.
- [ ] 88. Keep the stage `starter` until filled deliberately.
- [ ] 89. The examples are demonstrations.
- [ ] 90. `production` declares a submission, not a passed acceptance gate.
- [ ] 91. Marked placeholders anywhere in the package cannot be production outputs.
- [ ] 92. Unchanged native examples cannot be production outputs.

## Additional domains in Studio 0.22

- [ ] 93. For each relevant feature, specify the shader source, license, controls and key precedence.
- [ ] 94. Specify Media Cue sources, triggers or fallbacks, and the output profile.
- [ ] 95. Specify visual-rule state and event semantics and their conflicts.
- [ ] 96. Specify collection sort, stable keys and page selection.
- [ ] 97. Specify rich-text runs, auto-layout, motion paths and Animate In/Out key replacement.
- [ ] 98. Use the matching native skill references.
- [ ] 99. Media Cues currently require real-time output.
- [ ] 100. If a feature is outside the kit's offline checks, name the required runtime or browser check explicitly.

## Deliver and verify

- [ ] 101. Use stable semantic names.
- [ ] 102. Use native `layerName` and `fieldKey` selectors and the documented symbolic references across batches.
- [ ] 103. Every operation must be present in the supplied MCP schema.
- [ ] 104. Do not write raw `.ogs`.
- [ ] 105. Do not construct `.ograf.zip`.
- [ ] 106. Do not use arbitrary HTML or JavaScript as a substitute for native layers.
- [ ] 107. The source lock check and the CLI validation cannot run in this workspace: `node_modules/tsx` is absent.
- [ ] 108. Validate the package through the Studio MCP.
- [ ] 109. Correct unknown keys, invalid defaults, binding failures and numeric mismatches.
- [ ] 110. Correct negative tests that unexpectedly pass.
- [ ] 111. Keep the measured reports in the local evidence directory.
- [ ] 112. If a required tool cannot run, record that gate as blocked or not executed.
- [ ] 113. Never invent PASS results.
- [ ] 114. Never claim OGraf certification.
- [ ] 115. After numerical validation, a Studio operator or implementation agent must check the fonts and text fit.
- [ ] 116. That agent must check data updates and realtime behavior, then visual art direction.
- [ ] 117. Test deterministic non-realtime behavior for the profiles and features that support it.
- [ ] 118. Do not select a dual profile for real-time-only cues.
- [ ] 119. Save `.ogs` and export `.ograf.zip` through certified Studio MCP operations, and write the delivery report (`<task-slug>-report.md`: QA results, source/output paths, bindings, tested transitions, limitations). All three are required deliverables — a missing report fails the delivery round even when the package passes every gate. Write the report before you stop, not after.
- [ ] 120. Retain the native source. Compiled package re-import does not preserve every authoring feature.
- [ ] 121. Deliver a concise gap list.
- [ ] 122. Do not silently remove a requirement.
- [ ] 123. Do not flatten a visual into a screenshot.
- [ ] 124. Do not substitute an unrelated asset.
- [ ] 125. Do not label a manifest-only import as an editable reconstruction.

## Linked acceptance evidence

- [ ] 126. New bootstrap workspaces use formatVersion3 and a linked evidenceLedger.
- [ ] 127. Read `ACCEPTANCE_LEDGER.md`.
- [ ] 128. Fill reference authority, exact artifact identities and six separate review gates.
- [ ] 129. Complete the `check-evidence` check during authoring.
- [ ] 130. Complete the `check-acceptance` check for declared evidence closure.
- [ ] 131. Editing the design invalidates its raw hash until deliberately reviewed.
- [ ] 132. Integrity does not substitute for visual review or Studio certification.
