# Repetition and Layout authoring guide

This guide reflects OGraf Studio 0.22.0 source and MCP contracts. It describes authoring data and deterministic runtime helpers; it does not certify browser rendering, playout scheduling, exact-artifact certification, or package reimport.

## repeatedData

### Repetition model choices

Choose the mechanism by the data relationship you need:

| Mechanism                     | Native operation                                              | Result and data ownership                                                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finite authored repeat        | `create_repeater`                                             | Materializes ordinary grouped layer copies and separately cloned fields from 2..100 item records. Each copy is independent and stores values as field defaults. It does not remain a live array-driven runtime collection.                                                                            |
| Data-driven repeat at playout | `create_runtime_collection`                                   | Keeps one contiguous persistent-group prototype in authoring. It requires one object-item array field and expands a bounded number of ordinary layers at runtime. One array field can drive only one collection.                                                                                      |
| Reusable saved snapshot       | `save_component`, `instantiate_component`                     | Stores selected layers and fields as a component definition. Instances clone layers and field IDs. `linked:false` is the default; `linked:true` records an explicit authoring link that can later be refreshed. Compilation emits ordinary layers/fields, not a runtime master-instance relationship. |
| Explicit linked replacement   | `update_component_from_layers`, `refresh_component_instances` | Rebuilds the saved component snapshot or explicitly replaces selected linked instances. Refresh may replace local instance edits; use a rendered preview/review when available before applying.                                                                                                       |
| Repeated visual motif         | `set_tiling_pattern`                                          | Shared pattern definition and instances, intended for repeating vector motif fields such as rows of symbols; it is distinct from data records and component snapshots.                                                                                                                                |

### Component catalog and replacement boundaries

`rename_component` changes the saved definition's name only; already materialized layer names do
not change implicitly. `update_component_from_layers` replaces the selected saved snapshot.
`refresh_component_instances` deliberately replaces selected linked instances from that snapshot:
their instance identity remains stable, but refreshed layer/field IDs are regenerated and local
instance edits can be lost. Re-read actual returned IDs before further edits. `remove_component`
removes the definition and clears matching component links while preserving the ordinary instance
layers. Native authoring-state regressions are in
[component-lifecycle.test.ts](../scripts/design-kit/component-lifecycle.test.ts); they do not prove
saved-source persistence or rendered output.

## Runtime collections

Build the prototype from all layers that make one row/item. Use `group_layers` to assign one persistent `groupId`; then bind prototype layers to the array field using `fieldKey`/`fieldId` and scalar `sourcePath` segments such as `['label']` and `['value']`. `create_runtime_collection` accepts a field ID, prototype layer IDs, finite `{x,y}` offset per item, capacity 1..100, and the only supported overflow policy, `truncate`. Capacity is copied into the array field's `maxItems` constraint. The object array and its item schema remain normal operator-facing data; collection expansion does not create a second GDD schema.

Prototype IDs must be unique, non-guide layers from one non-null persistent group, contiguous in paint order, and not already owned by another collection. The layer list must contain all internal mask/clip/motion-path dependencies. A clipping parent only masks its direct `parentId` children. During expansion, internal clip/layout/mask/motion-path IDs are remapped per item; keep source and target layers within the prototype. Offsets must be finite. Capacity, array-item schema, prototype, and field reference errors reject an operation batch atomically.

`remove_runtime_collection` removes the expansion record only. Prototype layers, its array field
and the field's capacity-derived `maxItems` constraint remain; deliberately revise those separately
when needed. A missing collection reference rejects and rolls back the full operation batch.

Sorting, paging, and identity are separate controls:

- `sortPath` selects a nested scalar sort value. `sortDirection` is `none`, `ascending`, or `descending`. Numeric values compare numerically; other values compare as locale-aware strings with numeric ordering. Equal comparisons retain source order.
- `itemKeyPath` selects a stable key value from the selected object. If absent or unresolved, the original source-array index is used as the key.
- `pageSize: 0` means capacity. A positive page size is limited to capacity. `page` is zero-based. Runtime selects displayed position `page * effectivePageSize + slot` after sorting and paging.
- A generated collection layer's `slot` is the displayed position in the expanded collection, not necessarily the source-array index. Runtime binding resolves the selected sorted/paged entry and records its original source `index`. Use source IDs/keys for item identity, not the slot number.
- Array item bindings traverse an object after selecting an item; general field source paths do not index arrays. Scalar arrays do not form collections.

Collection selection and bound elements/effects are pure functions of the current data snapshot. They should reproduce when seeking backward or applying the same timestamp/data again. This deterministic helper behavior is not proof of browser schedule timing or visual fit. Use representative data cases for empty input, one item, capacity, over capacity, sort ties, reordered records, and an empty/out-of-range page.

## Auto-layout and hierarchy

`set_layer_layout` owns persistent canvas `groupId`, transform `parentId`, clipping (`clipChildren`), constraints, and the optional `autoLayout` config. A canvas group organizes/targets ordinary layers; it does not imply parent positioning, clipping, shared bindings, or a runtime instance. A parent defines a transform/hierarchy relationship; clipping masks direct children when `clipChildren` is true. Timeline folders organize editor rows only.

`autoLayout.direction` is `none`, `horizontal`, or `vertical`; `gap` and four paddings are nonnegative authored pixels. `align` is start/center/end/stretch. `hugWidth` and `hugHeight` size the parent from visible children; `minWidth` and `maxWidth` clamp hugged width (`maxWidth: 0` means no max); `collapseHidden` determines whether hidden children participate. Numeric layout values are normalized to nonnegative integer pixels. It is layout geometry evaluated from transforms, not a collection or a paint-order operation. Verify any layout that combines text measurement, transforms, clipping, or effects in rendered output.

## Fillable request card and native scenario

Use [`templates/repetition-layout-fields.template.json`](templates/repetition-layout-fields.template.json) for human intent. Use [`templates/repetition-layout-scenario.template.json`](templates/repetition-layout-scenario.template.json) as the raw native operation example. The input card is not another scene DSL. Read current IDs and revision through the native project before constructing operations; the scenario uses selectors and current-source examples to avoid invented IDs.

The card distinguishes finite repeater item records, object-array runtime data, component selection/link/refresh, array/prototype/capacity/overflow, sorting/stable-key/page semantics, and auto-layout parent/group settings. Conditional fields and supported options mirror `packages/agent-tools/src/schemas.ts`; `packages/authoring-core/src/types.ts` and source implementation remain authoritative for operation behavior.

## Evidence boundary and reviewed operation names

Reviewed native operations: `add_data_field`, `add_layer`, `group_layers`, `set_layer_bindings`, `create_repeater`, `create_runtime_collection`, `update_runtime_collection`, `remove_runtime_collection`, `save_component`, `instantiate_component`, `rename_component`, `remove_component`, `update_component_from_layers`, `refresh_component_instances`, `set_layer_layout`, `set_layer_mask`, `duplicate_group`, and `set_tiling_pattern`. Source checks also reviewed `packages/scene-model/src/repeaterRecipes.ts`, `components.ts`, `autoLayout.ts`; `packages/authoring-core/src/operations.ts`; `packages/ograf-runtime/src/runtimeCollections.ts` and `runtimeBindings.ts`; and the canonical `design-kit/examples/data-collection.design.json`.

The companion test exercises the native MCP schemas and atomic apply path, collection binding selection for sorted/paged slots, positive finite/runtime collection operations, and invalid capacity/reference boundaries. Browser visual capture, renderer-specific text/mask/layout behavior, scheduled update timing, export certification, and import/reimport are separate pending evidence.

## Hug sizing and animated dimensions

Runtime auto-layout runs after track sampling. On an axis with hugWidth or hugHeight, its content/min/max calculation owns the resulting dimension; an authored width/height track is not a normalized reveal of the dynamically hugged size. Verify post-layout geometry separately from raw track samples.

A larger fixed reveal mask can avoid cropping but changes reveal timing for shorter data. Layer scaleX and bindings to animation-key values are not native authoring capabilities. Do not label either construction as preserving arbitrary data-dependent reveal choreography. A motion/design choice or a reproduced and reviewed runtime extension is required; no such extension or visual approval is established here.

## Live text capacity and centered layout: verified boundary

Horizontal flow assigns direct-child X after track sampling, and hug owns its axis dimension. A centered growing root under a canvas-wide vertical-flow carrier is a source-derived proposal requiring native browser verification; authoring center constraints alone do not implement runtime centering after a data change. Existing per-layer X/width choreography must be checked explicitly.

For the measured scorebug boundary, 305 px name allocation + 100 px score allocation + 52 px padding gives a proposed 457 px team panel, with a 340 px center and 1254 px total footprint centered at x=333. This is an alternate design proposal, not an approved replacement for the 1040 px reference. Font size, data caps and production gates remain unchanged.

Generic element binding assignment suggests low-level `fontSize` binding may work, but editor omission and generic source assignment do not prove either impossibility or production support. Transform X/width are separate from element-property assignment. Require a reproduced native/browser example before offering dynamic sizing as a production recipe.
