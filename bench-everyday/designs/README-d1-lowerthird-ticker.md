# Design 1: lower third + ticker + live data bug

Files: `d1-lowerthird-ticker-A.ogs`, `d1-lowerthird-ticker-B.ogs`. 1920x1080, 25 fps, square corners, Roboto Condensed (SIL OFL 1.1, embedded), News style pack. Authored on `7deec70` with its own editor and MCP.

## What it exercises (variant A, no shader layers and no shader fills)
- Studio recipes `lower-third` and `ticker`, unlinked (`asComponent:false`), with the recipes' default shader panels replaced by solid colors.
- Animated in / hold / out: keyframed x, width and opacity on every part, 12 frames in, 12 frames out, stepped hold.
- Text animators: `textAnimation.animators` with `unit:"character"` on the headline (random order, y + opacity) and the subheadline (x + opacity); `roll-up` with `replayOnUpdate` on the live value, so characters animate every time the value changes (once a second, inside the measured window).
- Native ticker: 24 headlines plus separator images (48 items), 180 px/s, edge fades, `next-appearance` update policy, scrolls continuously.
- Live data: a Logic Function wakes once a second and writes one text field (`live_value`, a market index line) that is bound to the `Live` bug text.
- Data fields with limits (`guest_name`, `guest_title`, `ticker_label`, `ticker_first`, `live_value`).

## Variant B (A plus realistic shader use)
- One animated shader **layer** `Backdrop shader` (full frame, 1920x1080, slow drifting light bands over a deep blue gradient, `shaders/bg-plate.glsl`), placed behind everything.
- One shader **fill** on the lower-third headline text (`shaders/text-sheen.glsl`, a sweeping sheen), replacing its gradient fill.
- Nothing else differs. B is made by opening A and applying only these two edits.
