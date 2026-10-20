# Harbor SF102

This file describes the Harbor SF102 worked example: 17 graphics and one editable overview, authored against one supplied still.

**Done when:** You can state the editable and raster split, the authored choices and the deferred item.

|           |                                                                          |
| --------- | ------------------------------------------------------------------------ |
| reference | `reference.png`, 1448x1086 — controls copy, silhouette and palette       |
| graphics  | 17 standalone on 1920x1080; the overview is 1448x1086                    |
| motion    | 24-frame IN, 18-frame OUT at 60fps — authored choices, disclosed as such |
| resources | 12 source-extracted, plus 1 authorised image-generation reconstruction   |

## What makes it worth reading

- **The editable and raster split is deliberate.** Text, weather, event and map icons, geometric panels, labels and timeline groups stay editable. The lighthouse illustration, the photo and map portions stay raster. The author never flattens a whole card into one picture. A later copy change is still a text change.
- **`prompts/` records a real image-generation flow, not just its result.** The file `imagegen-prompt.txt` names the use case, the input and the single region to reconstruct. It also names everything to remove, what to preserve, the constraints and the output composition. It records the saved resource. It closes with the scope line "authored photographic reconstruction; not exact original-photo recovery". The matching outputs are in `assets/photos/`. Copy this pattern when you must regenerate one asset and not draw it.
- **The brief names the deferred work.** It states that long-copy capacity remains deferred. A reader does not have to discover this later.

## What it does not claim

The example claims no exact-pixel match and no recovered original motion. Fonts and the IN/OUT frame counts are authored choices. The overview is a placement study, not a claim that the modules are one artwork.

## Where to start

Read `prompts/imagegen-prompt.txt` first. It is short and shows how carefully the author defined the scope of a single regenerated resource. Then read `graphic.design.json`. Then compare a card in `assets/photos/` against the same region in `reference.png`. This comparison shows what the author reconstructed and what the author kept as source.
