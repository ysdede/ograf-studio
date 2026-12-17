# OGraf Studio PR branch tests, 2026-12-17

Baseline: upstream `dev` at `7deec70` (0.50.0). Branches fetched from `fork-prs` (ysdede/ograf-studio), each based exactly on `7deec70`. Nothing was pushed, no PR was opened or commented on, the main clone worktree was not modified.

Method: one git worktree per ref next to the clone (`pr-base`, `pr-set-child`, `pr-reorder`, `pr-shader`), each with its own `npm ci` (a junctioned `node_modules` was not usable: `@ograf-editor/*` workspace links point into the clone, so the branches would have run baseline code). Each ref got its own MCP server and Vite editor on separate ports, and a headless Edge (CDP) with its own profile. Fixtures were taken unchanged from `out/fixtures/`. The owner's baseline services (vite :5173, MCP :4318, Edge :9333) were never touched and are still listening. All stacks I started are stopped; the worktrees (`pr-base`, `pr-set-child` now at `2b63840`, `pr-reorder`, `pr-shader` now at `b384ff1`, and `pr-shader-cdac` at `cdac04b`) and their `node_modules` are left in place for re-runs.

Scripts: `<work>/scripts/pr-tests/` (`stack.mjs`, `edge.mjs`, `open-set.mjs`, `repro-set-child-edits.mjs`, `post-set.mjs`, `collide.mjs`, `reorder-probe.mjs`, `reorder-editor.mjs`, `finish-check.mjs`, `make-variant.mjs`, `measure.mjs`, `probe.mjs`, `snap.mjs`, `run-matrix.sh`). Evidence root: `<work>/out/pr-tests/` (abbreviated `E/` below).

## Summary

| Branch | Verdict |
|---|---|
| set-child-project-id (`c40da46`) | Fixes it. Edit survives switch away/back and a set save/reopen; project id follows. One concern (duplicate project ids in a set). |
| reorder-effects-duplicate-id (`eae28a8`) | Fixes it, on the group path. At 7deec70 group reorders with a repeated id are silently accepted in three of four tested shapes; the branch rejects all. No regression found. |
| realtime-shader-once-per-frame (`cdac04b`, 4 commits; `b384ff1` re-measured on the real GPU in 3b) | Does what it claims on the exported realtime page. With data that changes shader parameters every Function tick: 17.9 draws per rAF to 7.0, main-thread busy 96% to 22%. Without parameter updates the draw count is unchanged (6), but Canvas2D copies go from 6 to 0 per rAF and main-thread busy 38% to 18%. Parameter updates still show, with or without a running tick. Trade-off: 6 to 7 WebGL contexts instead of 1. |

## 1. set-child-project-id

Commit: `c40da46` Keep set child edits when an agent batch changes the project id (`apps/editor/src/state/historyStore.ts` +16/-1, new test `setChildProjectId.integration.test.ts`).

Tests (worktree `pr-set-child`): `vitest run apps/editor/src/state` 214 files, 1783 tests, all pass (`E/tests-set-child.log`). The new test fails on 7deec70 ("keeps the edit in the active template across a template switch"; `E/tests-newtests-on-baseline.log`).

Repro (fixture `fixture-set-child-edits`, opened in the editor through File > Open, then `repro-set-child-edits.mjs`: `set_project_metadata {id}`, then `update_element fontSize 72` on "Title child", then activate "Studio bug" and back):

| Step | 7deec70 (`E/base/repro-set-child.txt`) | branch (`E/set-child/repro-set-child.txt`) |
|---|---|---|
| live project id after id batch | `lower-third-mxrylae8` | `lower-third-mxrymq3r` |
| set `templates[].projectId` after the edit | old id (`project-018158f6-...`) | new id |
| stored child fontSize after the edit | 64 (stale) | 72 |
| after switch away and back: fontSize / project id | 64 / old id | 72 / new id |
| result | FAIL, edit lost | PASS |

Save and reopen (`post-set.mjs`; `E/base/post-set.txt`, `E/set-child/post-set.txt`): saved the set with `ograf_save_project scope:"set"`, reopened it, read the child back. Baseline: fontSize 64, original project id (edit and id change both gone). Branch: fontSize 72, new id.

Fixture validity: on both, `ograf_validate_project` valid, `ograf_certify_project` (dual) valid, `ograf_export_package scope:"template"` "Certified and exported" (`E/set-child/workspace/child-after-edit.ograf.zip`, `E/base/workspace/child-after-edit.ograf.zip`). A whole-set export was not tried (the fixture README says it needs Transition Logic).

Concern (`E/set-child/collide.txt`, `E/base/collide.txt`): setting the active child's project id to the other child's project id is accepted on both. On the branch both children then report the same `projectId` (`project-95347fd1-...`). On baseline the set silently keeps the old id, which is the bug itself. Template ids stay distinct, so nothing broke in the test, but the branch does not guard the collision. I did not check what a second save/open of such a set does.

UI path: see section 4.1 (the template settings dialog has no project id field; the UI edit, switch and back path was tested there).

Verdict: fixes it.

## 2. reorder-effects-duplicate-id

Commit: `eae28a8` reorder_effects rejects a repeated effect id (`packages/authoring-core/src/operations.ts` +2: in the group/shared path, `shared.size !== effectIds.length` throws "Reorder must include each supplied effect ID exactly once."; new tests in `effects.test.ts`).

Tests (`pr-reorder`): `vitest run packages/authoring-core` 26 files, 197 tests, all pass (`E/tests-reorder.log`). The new test fails on 7deec70.

Where 7deec70 does not reject: the group path (`groupId`) accepts a partial list, replacing the ids in their stack slots from a queue. A list with a repeated id passes the "all ids exist" check, and the quirk is that the surplus entries are ignored. Each case was applied in a fresh headless session on the saved `fixture-multi-effects.ogs` (`E/base/reorder-probe.json`, `E/reorder/reorder-probe.json`). Group stack shown as first-4-hex of ids (shadow 26e7, glow 714f, sat d9c7); group starts as `[26e7, 714f, d9c7]`.

| Case | payload | 7deec70 | branch |
|---|---|---|---|
| valid layer | Card: glow, shadow, contrast, sat | accepted | accepted |
| valid group full | sat, shadow, glow | accepted `[d9c7,26e7,714f]` | accepted, same |
| valid group subset | glow, shadow | accepted `[714f,26e7,d9c7]` | accepted, same |
| dup layer (README) | glow, glow, sat, contrast | rejected ("every effect ID exactly once") | rejected, new message |
| dup group (README) | glow, glow, sat | rejected | rejected |
| dup group A | glow, shadow, glow | **accepted**, applied as `[714f,26e7,d9c7]`, rev 0 to 1 | rejected, rev unchanged |
| dup group B | shadow, shadow | **accepted**, no-op but revision 0 to 1 | rejected |
| dup group C | sat, shadow, shadow | **accepted**, applied as `[d9c7,714f,26e7]` | rejected |
| dup group D | sat, sat, shadow | rejected (by the later stack check) | rejected |

The same group cases through the live editor session (`E/base/reorder-live-editor.txt`, `E/reorder/reorder-live-editor.txt`): case A accepted on baseline (revision 7 to 8), rejected on the branch (revision 2 unchanged); the valid full reorder is accepted on both.

Fixture validity on the branch: `ograf_validate_project` valid, certify (dual) valid, `.ograf.zip` and `.html` exported certified (`E/reorder/workspace/fixture-multi-effects-branch.*`, `E/reorder/finish-check.txt`); same on baseline.

Observations: (a) on the branch the single-layer duplicate now fails with the new message rather than the old one (`scene-model/src/effectStack.ts:459`), so tooling matching the old text for that case would need updating; I found no other reference to either string. (b) The error does not name the repeated id.

UI reorder: see section 4.2 (the panel reorders with Move up/down buttons; tested). Not tested: animated tracks following an id after reorder (README optional step 5).

Verdict: fixes it. The baseline gap exists only on the group path with a repeated id and a list that does not cover every effect, and it silently drops part of the request.

## 3. realtime-shader-once-per-frame

(Measured at `cdac04b` on SwiftShader. The real-GPU re-run at `b384ff1` is section 3b.)

Commits: `3849526` direct WebGL contexts for realtime graphics (up to 8 per graphic) and coalesced parameter draws; `f583bb7` shader paints (shader fills) once per frame; `d89fcf6` flush parameter updates unless the animation tick ran within 40 ms; `cdac04b` Prettier. Changes in `GraphicElement.ts`, `shaderRendering.ts`, `shaderPaintRendering.ts` plus tests.

Tests (`pr-shader`): `vitest run packages/ograf-runtime` 73 files, 1330 tests, all pass (`E/tests-shader.log`). The two new tests fail on 7deec70.

Setup: both runtimes were exercised through the exported realtime `.html` from `fixture-realtime-shaders`, exported by each ref's own editor (verified: the branch export contains `data-ograf-direct-shaders`, baseline does not). Measured in a dedicated headless Edge (software WebGL via SwiftShader, `--enable-unsafe-swiftshader`; no other test stacks running), Take In, 2.5 s settle, then 10 s window, 3 alternating rounds per cell (`E/shader-measure/{orig,params}-{base,branch}-r{1,2,3}.json`). Draws counted by wrapping `drawArrays`/`drawElements`; copies by wrapping Canvas2D `drawImage` with a canvas source; main-thread busy from CDP `Performance.TaskDuration`.

Two fixtures: `orig` is the fixture unchanged (Function updates only the text bindings). `params` is a scratch variant (`E/variants/fixture-realtime-shaders-params.ogs`) made on the baseline editor: the Function also writes the four shader slider fields every tick, and a fifth static probe shader layer (no `iTime`, `// OGRAF_PROBE`, red channel = slider value) is added, so shader parameters change on every Function tick. Variant is mine, not from the fixture README.

Results (mean of 3 runs; per-run values in the JSON files):

| Build | Fixture | draws per rAF | WebGL contexts | Canvas2D copies per rAF | copy MPixel/s | rAF fps | frame mean / p95 ms | frames over 33 ms (per run) | main-thread busy |
|---|---|---|---|---|---|---|---|---|---|
| 7deec70 | orig | 6.02 (all frames 6) | 1 | 6.02 | 22.5 | 31.5 | 31.7 / 32.5 | 13 / 1 / 4 | 37.9% |
| branch | orig | 6.02 (all frames 6) | 6 | 0 | 0 | 31.9 | 31.3 / 32.1 | 1 / 1 / 1 | 18.4% |
| 7deec70 | params | 17.86 (hist 7:16, 17:263, 27:39, 37:1 in r1) | 1 | 17.86 | 49.7 | 31.9 | 31.4 / 32.1 | 2 / 3 / 1 | 96.1% |
| branch | params | 7.02 (all frames 7) | 7 | 0 | 0 | 31.9 | 31.3 / 32.1 | 1 / 0 / 0 | 22.0% |

Reading: the headless rAF is capped near 32 fps in this setup for every build, so mean/p95 frame time and dropped frames do not separate them (the baseline's extra over-33 ms frames in `orig` are few and inconsistent: 13/1/4). The separating signals are draws per frame and main-thread time. With ordinary Function data the baseline already drew once per layer per frame (as the fixture README found), so the saving there is the removed full-frame Canvas2D copies (6 per rAF at the shared-context path) and about half the main-thread time. With parameter-changing data the baseline draws about 3 times per layer and frame and saturates the main thread; in that run the Function also ran fewer ticks (the baseline frame counter reached 204 to 270 in about 11 s of play, the branch 609 to 616; same time base, taken from `probe-*.json` `finalCounter`), i.e. the baseline starves its own Function.

Parameter updates still show (`probe.mjs`, `E/shader-measure/probe-params-{base,branch}-r{1,2,3}.json`):
- A, running: Take In, Function drives the static probe's red channel from the frame counter. Displayed value minus counter text (mod 256) was 0 at median, p95 and max on baseline and branch in all 3 runs; no frozen shader (190 to 205 distinct values in 8 s on the branch, 146 to 197 on baseline). Probe draws per rAF: branch 1.0, baseline about 2.5.
- B, no animation tick (graphic loaded, not taken in), one `updateAction` data update per rAF for 120 frames, i.e. consecutive frames (the d89fcf6 case): all 120 values were shown on baseline and branch (0 never shown, last drawn value equals last set). Probe draws: baseline 418 to 449 (about 3.6 per update), branch 123 to 135 (about 1.0 per update). Time from set to the drawn value: baseline median about 10 ms (immediate draw), branch median about 31 ms (next rAF, one frame at the capped 32 fps), p95 35 to 60 ms. That one-frame delay is the intended design. I did not rebuild the pre-`d89fcf6` state, so I have not shown that this test would catch the bug that commit fixes; only the commit's own unit test fails under the old rule.

Visual check: running screenshots of baseline and branch exports match (`E/shader-measure/snap-base-orig.png`, `snap-branch-orig.png`, `snap-base.png`, `snap-branch.png`; animation phase differs, layout and shaders identical).

Fixture validity: `fixture-realtime-shaders` and the variant validate, certify (realtime) and export `.ograf.zip` and `.html` certified on both refs (`E/shader/finish-check.txt`, `E/base/finish-check-realtime-shaders.txt`, `finish-check-params.txt`).

Concerns:
- Contexts: realtime graphics now use up to 6 to 7 separate WebGL contexts (cap 8 per graphic, more layers fall back to the shared context). On a host that runs several such pages, or a graphic with many layers plus other WebGL users, context limits become a consideration. Not measured.
- Not tested: Studio's in-editor Preview path (the commits keep the editor stage on the shared context by design), a real GPU (all numbers are SwiftShader, so absolute fps and CPU percentages will differ on hardware), the 1080p AR scenario the commit message cites, context-loss recovery, Take Out and re-In cycles, and graphics with more than 8 shader layers.
- The tick-liveness window is a fixed 40 ms: a loop slower than 25 Hz is treated as not running, which draws twice per frame in that case (by design per the commit text; not exercised).

Verdict: fixes it as described (draw count and main-thread cost under parameter updates, no copies), no frozen parameters found. The headline gain depends on the data: none in draw count for the unchanged fixture.

## 3b. Real GPU re-measurement (b384ff1)

Section 3 was measured on SwiftShader at `cdac04b` with rAF capped near 32 fps, so frame times did not separate the builds. This section repeats it on the workstation's real GPU, adds `b384ff1`, and checks the three things that commit changes: the coalescing mode read on every update, the loop probe, and the page-wide direct-context budget. Evidence root `G/` = `E/shader-gpu/`. Scripts are in `scripts/pr-tests/`: `gpu-edge.mjs`, `gpucheck.mjs`, `gpu-lib.mjs`, `measure-gpu.mjs`, `run-gpu-matrix.sh`, `gpu-table.mjs`, `gpu-md.mjs`, `probe-gpu.mjs`, `nonrt.mjs`, `nonrt-export.mjs`, `budget.mjs`.

### Setup

- **Builds:** `7deec70` (`pr-base`), `cdac04b` (new worktree `pr-shader-cdac`, own `npm ci`), `b384ff1` (`pr-shader`). The runtime `dist` in `pr-shader` was stale (built at `cdac04b`), so it was rebuilt at `b384ff1`; the three `dist/graphic-runtime.js` files differ (md5 `513a7cbf`, `d3627b89`, `e1e6725f`). Each branch ref exported its own realtime `.html` from its own editor and MCP (ports 4404/4405, Vite 5204/5205), for the unchanged fixture (`orig`) and the params variant (`params`). Both branch exports contain `data-ograf-direct-shaders`, the baseline exports do not (exports kept locally in `E/shader-gpu/html/`, not staged because of size; `G/html/*-check.json` are staged; the two baseline exports are the ones from section 3). Fixture validate, certify (realtime) and export were valid on both branch refs.
- **GPU:** NVIDIA RTX A6000, driver 596.51, 49140 MiB. The WebGL `UNMASKED_RENDERER_WEBGL` string in the measuring Edge is `ANGLE (NVIDIA, NVIDIA RTX A6000 (0x00002230) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`G/capped/gpucheck.json`, `G/uncapped/gpucheck.json`), not SwiftShader.
- **Browser:** Edge 159.0.4402.55, `--headless=new`, own `--user-data-dir` and `--remote-debugging-port`, flags `--disable-extensions --disable-sync --no-first-run --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --ignore-gpu-blocklist --enable-gpu-rasterization --use-angle=d3d11`, window 1920x1080. Headless=new gave hardware WebGL, so no headed window was needed. A headed window (positioned off to the side) was tried on a blank page and gave the same rAF rate as headless.
- **rAF rate:** this workstation is used through a Remote Desktop session. Windows reports the "Microsoft Remote Display Adapter" at 32 Hz (the NVIDIA adapter at 59 Hz), and with default flags rAF runs at 32 fps in headless and headed alike (blank page: 32.5 fps). So the matrix was run in two modes:
  - **A, display-locked:** default flags. rAF 32 fps, which is what the session really gives. Frame times cannot separate builds here; draws, copies, CPU time and GPU load can.
  - **B, uncapped:** adds `--disable-gpu-vsync --disable-frame-rate-limit` (a blank page then runs at 57.8 fps, the real display rate, but the shader page runs at 130 to 1650 fps). This is a saturation test: fps becomes throughput, the achieved frame rate when nothing is waiting for vsync. Per-rAF counts are still comparable, but busy percentages are not (a faster build runs more frames per second). Mode B deviates from the requested flags.
- **Cells:** 3 builds x 2 fixtures x 3 rounds per mode; per round the build order is rotated (base,cdac,b384 / cdac,b384,base / b384,base,cdac). Each cell: a fresh tab, Take In, settle 2.5 s, 10 s window. The same browser instance served all 18 cells of a mode.
- **Metrics:** draws per rAF (wrapped `drawArrays`/`drawElements`), WebGL contexts (wrapped `getContext('webgl2')`), Canvas2D copies per rAF (wrapped `drawImage` with a canvas source), rAF fps, frame mean/p95/p99/max, frames over 16.7, 20 and 33.4 ms, main-thread busy (CDP `Performance.TaskDuration`), and CDP `SystemInfo.getProcessInfo` CPU time of the GPU process over the window (CPU time spent in the GPU process by ANGLE and the D3D11 driver, not GPU engine time, so it can exceed 100%).
- **Background load and GPU utilization:** before every run `nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv -lms 500` was sampled for 10.5 s, and again over the 10 s window (`G/smi/*.txt`). Background GPU utilization over all 36 runs: mean 39.5%, range of per-run means 37.1 to 47.5%, memory 8.46 to 8.93 GB, from other work on the machine that was not touched. "GPU util delta" is window mean minus the preceding background mean. nvidia-smi utilization is coarse (about 1 s internal sampling) and the background moves by several points, so deltas under about 5 points are noise (the negative values show it).
- Window sizes: about 320 rAF frames per cell in mode A, 1300 to 16500 in mode B.

### Results

Per-run JSON: `G/capped/{orig,params}-{base,cdac,b384}-r{1,2,3}.json` and `G/uncapped/...`; aggregate `G/summary.json`. `base` = `7deec70`.

**Table A. Display-locked rAF (default flags, 32 Hz)**, mean of 3 rounds (per-run values in brackets):

| Fixture | Build | Draws / rAF | WebGL ctx | Canvas2D copies / rAF | rAF fps (runs) | Frame mean / p95 ms | Frames over 16.7 ms | Frames over 33 ms (runs) | Main-thread busy | GPU process CPU | GPU util delta over background (runs) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| orig | `7deec70` | 6.03 | 1 | 6.03 | 31.4 (31.8/32/30.5) | 31.82 / 32.43 | 100% | 2/0/0 | 35.2% | 27.9% (29.3/27.7/26.8) | +8.9 pts (8.1 / 11.8 / 6.8) |
| orig | `cdac04b` | 6.02 | 6 | 0 | 31.4 (31.8/31.9/30.6) | 31.74 / 32.43 | 100% | 2/0/0 | 16.8% | 8.8% (9.2/9.2/8) | +1.4 pts (5.2 / -0.9 / -0.2) |
| orig | `b384ff1` | 6.03 | 6 | 0 | 31.3 (31.6/31.8/30.6) | 31.84 / 32.4 | 100% | 2/1/3 | 16.4% | 8.7% (9/8.8/8.4) | +1.3 pts (6.4 / -2.4 / -0.1) |
| params | `7deec70` | 20.09 | 1 | 20.09 | 31.8 (31.8/31.8/31.9) | 31.32 / 32.03 | 100% | 1/1/0 | 93.3% | 84.9% (84.6/85.3/84.7) | +24.7 pts (24.5 / 23.8 / 25.7) |
| params | `cdac04b` | 7.03 | 7 | 0 | 31.9 (31.9/32/31.9) | 31.28 / 32.07 | 100% | 1/0/1 | 20% | 9.3% (9.2/9.4/9.3) | +0.7 pts (-4.5 / 3.1 / 3.5) |
| params | `b384ff1` | 7.02 | 7 | 0 | 31.9 (31.9/31.9/32) | 31.32 / 32.07 | 100% | 1/1/0 | 20.6% | 9.6% (9.9/9.1/9.7) | +2.5 pts (4.8 / 0.7 / 1.9) |

**Table B. Uncapped rAF (`--disable-gpu-vsync --disable-frame-rate-limit`)**, mean of 3 rounds (per-run values in brackets):

| Fixture | Build | Draws / rAF | WebGL ctx | Canvas2D copies / rAF | rAF fps (runs) | Frame mean / p95 ms | Frames over 16.7 ms | Frames over 33 ms (runs) | Main-thread busy | GPU process CPU | GPU util delta over background (runs) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| orig | `7deec70` | 6.03 | 1 | 6.03 | 130.6 (133.5/126.3/132.1) | 7.67 / 10.23 | 0.1% | 0/0/0 | 99.6% | 106.2% (108/105.4/105.3) | +29.1 pts (31 / 28.9 / 27.3) |
| orig | `cdac04b` | 6.03 | 6 | 0 | 890 (917.2/818.4/934.5) | 1.13 / 2.97 | 0% | 0/0/0 | 72.4% | 193.7% (199.8/183.1/198.3) | +37 pts (36.2 / 36.9 / 37.9) |
| orig | `b384ff1` | 6.03 | 6 | 0 | 1326 (1650.7/1391.1/936.2) | 0.8 / 2.07 | 0% | 0/2/0 | 83.7% | 205.8% (222.2/195.9/199.2) | +38.6 pts (40.3 / 37.7 / 37.8) |
| params | `7deec70` | 10.39 | 1 | 10.39 | 71.8 (67.7/68.4/79.4) | 14.02 / 28.37 | 33% | 5/0/0 | 99.6% | 95.4% (88.2/99/98.9) | +24.9 pts (24.4 / 24 / 26.4) |
| params | `cdac04b` | 7.04 | 7 | 0 | 863.9 (788.9/889.5/913.3) | 1.16 / 3.63 | 0% | 0/0/0 | 74.7% | 198.1% (192.5/199.8/201.9) | +35.7 pts (36.9 / 34.2 / 36) |
| params | `b384ff1` | 7.05 | 7 | 0 | 1082.4 (1118/1313.7/815.4) | 0.96 / 2.53 | 0% | 1/0/0 | 79.7% | 198.2% (189.1/214.7/190.7) | +41.4 pts (44.9 / 41.3 / 38) |

Reading:
- **Per frame, `cdac04b` and `b384ff1` are indistinguishable** in mode A: draws per rAF, contexts, copies, main-thread busy and GPU process CPU agree within run-to-run spread (2 to 3 frames over 33 ms per run on either). Nothing regressed between them.
- **Branches vs baseline, ordinary Function data (`orig`):** draws are the same (6 per rAF), Canvas2D copies go from 6 to 0 per rAF (about 22 MPixel/s of full-frame copies removed), main-thread busy 35% to 16 to 17%, GPU process CPU 28% to 9%.
- **Branches vs baseline, parameters changing every tick (`params`):** draws 20.1 per rAF to 7.0, copies 20.1 to 0, main-thread busy 93% to 20 to 21%, GPU process CPU 85% to 9 to 10%, and GPU utilization +24.7 points over background against +0.7 / +2.5 (noise level). On the real GPU the baseline draw count is higher than on SwiftShader (20.1 vs 17.9) because the loop runs more updates per frame; the histogram per rAF is 17 or 27 draws, i.e. 2 to 3 draws per layer.
- **The baseline still runs at 32 fps in mode A, even at 93% main-thread busy**, so display-locked frame time does not show the cost. Mode B does: the baseline reaches 131 fps on `orig` and 72 fps on `params` (14.0 ms mean frame, p95 28.4 ms, a third of frames over 16.7 ms), against 890 / 864 fps on `cdac04b` and 1326 / 1082 fps on `b384ff1`. Read this as throughput, not as cost per frame: the Function ticks on time (every 16 ms or more), not per rAF, so frames at 72 and at 864 fps do different amounts of work (the baseline `params` draws per rAF fall from 20.1 in mode A to 10.4 in mode B for that reason). `b384ff1` was faster than `cdac04b` in all `orig` and `params` rounds except round 3 (936 vs 935 fps and 815 vs 913 fps), with a wide spread (936 to 1651); I did not find the reason and do not claim a difference, only that it is not slower.
- **Baseline starves the Function:** the frame counter after the same elapsed time (probe run A, about 11 s after Take In) was 385 / 377 / 438 on `7deec70` and 625 / 627 / 629 on `cdac04b`, 631 / 624 / 630 on `b384ff1`.
- The 10 s windows contain no long tasks over 50 ms except one in each of `params` baseline r1 and `params` `b384ff1` r1 in mode B (`longTasks` in the JSON). Rare max frames of 47 to 78 ms (`b384ff1` mode B, one run each on `orig` and `params`) are single outliers while the page ran at 1000+ fps; the same size of outlier (60 ms) appears in mode A for all three builds.
- No console errors or warnings in any of the 36 measured runs.

### Parameter visibility (`probe-gpu.mjs`, `G/probe/`, 3 rounds per build, order rotated)

`probe.mjs` unchanged except for the port. A: Take In, the Function drives a static probe shader's red channel from the frame counter. B: graphic loaded and not taken in, 120 consecutive `updateAction` calls, one per rAF. Mode A flags (rAF 32 fps).

| Build | A: displayed minus counter (median / p95 / max) | A: distinct values drawn in 8 s | A: probe draws per rAF | B: values shown of 120 | B: set to drawn, median / p95 / max ms | B: probe draws |
|---|---|---|---|---|---|---|
| `7deec70` | 0 / 0 / 0 (3 runs) | 256 / 256 / 256 | 3.2 to 3.6 | 120 / 120 / 120 | 8.5 to 8.8 / 10.2 to 10.4 / 10.9 to 12.1 | 363 to 367 |
| `cdac04b` | 0 / 0 / 0 | 167 / 221 / 193 | 1.0 | 120 / 120 / 120 | 31.2 to 31.4 / 33.4 to 34.1 / 62.5 to 63.9 | 123 to 125 |
| `b384ff1` | 0 / 0 / 0 | 174 / 184 / 182 | 1.0 | 120 / 120 / 120 | 31.2 to 31.4 / 33.6 to 34.7 / 92.1, 67.3, 35.6 | 123 to 125 |

No parameter froze on any build, the last drawn value equalled the last set value in every run, and no update returned an error. The branches show each value at the next rAF (one 31 ms frame at this display rate; the baseline draws immediately, at about 9 ms). Both branches have an occasional 2-frame latency (max 62 to 67 ms), and `b384ff1` had one 3-frame latency (92 ms) in one of three runs; p95 stays under 35 ms. Distinct values below 256 on the branches are the frames where the Function ticked more than once between draws, not missed draws (the lag against the counter is 0 at p95 and max). With uncapped rAF (`G/probe-uncapped/`, one round, mode B flags) set-to-drawn latency is 14.4 ms (base), 11.6 ms (`cdac04b`), 11.8 ms (`b384ff1`) at median, max 23.7 / 17.6 / 18.0 ms, and all 120 values were shown on each. Caveat: in B the draw cadence is one per rAF on the branches whether the content loop or the flush drew it, so this test does not tell the two apart; I did not rebuild a pre-`d89fcf6` state.

### Non-realtime check (`nonrt-export.mjs`, `nonrt.mjs`, `G/nonrt/`)

Template Functions require realtime, so loading the fixture non-realtime fails ("Template Functions require real-time interactive playback", status 550). A non-realtime variant was exported instead: the params variant with its Function removed (`set_logic_functions []`), profile `non-realtime`, from each ref's editor (`G/html/nrt-b384.html`, `nrt-cdac.html`; validate and certify valid). The page loads the graphic non-realtime (`data-ograf-direct-shaders` absent on both). The check sets the probe slider with `updateAction` five times (40, 90, 150, 210, 70) and reads the last probe draw at the moment the promise resolves, then after one more rAF, then calls `goToTime` four times.

| Build | Value drawn when `updateAction` resolves | Value drawn one rAF later | `updateAction` followed by no wait |
|---|---|---|---|
| `cdac04b` | 0 of 5 (probe still showed the previous value: 0, 0, 90, 90, 210) | 2 of 5 | stale (showed 70, set 123) |
| `b384ff1` | 5 of 5 | 5 of 5 | 123 as set |

`goToTime` drew 2 to 4 times per call on both. So the stale-pixel behaviour is reproducible on `cdac04b` (the update resolves before its pixels are drawn, and some are still missing a frame later) and `b384ff1` draws before resolving. The baseline `7deec70` was not re-tested on a non-realtime export; a first attempt on the realtime export loaded realtime (the load failed with status 550), so those numbers were discarded.

### Context budget (`budget.mjs`, `G/budget/`)

One page, N copies of the realtime fixture (6 shader surfaces each) created from the exported page's graphic class, all taken in, 3 s settle, then 3 s of draw counting. "Direct" = canvases in the DOM; "shared" = the runtime's offscreen surface canvases.

| Build | Copies | WebGL2 contexts | Direct | Shared | Contexts lost now | Draws per rAF (expected 6 x N) | Console warnings |
|---|---|---|---|---|---|---|---|
| `7deec70` | 3 | 3 | 0 | 3 | 0 | 18 | none |
| `cdac04b` | 3 | 18 | 18 | 0 | 2 | 16 | "Too many active WebGL contexts. Oldest context will be lost." (2x) |
| `b384ff1` | 3 | 13 | 12 | 1 | 0 | 18 | none |
| `cdac04b` | 6 | 36 | 36 | 0 | 20 | 16 | same warning; load/play errors: "Shader WebGL context was lost; waiting for the browser to restore" (status 550); the screenshot is blank (screenshot kept locally, not staged) |
| `b384ff1` | 6 | 16 | 12 | 4 | 0 | 36 | none |

`cdac04b` takes direct contexts without a page-wide limit, so three copies of a 6-layer graphic exceed Chrome's 16 per page and the browser drops the oldest (2 lost at 3 copies, 20 at 6, with failed loads and a blank picture). `b384ff1` stops at 12 direct contexts and puts the rest on the shared context, with no loss, no warnings and the full draw count. All copies are instances of one element class (one runtime module and one budget counter); graphics loaded separately from different runtime copies are the case the PR body lists as not covered, and I did not test it. Note the budget only bounds direct contexts: each graphic that overflows adds one shared-surface context, so the page total was 13 at 3 copies and 16 at 6 copies, which is at Chrome's limit. A page with more graphics than that would run into it again. The `lostEvents` counter stayed 0 in all runs (the loss events were not caught by the document capture listener); the lost count comes from `isContextLost()`.

### Tests

`vitest run packages/ograf-runtime` on `pr-shader` at `b384ff1`: PASS (1333), FAIL (0) (`G/tests-shader-b384ff1.txt`: 73 test files, 1333 tests).

### Caveats

- Real hardware, but through a Remote Desktop session whose display adapter is 32 Hz. Mode A is what this host can do; mode B is a throughput stress, not a frame-pacing result.
- GPU utilization comes from nvidia-smi at 500 ms with a busy background (about 39.5%, other work, untouched); only the `params` baseline delta (+24.7 points, +29 in mode B) is clearly above noise. GPU process CPU time is CPU time of the GPU process, not GPU engine time; no tracing was done.
- One browser instance per mode, headless=new only. A headed window was not measured on the fixtures.
- The 1080p AR scenario from the commit message, Take Out and re-In cycles, context-loss recovery and Studio's in-editor Preview were not tested. The params variant is mine, not from the fixture README.
- The baseline was not exercised in the non-realtime check.

Verdict: on the real GPU `b384ff1` keeps the section 3 gains (6 to 7 draws per rAF, no Canvas2D copies, main-thread busy 20% against 93%, GPU process CPU 9.6% against 85%) and adds three verified fixes over `cdac04b`: non-realtime updates draw before they resolve, direct contexts stop at 12 per page (no context loss at 3 or 6 copies where `cdac04b` loses 2 or 20), and no frozen parameters. No regression against `cdac04b` was found; the visible cost is the one-frame (31 ms at 32 Hz) delay from set to drawn value versus the baseline's 9 ms, which the PR intends.


## 4. Real-GPU and UI-path re-run (#9, #10)

Same real-GPU Edge setup as section 3b (headless=new, own profile, `--use-angle=d3d11 --ignore-gpu-blocklist`, default flags; Edge 159.0.4402.55, driver 596.51). One GPU browser at a time, after the shader measurement; each ref ran in its own stack (`pr-base` `7deec70`: MCP 4401, Vite 5201; `pr-set-child` `2b63840`: 4402 / 5202; `pr-reorder` `eae28a8`: 4403 / 5203). The WebGL renderer string in the browser that ran the editor (also read inside the editor tab by `ui-set-child.mjs` and `ui-reorder.mjs`) was `ANGLE (NVIDIA, NVIDIA RTX A6000 (0x00002230) Direct3D11 vs_5_0 ps_5_0, D3D11)` for all three stacks (`G4/gpucheck-945{0,1,2,3}.json`, `G4` = `E/gpu-ui/`). New scripts: `ui-lib.mjs` (CDP real mouse/keyboard), `ui-set-child.mjs`, `ui-reorder.mjs`, `reset-in-set.mjs`, `ui-explore.mjs`; existing `repro-set-child-edits.mjs`, `post-set.mjs`, `collide.mjs`, `open-set.mjs`, `reorder-probe.mjs`, `reorder-editor.mjs` were re-run unchanged.

**GPU makes no difference to these logic fixes: every scripted result below is identical to sections 1 and 2** (SwiftShader runs), apart from ids and revision numbers. The `pr-set-child` branch is now `2b63840` (two commits: `c40da46` and the reset commit `2b63840`, which carries `f913017`'s change); section 1 tested `c40da46` only.

### 4.1 #9 set-child (`2b63840` vs `7deec70`)

Scripted re-run with `fixture-set-child-edits` (`G4/{base,branch}-{repro-set-child,post-set,collide}.txt`):

| Check | `7deec70` | `2b63840` |
|---|---|---|
| `repro-set-child-edits.mjs` (id batch, fontSize 72, switch away and back) | FAIL, fontSize 64, set `projectId` stays the old id | PASS, fontSize 72, set `projectId` = new id |
| `post-set.mjs` save set, reopen, read child | fontSize 64, old id | fontSize 72, new id; save, certify (dual), export valid |
| `collide.mjs` (child id set to the other child's id) | accepted by the project, set keeps old ids | accepted, both children report the same `projectId` (no guard, as in section 1) |

UI path (`ui-set-child.mjs`, real mouse and keyboard through CDP, `G4/ui-set-child-{base,branch}.{json,txt}`):

- **The template settings dialog has no project id field.** "Template Settings…" opens Settings & Preferences with Output layer, composition Name, Preset, Width, Height, Frame rate, update-animation options and render modes; the search box only filters sections and "id" matches ordinary labels such as Width, so the search proves nothing; the evidence is the field list above and that no editor code calls `setProjectMeta({ id })` (the only callers set `name`, `thumbnailFrame`, `outputLayer` and the render modes). Renaming a template changes its name only. So the id can change only through the agent path (`set_project_metadata`, `ograf_reset_project`) or by opening another document; the id change itself cannot be done by clicking.
- What was done through the UI instead: after an agent id batch (the only way to get the id change), the font size of "Title child" was typed into the Properties panel (Layers tab, select the layer, Authored font size field), then "Studio bug" and "Lower third" were opened by clicking in the Templates panel, and the field read back.

| Trial | `7deec70` | `2b63840` |
|---|---|---|
| A: agent id change, then fontSize 72 typed in the UI, template 2 and back | **edit lost** (UI field and model 64, project id back to the old one) | edit survived (72, new id) |
| B: control, no id change, fontSize 80 typed in the UI, template 2 and back | survived (80) | survived (80) |

`ograf_reset_project` inside the open set (f913017 case), via MCP with the set open in the editor (`ui-set-child.mjs` RESET steps, `reset-in-set.mjs`):
- Default set (frame rate 25): on the branch the set stays open, "Studio bug" is kept, the active template stays "Lower third", the child slot is replaced in place (its `projectId` becomes the new project id, 0 layers), `settingsOverrides`, `brandKitOverrides` and `typographyOverrides` stay empty, and `ograf_undo` restores the child (original id, 5 layers, fontSize 64). On `7deec70` the set also stays and no overrides are recorded, but the set's "Lower third" keeps the old `projectId` while the live project is the new blank one (the stale-child state the PR fixes); undo restores the child there too.
- **Finding: with set defaults that differ from a blank project, the branch does record an override on reset.** Discriminating variant (`reset-in-set.mjs`: set default `frameRate` 50 first, so the blank project's 25 fps differs from the set default): after `ograf_reset_project` on `2b63840`, `ograf_get_template_set` shows `settingsOverrides: ["frameRate"]` on the reset child (`G4/reset-in-set-branch.json`). `reset-source.mjs` (`G4/reset-source-branch.txt`) shows it is present on the very first read after the reset (no `includeProjects`), unchanged +2 s later and on later reads, so it is not written by the read path; undo clears it and restores the child. On `7deec70` no override appears, because the stale set row is never updated. So "a reset records no overrides" holds for the default set (frame rate 25) but does not hold in this variant; I did not find which writer records it (`historyStore.ts` skips it on `reset_project`; `saveProjectSetTemplateEdits`, `state/projectSet.ts:500`, would derive it from the difference between the blank project and the set default). This needs the author's look.

### 4.2 #10 reorder (`eae28a8` vs `7deec70`)

Scripted re-run with `fixture-multi-effects`: `reorder-probe.mjs` (9 payloads) and `reorder-editor.mjs` gave the same table as section 2 (`G4/reorder-probe-{base,branch}.{json,txt}`, `G4/reorder-editor-{base,branch}.txt`): valid layer, valid group full and valid group subset accepted on both; the README duplicates and dup-group D rejected on both; dup-group A, B and C accepted on `7deec70` (silently applied or no-op with a revision bump) and rejected on the branch with "Reorder must include each supplied effect ID exactly once."; live editor: dup-group A accepted on `7deec70`, rejected on the branch; the valid group reorder accepted on both.

UI path (`ui-reorder.mjs`, `G4/ui-reorder-{base,branch}.{json,txt}`): **the effects panel has no drag handle; effects are reordered with "Move up" and "Move down" buttons** (`EffectStackEditor.tsx`), so those were clicked with real mouse events and the resulting order read from both the panel and the model. All six steps pass on both builds:

| Step | Result on `7deec70` and `eae28a8` |
|---|---|
| layer "Card": Red edge glow up | glow, box shadow, saturation, contrast (panel = model) |
| layer: Contrast lift up | glow, shadow, contrast, saturation |
| layer: Red edge glow down (swap of two) | shadow, glow, contrast, saturation |
| group (Group member 1 + 2 selected): Group glow up (swap of two) | glow, box shadow, saturation; both members identical |
| group: Group saturation up (swap of two) | glow, saturation, box shadow |
| group: Group glow down (swap of two) | saturation, glow, box shadow |

No error text appeared on the page. The UI reorder does not send repeats, so it never reaches the new check; this confirms the fix does not interfere with it.

### 4.3 Verdicts

- #9: the scripted and the UI-driven edit-survival checks pass on `2b63840` and fail on `7deec70` (trial A); the control passes on both. Reset in a set keeps the set, the other template and the active slot and is undoable; it records no overrides for a default set but records a `frameRate` override when the set default differs from a blank project (4.1). The settings dialog has no id field, so the originally asked UI path for the id change does not exist.
- #10: no regression; all UI reorders (layer and group, including the two-effect swaps) still work on the branch.
- Differences between the real-GPU runs and the earlier SwiftShader runs: none in the logic results.
- Caveats: headless=new only; the editor tab ran on the hardware renderer but the logic tests do not use it. A whole-set export, the Template Set Settings dialog and drag-and-drop of effects (there is none) were not tested.

## Housekeeping

- Worktrees: `<work>/{pr-base,pr-set-child,pr-reorder,pr-shader}` (detached, each with its own `node_modules`, ~310 MB). `pr-base` has the three PR test files copied in to run them on baseline. Remove with `git worktree remove --force <path>` from the clone.
- `npm run build` of the runtime runs `scripts/packageAuthoringSkill.mjs`, which installed the skill-archive pre-push guard into the shared clone's `.git` hooks ("Installed the skill archive pre-push guard"). No push was made.
- The clone's main worktree already showed `apps/editor/src/generated/bundledPlugins.ts` modified before this work (generated by the dev server); untouched by me.
