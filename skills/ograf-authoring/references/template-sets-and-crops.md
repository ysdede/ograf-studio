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
- `set_setting_override`: `templateId`, `key`, `override`; pins/resets one setting. Keys are
  top-level settings or `layout.KEY`. Values remain in the editable child project.
- `set_brand_kit`: `brandKit:{name,tokens}`; explicitly adopts a typed master kit.
- `upsert_brand_token`: complete `token:{id,key,name,type,value,description}`.
- `remove_brand_token`: `tokenId`; linked uses must be removed first.
- `set_brand_token_override`: `templateId`, `tokenId`, `override`; pins/resets a shared token.
- `upsert_brand_style`: `kind:"typography"|"background"`, complete `style`.
- `remove_brand_style`: `kind`, `styleId`; detach uses/default selection first.
- `set_brand_style_override`: `kind`, `templateId`, `styleId`, `override`.
- `apply_typography`: active-composition `layerIds`, `presetId` (null detaches).
- `reset_typography_property`: `layerId`, `property`.
- `set_background_style`: `styleId` (null restores solid color), `asDefault:true` for the set default.
- `set_background_paint`: complete `paint`; null removes the rich output paint locally.
- `reset_background`: restores inherited selection/paint for the active composition.
- `set_control_value`: `controlId`, JSON `value`.
- `bind_control`: `controlId`, `templateId`, `compositionId`, `fieldId` (null unlinks).
- `bind_asset`: `slotId`, `templateId`, `compositionId`, `templateAssetId` (null unlinks).
- `set_asset_slot_source`: `slotId`, `assetId` (null clears).

Removal needs `confirm:true` and user authorization. Copy/duplicate preserve same-set inherited
links and create independent template/project/composition identities. Cross-set paste keeps resolved
content/assets locally. Names are made unique; IDs remain stable through rename and reorder.

Defaults cover the main canvas size, frame rate, background, render modes, data fades/interruption,
rulers, safe-area display, snapping, grid/snap distance, and canvas bounds. Existing, new, and inserted
members inherit by default. Every supported setting stays editable: an edit creates a per-property
override, and Reset restores inheritance. Explicit override presence, not equality to the master,
decides whether later master changes propagate. Whole-member opt-out remains available.
Media/audio retain their required real-time profile. Resizing respects layer constraints; each member
keeps its own guides, folders, crops, and animation frame/easing identities.

The optional set-owned `brandKit` shares primitive color, number, text, font-family and font-weight
tokens. Stable IDs survive key renames. Explicit adoption maps compatible semantic keys, never
display names; incompatible key collisions fail atomically. Template `brandKitOverrides` pin token
values. Object `designTokenBindings[].overridden:true` retains the reset source while preserving a
designer's locally authored value; `bind_design_token` restores a live binding. `update_element`
and Properties edits mark affected token bindings as overridden. Runtime data/animation precedence
is unchanged. Token creation alone does not bind every object.

The UI offers Brand Kit scopes **Template Set** and **This template**, origin badges and Reset.
Shared font assets are embedded in resolved child projects. Generated CSS is a safe custom-property
view of typed tokens, not arbitrary selectors or a runtime stylesheet dependency. `.ogp` preserves
the master/override metadata; standalone saves and OGraf exports keep resolved ordinary values and
assets. The generated view includes safe typography/static-paint variables; shader/media paints
are rendered by OGraf, not CSS. `.ogp` deduplicates shared asset bytes and rehydrates child projects;
standalone source/export must use Studio's resolved save/export workflow.

`brandKit.typography` entries are `{id,name,properties:{fontFamily,fontSize,fontWeight,lineHeight,
letterSpacing,textAlign,textTransform}}`. Names/IDs identify combined styles, not layer content.
`layer.typographyBinding:{presetId,overrides?:TypographyProperty[]}` tracks explicit object overrides.
Applying a different preset replaces typography-owned primitive token links only; palette bindings,
rich runs, transforms and animation survive. Designer/MCP element edits mark only affected preset
properties. Bound field defaults update with the style; operator/runtime values keep their precedence.

`brandKit.backgrounds` entries are `{id,name,paint:Paint}`. `defaultBackgroundStyleId:string|null`
sets the main-composition default; omitted leaves existing selections alone. Templates store
`typographyOverrides`, `backgroundOverrides` and `backgroundOverridden` independently. Compositions
hold resolved `backgroundPaint`, optional `backgroundStyleId` and `backgroundPaintOverridden`.
Reset removes local pins, not the reusable style. A synthetic full-canvas rectangle compiles below
artwork and shares ordinary shader/media clocks; it is not a selectable authoring layer. Media is
muted and real-time-only, live tags retain ZeroDensityHTML requirements, and webcams never autostart.
Shared font/media assets and notices are included in standalone output. Presentation backgrounds
remain editor-only and are not these output paints.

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
