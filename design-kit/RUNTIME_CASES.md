# Declared runtime update cases (version 1)

Use `runtimeCases` in the existing version 2 design package to turn a live-data plan into executable acceptance checks. This is an additive, versioned envelope; it does not invent native scene properties. Older inputs remain historical and must retain their recorded source identity.

The owned native probe forwards this matrix to the exact Studio-exported ZIP runtime after public `playAction` reaches HOLD. It executes ordered updates, validates each resulting payload against the exported embedded schema, and restores the initial complete roots before its separate lifecycle/seek diagnostics. A timeout/rejection saves the raw matrix trace and closes the owned page without further diagnostics.

Rows run sequentially on the same graphic instance; there is no default-data reset between rows.
An omitted root keeps the value produced by the preceding row. For example, after a headline
update, a later source/timestamp-only row must expect that updated headline, not the original
default. If a row deliberately restores a root, include the restore in its patches and declare
its actual affected layers. Defaults are restored only after the entire matrix, before separate
lifecycle/seek diagnostics. Source: `runtime-cases.ts` cumulative `current` payload and
`runtime-roundtrip-probe.ts` post-matrix reset.

## Fill these fields

| Field             | Meaning / boundary                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`         | Required literal `1`.                                                                                                                                                                                                                                                           |
| `updates`         | Required ordered array, 1–16 uniquely named cases.                                                                                                                                                                                                                              |
| `name`            | Unique descriptive case name. Replace template placeholders.                                                                                                                                                                                                                    |
| `patches`         | One or two nonempty raw root update objects. Omitted roots are retained; supplied root objects replace their old values. Use two patches for an overlapping update. Unknown roots and schema-invalid resulting data fail before any matrix action.                              |
| `gapMs`           | Integer 0–500; default 0. Only valid with two patches. Wall-clock delay before issuing the second patch; not a frame timing guarantee.                                                                                                                                          |
| `settleMs`        | Integer 0–1000; default 32. Observation wait after the public promises resolve.                                                                                                                                                                                                 |
| `timeoutMs`       | Integer 100–5000; default 3000. Timeout fails and aborts the page; it does not cancel a public runtime promise or permit continuation on that graphic.                                                                                                                          |
| `affectedLayers`  | Unique native layer names allowed to change. Every other mapped layer's observed host/descendant text, geometry and computed styles must stay exactly equal to the pre-update baseline. Include all fields selected by the changed root, even when some leaf values stay equal. |
| `expect`          | At least one layer expectation. Unique names; declare one or more of `text`, `visible`, `backgroundColor`.                                                                                                                                                                      |
| `text`            | Exact concatenated descendant leaf text after settlement; not glyph-ink or legibility approval.                                                                                                                                                                                 |
| `visible`         | Host display/visibility/opacity and nonzero layout bounds. Does not prove unclipped or painted visibility. Use render/visual checks for masks and ancestor clipping.                                                                                                            |
| `backgroundColor` | Exact CSS `rgb(r, g, b)` expected on at least one host/descendant node. Example: `rgb(23, 105, 170)`. Not a shader/gradient/effects pixel check.                                                                                                                                |

Example (assumes an authored `scoreHome` field and native `home-score` layer):

```json
"runtimeCases": {
  "version": 1,
  "updates": [{
    "name": "Home score update only",
    "patches": [{"scoreHome": {"value": 69}}],
    "affectedLayers": ["home-score"],
    "expect": [{"layer": "home-score", "text": "69"}]
  }]
}
```

For clock/period/status/possession, send a complete `game` object. Root selection can animate all bound game text even when only the clock changes. Include the three text layers and all rule-controlled possession hosts in `affectedLayers`; require exactly one host visible for the intended state. In the supplied Team Pulse reference, `none` renders a neutral dot (`•`), not an empty marker.

## Evidence and support limits

Run the existing [owned design probe command](README.md#run-your-filled-design-in-an-owned-editorbrowser) with your filled design. `declared-runtime-cases-report.json` retains every row, raw patches, merged expected data, public responses, pre/post snapshots, timestamped observations, failures and sample counts. The native probe fails when a declared row fails.

Each row is capped at 256 retained RAF samples; dropped or absent observations fail. Layer mapping must be nonempty, unique and unchanged. Every observed sample is checked; samples are not proof of every rendered frame, native FPS, a runtime frame cursor or broadcast timing. The separate general observer retains its own limits. Loops or time-varying unselected layers will fail exact locality: declare the correct affected set and review their own loop gates rather than broadening tolerances.

Version 1 covers realtime root `updateAction` calls at HOLD, including a bounded two-patch overlap, on ordinary mapped layers. Use realtime or dual delivery. Non-realtime-only delivery, collection host mapping, clicks/events/custom actions/media cue sequences and declarative OUT predicates are outside this matrix version. Existing focused helpers and explicit separate evidence are required for those features; static `dataCases` never prove them.

Schema/model, browser/font, visual/reference, alpha, runtime and artifact certification remain independent gates. A matrix PASS is observed DOM/state evidence, not production acceptance.

## Source-grounded pilot examples

Derive affected sets from real bindings, visual-rule targets and layout dependencies. Include an ancestor only when the update can change its measured layout. Do not allow every layer merely to make locality pass. Complete nested roots remain mandatory; empty strings are deliberate clear states. These examples check maximum schema-valid text remains in DOM; they do not grant glyph-fit, visible-ink or broadcast-legibility approval. Computed background color verifies a DOM paint declaration, not its final pixels through masks or effects.
