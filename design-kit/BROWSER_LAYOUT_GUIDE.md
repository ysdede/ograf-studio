# Browser layout checks

`browserLayoutChecks` measures DOM host and text Range rectangles in the imported-render
roundtrip. It supplements native numeric `checks[]`; it never grants raster parity or production
approval. See `scripts/design-kit/browser-layout-audit.ts` and its schema for current constraints.

Each check names a valid authored data case and an emitted phase. Use exact layer names from the
editable master. The data-case label identifies the scenario, not the active payload at every frame:
IN may show initial data, updated HOLD shows the updated payload, and OUT follows the stop schedule.

```json
{
  "id": "name-score-gap",
  "dataCase": "Maximum operator strings",
  "phase": "updated-HOLD-settled",
  "side": "imported",
  "from": { "layer": "home-name", "box": "textRange", "edge": "right" },
  "to": { "layer": "home-score", "box": "textRange", "edge": "left" },
  "minimumGapPx": 0,
  "tolerancePx": 0.001
}
```

Place checks in the design package's `browserLayoutChecks` array. Start from
`templates/browser-layout-checks.template.json`. Typical phases are IN-start, IN-preHOLD,
update-start-at-HOLD, update-midpoint, updated-HOLD-settled, OUT-start, OUT-midpoint and OUT-end.
A missing phase is NOT_MEASURABLE, not PASS. The runner records a default-scenario alias when
needed; it must not invent measurements for absent samples.

Text Range measures the full descendant text extent. Ellipsis or overflow clipping can hide part
of that extent without changing the DOM string. A host-gap PASS or exact source/imported pixels
cannot establish that all text is visible. Preserve full-copy clearance checks when required;
do not switch to host bounds merely to hide a failing result.

Retain failure reports. Correct geometry or author an explicit clipping decision, then replay
against the reviewed source and exact package. Numeric layout, decoded raster comparison,
font/resource identity, runtime behavior and human visual review remain separate gates.
