# Linked acceptance evidence — design format v3

This file defines the linked evidence ledger for design format v3 and how to record each gate result.

**Done when:** each of the six gates records a `status` with `evidence` in the ledger.

## Steps

- [ ] 1. Declare the ledger pointer in the design package.
      - Format v3 adds `evidenceLedger: {schemaVersion: 1, path: "repository-relative/path.json"}`.
      - Keep native operations as the sole scene model.
      - The ledger contains no duplicate geometry.
      - If it fails: `init-ledger` requires a declared pointer.

- [ ] 2. Migrate a v2 design deliberately.
      - Existing v2 designs remain readable.
      - Production application requires the deliberate v3 migration.
      - Migration preserves the native operations and the source target.
      - Migration creates a starter and a pending ledger.
      - Migration never inherits approval.
      - If it fails: `migrate-v2` expects a v2 design.

- [ ] 3. Create the design workspace through the Studio MCP.
      - Call `ograf_bootstrap_workspace`; it creates a v3 starter and a pending ledger automatically.
      - In a full Studio source checkout, `init-workspace` creates a v3 starter and a pending ledger automatically.

- [ ] 4. Use `init-ledger` only for a design that already declares a pointer and has no ledger file.
      - Expect: a pending ledger, with no approval inherited.
      - If it fails: the operation refuses an existing ledger file.

- [ ] 5. Know the four ledger operations and their limits.
      - The operations are `migrate-v2`, `init-ledger`, `check-evidence` and `check-acceptance`.
      - `migrate-v2` takes a v2 design and one new output; the other three take one design package.
      - The design-kit holds them in `scripts/design-kit/cli.ts`.
      - A full Studio source checkout can run them; this workspace cannot, because `node_modules/tsx` is absent.
      - The invocation forms are documented evidence, not instructions for this workspace:
      - ```powershell
        node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts migrate-v2 old.design.json new.design.json
        node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts init-ledger design-workspaces/example/graphic.design.json
        node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts check-evidence design-workspaces/example/graphic.design.json
        node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts check-acceptance design-workspaces/example/graphic.design.json
        ```
      - Run them from the development repository root.
      - The operations refuse to overwrite existing files.
      - `check-evidence` integrity-checks pending authoring evidence; it declares no production acceptance.

- [ ] 6. Record the `designPackage` block.
      - The block holds a repository-relative path, a raw SHA256, the Studio version and the source digest.
      - The path must identify the exact input to the check.
      - If it fails: a wrong-input ledger fails the check.

- [ ] 7. Update the ledger's design hash after every design edit.
      - Editing the design changes its raw-byte hash.
      - Review and update the ledger's design hash deliberately.
      - No command refreshes approval or evidence silently.

- [ ] 8. Record `references`.
      - Each entry holds a unique ID plus path/hash/kind.
      - Optional frame, payload case and renderer describe the evidence context.

- [ ] 9. Record `authorityDecisions`.
      - Each decision holds the feature, the source IDs, the rationale and the differences.
      - Select exactly one reference or state an explicit authored choice.
      - Resolve written measurements and authored deviations explicitly.
      - If it fails: unresolved authority fails the check.

- [ ] 10. Record `artifacts`.
      - Each entry holds role, path/hash/kind/profile/sourceDigest.
      - The role is `editable-master`, `playout-export` or `supporting`.
      - A historical certified artifact whose source differs needs a written `historicalCompatibility` decision.
      - Preserve the original certification identity.

- [ ] 11. Record the `gates` object with exactly these six keys: `numericModel`, `dataSchema`, `browserFonts`, `runtime`, `visual` and `certificationArtifacts`.
      - Each gate holds `status` and `evidence` records.

- [ ] 12. Record the `numericModel` gate result with `status` and `evidence` records.

- [ ] 13. Record the `dataSchema` gate result with `status` and `evidence` records.

- [ ] 14. Record the `browserFonts` gate result with `status` and `evidence` records.

- [ ] 15. Record the `runtime` gate result with `status` and `evidence` records.

- [ ] 16. Record the `visual` gate result with `status` and `evidence` records.

- [ ] 17. Record the `certificationArtifacts` gate result with `status` and `evidence` records.

- [ ] 18. Close acceptance for all six gates.
      - Acceptance and `check-acceptance` both require `pass` with evidence for all six gates.
      - Feature and profile exclusions belong in the linked scoped reports and in the references/authority records.
      - They also belong in both the `.ogs` and `.ograf.zip` artifacts.

- [ ] 19. Keep integrity and production acceptance separate.
      - An integrity `pass` verifies bytes and the declared review records.
      - It does not independently approve visuals, validate arbitrary evidence prose or substitute for Studio certification.
      - The visual reviewer must inspect the named frames/motion and record its scope.
      - Gate evidence must identify schedules, payloads, renderer and artifact/source identity in the linked report.

- [ ] 20. Keep every path inside the repository.
      - Each path must resolve to a regular file, including the resolved destination of a symlink.
      - Missing files, changed bytes, stale source identity, unresolved authority and wrong-input ledgers fail.

- [ ] 21. State the measurement context of numeric results.
      - Reports include the native unit, its provenance, the composition frame/FPS and the optional loop elapsed frame.
      - Reports include an explicit authored-model data context: `runtimePayloadApplied: false`.
      - Known metrics infer canonical units.
      - Unknown numeric properties require a declared unit.
      - Relative expectations require compatible units on both sides.
      - Offsets and tolerances use that unit.

- [ ] 22. Separate runtime payload measurements from authored numbers.
      - Runtime payload measurements remain browser/runtime cases.
      - Model bounds and authored font size do not assert painted bounds or fitted glyph size.
