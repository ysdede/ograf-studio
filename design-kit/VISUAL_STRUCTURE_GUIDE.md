# Visual structure authoring guide

## visualStructure

This guide follows the current Studio 0.22 development source and native MCP operation schemas. It describes the authoring model and transaction behavior. It does not establish browser pixels, export conformance, runtime timing, or reimport fidelity.

### Canvas, dimensions, frame rate, and alpha

`createProject()` currently starts its main composition at 1920 × 1080, 25 fps, with `backgroundColor: "transparent"`. Read the live composition instead of treating those defaults as a production requirement. `set_composition` changes name, width, height, frame rate, update-transition frames/interruption, and background color. MCP schema requires width, height, and frame rate to be positive when supplied. Transition durations are composition frames; convert from seconds using the actual composition frame rate and the requested rounding policy.

Keep the composition background transparent when the graphic needs an alpha channel. Layer opacity is a separate unitless value in 0..1; paint alpha and effect alpha are separate again. A visible editor presentation background is not a replacement for a composition background or proof that exported alpha is correct.

### Transforms and paint order

Each layer has independent keyframes on the composition ruler. Authored `x`, `y`, `width`, and `height` are composition pixels; core normalizes those four values to integer pixels and keeps width/height at least one pixel. Rotation, opacity, and `transformOriginX/Y` retain decimal precision. Opacity is constrained by the MCP transform schema to 0..1. Origins default to 0.5/0.5 and act as proportions of the layer bounds; the schema does not clamp them, so use values in 0..1 unless an off-bounds pivot is intentional. A layer's transform parent is a separate hierarchy relation; do not infer one from its paint position.

The `composition.layers` array determines paint order. `add_layer.index` inserts at an array position. `reorder_layers` requires a complete permutation of current native layer IDs, exactly once each. Canvas grouping and timeline folders do not combine, reorder, or composite their members.

### Three different group/hierarchy concepts

| Concept                 | Native fields / operations                                                                                                                   | What it does                                                                                                                                                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transform parent        | `parentId`, `set_layer_layout`                                                                                                               | Establishes a layer hierarchy. Verify transform propagation for the actual editing/playback path; a parent keyframe does not establish shared animated child motion or opacity. `clipChildren` clips direct children only; it is not a general grouping mechanism.                                                                                            |
| Persistent canvas group | `groupId`, `group_layers`, `ungroup_layers`                                                                                                  | Marks independent layers as one authoring group. It does not make them one layer or a transform parent. `ungroup_layers` accepts `groupId` or `layerIds`, not both. It refuses to ungroup a runtime-collection prototype until that collection is removed. |
| Timeline folder         | `composition.layout.timelineFolders`, `create_timeline_group`, `rename_timeline_group`, `set_timeline_group_color`, `ungroup_timeline_group` | Organizes timeline rows only. Creating a folder moves selected layer IDs out of any prior folder. Ungrouping deletes the folder record while preserving layer order, IDs, transforms, and canvas `groupId`.                                                |

`remove_layer` rejects removal of a referenced mask source and of a runtime collection prototype member. On a successful removal, direct children are detached by setting their `parentId` to null and visual-rule references are pruned. Read current project state and use IDs returned by native operations; example placeholders are not IDs.

### Guides, safe areas, flags, and semantics

`set_composition_layout` controls editor layout: rulers, action-safe/title-safe overlays, center marker, outside-canvas dimming, snapping, grid, bounds preview, and overflow preview. These settings are authoring UI state, not scene elements or export-safe-area enforcement. `add_canvas_guide` and `update_canvas_guide` accept vertical/horizontal composition-pixel positions; the operation rounds positions to an integer and does not clamp to canvas bounds. `remove_canvas_guide` deletes only that editor guide.

`set_layer_flags` controls `isVisible`, `isGuide`, `isMaskOnly`, and `blendMode`. A layer marked `isGuide` is editor-only and does not render. `isMaskOnly` retains a layer for matte consumers without painting normally. Blend mode is a static property evaluated inside the isolated composition. Supported modes are `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, and `exclusion`.

`set_layer_semantics` writes an authoring-only role, tags, and description. Roles are `none`, `background`, `container`, `accent`, `headline`, `subheadline`, `label`, `value`, `logo`, `image`, `icon`, `mask`, `decorative`, `ticker`, `score`, and `custom`. Core trims and de-duplicates tags. Names and semantics help search, QA, and collaboration; neither changes playout or automatically creates bindings.

### Fillable request card and native operation example

Use [`templates/visual-structure-fields.template.json`](templates/visual-structure-fields.template.json) for human intent; it is not a scene DSL. Use [`templates/visual-structure-scenario.template.json`](templates/visual-structure-scenario.template.json) for actual operation shapes. Read current revision, composition ID, and layer IDs before applying. The companion test substitutes IDs returned by native calls and executes the scenario through in-memory MCP.

The field card separates composition settings, transform values, layer visibility/guide/mask flags, semantics, safe-area overlays, canvas guides, persistent groups, transform parenting, timeline folders, and paint ordering. Conditional selections and options are derived from `packages/agent-tools/src/schemas.ts`; behavior is grounded in `packages/authoring-core/src/operations.ts`, `packages/scene-model/src/{factory,authoredTransform,types}.ts`, and the authoring invariants reference.

### Reviewed operations and evidence boundary

Reviewed operations: `set_composition`, `set_composition_layout`, `add_canvas_guide`, `update_canvas_guide`, `remove_canvas_guide`, `add_layer`, `remove_layer`, `rename_layer`, `set_layer_flags`, `set_layer_semantics`, `group_layers`, `ungroup_layers`, `create_timeline_group`, `rename_timeline_group`, `set_timeline_group_color`, `ungroup_timeline_group`, and `reorder_layers`.

The test asserts native model mutations, normalization, revision behavior, and transaction rollback. It does not certify visible rendering, alpha pixels, keyboard/UI operation, OGraf packaging, broadcast-safe design, or import/reimport behavior. Rendered safe margins and per-renderer element support need separate evidence.

### Parent opacity is not a whole-graphic fade

### Imported pose snapshots versus sampled geometry

## Compiled editable layer names

Native `Layer.name` is an authoring input (`add_layer.name` or native rename). Compiler fix `4731b13` retains it as optional `CompiledLayer.name`; the importer uses an available nonblank string before its text/type fallback. Legacy and malformed names retain the fallback, with an explicit warning. Collection prototypes pass through the same compiler path. Name preservation is metadata, not a rendered-pixel change or visual approval. Existing certified ZIPs remain unchanged and can still lose names.

Brand Kit token definitions and links remain intentionally omitted from compiled playout exports. Keep `.ogs` as the authoritative editable master; do not describe a ZIP import as a lossless authoring round trip.
