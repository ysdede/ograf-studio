# Source-derived OGraf authoring protocol

Target: the exact Studio version/content digest in `generated/source-lock.json`.
Create a local design-workspaces/<name> with cli.ts init-workspace <name>. Its AGENTS.md routes
the agent to the repository authoring skill, MCP workflow and CREATIVE_AGENT_PROMPT.md. Fill the
local graphic.design.json and BRIEF.md; resources/evidence stay beside that design.
This protocol coordinates creative intent, native operations and evidence. The generated native
schemas remain the authority for property names, operation arguments and supported values.

## 1. Establish the implementation and reference

1. Read source lock, capabilities, feature index, MCP schemas and relevant source types.
2. Confirm the intended workspace/server when using live MCP. Read the target session and revision.
3. Identify reference images, motion references, written design artifacts and their authority.
   Resolve geometry from exact design specifications/native values when available. Record any
   deliberate interpretation when only an image exists. Visual inspection still decides likeness.
   When the reference is a user-approved fframes prototype, apply the verified recipes in
   [FFRAMES_PORTING_GUIDE.md](FFRAMES_PORTING_GUIDE.md) before authoring native operations.
5. Define output profile and renderer. Media Cues currently require the real-time profile.
6. Record missing assets, unsupported behavior and evidence still needed before building.

## 2. Complete design decisions

Versions 2 and 3 require all twelve domain decisions in graphic.design.json: **used** with plan and
acceptance requirements, **not-needed** with reason, or **blocked** with the exact gap. Missing
rows and detected native-usage contradictions fail schema validation. This is a minimum machine
gate; all detailed checklist decisions still need review. Starter/example declarations and
blocked requirements remain separate from production acceptance. A generic nonempty plan does not
prove all subfeatures have been addressed. See generated/FIELD_GUIDE.md for canonical input fields.

| Decision                                   | Where the executable truth belongs                                   | Required review                                                       |
| ------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Canvas, FPS, transparency, update duration | `canvas` and native composition                                      | Renderer/profile, safe-area exceptions                                |
| Brand palette, typography, spacing         | Native design tokens and property/default links                      | Authored variants versus explicit live bindings/rules                 |
| Layer structure and geometry               | Native layer operations, transforms, paint order, groups/parents     | Exact padding, anchors, masks, clipping, paint extents                |
| Typography                                 | Native text, runs, fitting, font assets                              | Real glyphs/weights, Turkish text, longest values, fallback policy    |
| Operator data                              | Native fields, recursive constraints/defaults and bindings           | Type/key/label/unit, null/missing/zero/false, update locality         |
| Arrays and collections                     | Object-array fields and native runtime collections                   | Capacity, stable keys, sort, page, source index versus display slot   |
| Lifecycle and motion                       | `lifecycle`, property tracks, presets, loops, path/layout operations | IN/HOLD/UPDATE/OUT, easing, phase clocks, retiming/replacement        |
| Rules and actions                          | Native visual rules and custom action IDs                            | State versus event lifetime, targets, priority, recursion, scheduling |
| Media and shaders                          | Native cue/paint/effect objects and real resources                   | Licensing, inputs, trigger/failure/retrigger, decode/audio, WebGL2    |
| Acceptance                                 | `checks`, `dataCases`, brief visual review and evidence records      | Each claim has a matching measured or human-reviewed gate             |

## 3. Prepare assets

For every external resource provide real bytes, relative path, checksum, source/provenance,
license and intended use. Fonts also need exact family/weight/style; media needs duration,
trim/speed and trigger/fallback intent; images need crop/aspect/alpha intent.
The package `assets[]` entries are imported by the canonical helper before it applies `batches`.
Supply the package asset fields from the generated schema (`key`, `path`, `sha256`, and applicable
font/license/intent metadata); do not add `mimeType` to a package entry. The helper verifies the
resource and resolves `$asset:<key>` from the returned native reference. `ograf_import_asset` is
a standalone MCP tool, not an operation to place in `batches`. For direct MCP authoring, import
first and use its returned reference. See ASSETS_AND_MEDIA_GUIDE.md for the separate inline
`add_asset` route. Do not substitute placeholder filenames or flatten a native design into a
screenshot to obtain a nominally successful import.

Image-generation output is artwork input, not native geometry, data bindings or motion design.
Maintain editable native text and geometry whenever the design requires operator control.

## 4. Author through the real contracts

- Prefer `layerName`/`fieldKey`; resolve symbols only across completed batches.
- Supported symbols: `$asset`, `$layer`, `$field`, `$step`, `$transition`, `$group`, `$timeline`,
  `$pattern`, `$component`, `$collection`, `$token`, `$cue` (see README for syntax).
- Custom actions use the explicit public `actionId` supplied by the designer. Cue sources use
  explicit source IDs within their cue. They do not need invented `$action` or `$source` references.
- Use returned native IDs and revision-checked batches. Re-read and consciously rebase conflicts.
- A failed later batch may leave earlier batches in a newly created session. Do not label partial
  authoring as complete. The offline validator creates isolated sessions; `apply` never uses `editor`.
- Preserve the supplied template and unrelated user layers. Recipe insertion is additive.
- Use ordinary keys for numeric animation. `set_layer_motion` replaces the selected IN/OUT side;
  `retime_animation_phase` must agree with the declared lifecycle and intended timing.

## 5. Numeric and static-data acceptance

Run the matching CLI validator. Check final declarations, native semantic validation, compiled
defaults/payloads and deliberate numeric expectations. A rejected payload case must actually fail.

Measure native positions, dimensions, endpoints, anchors, gaps, safe margins, opacity and frame
values. `motionPathProgress` measures progress; it is not automatically a visible-path pixel check.
Rotated geometry AABBs exclude glyph/effect/mask paint extents. Fitted font sizes are browser facts.

`dataCases.bindings` can assert element values or `domain: "effects"` values such as
`dropShadowColor`. The validator uses native collection selection and composition-wide static
data-state rules, including cross-layer targets. Collection `itemIndex` means the displayed slot
after sorting/paging. These checks do not replay events, updates, clicks, custom actions or media.

Recommended payload matrix:

- representative real text, Turkish characters, longest allowed and one over-limit string;
- zero, negative where permitted, min/max, wrong types and missing required keys;
- empty/full/over-capacity arrays, reorder/sort/page boundaries and stable keys;
- complete nested updates, empty objects, image failure and fallback intent;
- conflicting rule conditions, false/true state reversion and repeated event plans.

After offline validation, follow the [owned design probe command](README.md#run-your-filled-design-in-an-owned-editorbrowser) and [browser-probe guide](BROWSER_PROBE.md). The launcher supplies a temporary checkout-scoped editor/MCP/browser; `validate` and live `apply` are separate routes. Preserve cleanup failures and resolve owned processes before another launch.

## 6. Browser, runtime and visual acceptance

Declare root-update sequences, affected-layer locality and settled text/paint/host visibility in [runtimeCases](RUNTIME_CASES.md). Static data cases are separate. Matrix version 1 supports realtime ordinary-layer updates at HOLD; actions/media/collections and visual/frame-accurate approval need their own evidence.

Keep six independent evidence gates: **numeric**, **data**, **browser**, **runtime**, **visual**,
**certification**. The offline report marks the last four pending. Attach evidence rather than
turning a source-read conclusion into a playback claim.

1. Measure actual font loading/fit, overflow and crop at representative frames and payloads.
2. Play IN/HOLD/UPDATE/OUT; test rapid/repeated updates, skipAnimation and action interruption.
3. For supported profiles, seek forwards/backwards and repeat a schedule deterministically.
4. Test event rules, media/audio, live source loss, shader pixels and resource readiness in the
   actual renderer. A headless worker is useful, but must load the same source/resources/profile.
5. Compare against the approved references at Start, mid-IN, HOLD, UPDATE, mid-OUT and End.
   Review hierarchy, readability, image choice/crop, negative space, reveal order and motion rhythm.
6. Check alpha on checker/black/white and representative moving video backgrounds.

## 7. Certified delivery and round trip

Use Studio's certification/save/export tools for `.ogs` and `.ograf.zip`. Keep the native `.ogs`
as the editable master. Record exact artifact hashes, source digest, renderer/profile and test data.
Round-trip comparisons must identify which files, frames, fonts, data and renderer were compared.
Report editability losses separately from image similarity. A zero pixel diff between two renders
does not prove either render matches the approved design reference.

## Local workspace deliverables per graphic

- Filled `.design.json` package and native resource files/licenses/checksums.
- Domain decisions, data/update/action test matrix and explicit unsupported requirements.
- Numeric/static-data report plus browser/runtime/visual review evidence with pending gates visible.
- Certified `.ogs` and `.ograf.zip` only after those native operations succeed.
- Concise findings/improvements for Studio/MCP, with reproduction and scope of each fix.

Examples in this kit are runnable contract demonstrations, not certified broadcast artwork.

## Current versioned evidence envelope

New workspaces use v3. The native batches remain the sole scene specification. The linked ledger described in [ACCEPTANCE_LEDGER.md](ACCEPTANCE_LEDGER.md) records reference authority, evidence hashes, profiles and six independent gates. Legacy v2 examples remain executable; deliberate migrate-v2 creates an unapproved v3 draft without inheriting acceptance. Public check-evidence allows pending authoring records; check-acceptance requires all six passing declarations plus exact master/export identities and reviewed source compatibility.
