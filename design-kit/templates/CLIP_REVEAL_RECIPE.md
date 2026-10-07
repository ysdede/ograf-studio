# Native clip-reveal operation template

`clip-reveal-operation.template.json` is a raw-native-operation scenario wrapper for an existing native rectangle and editable text layer. Its `operations` use the native operation form documented by the Studio MCP schemas and authoring core; it is a recipe file, not a verbatim MCP request. Pass `sessionId`, `expectedRevision`, `mode`, and `operations` to `ograf_apply_operations` as supported by the current tool contract, and keep `templateKind` and `expectedReview` as recipe metadata. The sample performs an IN/HOLD/OUT: rectangle width is 1 px at Start (frame 0), 420 px at HOLD/Step (12) and OUT (36), then 1 px at End (48). Editable text opacity is 0 at Start, 1 at HOLD and OUT, and 0 at End. The clip rectangle stays transparent and at its existing opacity (normally 1), so its transparent paint does not hide its clipped child.

The sample assumes the current composition maps frames 0, 12, 36, and 48 to Start, HOLD/Step, OUT, and End, and that 420 px covers the intended text. Read the active native project first and adjust those numeric values to its real geometry and lifecycle. Keep width strictly positive; native authoring validation rejects zero or negative dimensions. The text remains a native text element and is not converted to outlines.

## Operation keys

- `templateKind`, `mode`, `sessionId`, and `expectedRevision` form the scenario wrapper used by the timeline-motion recipe. Keep `mode` at `dry-run` for the first call; use the revision returned by the current project read.
- Each operation's `type` selects the native authoring operation. `compositionId` scopes it; `layerId` selects the exact native layer. The Zod fields `layerId` and `layerName` are individually optional, but the MCP adapter requires exactly one for layer-targeted operations and rejects passing both. This template uses `layerId` only. If using `layerName`, the resolver requires exactly one current-project match and converts it to the native layer ID before applying.
- `update_element.patch.fill` sets the rectangle paint to the CSS transparent color. This changes paint only; it does not change the rectangle into a mask-only or synthetic model object.
- `set_layer_layout.clipChildren: true` enables rectangular clipping by the parent's animated bounds. `set_layer_layout.parentId` links the editable text layer as a direct child of that clipping rectangle. This parent relationship is separate from `groupId` and timeline folders.
- `set_property_track.property` selects one animatable native property. `keys` are absolute composition frames; each key has a frame, numeric value, and optional easing. The destination key's easing governs the interval leading into that key. `replace: true` replaces the existing track for that one layer/property.
- `expectedReview` records preconditions and evidence to inspect; it is review guidance, not an executable operation or a claim that evidence has passed.

## Native IDs versus design-kit aliases

Every `<native-…-from-current-project-read>` string is a placeholder. Replace it with the actual native ID returned from the current project read before sending the operations to `ograf_apply_operations`; also replace `expectedRevision: 0` with the read revision. Angle-bracket placeholders pass basic JSON string shape checks but are deliberately unresolved, so this file is not ready to apply as-is.

Design-kit package batches have a separate convenience resolver: values such as `$layer:headline` or `$step:0` are symbolic aliases that the design-kit builder resolves to current native IDs at batch boundaries. They are not native IDs and are not accepted as replacements in a raw MCP scenario. This template uses no design-kit aliases. For raw native operation shape, the reference scenario remains `design-kit/templates/timeline-motion-scenario.template.json`; authoritative operation fields are in `packages/agent-tools/src/schemas.ts` and operation behavior in `packages/authoring-core/src/operations.ts`.

## Evidence boundary

Run `get_project` for current IDs, layer types, revision, lifecycle frames, and existing tracks; run `apply_operations` in dry-run mode and review validation/warnings; then inspect `sample_tracks` at the stated landmarks and an in-between frame. A numeric pass confirms authored values and sampling only. Visual playback, editor scheduling, and export/reimport need their own evidence.

When adapting this operation list into a design-kit package, check the package's current capability-to-usedDomains mapping and declare the required domains consistently. Raw ograf_apply_operations validates the operation payload against native operation schemas; it does not receive or validate a design-kit package envelope or its usedDomains.

## If creating the clip controller

This recipe assumes both native layers already exist. Design-kit symbolic aliases resolve from the project snapshot before the complete batch executes, so a newly added controller cannot be addressed by `$layer:clip-window` inside the same batch that creates it. Put controller creation in one batch, then set `clipChildren` and the text layer's `parentId` in a later batch after the new ID can be resolved. The raw MCP equivalent is to call `add_layer`, take the returned native layer ID, then submit the layout operation with that ID in a subsequent `apply_operations` call.
