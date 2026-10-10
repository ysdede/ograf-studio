# Source-derived OGraf authoring protocol

This protocol coordinates creative intent, native operations and evidence for one OGraf graphic.

**Done when:** The graphic has a filled design package, recorded acceptance evidence and certified `.ogs` and `.ograf.zip` artifacts.

## Steps

- [ ] 1. Target the exact Studio version and content digest.
      - Inputs: `generated/source-lock.json`.
      - Expect: the version and digest that the whole run must match.
      - If it fails: report the mismatch before authoring starts.
- [ ] 2. Create the local design workspace.
      - The command `cli.ts init-workspace <name>` creates `design-workspaces/<name>`.
      - The command lives in `scripts/design-kit/cli.ts`.
      - It needs `node_modules/tsx`; it cannot run in this workspace.
      - In this workspace, the Studio MCP tool `ograf_bootstrap_workspace` creates the design directory.
      - Its `AGENTS.md` routes the agent to the repository authoring skill, the MCP workflow and `CREATIVE_AGENT_PROMPT.md`.
      - Fill the local `graphic.design.json` and `BRIEF.md`.
      - Resources and evidence stay beside that design.
      - Expect: a local `design-workspaces/<name>` directory.
      - If it fails: correct the name or the route, then retry.
- [ ] 3. Read the implementation references.
      - Inputs: `generated/source-lock.json`, `generated/capabilities.json`, `generated/feature-index.json`, `generated/mcp-contracts.json`, `generated/source-types.json`.
      - The generated native schemas remain the authority for property names, operation arguments and supported values.
      - Expect: the target version, the capabilities, the feature index, the MCP schemas and the source types.
      - If it fails: report the missing reference; do not build from a stale copy.
- [ ] 4. Confirm the intended workspace and server when you use live MCP.
      - Read the target session and revision.
      - Expect: the session and revision identify the intended target.
      - If it fails: stop; a wrong target invalidates the authoring calls.
- [ ] 5. Identify the reference set and its authority.
      - The set includes reference images, motion references and written design artifacts.
      - Expect: each reference has a named authority.
      - If it fails: an unknown authority is a blocker; resolve it first.
- [ ] 6. Resolve the geometry from exact design specifications or native values.
      - Use the exact source when it is available.
      - When only an image exists, record the deliberate interpretation.
      - Visual inspection still decides likeness.
      - Expect: exact values where available, or a recorded interpretation.
      - If it fails: state the interpretation you chose.
- [ ] 7. Define the output profile and the renderer.
      - Media Cues currently require the real-time profile.
      - Expect: a declared profile and renderer before authoring.
      - If it fails: do not author before both are defined.
- [ ] 8. Record the missing assets, the unsupported behavior and the evidence still needed.
      - Do this before you build.
      - Expect: one record covers every gap.
      - If it fails: add the missed item to the record.
- [ ] 9. Complete all ten domain decisions in `graphic.design.json` (versions 2 and 3).
      - Mark each decision **used** with a plan and acceptance requirements.
      - Mark each decision **not-needed** with a reason.
      - Mark each decision **blocked** with the exact gap.
      - Missing rows and detected native-usage contradictions fail schema validation.
      - This is a minimum machine gate; all detailed checklist decisions still need review.
      - Keep starter/example declarations and blocked requirements separate from production acceptance.
      - A generic nonempty plan does not prove all subfeatures have been addressed.
      - `generated/FIELD_GUIDE.md` holds the canonical input fields.
      - Expect: schema validation passes with all ten decisions present.
      - If it fails: fix the reported row or contradiction; then validate again.
      | Decision | Where the executable truth belongs | Required review |
      | --- | --- | --- |
      | Canvas, FPS, transparency, update duration | `canvas` and native composition | Renderer/profile, safe-area exceptions |
      | Brand palette, typography, spacing | Native design tokens and property/default links | Authored variants versus explicit live bindings/rules |
      | Layer structure and geometry | Native layer operations, transforms, paint order, groups/parents | Exact padding, anchors, masks, clipping, paint extents |
      | Typography | Native text, runs, fitting, font assets | Real glyphs/weights, Turkish text, longest values, fallback policy |
      | Operator data | Native fields, recursive constraints/defaults and bindings | Type/key/label/unit, null/missing/zero/false, update locality |
      | Arrays and collections | Object-array fields and native runtime collections | Capacity, stable keys, sort, page, source index versus display slot |
      | Lifecycle and motion | `lifecycle`, property tracks, presets, loops, path/layout operations | IN/HOLD/UPDATE/OUT, easing, phase clocks, retiming/replacement |
      | Rules and actions | Native visual rules and custom action IDs | State versus event lifetime, targets, priority, recursion, scheduling |
      | Media and shaders | Native cue/paint/effect objects and real resources | Licensing, inputs, trigger/failure/retrigger, decode/audio, WebGL2 |
      | Acceptance | `checks`, `dataCases`, brief visual review and evidence records | Each claim has a matching measured or human-reviewed gate |
- [ ] 10. Provide the real data for every external resource.
      - Fields: the real bytes, the relative path, the checksum, the source/provenance, the license and the intended use.
      - Fonts also need the exact family/weight/style.
      - Media also needs the duration, trim/speed and trigger/fallback intent.
      - Images also need the crop/aspect/alpha intent.
      - Expect: one complete record per external resource.
      - If it fails: record the incomplete field; do not skip the resource.
- [ ] 11. Supply the package `assets[]` fields from the generated schema.
      - The canonical helper imports the `assets[]` entries before it applies `batches`.
      - Fields: `key`, `path`, `sha256` and applicable font, license or intent metadata.
      - Do not add `mimeType` to a package entry.
      - The helper verifies the resource and resolves `$asset:<key>` from the returned native reference.
      - Expect: verified resources that resolve through `$asset:<key>`.
      - If it fails: do not substitute a placeholder filename for a missing resource.
- [ ] 12. Import the assets through the correct route.
      - `ograf_import_asset` is a standalone MCP tool.
      - It is not an operation to place in `batches`.
      - For direct MCP authoring, import the resource first and use its returned reference.
      - `ASSETS_AND_MEDIA_GUIDE.md` covers the separate inline `add_asset` route.
      - Expect: a returned native reference for every asset.
      - If it fails: do not flatten a native design into a screenshot to obtain a nominally successful import.
- [ ] 13. Author with native, revision-checked operations.
      - Prefer `layerName` and `fieldKey` selectors.
      - Use the returned native IDs and revision-checked batches.
      - Re-read and consciously rebase conflicts.
      - A failed later batch may leave earlier batches in a newly created session.
      - Do not label partial authoring as complete.
      - The offline validator creates isolated sessions; `apply` never uses `editor`.
      - Expect: applied batches return native IDs and no unresolved conflicts.
      - If it fails: re-read the scene and rebase before you continue.
- [ ] 14. Use the supported symbolic references.
      - Resolve symbols only across completed batches.
      - Supported symbols: `$asset`, `$layer`, `$field`, `$step`, `$transition`, `$group`, `$timeline`, `$pattern`, `$component`, `$collection`, `$token`, `$cue`.
      - `TIMELINE_AND_MOTION_GUIDE.md` documents the symbol syntax.
      - Expect: every symbol resolves against a completed batch.
      - If it fails: complete the earlier batch; then the symbol can resolve.
- [ ] 15. Use the explicit public `actionId` and the cue source IDs.
      - Custom actions use the explicit public `actionId` that the designer supplies.
      - Cue sources use explicit source IDs within their cue.
      - They do not need invented `$action` or `$source` references.
      - Expect: no invented reference prefix appears in the operations.
      - If it fails: replace the invented reference with the explicit ID.
- [ ] 16. Keep the supplied template, the user layers and the numeric animation intact.
      - Preserve the supplied template and unrelated user layers.
      - Recipe insertion is additive.
      - Use ordinary keys for numeric animation.
      - `set_layer_motion` replaces the selected IN/OUT side.
      - `retime_animation_phase` must agree with the declared lifecycle and intended timing.
      - Expect: template, user layers and numeric keys survive the edit.
      - If it fails: restore the affected layer; insert additively.
- [ ] 17. Keep operator-controlled parts native and editable.
      - Image-generation output is artwork input.
      - It is not native geometry, data bindings or motion design.
      - Maintain editable native text and geometry whenever the design requires operator control.
      - Expect: operator controls stay in native form.
      - If it fails: restore the native text or geometry; artwork cannot replace it.
- [ ] 18. Perform the numeric and static-data validation.
      - The matching CLI validator checks the final declarations and the native semantic validation.
      - It also checks the compiled defaults and payloads, and the deliberate numeric expectations.
      - A rejected payload case must actually fail.
      - The CLI validator cannot run in this workspace; `node_modules/tsx` is absent.
      - Expect: every deliberate declaration and expectation is checked.
      - If it fails: record the gate as not executed; never invent a pass.
- [ ] 19. Measure native positions, dimensions, endpoints, anchors, gaps, safe margins, opacity and frame values.
      - `motionPathProgress` measures progress; it is not automatically a visible-path pixel check.
      - Rotated geometry AABBs exclude glyph, effect and mask paint extents.
      - Fitted font sizes are browser facts.
      - Expect: concrete measured values, not assumptions.
      - If it fails: record the unmeasured value as an open gate.
- [ ] 20. Check the static data assertions.
      - `dataCases.bindings` can assert element values or `domain: "effects"` values such as `dropShadowColor`.
      - The validator uses native collection selection and composition-wide static data-state rules, including cross-layer targets.
      - Collection `itemIndex` means the displayed slot after sorting and paging.
      - These checks do not replay events, updates, clicks, custom actions or media.
      - Expect: static assertions that pass without replay.
      - If it fails: record the claim as a runtime case, not a static assertion.
- [ ] 21. Exercise the recommended payload matrix.
      - representative real text, Turkish characters, longest allowed and one over-limit string;
      - zero, negative where permitted, min/max, wrong types and missing required keys;
      - empty/full/over-capacity arrays, reorder/sort/page boundaries and stable keys;
      - complete nested updates, empty objects, image failure and fallback intent;
      - conflicting rule conditions, false/true state reversion and repeated event plans.
      - Expect: a test case for every listed class.
      - If it fails: add the missing case before the validation closes.
- [ ] 22. Use the owned design probe after offline validation.
      - `BROWSER_PROBE.md` is the browser-probe guide.
      - The launcher supplies a temporary checkout-scoped editor, MCP and browser.
      - The launcher needs a complete Studio checkout; it cannot run in this workspace.
      - `validate` and live `apply` are separate routes.
      - Preserve cleanup failures.
      - Resolve owned processes before another launch.
      - Expect: probe captures and a cleanup status from an isolated run.
      - If it fails: a failed probe is not visual approval; keep the logs.
- [ ] 23. Declare the runtime cases in `runtimeCases` (`RUNTIME_CASES.md`).
      - The cases cover root-update sequences, affected-layer locality and settled text, paint and host visibility.
      - Static data cases are separate.
      - Matrix version 1 supports realtime ordinary-layer updates at HOLD.
      - Actions, media and collections need their own evidence.
      - Visual and frame-accurate approval need their own evidence.
      - Expect: a declared case for every runtime claim.
      - If it fails: add the missing case before the runtime check.
- [ ] 24. Keep the six independent evidence gates separate.
      - The gates are **numeric**, **data**, **browser**, **runtime**, **visual** and **certification**.
      - The offline report marks the last four pending.
      - Attach evidence; a source-read conclusion is not a playback claim.
      - Expect: six gate results, each with attached evidence.
      - If it fails: report the gate as pending; do not merge gates into one claim.
- [ ] 25. Review the browser, runtime and visual behavior.
      - Measure the actual font loading and fit, the overflow and the crop at representative frames and payloads.
      - Play IN/HOLD/UPDATE/OUT; test rapid and repeated updates, skipAnimation and action interruption.
      - For supported profiles, seek forwards and backwards and repeat a schedule deterministically.
      - Test event rules, media/audio, live source loss, shader pixels and resource readiness in the actual renderer.
      - A headless worker is useful, but it must load the same source, resources and profile.
      - Compare against the approved references at Start, mid-IN, HOLD, UPDATE, mid-OUT and End.
      - Review hierarchy, readability, image choice/crop, negative space, reveal order and motion rhythm.
      - Check alpha on checker, black and white, and representative moving video backgrounds.
      - Expect: observed behavior at the listed states and backgrounds.
      - If it fails: correct the cause, then check again.
- [ ] 26. Deliver through Studio's certification, save and export tools.
      - These tools produce `.ogs` and `.ograf.zip`.
      - Keep the native `.ogs` as the editable master.
      - Expect: certification and export only after the native operations succeed.
      - If it fails: fix the failing operation and certify again.
- [ ] 27. Record the round-trip evidence.
      - Record the exact artifact hashes, the source digest, the renderer/profile and the test data.
      - A round-trip comparison must identify the compared files, frames, fonts, data and renderer.
      - Report editability losses separately from image similarity.
      - A zero pixel diff between two renders does not prove a reference match.
      - Expect: a round-trip record with named comparison inputs.
      - If it fails: an unnamed comparison is not round-trip evidence.

## Local workspace deliverables per graphic

- A filled `.design.json` package and the native resource files, licenses and checksums.
- The domain decisions, the data, update and action test matrix, and the explicit unsupported requirements.
- The numeric and static-data report, plus browser, runtime and visual review evidence with pending gates visible.
- Certified `.ogs` and `.ograf.zip` files, only after those native operations succeed.
- Concise findings and improvements for Studio and MCP, with reproduction and scope for each fix.

Examples in this kit are runnable contract demonstrations, not certified broadcast artwork.

## Current versioned evidence envelope

- New workspaces use v3.
- The native batches remain the sole scene specification.
- The linked ledger described in `ACCEPTANCE_LEDGER.md` records the reference authority, the evidence hashes, the profiles and the six independent gates.
- Legacy v2 examples remain executable.
- A deliberate `migrate-v2` creates an unapproved v3 draft without inheriting acceptance.
- Public check-evidence allows pending authoring records.
- Check-acceptance requires all six passing declarations, exact master/export identities and reviewed source compatibility.
