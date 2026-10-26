# Fframes porting guide

Port a user-approved fframes prototype (real Rust renders already approved) into
native editable OGraf without redesigning it. This guide is the verified recipe
set from the VOLT Sports Network port (October 2026); every rule below was paid
for as a failed cycle and then confirmed on certified output. Use it together
with `AUTHORING_PROTOCOL.md`, `ELEMENTS_GUIDE.md`, `TIMELINE_AND_MOTION_GUIDE.md`
and `DELIVERY_GUIDE.md`.

**Done when:** the certified native hold frames match the approved fframes
reference frames, all probe gates pass, and every deviation is either fixed or
recorded in the package limitations.

## Read the contracts before authoring

The generated contracts answer most questions before they become build errors:
`generated/capabilities.json` (element schemas, animatable properties, easing)
and `generated/mcp-contracts.json` (exact operation arguments). Two rules that
hide there and bite late: color data fields must match `^#[0-9a-f]{6}$`
(**lowercase hex**), and text `minFontSize` must be `<= fontSize`.

## Verified translation recipes

| fframes construct                                   | native target                 | the rule that saves a cycle                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `svgr!` polygon / house-shape slab                  | `path` layer                  | `d` in **layer-local** coordinates and `viewBoxWidth/Height` equal to the **layer box**; position with the box transform. Absolute-canvas `d` with a canvas-sized viewBox renders microscopic.                                                                                 |
| Global IN/OUT alpha envelope (lib-level)            | per-layer `opacity` track     | sample `alpha(t) * entrance(t)` per layer every 2 frames, `easing: "linear"`.                                                                                                                                                                                                  |
| Time functions (`beat`, `settle`, `smooth`)         | `set_property_track` keys     | sample every 2 frames at the package frame rate; dense linear keys reproduce the curve within visual tolerance.                                                                                                                                                                |
| Clip-masked text reveal (`clip_def` + `clip_group`) | text layer + alpha mask       | mask source = `isMaskOnly` rectangle with animated `width`/`x` tracks (`set_layer_mask`, `mode: "alpha"`). The **text box width comes from the reveal's maximum over time** — a right-anchored reveal ends at 0, and `shrink-to-fit` collapses the type to that width.         |
| Growing plane (right→left unfold)                   | `clipChildren` parent + child | parent rect at final bounds with `clipChildren: true`; full-size child path slides on `x`. Constant diagonal edges, because geometry never changes.                                                                                                                            |
| SVG `linearGradient`                                | shader paint                  | two-color vertical mix with `#pragma ograf A/B color` parameters; shader pixels are invisible in SVG projections, so verify in the browser probe.                                                                                                                              |
| Group settle / split / tear                         | per-layer transform tracks    | route every track through **one base-inclusive `add()`-style helper**. A second, base-less `set_property_track("y")` compiled with correct keyframes but was not applied by the runtime (observed, unisolated — see the gaps list); base-inclusive single tracks are verified. |
| Fonts                                               | `assets[]` entries            | exact approved bytes (sha256 + license + intent), per-weight family aliases; weigh fframes ≥1.3 numeric `font-weight` support before aliasing on new engines.                                                                                                                  |
| Editable copy / colors                              | data fields                   | color fields on **shapes only** — text `color` bindings pass authoring but the runtime-roundtrip diagnostic counts them as unsupported changed bindings and fails the nonRealtime gate. Text content stays operator-editable.                                                  |
| Lifecycle preview                                   | steps + transitions           | `["ON AIR", "OUT CUE"]` with in/hold/out frame counts; external schedule `play / play / stop(dur*1000 - 33ms)`; no controls inside the artwork.                                                                                                                                |

## Delivery route

Prefer the owned probe over a persistent editor dependency: it starts its own
editor, MCP and browser, and survives a mid-delivery editor crash.

```text
node <projects>/tools/ograf.mjs probe --design <pkg>.design.json --certify \
  --frames <csv> --mcp-port 4321 --editor-port 5176
```

Probe reports identify the design by `design.name` (not a brief field). Collect
certified `.ogs` / `.ograf.zip` by re-verifying artifact sha256 against the
save/export receipts before copying; publish native hold captures beside the
approved reference frames for the visual gate.

## Native offers more — propose, do not smuggle

A faithful port first. The native surface is richer than the typical fframes
source; use the surplus only when the approved design calls for it, or propose
it explicitly as a follow-up:

- **Shader paints** (`PAINT_AND_EFFECTS_GUIDE.md`): GLSL fills with
  `#pragma ograf` parameters, animatable channels, glint sweeps — a superset of
  the source's flat gradients.
- **Effects stacks and blend modes**, procedural **tiling patterns**, text
  **stroke for legibility** over video, **loops** for ambient hold motion,
  **Brand Kit tokens** for semantic palette routing.

Record anything you add beyond the approved reference in the package
limitations and in the review report.

## Known acceptable differences

Renderer change (resvg → Chromium/WebGL2): text antialiasing and independent
layer-alpha compositing during whole-scene fades; `shrink-to-fit` can rasterize
heavy condensed type slightly narrower; whole-layer motion replaces per-frame
re-clipping (same hold/out result). Document these instead of chasing them.
