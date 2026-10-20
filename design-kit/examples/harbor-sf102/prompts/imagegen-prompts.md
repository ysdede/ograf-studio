# SF102 raster HQ v2 — built-in imagegen

This file holds the image-generation prompts that rebuild the SF102 raster plates from the original references.

**Done when:** you have used every prompt below to make its raster plate, and the original rasters are retained.

Mode: edit from the original local raster references. The workflow retains the originals and the
generated originals. It builds the full opaque plates first, then applies the exact native path masks
from `evidence/photo-extraction.json`. Resolve this reference in the bound source checkout; if missing, report that reference as unavailable. Text and primary
geometry stay native.

## Chapter coast

Use case: precise-object-edit. Input image is a LOW RESOLUTION broadcast graphic crop used only as reference for its coastal photograph. Create a clean high resolution landscape photographic plate of the SAME rocky Maine/New England coastline at sunset: dark angular rocks in foreground left, calm inlet water extending towards center horizon, evergreen trees on rocky shore at right, warm pale peach sunset and muted blue sea. Preserve camera angle, visual mood and placement of rocks and trees. Reconstruct photographic detail crisply for 1080p broadcast use. Output wide landscape 2048x1024 or largest available. Remove ALL lettering, panels, diagonal graphic bands, colored wedges, logos, typography and borders; naturally reconstruct the coastline behind them. Full opaque edge-to-edge photograph ONLY. No invented buildings, people, watermark or text.

## Arts buoys

Use case: precise-object-edit. Reconstruct this photographic asset with crisp high-resolution detail, largest available landscape resolution at least1536 pixels wide. Image is reference for WEATHERED FISHING BUOYS at RIGHT edge only. Full opaque photo plate with original wide composition: dense hanging battered wooden fishing floats on right third, foreground rounded large float with pale cream upper half and faded blue lower half, behind it rusty orange float, mustard gold and coral floats, chipped marine paint, authentic worn wood. LEFT two thirds can show additional subdued floats/background, will be covered by editable native graphic. Preserve rightmost photo framing and colors. No text, type, graphics, borders, panels, watermarks. Photo only; broadcast Maine harbor community visual identity. Do not output black/transparent empty left area.

## Community map

Use case: precise-object-edit. Create high resolution clean FULL OPAQUE illustrated map plate reconstructing this exact fictional broadcast coastal map reference. Largest available landscape output at least1536 wide. Preserve the coastline's distinctive branching bays/islands positions and road network direction. Cream pale land LEFT, desaturated deep teal coastal water center/right, pale powder-blue outer sea at right; fine thin cream roads, occasional faint muted coral road accents; delicate paper grain. Reconstruct map continuously behind all black/transparent holes (those are masks, not actual map content). Remove colored navy/gold/cream graphic triangles if visible, all labels, map markers, logos, borders, scales, compass, names and typography. Do not add satellite imagery or real named geography. This is stylized fictional scenery, not navigational cartography. Preserve overall camera framing and source aspect407:217.

## Weather coast

Use case: precise-object-edit. Reconstruct highresolution clean Maine/New England rocky shoreline photographic plate from this reference. Largestavailable landscape resolution>=1536wide. Preserve visible upperRIGHT coastal composition: pale blue sky warm cream horizon, calm blue sea, rounded jagged grayrocks entering from RIGHT at lower edge of visible corner. This image's black/transparent region is a graphic mask; reconstruct continuous coherent natural photograph behind it, full opaque edge-to-edge. No trees, houses, boats, people or extra landmarks. Photo only, no colored graphic shapes, text, borders or panels. Keep rocks prominently in right third and sea/sky upperright framing, muted daylight colors.

## Workflow findings

- A raster assessment must compare the used source pixels with the final displayed dimensions.
  Transparent canvas dimensions overstate the useful source detail.
- Keep artwork plates free of baked typography. Native masks give exact numeric geometry. They do
  not rely on generated alpha edges.
- `$layer:` references resolve at batch boundaries. Put parent references after the creation batch.
- Fictional regenerated cartography is decorative. Do not treat AI reconstruction as geographic data.
- This work upgraded the four largest enlargement cases. The other original raster fragments remain
  in v1 quality. The sailing promo already has a generated high-resolution source.
