# Studio test builds

Seven runnable builds of OGraf Studio and the same six test designs exported from each of them, so a change can be tried by hand against stock and in every combination.

| Build id | What it is | Source |
| --- | --- | --- |
| `stock` | Studio 0.50.0 as it ships | `upstream-dev` @ `7deec70` |
| `pr9-set-child` | stock + [PR #9](https://github.com/ysdede/ograf-studio/pull/9): set child edits, reset inside a set | `upstream-pr/set-child-project-id` @ `99386af` |
| `pr10-reorder` | stock + [PR #10](https://github.com/ysdede/ograf-studio/pull/10): `reorder_effects` duplicate id | `upstream-pr/reorder-effects-duplicate-id` @ `2fd1965` |
| `pr11-shader` | stock + [PR #11](https://github.com/ysdede/ograf-studio/pull/11): realtime shaders drawn once per frame | `upstream-pr/realtime-shader-once-per-frame` @ `1d3fbe0` |
| `fix-textpath` | stock + [PR #17](https://github.com/ysdede/ograf-studio/pull/17): text on a path | `fix/text-path-reload-fade` @ `9a674fe` |
| `all-three` | stock + #9 + #10 + #11 | `test-build/all-three` @ `f0d8f5f` |
| `all-three-plus-textpath` | stock + #9 + #10 + #11 + #17 | `test-build/all-three-textpath` @ `92332e3` |
| `dev` | fork `dev` with #17 merged | `dev` @ `98ed52e` |
| `fix-textpath-svg` | fork `dev` + [PR #18](https://github.com/ysdede/ograf-studio/pull/18): SVG paint for gradient path glyphs (exports from `f977a42`; PR now at `5ab76d3`, #20's code on fork dev) | `fix/text-path-svg-gradient` @ `f977a42` |
| `up-textpath` | stock + [#19](https://github.com/ysdede/ograf-studio/pull/19) (reset) + [#20](https://github.com/ysdede/ograf-studio/pull/20) (gradient glyph paint); checks in [regression/REGRESSION.md](regression/REGRESSION.md) | `upstream-pr/text-path-gradient-glyphs` @ `e95f610` + `upstream-pr/text-path-reset` @ `19a4ac5` |

## Run a build

```powershell
node start-build.mjs list
node start-build.mjs pr9-set-child
node start-build.mjs stop pr9-set-child
```

Each build has its own editor and MCP port (see `list`), so several can run side by side. Open the editor URL it prints in Edge or Chrome. Designs to open with File > Open are in `designs/` and `fixtures/`. `builds.json` points at local checkouts of each commit; to recreate one elsewhere, `git worktree add <dir> <commit>` from `ysdede/ograf-studio`, then `npm ci`.

## The designs

Six everyday broadcast designs, built once with stock Studio's own MCP server: a lower third with a ticker, 300 moving shapes, and text geometry (outlined, gradient and path text). Variant A has no shaders; B adds one animated shader layer and one shader fill. Details in `designs/README-*.md`.

`exports/<build id>/` holds each build's own realtime export of all six (`.html` page with a Play button, certified `.ograf.zip`, and the validate and certify result). Open an `.html` in Edge and press Play. `SHA256SUMS.txt` lists the files. The exports are about 150 MB, so they stay on the workstation (`D:\ograf-workspace\studio-test-builds\exports`) and are not committed here; only the check results are.

Stock, #9 and #10 produce byte-identical exports: those PRs change the editor and the agent tools, not the exported runtime. Exports differ for #11 (shader drawing) and #17 (text paths).

## What to try

| Build | Try | Look for |
| --- | --- | --- |
| `stock` | everything below | the behaviour each PR changes |
| `pr9-set-child` | open `fixtures/fixture-set-child-edits/fixture-set-child-edits.ogs`, run `repro-set-child-edits.mjs` with this build's MCP url, then call `ograf_reset_project` in a set whose frame rate is not 25 | the edit survives switching templates; a reset keeps the set's frame rate and records no overrides |
| `pr10-reorder` | open `fixtures/fixture-multi-effects/fixture-multi-effects.ogs`, send `reorder_effects` on the group with a repeated id (payloads in its README) | the call is refused and the revision does not change |
| `pr11-shader` | play `exports/pr11-shader/*-B.html` next to `exports/stock/*-B.html`; compare with the measure script in `fixtures/fixture-realtime-shaders/` | lower main-thread time, no Canvas2D copies per frame; designs without shaders (`-A`) look and cost the same |
| `fix-textpath` | open `designs/d3-text-geometry-A.ogs`, call `ograf_reset_project`; play `exports/fix-textpath/d3-text-geometry-A.html` | the editor stays connected; the curved kicker reads `LIVE FROM THE NEWSROOM` for the whole run (stock drops letters) |
| `all-three`, `all-three-plus-textpath` | all of the above | the changes do not get in each other's way |

## Checked

All 42 exports (7 builds, 6 designs) validate and certify (realtime profile). The D3 kicker was checked on the five builds that differ: letters are missing on stock, #11 and `all-three`, and complete on `fix-textpath` and `all-three-plus-textpath`.
