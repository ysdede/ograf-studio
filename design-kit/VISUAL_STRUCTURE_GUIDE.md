# Visual structure authoring guide

This file states the visualStructure authoring model, its operations and its evidence boundary.

**Done when:** you can author the composition, transforms, groups, guides, flags and semantics, and you know what the test proves.

## Steps

- [ ] 1. Follow the current Studio 0.22 development source and the native MCP operation schemas.
      - This guide describes the authoring model and transaction behavior.
      - This guide does not establish browser pixels, export conformance, runtime timing or reimport fidelity.

- [ ] 2. Read the live composition.
      - Do not treat the defaults as a production requirement.
      - `createProject()` starts its main composition at 1920 × 1080, 25 fps, with `backgroundColor: "transparent"`.
      - `set_composition` changes name, width, height, frame rate, update-transition frames/interruption and background color.
      - The MCP schema requires width, height and frame rate to be positive when supplied.
      - Transition durations are composition frames.
      - Convert from seconds with the actual composition frame rate and the requested rounding policy.

- [ ] 3. Keep the composition background transparent for an alpha channel.
      - Layer opacity is a separate unitless value in 0..1.
      - Paint alpha and effect alpha are separate again.
      - A visible editor presentation background does not replace a composition background.
      - A visible editor presentation background is not proof that exported alpha is correct.

- [ ] 4. Set the layer transform values.
      - Each layer has independent keyframes on the composition ruler.
      - Authored `x`, `y`, `width` and `height` are composition pixels.
      - Core normalizes those four values to integer pixels.
      - Core keeps width and height at least one pixel.
      - Rotation, opacity and `transformOriginX/Y` retain decimal precision.

- [ ] 5. Keep opacity and origins inside the schema limits.
      - The MCP transform schema constrains opacity to 0..1.
      - Origins default to 0.5/0.5 and act as proportions of the layer bounds.
      - The schema does not clamp the origins.
      - Use origin values in 0..1 unless an off-bounds pivot is intentional.
      - A layer's transform parent is a separate hierarchy relation.
      - Do not infer a transform parent from paint position.

- [ ] 6. Control paint order through the layer array.
      - The `composition.layers` array determines paint order.
      - `add_layer.index` inserts at an array position.
      - `reorder_layers` requires a complete permutation of current native layer IDs.
      - List each current native layer ID exactly once.
      - Canvas grouping and timeline folders do not combine, reorder or composite their members.

- [ ] 7. Use a transform parent for a layer hierarchy.
      - A transform parent uses `parentId` and `set_layer_layout`.
      - Verify transform propagation for the actual editing and playback path.
      - A parent keyframe does not establish shared animated child motion or opacity.
      - `clipChildren` clips direct children only.
      - `clipChildren` is not a general grouping mechanism.

- [ ] 8. Use a persistent canvas group for authoring organization.
      - A persistent canvas group uses `groupId`, `group_layers` and `ungroup_layers`.
      - A persistent canvas group marks independent layers as one authoring group.
      - It does not make them one layer or a transform parent.
      - `ungroup_layers` accepts `groupId` or `layerIds`, not both.
      - `ungroup_layers` refuses to ungroup a runtime-collection prototype.
      - Remove that collection before you ungroup the prototype.

- [ ] 9. Use a timeline folder for timeline rows only.
      - A timeline folder uses `composition.layout.timelineFolders`.
      - Its operations are `create_timeline_group`, `rename_timeline_group`, `set_timeline_group_color` and `ungroup_timeline_group`.
      - A timeline folder organizes timeline rows only.
      - Creating a folder moves selected layer IDs out of any prior folder.
      - Ungrouping deletes the folder record.
      - Ungrouping preserves layer order, IDs, transforms and canvas `groupId`.

- [ ] 10. Remove a layer only when the removal is legal.
      - `remove_layer` rejects a referenced mask source.
      - `remove_layer` rejects a runtime collection prototype member.
      - On a successful removal, direct children detach by their `parentId` set to null.
      - On a successful removal, visual-rule references are pruned.
      - Read current project state and use IDs returned by native operations.
      - Example placeholders are not IDs.

- [ ] 11. Set the editor layout with `set_composition_layout`.
      - It controls rulers, action-safe/title-safe overlays, center marker, outside-canvas dimming, snapping, grid, bounds preview and overflow preview.
      - These settings are authoring UI state.
      - These settings are not scene elements or export-safe-area enforcement.

- [ ] 12. Add and update canvas guides.
      - `add_canvas_guide` and `update_canvas_guide` accept vertical/horizontal composition-pixel positions.
      - The operation rounds positions to an integer.
      - The operation does not clamp to canvas bounds.
      - `remove_canvas_guide` deletes only that editor guide.

- [ ] 13. Set layer flags with `set_layer_flags`.
      - The flags are `isVisible`, `isGuide`, `isMaskOnly` and `blendMode`.
      - A layer marked `isGuide` is editor-only and does not render.
      - `isMaskOnly` retains a layer for matte consumers without painting normally.
      - Blend mode is a static property evaluated inside the isolated composition.
      - Supported modes are `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference` and `exclusion`.

- [ ] 14. Write the authoring semantics with `set_layer_semantics`.
      - It writes an authoring-only role, tags and description.
      - The roles are `none`, `background`, `container`, `accent`, `headline`, `subheadline`, `label`, `value`, `logo`, `image`, `icon`, `mask`, `decorative`, `ticker`, `score` and `custom`.
      - Core trims and de-duplicates tags.
      - Names and semantics help search, QA and collaboration.
      - Neither changes playout or automatically creates bindings.

- [ ] 15. Use the fillable request card and the scenario template.
      - Use `templates/visual-structure-fields.template.json` for human intent.
      - That file is not a scene DSL.
      - Use `templates/visual-structure-scenario.template.json` for actual operation shapes.
      - Read current revision, composition ID and layer IDs before you apply.
      - The companion test substitutes IDs returned by native calls.
      - The companion test executes the scenario through in-memory MCP.
      - The field card separates composition settings, transform values and layer visibility/guide/mask flags.
      - The field card separates semantics, safe-area overlays and canvas guides.
      - The field card separates persistent groups, transform parenting, timeline folders and paint ordering.

- [ ] 16. Derive conditional selections and options from the schemas.
      - Conditional selections and options come from `packages/agent-tools/src/schemas.ts`.
      - Behavior is grounded in `packages/authoring-core/src/operations.ts`.
      - Behavior is grounded in `packages/scene-model/src/{factory,authoredTransform,types}.ts`.
      - Behavior is grounded in the authoring invariants reference.
      - The authoring invariants reference is `skills/ograf-authoring/references/ograf-invariants.md`.

- [ ] 17. Use the reviewed operations.
      - Reviewed operations: `set_composition`, `set_composition_layout`, `add_canvas_guide`, `update_canvas_guide`, `remove_canvas_guide`, `add_layer`, `remove_layer`, `rename_layer`, `set_layer_flags`, `set_layer_semantics`, `group_layers`, `ungroup_layers`, `create_timeline_group`, `rename_timeline_group`, `set_timeline_group_color`, `ungroup_timeline_group`, `reorder_layers`.

- [ ] 18. Know the evidence boundary of the companion test.
      - The test asserts native model mutations, normalization, revision behavior and transaction rollback.
      - It does not certify visible rendering, alpha pixels, keyboard/UI operation, OGraf packaging, broadcast-safe design or import/reimport behavior.
      - Rendered safe margins and per-renderer element support need separate evidence.

- [ ] 19. Keep native layer names through compilation.
      - Native `Layer.name` is an authoring input.
      - `add_layer.name` or a native rename sets it.
      - Compiler fix `4731b13` retains it as optional `CompiledLayer.name`.
      - The importer uses an available nonblank string before its text/type fallback.
      - Legacy and malformed names retain the fallback, with an explicit warning.
      - Collection prototypes pass through the same compiler path.
      - Name preservation is metadata.
      - Name preservation is not a rendered-pixel change or visual approval.
      - Existing certified ZIPs remain unchanged.
      - Existing certified ZIPs can still lose names.

- [ ] 20. Keep the editable master authoritative.
      - Brand Kit token definitions and links remain intentionally omitted from compiled playout exports.
      - Keep `.ogs` as the authoritative editable master.
      - Do not describe a ZIP import as a lossless authoring round trip.

- [ ] 21. Parent opacity is not a whole-graphic fade.

- [ ] 22. Imported pose snapshots versus sampled geometry.
