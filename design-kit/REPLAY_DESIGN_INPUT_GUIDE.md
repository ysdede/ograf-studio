# Replay a retained native design input

The native design probe now stores the exact bytes read from `--design` beside its `report.json` as `original-design-input.json`. The report records the original path, SHA-256, byte count, and a `design-input` artifact entry.

For an imported render replay, pass the probe's **original design path** to `--design` and add the valueless `--replay-design-input` flag. The original path remains the run identifier: it must exactly match the path in the native report and lexically belong to `design-workspaces/<slug>`. In replay mode, the runner reads the report-listed archived bytes; it does not read the current file at that original path. The archive must be the only listed `design-input`, reside inside the report folder, and match the report's SHA-256 and byte count. Design target, native report target, and native report source identities must all contain a Studio version and SHA-256 source digest, and those values must agree.

The original `design-workspaces/<slug>` directory must still exist and resolve inside `design-workspaces`. If its `evidence` directory already exists, that directory must resolve inside the workspace; an outside symlink or junction is rejected. A missing workspace is rejected. The runner may create a missing `evidence` directory later, inside the verified workspace.

Without `--replay-design-input`, `--design` keeps its normal behavior: the runner reads the confined file currently at the supplied path and verifies it against the native report hash.

Reports created before design-input retention do not support replay. Either use a newer report or manually restore the exact original design bytes at the exact original path and run without replay. Editing or reconstructing a design from memory does not reproduce the archived input.

Replay preserves which design bytes the native probe consumed and checks that the report's three recorded identities agree. It does not claim the report's source digest matches the current checkout or establish current-source equivalence.
