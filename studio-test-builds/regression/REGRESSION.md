# Gradient text on a path: regression and speed checks (2026-12-21)

Builds, all on zerodensity/ograf-studio `dev` `a29261d` (its text path code is identical to `7deec70`):

| Label | Build | Text path paint |
| --- | --- | --- |
| `stock` | `7deec70` (Studio 0.50.0) | `background-clip:text` |
| `pr17` | `fix/text-path-reload-fade` @ `9a674fe1` | `background-clip:text` + a compositor layer per glyph |
| `new` | `upstream-pr/text-path-gradient-glyphs` @ `e8984afe` (#20) merged with `upstream-pr/text-path-reset` @ `19a4ac53` (#19) | SVG fill for plain linear-gradient glyphs; everything else as stock |

All GPU checks used the merged build. #19 only changes what happens while a layer has no host yet, so the paint and speed results apply to #20 alone. Each branch also passes its own unit tests alone.

Every check ran in headed Edge on an NVIDIA RTX A6000 (WebGL renderer `ANGLE (NVIDIA, NVIDIA RTX A6000 ... Direct3D11 ...)`), never headless.

## Regression matrix

`designs/tp-matrix.ogs` (built by `scripts/tpm.mjs`) has 16 path-text cases over an animated shader backdrop. Each build exported the same project (`designs/tp-matrix-*.html`). `scripts/tpcheck.mjs` does Take In, takes screenshots and a DOM record at 3, 5, 7, 9, 11 and 13 s, then Take Out, Take In again and two more frames. `scripts/celldiff.py` compares cells.

Studio rejects three combinations on a path in every build: a colour animator on a gradient, Arabic and Hebrew RTL, and a shader stroke. They cannot reach this code.

Final code (`tp-matrix-r3`). The count is pixels per cell whose largest channel differs from **stock** by more than 60, over 8 frames:

| Case | Paint in `new` | `new` vs stock | `pr17` vs stock |
| --- | --- | --- | --- |
| linear | SVG | 0 | 545-565 |
| linear + outline | CSS | 0 | 93-106 |
| fade | SVG | 422-429: stock drops the `B` of `BY` in every frame, `new` keeps it (`fade-stock-left-new-right.png`) | 546-555 |
| typewriter | SVG | 0 | 167-172 |
| rise preset, radial, conic, count-up, roll-up, opacity animator | CSS | 0 | 84-365 |
| glow + drop shadow | SVG | 0 | 248-265 |
| shader effect | SVG | 0 (no text drawn in any of the three builds) | 0 |
| serif, uppercase transform, line height 1.3 | SVG | 3 | 724-761 |
| text changed by data every 2 s | SVG | 0, or about 415 in the two frames where the feed was at a different headline | 178-778 |
| rotated layer, Impact | SVG | 10-11 | 266-311 |

DOM record for `new` over all frames:
- Each non-space glyph of an SVG case has exactly one SVG, with no stale text and no glyph holding two SVGs.
- CSS cases have no SVG and no `will-change`.
- The HTML text box and the SVG text box differ by at most 1.7 px. That is a bounding-box difference: the painted pixels above match.
- No console errors. Take Out and a second Take In leave the counts unchanged.

The earlier runs (`tp-matrix-r1`, `-r2`) used a version that painted outlined text with SVG (fill above the stroke, 5139 changed pixels) and gave every CSS glyph a layer of its own. Both were removed.

## Live switches in the editor

`scripts/liveswitch.mjs`: the matrix open in the real editor, with these changes made through MCP on the `c01-linear` layer. Record in `liveswitch/liveswitch.json`.

| Step | Glyphs on SVG | Glyphs on CSS |
| --- | --- | --- |
| start | 19 (+3 spaces) | 0 |
| stroke 4 | 0 | 22 |
| stroke 0 | 19 | 0 |
| solid fill | 0 | 0 (solid colour) |
| linear again | 19 | 0 |
| radial | 0 | 22 |
| linear again | 19 | 0 |
| rise animation | 0 | 22 |
| animation none | 19 | 0 |

No glyph had both paints and none was left transparent without paint. The editor stayed connected.

## Glyphs on d3-text-geometry-B

`d3B-survival/kicker-stock-pr17-new.png` shows frames at 3 s, 13 s and 7 s after a second Take In. Stock draws `LIVE F OM THE NEWSROOM` in every frame. `pr17` and `new` draw every letter.

## Speed (uncapped)

`scripts/ab.mjs`: vsync and the frame-rate limit off, 2.5 s settle, 10 s window, build order alternating every round. Values are the median requestAnimationFrame rate. Absolute rates moved between runs (stock d3-B read 153 earlier in the day), so compare only within a row.

| Design | Rounds | stock | pr17 | new |
| --- | --- | --- | --- | --- |
| d3-text-geometry-B | 7 | 108.7 (99.0-114.5) | | 108.6 (97.3-145.9) |
| d3-text-geometry-B | 5 | 117.1 (100.7-117.8) | 86.1 (77.5-88.7) | 109.4 (102.8-119.9) |
| tp-matrix | 3 | 164.1 (161.1-167.3) | 132.1 (126.2-136.1) | 168.1 (151.1-169.5) |

Same day, previous version (CSS glyphs with a layer each):

| Design | Rounds | stock | pr17 | that version |
| --- | --- | --- | --- | --- |
| d3-text-geometry-A | 5 | 332.8 | 309.0 | 350.2 |
| d1-lowerthird-ticker-B (no path text) | 3 | 136.9 | | 141.6 |
| d2-particles-B (no path text) | 3 | 25.2 | | 25.4 |

## Reset (#19)

`d3-text-geometry-A.ogs` open in the editor (headed Edge, real GPU), then `ograf_reset_project`. Stock reports `connected: false, responsive: false`. `new` stays `connected: true, responsive: true`.

## Not covered

- Path text under a Shader effect draws nothing in all three builds. Not investigated.
- Video output (non-realtime render) of a gradient path text was not checked.
- One graphic per page. Gradient ids carry a random prefix per runtime, so two graphics in one document cannot share ids.
