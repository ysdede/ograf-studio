# Animate In / Out

Use `set_layer_motion` for Studio's entrance/exit presets: Fade, Slide, Fly, Focus, Wipe, Scale,
Pop, Grow, Spin, and Drop. The operation bakes ordinary keys; the exported OGraf graphic needs no
preset runtime. Besides x/y/opacity/blur, styles write `scale` (Scale, Pop), the `clipLeft`,
`clipRight`, `clipTop` and `clipBottom` wipe insets (0–1, Wipe), width/height (Grow), or rotation
(Spin). Scale and the insets are track-only properties that exist once a layer has keys for them. At least
one Step is required. `side: "in"` writes between Start and the first Step; `side: "out"` writes
between the last Step and End. `durationFrames` must fit that window. The first/last Step's on-air
pose is retained. Reapplying replaces the selected side's keys; inspect for hand-authored motion
before doing so. `spec: null` clears that side to a cut/hold.

```json
{
  "type": "set_layer_motion",
  "layerName": "Headline",
  "side": "in",
  "spec": {
    "style": "slide",
    "direction": "left",
    "distance": 80,
    "durationFrames": 12,
    "easing": "cubic-out"
  }
}
```

`direction` is left/right/up/down for Slide and Fly, plus `center` for Wipe and Grow; Spin turns
`right` (clockwise, the default) or `left`. Fade, Focus, Scale, Pop and Drop take no direction.
`distance` is pixels for Slide. Focus needs the layer's built-in blur effect; Grow is not for text
because it would reflow. Incoming easing applies to the end key for In; outgoing easing applies to
the End key for Out. Defaults are cubic, except Pop (back-out/back-in) and Drop in (bounce-out).
The editor's feels are Smooth, Gentle, Snappy, Overshoot, Bounce, Elastic, and Linear; MCP accepts
the corresponding easing preset directly.

To stagger a group, give each layer its own `offsetFrames`: the motion finishes that many frames
before the first Step (In) or before End (Out), and the layer holds its pose for the rest of the
span. `durationFrames + offsetFrames` must fit the window. For a left-to-right cascade of three
layers with a 3-frame stagger, use 6, 3 and 0 from left to right. Use
`ograf_get_capabilities sections:["easing"]` for the current catalog and
`ograf_get_timeline`/`ograf_render_strip` to review the baked keys and motion.
