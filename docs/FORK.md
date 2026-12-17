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
4. Check `providerToolWireBytes` (the in-app tool budget test) stays at or under 68_500 without the `fork/tool-budget` topic.
5. Push the branch to `origin`. Open the PR from the fork only after the owner says so.

## Ledger

| Topic                                                 | Commits                                                    | Upstream-able                                 | Status upstream                             | Depends on                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `perf/realtime-data-rate`                             | `839a0b3a`, `9dfeae09`                                     | yes                                           | not proposed                                | none                                                                                                              |
| `perf/function-warm-realms` (local `-clean`)          | `a9935cb6`                                                 | yes, discuss: state can survive between calls | not proposed                                | none                                                                                                              |
| `fix/function-plain-http` (local `-clean`)            | `1b5de298`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `feat/function-csp-in-page`                           | `a3bdf00f`                                                 | yes, discuss: isolation differs               | not proposed                                | none                                                                                                              |
| `feat/nodos-pin-bridge` (local `-clean`)              | `fdbbd60d`, `b91a68ef`                                     | yes, discuss: who owns the Nodos bridge       | not proposed                                | none                                                                                                              |
| `feat/realtime-clocks`                                | `a7af0dc5`, `059d1bb2`, `e89f554c`                         | yes, as an API proposal                       | not proposed                                | none                                                                                                              |
| `perf/realtime-shader-draw`                           | `0a3c1fc4`, `2993854b`, `c2314dfa`                         | yes                                           | not proposed                                | none                                                                                                              |
| `feat/text-font-variant-numeric`                      | `994fcf2c`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `fix/reorder-effects-duplicate-id`                    | `a97599fc`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `fix/authoring-effect-token-paths`                    | `21898c84` (blur and spread token paths and tests only)    | yes                                           | not proposed; text direction is in upstream | none                                                                                                              |
| `feat/box-shadow-effect`                              | `070a93d0`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `feat/runtime-ign-dither`                             | `b9ecb317`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `fix/mcp-template-delivery-revision` (local `-clean`) | `31a31a0c`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `fix/set-child-project-id` (local `-clean`)           | `855f9e49`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `feat/field-read-only` (local `-clean`)               | `1dbf051d`                                                 | yes                                           | not proposed                                | none                                                                                                              |
| `feat/logic-function-reject` (local `-clean`)         | `8f94bf4a`                                                 | yes, after its dependencies                   | not proposed                                | `perf/realtime-data-rate`, `feat/nodos-pin-bridge` (via `integration/dev-a`)                                      |
| `fork/element-direction-test`                         | `21898c84` (the element direction schema test only)        | no                                            | upstream already has text direction         | none                                                                                                              |
| `fork/restore-contract-tests`                         | `44722c99`, `5028e105`                                     | no                                            | n/a                                         | none                                                                                                              |
| `fork/docs-performance`                               | `901c2ffc`, `5bad1223`, `e199f84c`, `ce1d1b9a`, `b6795b28` | no                                            | n/a                                         | none (describes the realtime topics)                                                                              |
| `fork/tool-budget`                                    | the 68_600 budget in `mcpServer.test.ts`                   | no                                            | n/a                                         | none                                                                                                              |
| `fork/pr-drafts-logic-read-only`                      | `270113ca`                                                 | no                                            | n/a                                         | describes `feat/logic-function-reject` and `feat/field-read-only`                                                 |
| `fork/fork-guide`                                     | this page and `scripts/fork-sync.mjs`                      | no                                            | n/a                                         | none                                                                                                              |
| `exp/map-slot`                                        | `d5527f19` to `ba9e9020` (19 commits)                      | no                                            | n/a                                         | `integration/map-base`: dev plus `fix/set-child-project-id`, `feat/logic-function-reject`, `feat/field-read-only` |

Integration branches: `integration/dev-a` is `upstream-dev` plus every topic above except `fix/set-child-project-id`,
`feat/field-read-only`, `feat/logic-function-reject`, `fork/pr-drafts-logic-read-only`, `fork/fork-guide` and `exp/map-slot`.
`integration/dev-b` is `dev-a` plus those six.
