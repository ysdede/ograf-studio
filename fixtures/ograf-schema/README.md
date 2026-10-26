# Vendored EBU OGraf JSON schemas

These seven files are the complete transitive `$ref` closure of the EBU Graphics v1 manifest schema
used by `packages/validation/src/officialSchemas.ts`. `validateManifest.ts` performs AJV validation
against that bundled closure. This checkout does not use the formerly documented
`ografManifestSchema.ts` approximation.

## Verified comparison and provenance boundary

On **2026-10-01**, each JSON tree was compared with the official repository
[`ebu/ograf` at `8a74757bc4919fd898db1f562b14ad18fe22bc77`](https://github.com/ebu/ograf/tree/8a74757bc4919fd898db1f562b14ad18fe22bc77/v1/specification/json-schemas).
All seven match semantically, including their reference closure. Their raw bytes/formatting differ.
The original import revision and retrieval date are not recorded; the comparison pin is evidence of
this audit, not a claim about the historical import.

`provenance.json` locks local raw and canonical hashes, official comparison commit, schema IDs and
access date. The canonical closure SHA-256 is
`73b1b3fa5dcad789f8b51a9e8013d64719e5b7b25207afe2bdc464e114fc855d`.
The detailed comparison is in `<toolkit>/design-kit/reports/official-schema-comparison.2026-10-01.json`.

## Checks and deliberate refresh

The design-kit source check verifies this lock offline and hashes these fixtures with the source.
Schema mutations cannot be accepted by blindly regenerating the design-kit source lock.

```powershell
node --experimental-strip-types --test <toolkit>/scripts/design-kit/standard-provenance.node-test.ts
node_modules\.bin\tsx.cmd <toolkit>/scripts/design-kit/cli.ts check-lock
```

For an explicit refresh, provide a clean official checkout pinned to a reviewed full commit to
`compareSchemaClosure` in `<toolkit>/scripts/design-kit/standard-provenance.ts`. Review semantic and byte
differences, changed refs, validator/compiler effects and tests before replacing files or recording
a new provenance lock. No network fetch or fixture overwrite occurs automatically.

Passing this bundled manifest schema is not proof of lifecycle behavior, pixel fidelity or
interoperability with an independently compliant renderer. See `<toolkit>/design-kit/OFFICIAL_STANDARD.md`.
