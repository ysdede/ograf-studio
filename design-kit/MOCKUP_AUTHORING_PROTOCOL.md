# Mockup to native OGraf protocol

This file is a checklist to turn a generated mockup into a native OGraf Studio graphic.

**Done when:** the native build sheet is filled and the mockup stays a review reference.

## Use with these files

- [ ] 1. Use this file with `CREATIVE_AGENT_PROMPT.md`.
- [ ] 2. Use this file with `templates/reference-review.template.md`.
- [ ] 3. Use this file with `templates/graphic.template.json`.
- [ ] 4. The goal is a repeatable, reviewable implementation.
- [ ] 5. An image prompt alone cannot guarantee pixel-exact fonts, geometry or motion.
- [ ] 6. A mockup is a review reference, not native artwork.
- [ ] 7. The mockup is not the deliverable. The native Studio project is the deliverable.
- [ ] 8. Do not substitute the mockup for the Studio project.

## The two coordinated deliverables

- [ ] 9. Deliverable one is the visual concept: one large full-frame HOLD mockup per graphic from built-in imagegen.
- [ ] 10. Deliverable two is the native build sheet: exact written choices linked to the current v2 design specification.
- [ ] 11. The build sheet also carries the real resources, the operator data, the motion and the measurable checks.
- [ ] 12. The build sheet uses no second native scene schema.

## Authority and handoff

- [ ] 13. Art direction and hierarchy.
      - Authority: the identified generated concept, selected by the designer or the agent.
      - Handoff: the full-frame PNG, the prompt, the hash, the visible-part inventory and the review notes.
- [ ] 14. Canvas, geometry, palette and typography.
      - Authority: the written authored values or the current native operations.
      - Handoff: the actual coordinates, units, font bytes and metadata, tokens, clipping and z-order.
- [ ] 15. Fitted text and hugged geometry.
      - Authority: the actual loaded-font or native browser measurements.
      - Handoff: the frame or data, the measured bounds, the applied size and the failure scope.
- [ ] 16. Data and updates.
      - Authority: the compiled native schema and the observed runtime.
      - Handoff: the complete initial data, root-replacement packets, selected cases and affected layers.
- [ ] 17. Motion.
      - Authority: the explicit authored tracks or lifecycle.
      - Handoff: FPS, IN/HOLD/UPDATE/OUT, per-property easing and timeline samples.
- [ ] 18. Pixels and delivery.
      - Authority: the identified native renders and certified artifact bytes.
      - Handoff: the renderer, the payload or frame, visual review and .ogs/.ograf.zip identities.

## Generated concepts and authored values

- [ ] 19. A generated concept may propose art that needs a deliberate numeric design decision.
- [ ] 20. Record each new choice as **authored**.
- [ ] 21. Implement that choice with supported native operations.
- [ ] 22. Never replace known written or model values with measurements guessed from the raster.
- [ ] 23. Static art cannot define motion.
- [ ] 24. Keep original references, new revisions and native outputs separately identified.

## Prompt format that worked in this trial

- [ ] 25. Use case / asset type / primary request / scene and matte / art direction / composition / hierarchy and verbatim copy / constraints.
- [ ] 26. Ask for one complete graphic in one full frame, not a collage.
- [ ] 27. State the named roles, the safe margins and the required parts.
- [ ] 28. Keep the animation and the numeric acceptance in the companion sheet.
- [ ] 29. Do not import the mockup as a flattened replacement for editable native text or shapes.
- [ ] 30. The three first-pass concepts preserve the requested palette, hierarchy, short copy and visible roles.
- [ ] 31. They visibly vary exact positioning, width, type weight and shape details despite numeric prompting.
- [ ] 32. Consequently, this format is useful for art direction.
- [ ] 33. The companion native operations are essential for precision.
- [ ] 34. There is no evidence that a longer image prompt eliminates that drift.

## Execution

- [ ] 35. Check the source identity.
- [ ] 36. After reviewed source changes, regenerate both the contract and the examples and the starter.
- [ ] 37. The snapshot command is `scripts/design-kit/cli.ts snapshot`. It regenerates the contract.
      - That command cannot run in this workspace: `node_modules/tsx` is absent.
- [ ] 38. The examples command is `scripts/design-kit/examples.ts`. It regenerates the examples and the starter.
      - The snapshot command does not refresh the examples or the starter.
- [ ] 39. The lock command is `scripts/design-kit/cli.ts check-lock`.
- [ ] 40. Bootstrap a fresh workspace with `cli.ts init-workspace <name>`.
- [ ] 41. Preserve the existing work.
- [ ] 42. Generate the selected concepts with built-in imagegen.
- [ ] 43. Copy the original outputs into the workspace.
- [ ] 44. Retain the prompts, the hashes and the roles.
- [ ] 45. Keep the mockups as review references, not as native artwork.
- [ ] 46. Fill the existing `brief.references`, `visualReview` and `limitations`.
- [ ] 47. Fill the domain decisions, the assets, the data cases and the field intents.
- [ ] 48. Fill the lifecycle, the native operation batches and the numeric, browser and runtime checks.
- [ ] 49. When you defer a case, keep the original report.
- [ ] 50. Name the deferred case in the backlog.
- [ ] 51. Reconcile the references in the field intents, the browser checks and the domain acceptance.
- [ ] 52. Unknown case names correctly prevent export.
- [ ] 53. Author through the canonical in-memory MCP for inspection.
- [ ] 54. Author through the owned native launcher for browser, certification, save and export.
- [ ] 55. Exercise the exact exported bytes through the public runtime methods.
- [ ] 56. Review the native frames and the motion against the selected art direction and the exact written choices.
- [ ] 57. Record the concrete deviations.
- [ ] 58. Keep the six gates separate.
- [ ] 59. Identify the tested copy scope.

## Acceptance and current user scope

- [ ] 60. Routine copy, real fonts, required visible parts and editable native structure stay active.
- [ ] 61. Data and update behavior, IN/HOLD/OUT and artifact certification stay active.
- [ ] 62. The user explicitly defers large schema-valid text capacity.
- [ ] 63. The original maxima, floors and failures remain in the historical pilots.
- [ ] 64. A bounded fixture does not claim that every string allowed by its schema fits.
- [ ] 65. A generated concept does not establish original-art recovery, motion quality or external renderer compatibility.
- [ ] 66. Reusing prior exact-artifact evidence requires an explicit identity match.

## Exact-reference acceptance after the native trial

- [ ] 67. The full-page trial exposes substantial band-width and typography differences in Lower Third and Scorebug.
- [ ] 68. Numeric checks and a successful export cannot close these visual differences.
- [ ] 69. Declare whether an input is inspiration or an exact reconstruction target before you author.
- [ ] 70. Do not quietly change that role when the native result differs.
- [ ] 71. For an exact target, keep the visual gate open.
- [ ] 72. Close the visual gate only after you reconcile the required proportions, hierarchy, shapes and actual fonts.
- [ ] 73. For precise reusable test designs, first fill the native specification.
- [ ] 74. Render its HOLD with the actual packaged resources.
- [ ] 75. Retain that identified native frame as the implementation baseline.
- [ ] 76. Imagegen can explore art direction.
- [ ] 77. Select any proposed change.
- [ ] 78. Explicitly reconcile that change into the native spec before you use it as an exact target.
- [ ] 79. A native baseline proves implementation consistency, not independent approval of a generated concept.
- [ ] 80. Static HOLD never supplies motion acceptance.
