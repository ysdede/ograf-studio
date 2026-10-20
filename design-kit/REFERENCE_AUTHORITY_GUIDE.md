# Reference authority and conflict review

This file gives the authority order for reference conflicts in one design package.

**Done when:** every disputed feature has one recorded decision, one named authority and one acceptance proof.

## Required reference decisions

The authority precedence order gives one authority for each aspect. Written designs give exact values. Rendered references give visual judgment. Resolve each feature contradiction before you declare visual acceptance.

Do not use a package-wide priority list to silently discard a required visual element. Do not use it to select an unrelated theme font role.

For each disputed feature, record these 8 items:

1. The feature/layer/field.
2. All source paths and versions.
3. The conflicting values or appearances.
4. The selected implementation authority.
5. The exact native values.
6. The rationale.
7. The unresolved gap.
8. The frame/payload/visual check that proves acceptance.

Keep the original sources intact.

Place the decision record in the local brief/evidence. Link it from `brief.references` and `brief.visualReview`. These are review requirements. The current schema cannot automatically detect visual disagreements between a PNG and prose. A valid design JSON does not approve them.

The aspects below take authority in this order.

| #   | Aspect                       | Measurement/evidence authority                                                                                                                                                              |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Exposed operator data        | Use the actual supplied schema and the current compiled native schema. Identify incompatible color formats and defaults.                                                                    |
| 2   | Geometry                     | Use explicit component and build-sheet coordinates first. Then use actual native model samples. Use CSS numeric definitions for features missing from a sheet. Document the extension.      |
| 3   | Typeface by role             | Use the explicit component-specific typography. It overrides the generic theme display role. Register the selected real face and measure it in the actual browser.                          |
| 4   | Required visual treatment    | Use the approved sample image and the component reference implementation. Record differences from written sheets. Test the reconstructed output visually.                                   |
| 5   | Motion                       | Map the supplied frame/easing specification to the actual lifecycle and property tracks. A CSS transition reference and a frame preset can differ. Choose and record one before you author. |
| 6   | Resource and runtime support | Use the current source, MCP and renderer contracts, the actual bytes and the browser/runtime tests. A reference can request an unsupported feature. It cannot establish native support.     |

Never derive a known x/y/font/timing value from screenshot pixels. Never report visual fidelity because a contradictory numeric specification passes. An intentional departure needs an explicit brief decision and a separate visual acceptance.

## Editorial Paper lower-third conflict: inspected evidence

Source directory: `mydesigns/ograf-2027-onair-production-kit/`. Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.

| Feature      | Written/component evidence                                                                                             | Reference-code evidence                                                                               | Current implication                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Container    | `components.json` and the build sheet set x96/y820/w1050/h156 and a 10px edge.                                         | `shared/styles.mjs` `.lt` sets left96/bottom104/w1050/h156 at1080 and the same y820.                  | Keep these native metrics.                                                                                                                          |
| Name face    | The theme display role is Source Serif 4 and the sans role is Archivo. The component layer row does not select a face. | `.lt .name` sets 700 52px/1 `var(--font-sans)`. Editorial Paper `--font-sans` is Archivo.             | The generic display-font selection in the draft does not match this component rule. Select the actual Archivo face and review it against the board. |
| LIVE         | The six-row component sheet has one status text row, signal-colored. It has no status background row.                  | `.lt .state` sets a dynamic accent background, white text, padding9/14 and a 750 18px condensed face. | The sheet lacks the colored status plate in the reference. Author an ordinary rectangle and text, with optional visibility and data behavior.       |
| Location     | `location.label` is an exposed field with the sample Washington, D.C. It is absent from the six layer rows.            | `shared/templates.mjs` emits `.loc`. CSS sets right28/bottom26 and 500 18px sans.                     | Add a native editable location layer. Derive the right/bottom anchoring from these numeric constraints and measure its actual text box.             |
| Empty status | The field and schema allow an optional label.                                                                          | The template omits `.state` when the label is false or empty.                                         | Define and test the native rule and visibility semantics for an empty label, instead of a blank plate.                                              |
| Artwork      | The concept board depicts a sans name, white LIVE on a red plate and a location label.                                 | The component code corroborates the plate and the location structure.                                 | A new capture must still be compared with the approved image. Neither source alone establishes final approval.                                      |

These paths are absent in this workspace:

- `components.json`: Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- `shared/styles.mjs`: Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- `shared/templates.mjs`: Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.

- The existing independent draft keeps its historical source pin.
- It keeps its failed browser and not-approved visual gates.
- Do not edit its evidence into a PASS.
- Rebuild a new reviewed draft with a new source/design identity, or deliberately migrate one.
- Retain both histories.
- The six-row sheet is an incomplete implementation list.
- It is not proof that a correct reconstruction needs exactly six visible layers.
- Name and explain the helper clipping parents and the actual status/location layers.

The overflow policy is a separate decision.

- The required Turkish name and the still-valid 44-W case must remain in testing.
- They keep the declared readable floor.
- A new font can improve fit.
- No fit claim exists until native browser measurements settle on the actual loaded face.
- Any approved abbreviation/ellipsis or alternate-layout policy must state what happens to full operator data.

## Acceptance record

Record these items:

1. The selected source values.
2. The modified native layers/fields.
3. The exact sample frames/data.
4. The resource identity.
5. The unresolved discrepancies.

Compare IN, HOLD, UPDATE, OUT and alpha over representative video. Keep numerical/model acceptance separate from reference-based visual approval. Keep it separate from exact artifact certification. See [TYPOGRAPHY_GUIDE.md](TYPOGRAPHY_GUIDE.md) and [DESIGN_REVIEW_CHECKLIST.md](DESIGN_REVIEW_CHECKLIST.md).

## Fillable review and current pilot findings

## Native Breaking News diagonal candidate
