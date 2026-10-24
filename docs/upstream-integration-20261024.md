# Upstream dev integration — 24 October 2026

Fork baseline: e893cb9159bcb16be7544ccdf8b07ccb66fc0184 (`dev`). Upstream: savasalkim/ograf-studio dev, b52d8a5c927bb5e8cf5b8de2ffb60803d6e89e21. Merge base: 5b519c7f200a41cea835956bfb9dcba4addc05d6 (the previous integration). The branches differed by 53 fork-side and 16 upstream-side commits before this merge; upstream changed 190 files.

What came in: native mixed-content ticker layer with prepared playback, OGraf export and queued feed updates (left-to-right default); `exposeToOgraf` data-field exposure with an exposure tree in the Data pane and internal-data preservation; bundled core plugins with unified Studio, template-set and template settings; dockable Playout Controls pane and fullscreen preview controls across detached windows; editor/preview frame mirroring preference; shader GPU-stall reductions and a prepared coordinated-instance cache; draggable standalone dialogs.

## Conflicts and resolutions

Eight files conflicted. Merge command: `git merge --no-ff upstream/dev` on `integration/upstream-dev-20261024`.

| File                                               | Resolution                                                                                                                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/agent-tools/src/toolRecords.ts`          | Kept the fork `ograf_review_design` description, which names the EBU R 95 broadcast preflight, stressText and includeStrip; upstream shortened it and dropped those facts agents rely on.      |
| `packages/codegen/src/compileDescriptor.ts`        | Kept `name: layer.name` for every layer (fork editable-import label); upstream emits it only for tickers. Superset, so ticker queue feedback still works.                                      |
| `packages/ograf-types/src/descriptor.ts`           | `CompiledLayer.name` comment merged to cover both purposes. Comment-only, so the field signature hash is unchanged.                                                                            |
| `packages/ograf-runtime/src/GraphicElement.ts`     | Kept both additions: fork `#scheduledContentOpacityLayers` and upstream `#externalSchedule`; in the update path kept the fork stale-generation guard and upstream `resolveExternalData` merge. |
| `docs/generated/mcp-contracts.json`                | Regenerated (`npm run contracts:generate`); never hand-merged.                                                                                                                                 |
| `packages/agent-tools/src/generatedInAppPrompt.ts` | Regenerated (`npm run prompt:generate`).                                                                                                                                                       |
| `skills/ograf-authoring/ograf-authoring-skill.zip` | Regenerated (`npm run skill:package`); binary, taken from the merged skill sources.                                                                                                            |
| `skills/ograf-authoring/ograf-authoring.zip`       | Same.                                                                                                                                                                                          |

## Reconciliation beyond textual conflicts

The merge introduced 36 failing tests across 9 files that all passed on the fork before it. None was a runtime regression.

- Runtime lifecycle fixtures (`GraphicElement.authoredOut`, `scheduleData`, `scheduleOpacity`, `updateLifecycle` tests): the upstream ticker code enumerates `root.querySelectorAll`, which the fork fake-DOM hosts lacked. Added an empty `querySelectorAll()` to those fixtures; assertions are unchanged.
- `dockModel.test.ts`: upstream added the `playout-controls` pane to the default Properties group (after Export) and parks it as closed in older saved layouts. Updated the expected pane lists, and the "every pane exactly once" check now counts `closed`.
- `pluginPanelSelection.test.ts`: upstream made `open()` with no plugin open Studio settings (plugins section) instead of the dock pane. Tests now assert the settings store and the preserved settings selection and version.
- `projectStore.test.ts` and `mcpServer.test.ts`: upstream deliberately defaults new tickers to `direction: 'right'` (commit 34ad785). Expectations updated.
- Source lock and compiled-field review: `CompiledDataExposure` (four members) and three new `CompiledGraphicDescriptor` members (`dataExposure`, `dataDefaults`, `sourceDataFields`) received signature-bound decisions in `design-kit/compiled-field-decisions.json` and the baseline advanced; see `design-kit/UPSTREAM_20261024_FIELDS.md`. The snapshot reports 33 MCP tools, 12 domains and zero unreviewed operations. No guard was disabled. The five example designs and the starter template carry the new target digest.
- Bundled plugin pins: `npm run build` regenerates `apps/editor/src/generated/bundledPlugins.ts`. The Chart.js plugin bundle hashed differently in this toolchain than upstream's committed pin (the other three pins matched). The committed pin is the one this checkout builds, so `npm run plugins:check` passes here. Expect the same difference whenever upstream rebuilds on another toolchain; re-run `npm run plugins:bundle` then `snapshot` after any merge that touches the chart renderer.

## Verification

Run in the worktree after `npm ci`:

- `npm run verify` exit 0: skill package check, MCP contract check, in-app prompt check, Prettier, lint (warnings only, no errors), typecheck, 445 Vitest files / 3845 tests, all workspace builds.
- `npx tsx scripts/design-kit/cli.ts check-lock`: source lock matches. `check-compiled-fields`: SOURCE_REVIEWED, 122 of 122 fields reviewed.
- Reviewed source digest: `36a082d3d40434246a434a3081e2e4ed6dac18f99cbce4a89c31fd1111ef280f`.
- `npm run plugins:check`: passes.
- One `workspace.test.ts` run failed once while the first full run was under load and passed in every later run, including the final `verify`; it failed earlier only on the stale source lock, which is now regenerated.

This is source, build and test evidence. Native showcase browser, shader/GPU, visual and certified export evidence is not re-run here.

## Follow-ups

- The sibling projects config (`ograf-projects/ograf-projects.json`) pins `expectedSourceDigest` to the old lock. When this branch becomes the Studio source, update it to the new `design-kit/generated/source-lock.json` digest after reviewing `doctor` output; do not refresh it to hide drift.
- Re-run the native browser, shader and certified export checks in `ograf-projects` against the merged source, including the new ticker layer and `exposeToOgraf` fields.
- Playout Controls is closed by default for existing saved layouts; reveal it from the Window menu.
