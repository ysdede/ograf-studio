# Reference authority and conflict review

Use written designs for exact values and rendered references for visual judgment. Resolve their
contradictions per feature before declaring visual acceptance. A package-wide priority list cannot
justify silently discarding a required visual element or using an unrelated theme font role.

## Required reference decisions

For each disputed feature record: feature/layer/field, all source paths and versions, the conflicting
values or appearances, selected implementation authority, exact native values, rationale, unresolved
gap and the frame/payload/visual check that will prove acceptance. Keep original sources intact.

Place the decision record in the local brief/evidence and link it from `brief.references` and
`brief.visualReview`. These are review requirements; the current schema cannot automatically detect
visual disagreements between a PNG and prose. A valid design JSON does not approve them.

| Aspect                       | Measurement/evidence authority                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exposed operator data        | Actual supplied schema plus current compiled native schema; identify incompatible color formats/defaults.                                                                   |
| Geometry                     | Explicit component/build-sheet coordinates, then actual native model samples. Use CSS numeric definitions for features missing from a sheet, documenting the extension.     |
| Typeface by role             | Explicit component-specific typography overrides the generic theme display role. Register the selected real face and measure it in the actual browser.                      |
| Required visual treatment    | Approved sample image and component reference implementation. Record differences from written sheets and test the reconstructed output visually.                            |
| Motion                       | Supplied frame/easing specification mapped to actual lifecycle/property tracks. A CSS transition reference and frame preset may differ; choose and record before authoring. |
| Resource and runtime support | Current source/MCP/renderer contracts, actual bytes and browser/runtime tests. A reference can request an unsupported feature; it cannot establish native support.          |

Never derive a known x/y/font/timing value from screenshot pixels. Never report visual fidelity
merely because a contradictory numeric specification passes. Intentional departures need an
explicit brief decision and separate visual acceptance.

## Editorial Paper lower-third conflict: inspected evidence

Source directory: `mydesigns/ograf-2027-onair-production-kit/`.

| Feature      | Written/component evidence                                                                             | Reference-code evidence                                                                    | Current implication                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Container    | `components.json` and build sheet: x96/y820/w1050/h156; 10px edge.                                     | `shared/styles.mjs` `.lt`: left96/bottom104/w1050/h156 at1080; same y820.                  | Keep these native metrics.                                                                                                                      |
| Name face    | Theme's display role is Source Serif 4, sans role Archivo; component layer row does not select a face. | `.lt .name`: 700 52px/1 `var(--font-sans)`; Editorial Paper `--font-sans` is Archivo.      | Generic display-font selection in the draft does not match this component rule. Select actual Archivo face and review against the board.        |
| LIVE         | Six-row component sheet has one status text row, signal-colored; no status background row.             | `.lt .state`: dynamic accent background, white text, padding9/14, 750 18px condensed face. | Sheet lacks the colored status plate seen in the reference. Author an ordinary rectangle and text, including optional visibility/data behavior. |
| Location     | `location.label` is an exposed field with sample Washington, D.C., but absent from six layer rows.     | `shared/templates.mjs` emits `.loc`; CSS right28/bottom26, 500 18px sans.                  | Add a native editable location layer. Derive right/bottom anchoring from these numeric constraints; measure its actual text box.                |
| Empty status | Field/schema allow optional label.                                                                     | Template omits `.state` when label is false/empty.                                         | Define and test native rule/visibility semantics for an empty label instead of leaving a blank plate.                                           |
| Artwork      | Concept board depicts sans name, white LIVE on red plate and a location label.                         | Component code corroborates the plate and location structure.                              | A new capture must still be compared with the approved image; neither source alone establishes final approval.                                  |

The existing independent draft keeps its historical source pin and failed browser/not-approved
visual gates. Do not edit its evidence into a PASS. Rebuild or deliberately migrate a new reviewed
draft with a new source/design identity and retain both histories. The six-row sheet is an incomplete
implementation list, not proof that a correctly reconstructed design must have exactly six visible
layers. Helper clipping parents and actual status/location layers must be named and explained.

The overflow policy is a separate decision: the required Turkish name and still-valid 44-W case
must remain in testing, with the declared readable floor. A new font may improve fit, but no fit
claim exists until native browser measurements settle on its actual loaded face. Any approved
abbreviation/ellipsis or alternate-layout policy must specify what happens to full operator data.

## Acceptance record

Record selected source values, modified native layers/fields, exact sample frames/data, resource
identity and unresolved discrepancies. Compare IN, HOLD, UPDATE, OUT and alpha over representative
video. Keep numerical/model acceptance separate from reference-based visual approval and exact
artifact certification. See [TYPOGRAPHY_GUIDE.md](TYPOGRAPHY_GUIDE.md) and
[DESIGN_REVIEW_CHECKLIST.md](DESIGN_REVIEW_CHECKLIST.md).

## Fillable review and current pilot findings

## Native Breaking News diagonal candidate
