# Template sets and crops

## Template set discovery

`ograf_get_capabilities sections:["editor","templateSets","elements"]` reports the live editor's
support. Reload an older editor when `templateSets.available` is false despite a connected bridge.
Call `ograf_get_template_set` for set/template IDs, inherited settings, shared control and asset
bindings, clipboard availability, and the opaque `revision`. `includeProjects:true` is optional and
bounded; for large sets, activate one template and use the ordinary project read.

The set revision covers both structure and current template edits. It is an editor-session token,
not the numeric authoring revision. Pass the exact token to `ograf_update_template_set` and re-read
after a conflict or uncertain response. Queued requests expire without executing after their deadline.

## Commands

The update tool accepts one `operation` with these `type` values:

- `create`: optional `name`; starts a set from the current template. Replacing an open set needs `confirm:true`.
- `new_template`: optional `targetTemplateId`, `side:"before"|"after"`; creates a blank member.
- `duplicate_template`, `copy_template`, `remove_template`, `activate_template`: `templateId`.
- `paste_template`: optional `targetTemplateId`, `side`; uses the editor template clipboard.
- `rename_template`: `templateId`, `name`; `rename_set`: `name`.
- `reorder_template`: `templateId`, `targetTemplateId`, `side`.
- `undo_remove`: restores the last removed template. Removing the final member leaves an empty set.
- `set_defaults`: partial `patch`, optional `inheritance:{templateId:boolean}`.
- `set_inheritance`: `templateId`, `inherit`.
- `set_control_value`: `controlId`, JSON `value`.
- `bind_control`: `controlId`, `templateId`, `compositionId`, `fieldId` (null unlinks).
- `bind_asset`: `slotId`, `templateId`, `compositionId`, `templateAssetId` (null unlinks).
- `set_asset_slot_source`: `slotId`, `assetId` (null clears).

Removal needs `confirm:true` and user authorization. Copy/duplicate preserve same-set inherited
links and create independent template/project/composition identities. Cross-set paste keeps resolved
content/assets locally. Names are made unique; IDs remain stable through rename and reorder.

Defaults cover the main canvas size, frame rate, background, render modes, data fades/interruption,
rulers, safe-area display, snapping, grid/snap distance, and canvas bounds. Existing, new, and inserted
members inherit by default. Opt a member out before editing its owned settings independently.
Media/audio retain their required real-time profile. Resizing respects layer constraints; each member
keeps its own guides, folders, crops, and animation frame/easing identities.

After activation/default changes, read `ograf_get_project` for the new numeric project revision
before applying layer operations. Use the UI File menu for Open/Save `.ogp` and Insert `.ogs`;
these are not raw set-file MCP operations. `.ogp` is authoring source, not a playout package.

## Three crop scopes

**Layer:** `set_layer_crop` trims any visual layer without stretching it. The default `coordinateSpace`
is `layer`, with normalized 0..1 `{x,y,width,height}` inside its full frame. `crop:null` resets.

```json
{
  "type": "set_layer_crop",
  "layerId": "layer-id",
  "crop": { "x": 0.1, "y": 0.1, "width": 0.8, "height": 0.8 }
}
```

For a group, use the same canvas-pixel rectangle in one operation per group member with
`coordinateSpace:"composition"` and an explicit `frame`. The renderer retains a rotation-aware local
crop for each member. Crops follow subsequent member transforms and remain independent of wipe tracks.

**Source:** images/sequences use `update_element.patch.crop` with normalized fractions, optional
positive `sourceAspectRatio`, and `fit:"contain"|"cover"|"fill"`. `crop:null` resets an image source.
A Media Cue's complete `visual` object can include the same `crop`; omit it when resetting. Preserve
`targetLayerId`, `fit`, `positionX`, and `positionY` when replacing that object. Source fitting operates
inside the layer's existing frame; assets are never rewritten.

**Canvas:** `set_composition.crop` is a non-empty whole-pixel rectangle inside the authored canvas.
It changes capture/export dimensions and viewport origin. `crop:null` restores full output.

```json
{ "type": "set_composition", "crop": { "x": 100, "y": 50, "width": 1280, "height": 720 } }
```

Use normal revision-checked `ograf_apply_operations` preview/apply for crop batches. Inspect a real
browser composition capture, especially with shaders, live/video content, masks, and effects; SVG-only
rendering cannot establish their pixel parity. Clip/source assets and template output still require
their ordinary validation and certification before file output.
