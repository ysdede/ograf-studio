# Glass panels and shader overlays

This guide covers the shader/effect changes integrated from Savas's development branch
at `4efb0e98fe8b9fa366aac8bf5e1bc04f45ced034`. Native schemas, effect catalog and runtime
remain authoritative. Read the canonical [effects stack](../skills/ograf-authoring/references/effects-stack.md)
and [shader workflows](../skills/ograf-authoring/references/shaders-and-patterns.md) first.

## Choose the correct surface

| Intent                                  | Native choice                                               | Pixel authority                                                                  |
| --------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Glass over earlier scene artwork        | `backdrop-blur` on a rectangle or ellipse                   | Earlier layers in the same composition, clipped to the shape                     |
| Transparent light over existing artwork | Generative `shader` effect, Normal blending                 | Shader output overlays the incoming artwork when source does not reference input |
| Distort or cut the incoming artwork     | `shader` effect reading `iChannel0` or `iChannelResolution` | Shader owns its complete RGBA result                                             |
| Replace an object's paint               | Shader fill or text outline                                 | Output multiplied by object coverage; no access to lower layers                  |

Backdrop excludes external broadcast video and the editor checkerboard. A glass panel cannot
blur those surfaces. An independent shader fill texture does not provide composition refraction.
Generative-overlay classification ignores comments; actual input references select post-processing.
Shader fill/outline behavior is unchanged by the new effect compositing rule.

## Author glass deliberately

1. Read IDs and revision. Create the background artwork before the glass shape in scene order.
2. Use a rectangle or ellipse. Set `fill:"transparent"` for untinted glass, or author a complete
   gradient with stop `opacity` in 0..1 for tint. Inspector percentages are not native fractions.
3. Add `backdrop-blur` with `blendMode:"normal"` and `params:{radius:12}`. New effects otherwise
   start bypassed. Radius is 0..128 composition pixels; `blendOpacity` multiplies that radius.
4. Read the returned effect ID and `properties.radius`. Use that exact path for a track,
   Brand Kit token or data binding. Never copy a generated ID from another session.
5. Keep active backdrop and shader effects on separate layers. Do not use an active backdrop
   layer as an alpha-mask source. Path masks remain geometric and supported.
6. Use native dry-run/validation before committing changes to masks, effect order or enablement.

The generated `field-contracts.json` now includes the source-derived `effectCatalog` and
`effectStackLimit`. It preserves the fork's `box-shadow` alongside upstream `backdrop-blur`.
Generic `params` records do not waive type-specific bounds or cross-field constraints.

## Preserve shader resources and editable intent

Resources → Shaders now unifies saved library resources with applied Fill, Outline and Effect
usages, including bypassed effects and component definitions. Applied copies are independent
of library entries. Editing/removing one usage does not authorize changes to other usages.
Library create/rename/remove, GLSL Load/Save and source-editor controls remain editor UI actions.
Read saved resources with `ograf_get_project include:["shaders"]`; MCP applies a complete paint.

For an effect, `patch.shader` owns source, speed, render scale and static pragma values.
Put those values in `shader.parameters`; the sibling `params` record is for catalog parameters.
Effects own `iChannel0`, so remove a library paint's independent `inputImage` before reuse.
Preserve unchanged values when replacing a complete paint. Shader-effect pragma controls are
not yet effect-track/data-binding targets; use shader Fill/Outline for exposed control animation.

## Execute the bounded example

`examples/upstream-effects.design.json` creates editable glass, a transparent generative overlay
and an input-reading alpha cut on separate layers. Its `stripeColor` operator field changes one
background stripe so dual-mode replay exercises a distinct valid update. It has no external assets.
Its source target follows the reviewed generator, not historical project targets.

Copy the source example into a new folder under the bound projects root. The adapter confines
design files to that root. On Windows, from projects (choose a different folder if it exists):

```powershell
New-Item -ItemType Directory design-workspaces/upstream-effects-smoke
Copy-Item ../ograf-studio/design-kit/examples/upstream-effects.design.json design-workspaces/upstream-effects-smoke/graphic.design.json
node tools/ograf.mjs validate design-workspaces/upstream-effects-smoke/graphic.design.json
node tools/ograf.mjs probe --design design-workspaces/upstream-effects-smoke/graphic.design.json --certify
```

Validation proves declared geometry/data/model behavior only. The probe retains its independent
visual, runtime, artifact and certification gates. Do not infer pixel fidelity from numeric PASS.

## Acceptance checks

- Inspect a real Studio composition viewport and exported runtime. Pure SVG previews omit
  backdrop blur; serialized SVG/foreignObject PNG captures have not established backdrop parity.
- Compare glass against high-frequency earlier artwork, with blur bypassed and enabled. Verify
  shape clipping, stacking, tint, blur radius and unaffected later foreground objects.
- For a generative shader at Normal/100%, check that zero-alpha pixels preserve underlying
  artwork. For an input-reading shader, check intentional transparent cuts instead.
- Sample returned radius tracks at lifecycle frames; test forward, repeated and backward seeks.
  Exercise declared realtime data updates separately from non-realtime seeking.
- Compare exact native save/package identities, exported effects and re-imported editable intent.
  Browser certification checks artifact validity; human visual/motion approval remains separate.

No new visual or production acceptance is granted by this guide or its source tests.
