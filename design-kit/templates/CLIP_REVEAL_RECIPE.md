# Native clip-reveal operation template

This file gives the recipe for one clip-reveal effect on an existing native rectangle and an editable text layer.

**Done when:** `ograf_apply_operations` accepts the operations, and `sample_tracks` shows the rectangle sweep and text fade at the landmark frames.

## What the template is

- [ ] 1. Use `clip-reveal-operation.template.json` as a raw-native-operation scenario wrapper.
      - The wrapper targets one existing native rectangle and one editable text layer.
      - The `operations` use the native operation form.
      - The Studio MCP schemas document that form.
      - The authoring core documents that form too.
      - The file is a recipe, not a verbatim MCP request.
- [ ] 2. Pass `sessionId`, `expectedRevision`, `mode` and `operations` to `ograf_apply_operations`.
      - The current tool contract supports these four fields.
      - Keep `templateKind` and `expectedReview` as recipe metadata.
- [ ] 3. Apply the sample IN/HOLD/OUT.
      - Start (frame 0): rectangle width 1 px.
      - HOLD/Step (frame 12): rectangle width 420 px.
      - OUT (frame 36): rectangle width 420 px.
      - End (frame 48): rectangle width 1 px.
- [ ] 4. Apply the sample text opacity.
      - Start (frame 0): opacity 0.
      - HOLD (frame 12): opacity 1.
      - OUT (frame 36): opacity 1.
      - End (frame 48): opacity 0.
- [ ] 5. Keep the clip rectangle transparent and at its existing opacity.
      - The existing opacity is 1 in the normal case.
      - The transparent paint does not hide the clipped child.
- [ ] 6. Confirm the sample assumptions.
      - The sample assumes the composition maps frames 0, 12, 36 and 48 to Start, HOLD/Step, OUT and End.
      - The sample assumes 420 px covers the intended text.
- [ ] 7. Read the active native project first.
      - Adjust those numeric values to its real geometry and lifecycle.
      - Keep width strictly positive.
      - Native authoring validation rejects zero or negative dimensions.
- [ ] 8. Keep the text as a native text element.
      - Do not convert the text to outlines.

## Operation keys

- [ ] 9. Set the scenario wrapper with `templateKind`, `mode`, `sessionId` and `expectedRevision`.
      - The timeline-motion recipe uses the same wrapper.
      - Keep `mode` at `dry-run` for the first call.
      - Use the revision that the current project read returns.
- [ ] 10. Select one native authoring operation with each operation's `type`.
      - `compositionId` scopes the operation.
      - `layerId` selects the exact native layer.
      - The Zod fields `layerId` and `layerName` are individually optional.
      - The MCP adapter requires exactly one field for a layer-targeted operation.
      - The MCP adapter rejects both fields together.
      - This template uses `layerId` only.
      - If you use `layerName`, the resolver requires exactly one current-project match.
      - The resolver converts that match to the native layer ID before it applies.
- [ ] 11. Set the rectangle paint with `update_element.patch.fill` to the CSS transparent color.
      - This changes paint only.
      - It does not make the rectangle a mask-only object.
      - It does not make the rectangle a synthetic model object.
- [ ] 12. Enable rectangular clipping with `set_layer_layout.clipChildren: true`.
      - The clipping follows the parent's animated bounds.
- [ ] 13. Link the editable text layer with `set_layer_layout.parentId`.
      - The text layer becomes a direct child of the clipping rectangle.
      - This parent relationship is separate from `groupId`.
      - This parent relationship is separate from timeline folders.
- [ ] 14. Select one animatable native property with `set_property_track.property`.
      - `keys` are absolute composition frames.
      - Each key has a frame, a numeric value and an optional easing.
      - The destination key's easing governs the interval into that key.
      - `replace: true` replaces the existing track for that one layer/property.
- [ ] 15. Record the preconditions and the evidence to inspect with `expectedReview`.
      - It is review guidance.
      - It is not an executable operation.
      - It is not a claim that evidence has passed.

## Native IDs versus design-kit aliases

- [ ] 16. Treat every `<native-…-from-current-project-read>` string as a placeholder.
      - Replace it with the actual native ID from the current project read.
      - Do this before you send the operations to `ograf_apply_operations`.
      - Also replace `expectedRevision: 0` with the read revision.
- [ ] 17. Do not rely on an angle-bracket placeholder.
      - It passes basic JSON string shape checks.
      - It is deliberately unresolved.
      - Therefore this file is not ready to apply as-is.
- [ ] 18. Use the design-kit convenience resolver for a package batch only.
      - The builder resolves values such as `$layer:headline` or `$step:0` to current native IDs.
      - The builder resolves them at batch boundaries.
      - These values are symbolic aliases, not native IDs.
      - A raw MCP scenario does not accept them as replacements.
      - This template uses no design-kit aliases.
- [ ] 19. Use the reference scenario `design-kit/templates/timeline-motion-scenario.template.json` for raw native operation shape.
      - Authoritative operation fields are in `packages/agent-tools/src/schemas.ts`.
      - Operation behavior is in `packages/authoring-core/src/operations.ts`.

## Evidence boundary

- [ ] 20. Call `get_project` for the current IDs, layer types, revision, lifecycle frames and existing tracks.
- [ ] 21. Call `apply_operations` in dry-run mode.
      - Review the validation results and the warnings.
- [ ] 22. Inspect `sample_tracks` at the stated landmarks and at one in-between frame.
- [ ] 23. Treat a numeric pass as confirmation of authored values and sampling only.
      - Visual playback needs its own evidence.
      - Editor scheduling needs its own evidence.
      - Export and reimport need their own evidence.
- [ ] 24. Check the package's current capability-to-usedDomains mapping when you adapt this operation list into a design-kit package.
      - Declare the required domains consistently.
      - Raw `ograf_apply_operations` validates the operation payload against native operation schemas.
      - It does not receive a design-kit package envelope.
      - It does not validate the usedDomains of that envelope.

## If creating the clip controller

- [ ] 25. Assume both native layers already exist.
      - This recipe makes that assumption.
- [ ] 26. Split controller creation and layout into separate batches.
      - Design-kit symbolic aliases resolve from the project snapshot before the complete batch executes.
      - Therefore `$layer:clip-window` cannot address a newly added controller in the same batch that creates it.
- [ ] 27. Put controller creation in one batch.
- [ ] 28. Set `clipChildren` and the text layer's `parentId` in a later batch.
      - Wait until the new ID can be resolved.
- [ ] 29. Use the raw MCP equivalent when you cannot use a batch.
      - Call `add_layer`.
      - Take the returned native layer ID.
      - Then submit the layout operation with that ID in a subsequent `apply_operations` call.
