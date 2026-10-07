# Chart plugin layers

Choose the chart entry in the **Plugins** toolbar above the canvas, then choose a type in the visual gallery: bar,
horizontal bar, stacked bar, line, area, pie, doughnut, radar, or polar area. Properties has the
same gallery for later type changes, plus direct editors for series, rows, values, colors, label
size, legend, and grid. Advanced JSON is for bulk data edits.

Installed, enabled, trusted chart providers appear dynamically in this toolbar. One button
represents each plugin ID; select a version in its gallery before adding the chart. This choice
pins that exact provider and is independent of the new-chart global default. Read
[renderer-plugins.md](./renderer-plugins.md) for trust and version boundaries.

For MCP, read `elementSchemas.chart` from `ograf_get_capabilities sections:["elements","editor"]`.
Create a chart with `add_layer.kind:"chart"` and an explicit `element.provider` reference
`{id,version,sha256}` already pinned in the composition's renderer catalog. There is no integrated
engine or implicit provider. A missing catalog requires the human installation/creation workflow,
not an invented module. Its `element.data` is JSON-safe:

```json
{
  "labels": ["North", "South"],
  "datasets": [
    {
      "label": "Viewers",
      "data": [5.2, 4.7],
      "backgroundColor": ["#38bdf8", "#818cf8"],
      "borderColor": "#38bdf8"
    }
  ]
}
```

Each dataset needs one finite number per label. Colors use `#RRGGBB`; a single background color
or one color per label is accepted. A chart layer's default size is 640 × 360. `fontSize` controls
axis/legend text in authored composition pixels (8–96), so use larger sizes on a full-HD canvas.
`showLegend`, `showGrid`, and `textColor` are ordinary static properties.

Bind target property `data` to a `textarea` GDD field containing the JSON object as text when
playout should replace labels/values. Validate and capture changed data with `dataOverrides`.
Set `element.animation` to configure chart motion:

```json
{
  "type": "grow",
  "durationFrames": 25,
  "delayFrames": 0,
  "staggerFrames": 2,
  "easing": "cubic-out",
  "replayOnUpdate": true
}
```

Presets are `none`, `grow`, `reveal`, and `fade`; new charts default to Grow. Duration is 1–1500
frames, delay is 0–1500 frames, and Grow's stagger is 0–100 frames between consecutive items. Animation
starts at the lifecycle Start frame and can replay after changed chart-bound data reaches
`updateAction`. Native OGraf keyframes can additionally move or fade the whole layer. Capture an
early, middle, and settled frame to verify animation; compare `goToTime` captures with playback.

Chart drawing and animation use the OGraf clock and are deterministic under `goToTime`. Canvas
rendering requires an HTML Canvas-capable renderer. Tooltip interaction is disabled. The
approximate SVG diagnostic does not show chart pixels. Use browser capture and certify both
real-time and non-real-time profiles before saving/exporting.
