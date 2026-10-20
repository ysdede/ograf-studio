# Replay a retained native design input

This file tells how to replay the archived design input of a native probe report.

**Done when:** The runner replays the exact archived design bytes and every recorded identity agrees.

## Steps

- [ ] 1. Read the original design path from the native probe report. - Expect: The native design probe stores the exact bytes it read from `--design` beside its `report.json` as `original-design-input.json`. - Expect: The report records the original path, the SHA-256, the byte count and one `design-input` artifact entry. - Note: `report.json` — Resolve this reference in the bound source checkout; if missing, report that reference as unavailable. - Note: `original-design-input.json` — Resolve this reference in the bound source checkout; if missing, report that reference as unavailable. - If it fails: Stop. A report without a `design-input` artifact entry cannot replay.

- [ ] 2. Pass the original design path to `--design`. - Expect: The original path stays the run identifier. - Expect: The original path must exactly match the path in the native report. - Expect: The original path must lexically belong to `design-workspaces/<slug>`. - Note: `design-workspaces/<slug>` — Resolve this reference in the bound source checkout; if missing, report that reference as unavailable. - If it fails: Correct the path so it matches the report and stays inside `design-workspaces/<slug>`.

- [ ] 3. Add the `--replay-design-input` flag. - Expect: The flag takes no value. - If it fails: Remove the value after the flag.

- [ ] 4. Run the replay. - Expect: In replay mode the runner reads the report-listed archived bytes. - Expect: The runner does not read the current file at the original path. - If it fails: Check the archive conditions in step 5.

- [ ] 5. Confirm the archive conditions. - Expect: The archive must be the only listed `design-input`. - Expect: The archive must reside inside the report folder. - Expect: The archive must match the report's SHA-256 and byte count. - If it fails: Stop. The runner rejects a wrong or extra archive.

- [ ] 6. Confirm the three identities. - Expect: Design target, native report target and native report source are three identities. - Expect: Each identity must contain a Studio version and a SHA-256 source digest. - Expect: Those values must agree. - If it fails: Stop. The runner rejects an identity mismatch.

- [ ] 7. Confirm the original workspace. - Expect: The original `design-workspaces/<slug>` directory must still exist. - Expect: The directory must resolve inside `design-workspaces`. - If it fails: The runner rejects a missing workspace.

- [ ] 8. Confirm the `evidence` directory. - Expect: If the `evidence` directory already exists, it must resolve inside the workspace. - Expect: An outside symlink or junction is rejected. - Note: `evidence` — Resolve this reference in the bound source checkout; if missing, report that reference as unavailable. - Expect: The runner may create a missing `evidence` directory later, inside the verified workspace. - If it fails: Remove the outside symlink or junction.

- [ ] 9. Know the behavior without the flag. - Expect: Without `--replay-design-input`, `--design` keeps its normal behavior. - Expect: The runner reads the confined file currently at the supplied path. - Expect: The runner verifies that file against the native report hash.

- [ ] 10. Handle a report made before design-input retention. - Expect: Reports created before design-input retention do not support replay. - If it fails: Use a newer report. - If it fails: Or restore the exact original design bytes at the exact original path, then run without replay. - Note: Editing or reconstructing a design from memory does not reproduce the archived input.

- [ ] 11. Know what replay claims. - Expect: Replay preserves which design bytes the native probe consumed. - Expect: Replay checks that the report's three recorded identities agree. - Expect: Replay does not claim the report's source digest matches the current checkout. - Expect: Replay does not establish current-source equivalence.
