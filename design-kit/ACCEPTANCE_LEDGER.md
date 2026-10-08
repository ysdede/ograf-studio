# Linked acceptance evidence — design format v3

Native operations remain the sole scene model. Format v3 adds `evidenceLedger: {schemaVersion: 1, path: "repository-relative/path.json"}`. The ledger contains no duplicate geometry. Existing v2 designs remain readable; production application requires deliberate v3 migration. Migration preserves native operations and the source target, creates a starter and pending ledger, and never inherits approval.

## Commands

Run from the development repository root:

```powershell
node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts migrate-v2 old.design.json new.design.json
node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts init-ledger design-workspaces/example/graphic.design.json
node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts check-evidence design-workspaces/example/graphic.design.json
node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts check-acceptance design-workspaces/example/graphic.design.json
```

`init-workspace` creates a v3 starter and pending ledger automatically. `init-ledger` is only for a design that already declares a pointer and has no ledger file. Commands refuse overwrites. Editing the design changes its raw-byte hash: deliberately review and update the ledger's design hash; no command silently refreshes approval or evidence.

## Required envelope

- `designPackage`: repository-relative path, raw SHA256, Studio version and source digest. The path must identify the exact input to the check command.
- `references`: unique ID plus path/hash/kind; optional frame, payload case and renderer describe evidence context.
- `authorityDecisions`: feature, source IDs, exactly one selected reference or explicit authored choice, rationale and differences. Written measurements and authored deviations must be resolved explicitly.
- `artifacts`: role (`editable-master`, `playout-export`, `supporting`), path/hash/kind/profile/sourceDigest. Historical certified artifacts require a written `historicalCompatibility` decision when their source differs. Preserve original certification identity.
- `gates`: exactly numericModel, dataSchema, browserFonts, runtime, visual and certificationArtifacts. Each has status and evidence records. Acceptance requires pass with evidence for all six gates; feature/profile exclusions belong in the linked scoped reports, references/authority, and both .ogs and .ograf.zip artifacts.

Pending authoring evidence can be integrity-checked without declaring production acceptance. An integrity PASS verifies bytes and declared review records; it does not independently approve visuals, validate arbitrary evidence prose, or substitute for Studio certification. The visual reviewer must inspect the named frames/motion and record its scope. Gate evidence should identify schedules, payloads, renderer and artifact/source identity in the linked report.

Paths are confined to regular files in the repository, including their resolved symlink destination. Missing files, changed bytes, stale source identity, unresolved authority and wrong-input ledgers fail.

## Numeric measurement context

Reports include native unit, unit provenance, composition frame/FPS, optional loop elapsed frame, and an explicit authored-model data context (`runtimePayloadApplied: false`). Runtime payload measurements remain browser/runtime cases. Known metrics infer canonical units; unknown numeric properties require a declared unit. Relative expectations require compatible units on both sides; offsets and tolerances use that unit. Model bounds and authored font size do not assert painted bounds or fitted glyph size.
