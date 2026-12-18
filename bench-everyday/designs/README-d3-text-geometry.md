# Design 3: text geometry

Files: `d3-text-geometry-A.ogs`, `d3-text-geometry-B.ogs`. 1920x1080, 25 fps, Roboto Condensed (SIL OFL 1.1, embedded). Authored on `7deec70`.

## What it exercises (variant A, no shader layers and no shader fills)
- Large display text (320 px, weight 900) with a 6 px outline and a per-character `animators` entrance (random order, y + opacity).
- Text on a path: a curved kicker (`textPath` on an arc path, `fade` effect), gradient filled; the arc line is visible.
- Gradient fills on the kicker and on the story text.
- A long multi-line block (about 380 to 480 characters, 4 to 6 wrapped lines, shrink-to-fit with wrapping) bound to the `story` field. A Logic Function replaces it every 500 ms from six stories, and `replayOnUpdate` replays a per-character fade (8 frames) on every change.
- Wipe, scale and fade entrances and exits.

## Variant B (A plus realistic shader use)
- One animated shader **layer** `Backdrop shader` (full frame, `shaders/bg-plate.glsl`) above the gradient background.
- One shader **fill** on the large display text (`shaders/text-sheen.glsl`), replacing its solid fill (the outline stays).
- B is A plus exactly those two edits.

## Known limits
- The kicker only bends in the exported/realtime renderer; `ograf_capture` draws it flat.
- A Studio editor that is reused across projects crashes ("Text path source or content is unavailable") when it loads or resets a session that holds a text-path layer, so the export step restarts the editor before this design.
