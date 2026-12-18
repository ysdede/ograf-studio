# fixture-realtime-shaders

Fixture for the upstream PR branch that makes realtime shaders draw **once per frame**.
Built with upstream OGraf Studio (7deec70) through its MCP server. Profile: realtime (Function + live clock).

Files: `fixture-realtime-shaders.ogs` (certified project), `fixture-realtime-shaders.ograf.zip` (certified package),
`fixture-realtime-shaders.html` (certified standalone Preview export, realtime), `capture.png`, `capture-data.png`,
`preview-running-2.png` (screenshot of the exported HTML running after Take In), `measure-realtime-shaders.mjs` + `cdp.mjs`
(draw-call counter, see below), `measurement-7deec70-export.json` (baseline), `field-ids.json`, `build-result.json`.

## What is in the graphic

- Six WebGL2 shader draws per displayed frame: four `shader` layers (Shader waves, Shader stripes, Shader pulse, Shader grid),
  a **rectangle with a shader fill** (the "Clock plate") and a **text with a shader fill** ("SHADER TEXT FILL").
  Each of the four layers has a `#pragma ograf ... slider` constant, so four auto-created operator fields exist
  (`waveScale`, `stripeSpeed`, `pulseRate`, `gridMix`; ids are `shader-field:<layerId>:<name>` in `field-ids.json`).
- Operator field `headline` (text, bound to the header). Two Function-owned fields `frameLabel` and `clockLabel`
  (private, `exposeToOgraf:false`), bound to the "FRAME 000000" counter and the "00:00.0" clock text.
- A Function `ticker` (Functions pane): returns `wakeAt: nowMs + 16` on every invocation, i.e. it requests the host minimum of
  16 ms between ticks, increments `FRAME nnnnnn` on every tick and rewrites the clock text every 100 ms. This produces a data update
  (and a Rules/bindings re-render) on almost every animation frame while the shaders animate with `iTime`.
  Custom action `ticker.reset` restarts the counters; `Out` cancels the wake.
- Expected total shader draws per presented frame: **6** (4 layers + 1 shape fill + 1 text fill). A data update must not
  trigger an extra shader draw.

## How to measure "draws once per frame"

What to count: calls of `WebGL2RenderingContext.prototype.drawArrays` / `drawElements` (every shader pass is one draw)
per `requestAnimationFrame` callback while the graphic is on air. Compare with the number of visible shader surfaces (6).
Equivalent signals: the number of `uniform1f(iTime)` calls, or GPU time in the Performance panel (WebGL "drawArrays" slices per frame).

1. Realtime preview in Studio: Window > Preview (Preview & Export), choose the *real-time* profile, Take In, wait 3 s for the
   In (12 frames, 0.5 s) to finish. In Chrome/Edge DevTools of the editor tab run, before Take In, an instrument such as:

   ```js
   window.__d = {n:0}; const o = WebGL2RenderingContext.prototype.drawArrays;
   WebGL2RenderingContext.prototype.drawArrays = function(...a){ window.__d.n++; return o.apply(this,a); };
   ```
   (do the same for `drawElements`). Then sample `__d.n` once per rAF for 5-10 s and divide by the rAF count.
   Pass: ~6.0 draws per rAF (histogram a single bar at 6); fail (before the fix): values above 6, e.g. 12 or irregular
   multiples on frames where the Function delivered data.
2. Standalone export: open `fixture-realtime-shaders.html`, press Take In and run the scripted measurement
   (headless Edge used here, CDP port 9333; adjust the port):
   `node measure-realtime-shaders.mjs <path-to-html> 10` prints `{rafFrames, drawCalls, drawsPerRaf, hist}`.
3. Frame rate: composition is 25 fps, the Function wakes every >=16 ms (~36 ticks/s observed), the browser rAF ran ~56 fps in the
   headless run. Use *Preview FPS* in the Preview controls (rAF cadence) to confirm the frame rate does not collapse when the
   Function is on; with N shader layers duplicated, FPS should not drop proportionally to the Function rate.
4. Change `headline`, the four slider fields and press the `ticker.reset` custom action while measuring; the draw count per
   rAF must stay 6.
5. Optional: duplicate the four tiles (more shader layers) and verify draws per rAF = number of shader surfaces.

## Baseline observed at upstream dev 7deec70 (exported standalone HTML, realtime, headless Edge)

`measurement-7deec70-export.json` (10 s run, 1 WebGL2 context): see file; the earlier 6 s run was
`{"rafFrames":337,"drawCalls":2022,"drawsPerRaf":6,"hist":{"6":337},"webgl2Contexts":1}` - the exported package already draws
exactly 6 times per rAF even with the Function ticking. The Studio editor Preview path (not the exported HTML) was not
instrumented here; use step 1 for it. Use this fixture on the fix branch and on dev and compare the Studio Preview numbers.

## Checks that should pass visually

`capture.png` (first Step) and `capture-data.png` (`frameLabel` = FRAME 001250, `clockLabel` = 00:50.0 via `dataOverrides`):
four moving shader tiles, a red/blue animated clock plate with white text, a shader-filled "SHADER TEXT FILL".
Validation warning (intended): the clock text over the shader-filled plate has no measurable static contrast.

## Studio / MCP steps used

`ograf_create_project` > `ograf_apply_operations` (set_project_metadata, set_data_field x3, set_custom_action, add_layer
rectangle/text/shader x many with shader `fragmentSource`/fill, set_layer_bindings, set_layer_motion, set_logic_functions) >
`ograf_capture` > `ograf_certify_project` (profile realtime) > `ograf_save_project` > `ograf_export_package` (.ograf.zip and .html).
