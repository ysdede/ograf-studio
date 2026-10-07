# Source snapshot status

The curated design kit originated in a Studio 0.22 source snapshot. It has been carried onto a
newer upstream source tree, so its generated files and recorded source claims are stale until the
source-side generators are run against the final combined checkout and reviewed.

In particular:

- Files under `generated/` are seed snapshots, not current contracts or evidence. They do not
  establish PASS for any source, editor, runtime, export, or visual gate.
- `compiled-field-baseline.json`, `compiled-field-decisions.json`, and `evidence-decisions.json`
  are retained only as generator inputs for review. Reconcile them with the combined source before
  accepting generated output.
- The prose guides describe observed behavior from their recorded source scope. Check current MCP
  schemas, capabilities, and implementation before applying version-specific details.
- Design packages cover authoring-operation batches, not every MCP tool surface. In particular,
  template-set get/update commands are outside the package envelope and require separate validation
  against the current MCP contract and visible editor behavior.
- `fixtures/` contains small design and licensed-font inputs. It contains no pilot deliverables,
  local media, or execution reports.

Use the current source-side generator and validators after all runtime, model, validation, app, and
MCP changes have been combined. Preserve a visibly stale status until the generated outputs and
source-dependent decisions have been refreshed and reviewed.
