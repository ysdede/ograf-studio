# Gradient text on a path: regression and speed checks (2026-12-21)

Builds, all from zerodensity/ograf-studio `dev` `a29261d` (text path code identical to `7deec70`):

| Label | Build | Text path paint |
| --- | --- | --- |
| `stock` | `7deec70` (Studio 0.50.0) | `background-clip:text` |
| `pr17` | `fix/text-path-reload-fade` @ `9a674fe1` | `background-clip:text` + a compositor layer per glyph |
| `new` | `upstream-pr/text-path-gradient-glyphs` @ `615e2586` + `upstream-pr/text-path-reset` @ `19a4ac53` | SVG fill for plain linear-gradient glyphs, CSS + layer for the rest |

Every check ran in headed Edge on an NVIDIA RTX A6000 (WebGL renderer `ANGLE (NVIDIA, NVIDIA RTX A6000 ... Direct3D11 ...)`), never headless.

## Regression matrix

`designs/tp-matrix.ogs` (built by `scripts/tpm.mjs`): 16 path-text cases over an animated shader backdrop. The same project was exported by each build (`designs/tp-matrix-*.html`). `scripts/tpcheck.mjs` takes Take In, screenshots and a DOM record at 3, 5, 7, 9, 11 and 13 s, Take Out, Take In again, and two more frames.

Studio rejects three combinations on a path in every build (colour animator on a gradient, Arabic and Hebrew RTL, shader stroke), so they cannot reach this code.

Pixels per cell whose largest channel differs from `pr17` by more than 60, `new` vs `pr17`, final code (`tp-matrix-r2`):

| Case | Paint in `new` | Changed pixels (8 frames) | Look |
| --- | --- | --- | --- |
| linear | SVG | 627-649 | same (edge smoothing, see `zoom-pr17-left-new-right.png`) |
| linear + outline | CSS + layer | 3 | same |
| fade | SVG | 178-182 | same |
| typewriter | SVG | 185-192 | same |
| rise preset, radial, conic, count-up, roll-up, opacity animator | CSS + layer | 0 | identical |
| glow + drop shadow | SVG | 286-304 | same (`zoom2.png`) |
| shader effect | SVG | 0 | text missing in all three builds, stock included |
| serif, uppercase transform, line height 1.3 | SVG | 772-809 | same |
| text changed by data every 2 s | SVG | 197-494 | same text, glyph count follows the text |
| rotated layer, Impact | SVG | 279-338 | same |

DOM record for `new` at every frame: one SVG per non-space glyph, no stale SVG text, no glyph with two SVGs, no console errors. After Take Out and Take In the counts are unchanged.

An earlier run (`tp-matrix-r1`) painted outlined text with SVG too; it put the fill above the outline (5139 changed pixels), so outlined text now keeps the CSS paint.

## Glyphs on d3-text-geometry-B

`d3B-survival/kicker-stock-pr17-new.png`: frames at 3 s, 13 s and 7 s after a second Take In. Stock draws `LIVE F OM THE NEWSROOM` in every frame; `pr17` and `new` draw every letter.

## Speed (uncapped)

`scripts/ab.mjs`: vsync and frame-rate limit off, 2.5 s settle, 10 s window, build order alternates every round, median requestAnimationFrame rate.

| Design | Rounds | stock | pr17 | new |
| --- | --- | --- | --- | --- |
| d3-text-geometry-B | 5 | 114.6 (111.7-117.2) | 87.7 (84.6-92.1) | 114.0 (112.4-117.1) |
| d3-text-geometry-A | 5 | 332.8 (287.8-357.9) | 309.0 (296.9-394.4) | 350.2 (335.5-359.5) |
| d1-lowerthird-ticker-B (no path text) | 3 | 136.9 | | 141.6 |
| d2-particles-B (no path text) | 3 | 25.2 | | 25.4 |

## Reset

Open `d3-text-geometry-A.ogs` in the editor (headed Edge, real GPU), then `ograf_reset_project`: stock reports `connected: false, responsive: false`; `new` stays `connected: true, responsive: true`.
