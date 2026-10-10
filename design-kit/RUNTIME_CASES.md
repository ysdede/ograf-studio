# Declared runtime update cases (version 1)

Use `runtimeCases` in the existing version 2 design package to declare executable acceptance checks for a live-data plan.

**Done when:** the probe passes every declared row and writes `declared-runtime-cases-report.json`.

## Steps

- [ ] 1. Add the `runtimeCases` envelope to the version 2 design package.
      - The envelope is additive and versioned.
      - It does not invent native scene properties.
      - Older inputs stay historical. They must keep their recorded source identity.

- [ ] 2. Set `version` to the literal `1`.
      - If it fails: any other value is invalid.

- [ ] 3. Fill the `updates` array.
      - `updates` is a required ordered array of 1 to 16 cases.
      - Each case needs a unique name.
      - If it fails: an empty array or a duplicate name fails.

- [ ] 4. Fill `name` for each case.
      - `name` is a unique, descriptive case name.
      - Replace the template placeholders.

- [ ] 5. Fill `patches` for each case.
      - `patches` holds one or two nonempty raw root update objects.
      - An omitted root keeps its value.
      - A supplied root object replaces its old value.
      - Use two patches for an overlapping update.
      - If it fails: an unknown root or schema-invalid data fails before any matrix action.

- [ ] 6. Fill `gapMs` only for a two-patch case.
      - `gapMs` is an integer from 0 to 500. The default is 0.
      - `gapMs` is the wall-clock delay before the second patch.
      - `gapMs` is not a frame timing guarantee.
      - If it fails: `gapMs` is valid only with two patches.

- [ ] 7. Fill `settleMs` for each case.
      - `settleMs` is an integer from 0 to 1000. The default is 32.
      - `settleMs` is the observation wait after the public promises resolve.

- [ ] 8. Fill `timeoutMs` for each case.
      - `timeoutMs` is an integer from 100 to 5000. The default is 3000.
      - A timeout fails and aborts the page.
      - A timeout does not cancel a public runtime promise.
      - A timeout does not permit continuation on that graphic.

- [ ] 9. List the changeable layers in `affectedLayers`.
      - `affectedLayers` holds unique native layer names allowed to change.
      - Every other mapped layer must stay exactly equal to the pre-update baseline.
      - The baseline covers observed host/descendant text, geometry and computed styles.
      - Include all fields the changed root selects, even when some leaf values stay equal.

- [ ] 10. Fill `expect` with at least one layer expectation.
      - Each expectation has a unique name.
      - Declare one or more of `text`, `visible` and `backgroundColor`.

- [ ] 11. Fill `text` in an expectation.
      - `text` is the exact concatenated descendant leaf text after settlement.
      - `text` is not glyph-ink or legibility approval.

- [ ] 12. Fill `visible` in an expectation.
      - `visible` covers host display, visibility, opacity and nonzero layout bounds.
      - `visible` does not prove unclipped or painted visibility.
      - Use render or visual checks for masks and ancestor clipping.

- [ ] 13. Fill `backgroundColor` in an expectation.
      - `backgroundColor` is the exact CSS `rgb(r, g, b)` on at least one host/descendant node.
      - An example is `rgb(23, 105, 170)`.
      - It is not a shader, gradient or effects pixel check.

- [ ] 14. Copy the example case below as a starting point.
      - The example assumes an authored `scoreHome` field and a native `home-score` layer.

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

- [ ] 15. Send a complete `game` object for clock, period, status or possession.
      - Root selection can animate all bound game text even when only the clock changes.
      - Include the three text layers and all rule-controlled possession hosts in `affectedLayers`.
      - Require exactly one host visible for the intended state.
      - In the supplied Team Pulse reference, `none` renders a neutral dot (`•`), not an empty marker.

- [ ] 16. Send the filled design to the owned native probe.
      - The older probe reference is `README.md#run-your-filled-design-in-an-owned-editorbrowser`.
      - That path is absent in this workspace.
      - The probe forwards the matrix to the exact Studio-exported ZIP runtime.
      - The probe forwards the matrix after public `playAction` reaches HOLD.
      - The probe executes the ordered updates.
      - The probe validates each resulting payload against the exported embedded schema.
      - The probe restores the initial complete roots before its separate lifecycle/seek diagnostics.
      - A timeout or rejection saves the raw matrix trace.
      - A timeout or rejection closes the owned page with no further diagnostics.

- [ ] 17. Expect the rows to run sequentially on the same graphic instance.
      - The rows share one graphic instance. There is no default-data reset between rows.
      - An omitted root keeps the value from the preceding row.
      - After a headline update, a later source/timestamp-only row expects the updated headline.
      - That row does not expect the original default.
      - If a row deliberately restores a root, put the restore in its patches.
      - Declare the actual affected layers of that restore.
      - The probe restores defaults only after the entire matrix.
      - The default restore precedes the separate lifecycle/seek diagnostics.
      - Source: `scripts/design-kit/runtime-cases.ts` cumulative `current` payload.
      - Source: `scripts/design-kit/runtime-roundtrip-probe.ts` post-matrix reset.

- [ ] 18. Know what the probe writes to `declared-runtime-cases-report.json`.
      - That path is absent in this workspace.
      - The report retains every row and its raw patches.
      - The report retains the merged expected data and the public responses.
      - The report retains the pre/post snapshots and the timestamped observations.
      - The report retains the failures and the sample counts.
      - The native probe fails when a declared row fails.

- [ ] 19. Keep each row within the sample cap.
      - Each row is capped at 256 retained RAF samples.
      - Dropped or absent observations fail.
      - Layer mapping must be nonempty, unique and unchanged.

- [ ] 20. Treat a sample as local evidence only.
      - The probe checks every observed sample.
      - Samples are not proof of every rendered frame.
      - Samples are not proof of native FPS, a runtime frame cursor or broadcast timing.
      - The separate general observer keeps its own limits.

- [ ] 21. Declare the correct affected set for loops or time-varying layers.
      - Loops or time-varying unselected layers fail exact locality.
      - Review the loop gates of those layers.
      - Do not broaden tolerances.

- [ ] 22. Use version 1 for these covered features.
      - Version 1 covers realtime root `updateAction` calls at HOLD.
      - It covers a bounded two-patch overlap on ordinary mapped layers.
      - Use realtime or dual delivery.

- [ ] 23. Know what version 1 does not cover.
      - Non-realtime-only delivery and collection host mapping are outside this matrix version.
      - Clicks, events, custom actions and media cue sequences are outside it.
      - Declarative OUT predicates are outside it.
      - Those features need existing focused helpers and explicit separate evidence.
      - Static `dataCases` never prove those features.

- [ ] 24. Keep the gates independent.
      - Schema/model, browser/font, visual/reference, alpha, runtime and artifact certification stay independent.
      - A matrix PASS is observed DOM/state evidence.
      - A matrix PASS is not production acceptance.

- [ ] 25. Derive affected sets from real dependencies.
      - Derive affected sets from real bindings, visual-rule targets and layout dependencies.
      - Include an ancestor only when the update can change its measured layout.
      - Do not allow every layer merely to make locality pass.
      - Complete nested roots remain mandatory.
      - Empty strings are deliberate clear states.
      - These examples check that maximum schema-valid text stays in the DOM.
      - They do not grant glyph-fit, visible-ink or broadcast-legibility approval.
      - Computed background color verifies a DOM paint declaration.
      - It does not verify final pixels through masks or effects.
