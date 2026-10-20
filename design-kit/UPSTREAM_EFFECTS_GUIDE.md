# Glass panels and shader overlays

This file tells you how to add glass panels and shader overlays to an OGraf composition.

**Done when:** The composition holds the glass panel and shader overlay on separate layers, and every acceptance check passes.

## Choose the correct surface

Use this table to pick one effect for each intent.

| Intent                                  | Native choice                                               | Pixel authority                                                                      |
| --------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Glass over earlier scene artwork        | `backdrop-blur` on a rectangle or ellipse                   | Earlier layers in the same composition, clipped to the shape                         |
| Transparent light over existing artwork | Generative `shader` effect, Normal blending                 | Shader output overlays the incoming artwork when the source does not reference input |
| Distort or cut the incoming artwork     | `shader` effect reading `iChannel0` or `iChannelResolution` | The shader owns its complete RGBA result                                             |
| Replace an object's paint               | Shader fill or text outline                                 | The output multiplies by object coverage and reaches no lower layer                  |

- Backdrop excludes external broadcast video and the editor checkerboard.
- A glass panel cannot blur those surfaces.
- An independent shader fill texture does not provide composition refraction.
- Generative-overlay classification ignores comments.
- Actual input references select post-processing.
- The new effect compositing rule does not change shader fill and outline behavior.

## Steps

- [ ] 1. Read the authoritative references first: `../skills/ograf-authoring/references/effects-stack.md` and `../skills/ograf-authoring/references/shaders-and-patterns.md`. - Note: Native schemas, the effect catalog and the runtime remain authoritative. - Note: This file covers the shader and effect changes from Savas's development branch at `4efb0e98fe8b9fa366aac8bf5e1bc04f45ced034`.
- [ ] 2. Read the element IDs and the revision. - If it fails: Never copy a generated ID from another session.
- [ ] 3. Create the background artwork before the glass shape in scene order. - Expect: The background artwork precedes the glass shape.
- [ ] 4. Use a rectangle or an ellipse for the glass shape.
- [ ] 5. Set `fill:"transparent"` for untinted glass.
- [ ] 6. Author a complete gradient with stop `opacity` in 0..1 for tint. - Note: Inspector percentages are not native fractions.
- [ ] 7. Add `backdrop-blur` with `blendMode:"normal"` and `params:{radius:12}`. - Note: New effects otherwise start bypassed. - Note: The radius is 0..128 composition pixels. - Note: `blendOpacity` multiplies that radius.
- [ ] 8. Read the returned effect ID and `properties.radius`. - Note: Use that exact path for a track, Brand Kit token or data binding. - If it fails: Never copy a generated ID from another session.
- [ ] 9. Keep active backdrop and shader effects on separate layers. - Note: Do not use an active backdrop layer as an alpha-mask source. - Note: Path masks remain geometric and supported.
- [ ] 10. Use native dry-run and validation before you commit a change to masks, effect order or enablement.
- [ ] 11. Check the generated `field-contracts.json`. - Note: It now includes the source-derived `effectCatalog` and `effectStackLimit`. - Note: It preserves the fork's `box-shadow` alongside upstream `backdrop-blur`. - Note: Generic `params` records do not waive type-specific bounds or cross-field constraints.
- [ ] 12. Read saved resources with `ograf_get_project include:["shaders"]`. - Note: MCP applies a complete paint. - Note: Resources → Shaders unifies saved library resources with applied Fill, Outline and Effect usages. - Note: That unification includes bypassed effects and component definitions. - Note: Applied copies are independent of library entries. - Note: Editing or removing one usage does not authorize a change to another usage. - Note: Library create, rename and remove, GLSL Load and Save, and source-editor controls remain editor UI actions.
- [ ] 13. Put the effect source, speed, render scale and static pragma values in `shader.parameters`. - Note: For an effect, `patch.shader` owns source, speed, render scale and static pragma values. - Note: The sibling `params` record is for catalog parameters.
- [ ] 14. Remove a library paint's independent `inputImage` before reuse. - Note: Effects own `iChannel0`. - Note: Preserve unchanged values when you replace a complete paint.
- [ ] 15. Use shader Fill or Outline for exposed control animation. - Note: Shader-effect pragma controls are not yet effect-track or data-binding targets.
- [ ] 16. Copy the source example into a new folder under the bound projects root. - Note: The adapter confines design files to that root. - Expect: The example becomes `design-workspaces/upstream-effects-smoke/graphic.design.json`. - If it fails: Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- [ ] 17. Use `examples/upstream-effects.design.json` as the source example. - Note: It creates editable glass, a transparent generative overlay and an input-reading alpha cut on separate layers. - Note: Its `stripeColor` operator field changes one background stripe. - Note: Dual-mode replay then exercises a distinct valid update. - Note: It has no external assets. - Note: Its source target follows the reviewed generator, not historical project targets.
- [ ] 18. Record that upstream gives these Windows commands for the project root:
      `powershell
New-Item -ItemType Directory design-workspaces/upstream-effects-smoke
Copy-Item ../ograf-studio/design-kit/examples/upstream-effects.design.json design-workspaces/upstream-effects-smoke/graphic.design.json
node tools/ograf.mjs validate design-workspaces/upstream-effects-smoke/graphic.design.json
node tools/ograf.mjs probe --design design-workspaces/upstream-effects-smoke/graphic.design.json --certify
` - Install source dependencies with `npm ci` in the bound Studio checkout before running source helpers. Use the projects-root adapter for project files. - Note: Validation proves declared geometry, data and model behavior only. - Note: The probe retains its independent visual, runtime, artifact and certification gates. - Note: Do not infer pixel fidelity from a numeric PASS.
- [ ] 19. Inspect a real Studio composition viewport and the exported runtime. - Note: Pure SVG previews omit backdrop blur. - Note: Serialized SVG or foreignObject PNG captures have not established backdrop parity.
- [ ] 20. Compare the glass against high-frequency earlier artwork with blur bypassed and enabled. - Note: Verify shape clipping, stacking, tint, blur radius and unaffected later foreground objects.
- [ ] 21. For a generative shader at Normal/100%, check that zero-alpha pixels preserve underlying artwork. - Note: For an input-reading shader, check intentional transparent cuts instead.
- [ ] 22. Sample returned radius tracks at lifecycle frames. - Note: Test forward, repeated and backward seeks. - Note: Exercise declared realtime data updates separately from non-realtime seeking.
- [ ] 23. Compare exact native save and package identities, exported effects and re-imported editable intent. - Note: Browser certification checks artifact validity. - Note: Human visual and motion approval remains separate.
- [ ] 24. Claim no new visual or production acceptance from this guide or its source tests.

## Absent paths

These paths do not resolve in this workspace. Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.

- `../ograf-studio/design-kit/examples/upstream-effects.design.json`
- `tools/ograf.mjs` (the file `ograf.mjs` exists only at `design-kit/templates/project-workspace/tools/ograf.mjs`)
- `design-workspaces/upstream-effects-smoke`
- `design-workspaces/upstream-effects-smoke/graphic.design.json`
