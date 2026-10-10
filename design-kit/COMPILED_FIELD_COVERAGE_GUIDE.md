# Compiled descriptor field review

This file states how to review compiled descriptor fields and their decisions.

**Done when:** each changed field has a signature-bound decision, a confined guide or test reference, and an updated baseline.

## Step 1 — Boundary and the compiled-field check

- [ ] 1.1 Separate native authoring input from compiled output.
      - Creative authors fill native scene/MCP inputs.
      - Compiled descriptor fields are generated output.
      - They are not an additional scene format.
- [ ] 1.2 Run the compiled-field check from the connected repository.
      - Run: `node --import tsx scripts/design-kit/cli.ts check-compiled-fields`
      - Expect: exit 1 with `REVIEW_REQUIRED` while any field lacks a signature-bound decision.
      - Expect the same exit while any field lacks a confined guide or test reference.
      - If it fails: a full Studio source checkout can run it; this workspace cannot, because `node_modules/tsx` is absent.
- [ ] 1.3 Read the reference check correctly.
      - Reference presence is source review evidence.
      - It is not proof that a test ran, or that every behavior is covered.

## Step 2 — Review, decisions and the baseline

- [ ] 2.1 Know what Snapshot refuses.
      - Snapshot refuses changed, added or removed declarations or fields before regeneration.
- [ ] 2.2 Review in this order.
      - Review the actual source diff.
      - Then update the field-specific decisions.
      - Then explicitly update the baseline.
- [ ] 2.3 Do not wait for Snapshot to record the review.
      - Snapshot does not write review decisions or the baseline.
- [ ] 2.4 Keep the source-lock check separate.
      - Existing source-lock checking remains a compatibility check.
      - It does not imply that this review is complete.

## Step 3 — Decision shape, statuses and guard limits

- [ ] 3.1 Record the decision members.
      - A decision contains identity, exact AST signatureHash, status, reason, guideRefs and testRefs.
- [ ] 3.2 Choose the status that matches the value.
      - Use compiler-managed-output for generated values.
      - Use native-authoring-input only for real author controls.
      - Use an explicit unsupported status for unsupported syntax.
- [ ] 3.3 Make every reference path resolve.
      - Paths must resolve to nonempty regular files inside the repository.
- [ ] 3.4 Do not approve changed source by regeneration alone.
      - New or changed source cannot be approved by regenerating a snapshot alone.
- [ ] 3.5 Know the two guard limits.
      - The guard retains JSDoc comments for review but excludes them from syntax hashes.
      - This bounded guard does not traverse imported types or nested namespace graphs.

## Step 4 — Optional name metadata increment — 2026-10-03

- [ ] 4.1 Know the current inventory size.
      - The current inventory has 104 fields.
- [ ] 4.2 Know the `CompiledLayer.name` boundary.
      - `CompiledLayer.name` is compiler-managed output derived from native `Layer.name`.
      - Authors continue to fill `add_layer.name`.
      - It is optional for legacy descriptors.
- [ ] 4.3 Know what the export/import regression proves.
      - The actual compiled export/import regression preserves Turkish and non-text names.
      - It rejects no legacy package only for a missing or malformed name.
- [ ] 4.4 Keep a browser pilot separate.
      - Source review and regression tests do not substitute for a fresh browser pilot.
