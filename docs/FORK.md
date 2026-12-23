# Working in the Studio fork

`ysdede/ograf-studio` (remote `origin`) is a fork of `zerodensity/ograf-studio` (remote `zerodensity`).
This page says how the fork's branches are organised and how to keep them in step with upstream.

## Branch model

- `upstream-dev` is an exact copy of `zerodensity/dev`. Nobody commits to it. It only moves by fast-forward.
- `dev` is the fork's integration branch: `upstream-dev` plus every topic branch, merged with `--no-ff`.
- A topic branch is cut from `upstream-dev`, has one concern, and carries its own tests.
  If it truly needs another topic, it is cut from that topic and the ledger below says so.
- A topic that changes the source of a generated file ends with a commit that regenerates the file.
  `npm run verify` passes on the topic alone.

| Prefix  | Meaning                          | May go upstream |
| ------- | -------------------------------- | --------------- |
| `fix/`  | Bug fix                          | yes             |
| `feat/` | New feature                      | yes             |
| `perf/` | Performance change               | yes             |
| `exp/`  | Fork-only experiment             | no              |
| `fork/` | Fork-only docs, tests or tooling | no              |

Upstream-able topics hold no fork-only files. Put docs about the fork in a `fork/` topic.

Generated files: `docs/generated/mcp-contracts.json` and `.md` (`npm run contracts:generate`),
`skills/ograf-authoring/*.zip` (`node scripts/packageAuthoringSkill.mjs`) and
`packages/codegen/src/offlinePreviewAssets.ts` (`node scripts/generateOfflinePreviewAssets.mjs`).
Never merge them by hand. On a conflict, take either side and regenerate.
`apps/editor/src/generated/bundledPlugins.ts` is rewritten by the build: restore it with `git checkout --`.

## Sync with upstream

`node scripts/fork-sync.mjs` shows the steps. `node scripts/fork-sync.mjs --apply` runs them:

1. Fetch `zerodensity` and `origin`.
2. Fast-forward `upstream-dev` to `zerodensity/dev`. It stops if that is not a fast-forward.
3. Create `merge/zerodensity-dev-<date>` from `origin/dev` in a new worktree.
4. Merge `upstream-dev` with `--no-ff`. A conflict in a generated file is regenerated. Any other conflict stops the script and lists the files.
5. Regenerate the generated files and commit them if they changed.
6. Run `npm run verify`.
7. Print the `gh pr create` command for a PR into the fork's `dev`.

The script pushes only with `--push`, and only the new merge branch to `origin`. It never writes to `zerodensity`.

A topic that no longer applies after a sync is rebased on the new `upstream-dev` by hand.
Update the ledger when a topic lands upstream, then drop the topic from `dev` at the next sync.

## Upstream pull requests

Only with the owner's explicit go for that topic. Never open, push to or comment on `zerodensity/*` otherwise.

1. Take the single `fix/`, `feat/` or `perf/` topic. Do not combine topics.
2. Rebase it on the current `upstream-dev`. Regenerate its generated files.
3. Run `npm run verify` on the branch alone.
4. Check `providerToolWireBytes` (the in-app tool budget test, see below) stays at or under 68_500 without the `fork/tool-budget` topic.
5. Push the branch to `origin`. Open the PR from the fork only after the owner says so.

## Ledger

| Topic                                                 | Commits                                                                                 | Upstream-able                                        | Status upstream                        | Depends on                                                                                                        | Audit fixes                                                        | Audit verdict                                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `perf/realtime-data-rate`                             | `839a0b3a`, `9dfeae09`                                                                  | yes                                                  | not proposed                           | none                                                                                                              | `56feb249`, `6aec6143`                                             | PR after rework: split; re-measure; parent-transform bug fixed by `6aec6143`         |
| `perf/function-warm-realms` (local `-clean`)          | `a9935cb6`                                                                              | yes, discuss: state can survive between calls        | not proposed                           | none                                                                                                              | none                                                               | fork-only; raise as an issue                                                         |
| `fix/function-plain-http` (local `-clean`)            | `1b5de298`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | none                                                               | drop: upstream fixed it (`cb3f0c3e`)                                                 |
| `feat/function-csp-in-page`                           | `a3bdf00f`                                                                              | yes, discuss: isolation differs                      | not proposed                           | none                                                                                                              | `c74d968f`                                                         | fork-only; measure on Reality Hub first; no pre-emption                              |
| `feat/nodos-pin-bridge` (local `-clean`)              | `fdbbd60d`, `b91a68ef`                                                                  | yes, discuss: who owns the Nodos bridge              | not proposed                           | none                                                                                                              | `8ce9ee40`, `f4976185`                                             | fork-only; raise the ownership question upstream                                     |
| `feat/realtime-clocks`                                | `a7af0dc5`, `059d1bb2`, `e89f554c`                                                      | yes, as an API proposal                              | not proposed                           | none                                                                                                              | none (the `iClock` fixes are on `fix/realtime-shader-clock-audit`) | PR after rework: determinism gate, reserved name                                     |
| `perf/realtime-shader-draw`                           | `0a3c1fc4`, `2993854b`, `c2314dfa`                                                      | landed                                               | merged as zerodensity/ograf-studio#193 | none                                                                                                              | `100c11e9`, `f9b4a46a` (both replaced by the upstream code)        | dropped at the merge of 2026-12-23                                                   |
| `upstream-pr/realtime-shader-followup`                | `6ade78dd` to `960a4c2`                                                                 | yes                                                  | not proposed                           | none                                                                                                              | none                                                               | fixes for the merged #193: render type change, waits, shared contexts on a full page |
| `feat/text-font-variant-numeric`                      | `994fcf2c`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | `66d22c9a`                                                         | PR now (first)                                                                       |
| `fix/reorder-effects-duplicate-id`                    | `a97599fc`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | `e8e42772`                                                         | PR now, reworded                                                                     |
| `feat/box-shadow-effect`                              | `070a93d0`; `21898c84` (blur and spread token paths)                                    | yes                                                  | not proposed                           | none                                                                                                              | `4730a844`, `98391071`, `7445aff8`, `b57f21f1`                     | PR after rework (second)                                                             |
| `feat/runtime-ign-dither`                             | `b9ecb317`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | none                                                               | PR after rework (opt-in), last                                                       |
| `fix/mcp-template-delivery-revision` (local `-clean`) | `31a31a0c`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | none                                                               | PR after rework: revision guard only                                                 |
| `fix/set-child-project-id` (local `-clean`)           | `855f9e49`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | `f913017e`                                                         | PR after small rework                                                                |
| `feat/field-read-only` (local `-clean`)               | `1dbf051d`                                                                              | yes                                                  | not proposed                           | none                                                                                                              | none                                                               | PR after light rework; first in order                                                |
| `feat/logic-function-reject` (local `-clean`)         | `8f94bf4a`                                                                              | yes, after its dependencies                          | not proposed                           | `perf/realtime-data-rate`, `feat/nodos-pin-bridge` (via `integration/dev-a`)                                      | `cc60249c`                                                         | PR after rework, owner go: update reject only                                        |
| `fork/element-direction-test`                         | `21898c84` (the element direction schema test only)                                     | no                                                   | upstream already has text direction    | none                                                                                                              | none                                                               | fork-only                                                                            |
| `fork/restore-contract-tests`                         | `44722c99`, `5028e105`                                                                  | no                                                   | n/a                                    | none                                                                                                              | none                                                               | fork-only (Toolkit cites them)                                                       |
| `fork/docs-performance`                               | `901c2ffc`, `5bad1223`, `e199f84c`, `ce1d1b9a`, `b6795b28`                              | no                                                   | n/a                                    | none (describes the realtime topics)                                                                              | `44a6c528`                                                         | corrected where the audit found wrong facts                                          |
| `fork/tool-budget`                                    | the in-app tool budget in `mcpServer.test.ts` (71_340)                                  | no                                                   | n/a                                    | none                                                                                                              | `c3bdedd8`, `2cc85d90`                                             | fork-only                                                                            |
| `fix/realtime-shader-clock-audit`                     | `c9936035`, `f9b4a46a`, `27a02913` (cherry-picks of `5f525579`, `1676f2a0`, `3bd36e1c`) | yes, after the two topics it depends on are reworked | n/a                                    | `perf/realtime-shader-draw`, `feat/realtime-clocks`                                                               | same commits                                                       | covers the audit findings on `iClock` determinism and the shader context budget      |
| `fork/pr-drafts-logic-read-only`                      | `270113ca`                                                                              | no                                                   | n/a                                    | describes `feat/logic-function-reject` and `feat/field-read-only`                                                 | none                                                               | fork-only; stale, rewrite                                                            |
| `fork/fork-guide`                                     | this page and `scripts/fork-sync.mjs`                                                   | no                                                   | n/a                                    | none                                                                                                              | none                                                               | fork-only                                                                            |
| `exp/map-slot`                                        | `d5527f19` to `ba9e9020` (19 commits)                                                   | no                                                   | n/a                                    | `integration/map-base`: dev plus `fix/set-child-project-id`, `feat/logic-function-reject`, `feat/field-read-only` | none                                                               | fork-only                                                                            |

`fix/realtime-shader-clock-audit` holds three audit fixes that touch the shader-draw and clocks topics at once
(`iClock` deterministic outside realtime, direct shader contexts counted across runtime copies, the page clock for
`iClock` in every realtime host). They are not on either topic yet. When those topics are reworked for upstream, fold
the matching fix into each and drop this branch. Until then `dev` merges it after every other topic.

`perf/realtime-data-rate` no longer changes when an update answers. Since 2026-12-23 a realtime `updateAction` waits for the
GPU to finish its draw, as upstream does. The earlier rule (answer once the draw is submitted) is kept with its tests on
`perf/realtime-update-submitted`. A template that takes many updates per second should set its update interruption to
`replace`; with `queue` the answers fall behind.

The verdict column summarises `STUDIO-FORK-AUDIT.md` (2026-12-17, in `D:/ograf-workspace/yd-zd/handoffs/2026-12-17-review/`,
outside this repository). The audit fixes are the commits that applied its findings to each topic branch.

Integration branches: `integration/dev-a` is `upstream-dev` plus every topic above except `fix/set-child-project-id`,
`feat/field-read-only`, `feat/logic-function-reject`, `fork/pr-drafts-logic-read-only`, `fork/fork-guide` and `exp/map-slot`.
`integration/dev-b` is `dev-a` plus those six.
`integration/dev-c` is `dev-b` rebuilt with the audit fixes: each topic carries its own fixes, and
`fix/realtime-shader-clock-audit` and `fork/tool-budget` come after the other code topics.

## In-app tool budget

`providerToolWireBytes` in `apps/mcp-server/src/mcpServer.test.ts` caps the in-app tool surface. Upstream's cap is
68_500 and upstream measures 68_494 bytes. Measured on 2026-12-17:

| State                                                          | Bytes  |
| -------------------------------------------------------------- | ------ |
| `upstream-dev` (42c002c5)                                      | 68_494 |
| `feat/text-font-variant-numeric` alone                         | 68_494 |
| `feat/box-shadow-effect` alone                                 | 68_498 |
| `feat/logic-function-reject` alone                             | 68_549 |
| `feat/field-read-only` alone                                   | 68_584 |
| `integration/map-base` (dev plus set-child, reject, read-only) | 68_639 |
| `integration/dev-c`                                            | 71_332 |

`fontVariantNumeric` costs no bytes. The box-shadow token pattern was shortened so box-shadow now adds 4 bytes, not 25.
The Logic Function `validate` flag adds 55, read-only fields 90 (the `readOnly` property on each field schema), and the
`ograf_map_server` tool with the map-slot operations about 2_700. The fork cap is 71_340 (the measured value rounded up
to the next 10). Every `fix/`, `feat/` or `perf/` topic must still fit 68_500 alone.
