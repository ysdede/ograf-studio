# Test assets for three OGraf Studio fixes (2026-12-17)

Fixtures, scripts and evidence used to test three branches against upstream `dev` at `7deec70` (0.50.0):

| Fix branch | Fixture |
| --- | --- |
| `upstream-pr/set-child-project-id` | `fixtures/fixture-set-child-edits/` |
| `upstream-pr/reorder-effects-duplicate-id` | `fixtures/fixture-multi-effects/` |
| `upstream-pr/realtime-shader-once-per-frame` | `fixtures/fixture-realtime-shaders/` |

All fixtures were built with upstream OGraf Studio's own MCP server and authoring skill (no fork code). Each fixture
folder has a README with what it contains and how to reproduce the problem.

- `REPORT.md`: the full test report, baseline vs branch, with numbers.
- `evidence/`: logs and JSON from the runs (`base/` is 7deec70; `set-child/`, `reorder/`, `shader/`, `meas/`,
  `shader-measure/`, `variants/` are the branch runs and measurements).
- `bench-everyday/`: everyday broadcast content (3 designs, with and without shaders) on an RTX A6000, baseline vs PR #11 vs fork dev; start at `bench-everyday/REPORT.md`.
- `scripts/`: the Node scripts that drove the MCP server, the editor (CDP) and the measurements.

`<work>/` in logs stands for the local test folder. This branch holds no product code and is not meant to be merged.
