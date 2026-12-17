# OGraf Studio PR branch tests, 2026-12-17

Baseline: upstream `dev` at `7deec70` (0.50.0). Branches fetched from `fork-prs` (ysdede/ograf-studio), each based exactly on `7deec70`. Nothing was pushed, no PR was opened or commented on, the main clone worktree was not modified.

Method: one git worktree per ref next to the clone (`pr-base`, `pr-set-child`, `pr-reorder`, `pr-shader`), each with its own `npm ci` (a junctioned `node_modules` was not usable: `@ograf-editor/*` workspace links point into the clone, so the branches would have run baseline code). Each ref got its own MCP server and Vite editor on separate ports, and a headless Edge (CDP) with its own profile. Fixtures were taken unchanged from `out/fixtures/`. The owner's baseline services (vite :5173, MCP :4318, Edge :9333) were never touched and are still listening. All stacks I started are stopped; the four worktrees and their `node_modules` are left in place for re-runs.

Scripts: `<work>/scripts/pr-tests/` (`stack.mjs`, `edge.mjs`, `open-set.mjs`, `repro-set-child-edits.mjs`, `post-set.mjs`, `collide.mjs`, `reorder-probe.mjs`, `reorder-editor.mjs`, `finish-check.mjs`, `make-variant.mjs`, `measure.mjs`, `probe.mjs`, `snap.mjs`, `run-matrix.sh`). Evidence root: `<work>/out/pr-tests/` (abbreviated `E/` below).

## Summary

| Branch | Verdict |
|---|---|
| set-child-project-id (`c40da46`) | Fixes it. Edit survives switch away/back and a set save/reopen; project id follows. One concern (duplicate project ids in a set). |
| reorder-effects-duplicate-id (`eae28a8`) | Fixes it, on the group path. At 7deec70 group reorders with a repeated id are silently accepted in three of four tested shapes; the branch rejects all. No regression found. |
| realtime-shader-once-per-frame (`cdac04b`, 4 commits) | Does what it claims on the exported realtime page. With data that changes shader parameters every Function tick: 17.9 draws per rAF to 7.0, main-thread busy 96% to 22%. Without parameter updates the draw count is unchanged (6), but Canvas2D copies go from 6 to 0 per rAF and main-thread busy 38% to 18%. Parameter updates still show, with or without a running tick. Trade-off: 6 to 7 WebGL contexts instead of 1. |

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

Not tested: the manual UI path (changing the id in the template settings dialog); only the agent/MCP path from the fixture README.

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

Not tested: editor UI drag-reorder (it does not send `reorder_effects` with repeats), animated tracks following an id after reorder (README optional step 5).

Verdict: fixes it. The baseline gap exists only on the group path with a repeated id and a list that does not cover every effect, and it silently drops part of the request.

## 3. realtime-shader-once-per-frame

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

## Housekeeping

- Worktrees: `<work>/{pr-base,pr-set-child,pr-reorder,pr-shader}` (detached, each with its own `node_modules`, ~310 MB). `pr-base` has the three PR test files copied in to run them on baseline. Remove with `git worktree remove --force <path>` from the clone.
- `npm run build` of the runtime runs `scripts/packageAuthoringSkill.mjs`, which installed the skill-archive pre-push guard into the shared clone's `.git` hooks ("Installed the skill archive pre-push guard"). No push was made.
- The clone's main worktree already showed `apps/editor/src/generated/bundledPlugins.ts` modified before this work (generated by the dev server); untouched by me.
