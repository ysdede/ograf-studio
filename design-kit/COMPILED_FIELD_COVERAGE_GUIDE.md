# Compiled descriptor field review

Creative authors fill native scene/MCP inputs. Compiled descriptor fields are generated output; they are not an additional scene format.

Run `node --import tsx scripts/design-kit/cli.ts check-compiled-fields` from the connected repository. The command exits 1 with REVIEW_REQUIRED while any field lacks a signature-bound decision or a confined guide/test reference. Reference presence is source review evidence, not proof a test was executed or every behavior is covered.

Snapshot refuses changed/added/removed declarations or fields before regeneration. Review the actual source diff, update field-specific decisions, then explicitly update the baseline. Snapshot does not write review decisions or the baseline. Existing source-lock checking remains a compatibility check, and does not imply this review is complete.

A decision contains identity, exact AST signatureHash, status, reason, guideRefs and testRefs. Use compiler-managed-output for generated values, native-authoring-input only for real author controls, and an explicit unsupported status for unsupported syntax. Paths must resolve to nonempty regular files inside the repository. New or changed source cannot be approved by regenerating a snapshot alone. JSDoc comments are retained for review but excluded from syntax hashes; this bounded guard does not traverse imported types or nested namespace graphs.

## Optional name metadata increment — 2026-10-03

The current inventory has **104 fields**. `CompiledLayer.name` is compiler-managed output derived from native `Layer.name`; authors continue to fill `add_layer.name`. It is optional for legacy descriptors. The actual compiled export/import regression preserves Turkish and non-text names and rejects no legacy package solely for a missing or malformed name. Source review and regression tests do not substitute for a fresh browser pilot.
