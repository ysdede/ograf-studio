# Harbor SF102

Seventeen graphics plus an editable overview, authored against one supplied still.

| | |
|---|---|
| reference | `reference.png`, 1448x1086 — controls copy, silhouette and palette |
| graphics | 17 standalone on 1920x1080; the overview is 1448x1086 |
| motion | 24-frame IN, 18-frame OUT at 60fps — authored choices, disclosed as such |
| resources | 12 source-extracted, plus 1 authorised image-generation reconstruction |

## What makes it worth reading

- **The editable/raster split is deliberate.** Text, weather/event/map icons, geometric panels,
  labels and timeline groups stay editable. The lighthouse illustration and the photo and map
  portions stay raster. Whole cards are never flattened into one picture, so a later copy change is
  still a text change.
- **`prompts/` records a real image-generation flow**, not just its result: `imagegen-prompt.txt`
  names the use case, the input, the single region to reconstruct, everything to remove, what to
  preserve, the constraints, and the output composition — then records the saved resource and closes
  with the scope line *"authored photographic reconstruction; not exact original-photo recovery"*.
  The matching outputs are in `assets/photos/`. This is the pattern to copy when one asset needs to
  be regenerated rather than drawn.
- **Deferred work is named.** The brief states that long-copy capacity remains deferred, instead of
  leaving a reader to discover it.

## What it does not claim

No exact-pixel match and no recovered original motion. Fonts and the IN/OUT frame counts are authored
choices. The overview is a placement study, not a claim that the modules are one artwork.

## Where to start

Read `prompts/imagegen-prompt.txt` first — it is short and shows how carefully the scope of a single
regenerated resource was defined. Then `graphic.design.json`, then compare a card in
`assets/photos/` against the same region in `reference.png` to see what was reconstructed and what
was kept as source.
