# Design 2: starting-soon screen with 300 moving shapes

Files: `d2-particles-A.ogs`, `d2-particles-B.ogs`. 1920x1080, 25 fps, Roboto Condensed (SIL OFL 1.1, embedded). Authored on `7deec70`.

Studio 0.50 has no particle system or emitter. The closest native feature is the layer loop, so the field is 300 real layers, each with its own infinite local loop (`set_layer_loop`, lifecycle activation, 75-199 frame period, random phase) that drives x, y and scale, and rotation on the stars and hexagons. The brief's other alternative (a Function-driven field) is capped at 100 items per runtime collection in 0.50, so it would not reach 200+ shapes.

## What it exercises (variant A, no shader layers and no shader fills)
- 300 shape layers: 165 circles, 45 stars, 56 hexagons, 34 rings. Seeded, so the field is reproducible (`scripts/bench-everyday/design2.mjs`, seed 20261217).
- Effects: layer blur on 48 circles (2 to 7 px, bokeh), a colored glow (drop shadow, 0 offset, 14 px blur) on 65 shapes.
- Lifecycle: every shape fades in over 12 frames and out over 10; title slides up; rule wipes in.
- Text: 210 px headline with a per-grapheme `rise` entrance, 64 px countdown line.
- Live data: a Logic Function writes one text field (`countdown_line`, "STARTS IN mm:ss") once a second.
- Static gradient background rectangle.

## Variant B (A plus realistic shader use)
- One animated shader **layer** `Backdrop shader` (full frame, `shaders/bg-plate.glsl`) above the gradient background and below the shapes.
- One shader **fill** on the title text (`shaders/text-sheen.glsl`).
- B is A plus exactly those two edits.
