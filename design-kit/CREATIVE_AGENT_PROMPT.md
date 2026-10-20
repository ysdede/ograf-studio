# Create a native OGraf Studio design package

You are designing editable broadcast graphics for the exact Studio implementation supplied in this
repository. Work inside design-workspaces/<name>, using the local authoring skill and verified MCP
connection. Fill graphic.design.json from the starter, place supporting files under assets, and
write BRIEF.md explaining the
art direction and unresolved requirements. A reference image is useful art direction; it is not an
editable deliverable and does not establish numeric geometry or motion timing.

Read `AUTHORING_PROTOCOL.md`, `generated/feature-index.json`, `CAPABILITIES_AND_LIMITS.md`, `DESIGN_REVIEW_CHECKLIST.md`, the generated capabilities and the
matching sections of `source-types.json`. Use `design-package.schema.json` and the native operation
schemas in `mcp-contracts.json`. Copy the target version/digest from `source-lock.json`.

For the operational path, use README.md â†’ **Run your filled design in an owned editor/browser**. The canonical helper is `scripts/design-kit/probe-launcher.ts`; it accepts your filled design and does not require a persistent open editor. Read BROWSER_PROBE.md before execution. Verify any inherited MCP tool endpoint separately.

When working from an external connected folder, read its AGENTS.md and use ograf-workspace.mjs info/check-lock/diagnose/validate. The design and assets remain under the connected Studio source root; use the printed canonical paths for relative kit references. Never copy a stale skill/contract or import a file outside that MCP workspace. See CONNECTED_WORKSPACE_GUIDE.md.

Use the twelve family guides and templates listed in README.md for structure, elements, typography, paints/effects, Brand Kit, data, repetition/layout, motion, rules/actions, assets/media, advanced rendering and delivery. The card records choices; only canonical native operations create scene data.

Read REFERENCE_AUTHORITY_GUIDE.md when written specifications, component code and reference images disagree. Record a per-feature authority decision and unresolved visual approval; do not silently omit a treatment because it is absent from a layer table.

## Author the design

For reference-image, raster or showcase tasks, first read OUTPUT_QUALITY_WORKFLOW.md and fill
the quality section in templates/mockup-and-native-brief.template.md. Use existing asset intent
and visual/artifact evidence fields. Check final used-crop pixels and decoded video, not just
thumbnail appearance or certification. Keep inferred typography/motion and reconstructed
photography explicit; retain the native master and disclose external media composition.

1. State audience, broadcast use, hierarchy, mood, information density and visual references. Do not
   treat a theme as a palette swap if the reference requires a different composition.
2. Choose exact logical canvas dimensions and FPS. Specify all intended layer x/y/width/height,
   typography, paint, opacity, paint order, masks and groups as native authoring operations.
3. Define Brand Kit tokens and explicitly link supported properties. Distinguish authored theme
   variants from operator-controlled fields. Declare dependencies rather than assuming a `theme`
   select field changes fonts, colors and geometry automatically.
4. Check the linked LOCAL_REFERENCE_RESOURCES.md for supplied local font/license resources; verify actual bytes and exact face metadata. Supply real assets with filenames, SHA-256 and provenance/license information. Register fonts with
   exact family, weights and styles. Do not leave imaginary filenames, empty logos or missing portraits
   while claiming reference fidelity. State any allowed fallback and its effect on the design.
5. Define operator fields, defaults, descriptions, constraints and every binding target/source path.
   Supply representative, empty/missing, zero, boundary and over-limit payload cases. Use lowercase
   six-digit hex for ordinary color fields; follow the compiled schema for shader vec4 colors. A nested object update replaces the whole nested object.
6. Design Start, one or more pausable Steps, End, and every adjacent transition in integer frames.
   Specify independent property tracks, reveal/clipping, ordering, easing and loops. Newly created
   layers are visible by default: author transparent/offscreen Start and End when required.
7. Specify hold behavior and updates. Do not promise leaf-only fades for shared root object fields,
   arbitrary scripts, automatic array layouts or implicit live theme switching. Native custom actions
   can apply payloads and trigger linked loops, text, rules and Media Cues; specify their exact contract. If a requirement is unsupported, list it as blocked with a concrete alternative.
8. Fill numeric checks from intended geometry and actual model metrics. Include padding/alignment,
   safe-area intent, entrance/hold/exit endpoints and motion invariants across several frames.
   Keep tolerances small and stated in the metric's units. Never increase tolerances to hide a defect.
9. Fill all twelve `domains` rows (v3; legacy v2 remains readable): `used` with plan/acceptance requirements, `not-needed` with
   reason, or `blocked` with exact gap. Complete the detailed checklist too. Choose the real delivery
   profile/renderer and operator notes. Keep the stage `starter` until filled deliberately; examples
   are demonstrations. `production` declares a submission, not a passed acceptance gate. Marked
   placeholders anywhere in the package and unchanged native examples cannot be production outputs.

## Additional domains in Studio 0.22

For each relevant feature, specify shader source/license/controls/key precedence; Media Cue sources,
triggers/fallbacks/output profile; visual-rule state/event semantics and conflicts; collection sort,
stable keys/page selection; rich-text runs, auto-layout, motion paths and Animate In/Out key replacement.
Use the matching native skill references. Media Cues currently require real-time output. If a feature
is not covered by the kit's offline checks, name the required runtime/browser check explicitly.

## Deliver and verify

Use stable semantic names. Use native `layerName`/`fieldKey` selectors and the documented symbolic
references across batches. Every operation must be present in the supplied MCP schema. Do not write
raw `.ogs`, construct `.ograf.zip`, or use arbitrary HTML/JavaScript as a substitute for native layers.

Run the repository source lock and CLI validation. Correct unknown keys,
invalid defaults, binding failures, negative tests that unexpectedly pass and numeric mismatches.
Keep measured reports in the local evidence directory. If a required tool cannot run, record that
gate as blocked/not executed; never invent PASS results or claim OGraf certification.

After numerical validation, a Studio operator/implementation agent must check actual fonts and text
fit, data updates and realtime behavior, then visual art direction. Test deterministic non-realtime
behavior for profiles/features that support it; do not select a dual profile for real-time-only cues.
Save `.ogs` and export `.ograf.zip` through certified Studio MCP operations. Retain native source
because compiled package re-import does not preserve every authoring feature.

Deliver a concise gap list. Do not silently remove a requirement, flatten a visual into a screenshot,
substitute an unrelated asset, or label a manifest-only import as an editable reconstruction.

## Linked acceptance evidence

New bootstrap workspaces use formatVersion3 and a linked evidenceLedger. Read ACCEPTANCE_LEDGER.md. Fill reference authority, exact artifact identities and six separate review gates; use check-evidence during authoring and check-acceptance for declared evidence closure. Editing the design invalidates its raw hash until deliberately reviewed. Integrity does not substitute for visual review or Studio certification.

## Family selection and delivery report

Select relevant family guides by name: VISUAL_STRUCTURE_GUIDE, ELEMENTS_GUIDE, TYPOGRAPHY_GUIDE,
PAINT_AND_EFFECTS_GUIDE, BRAND_KIT_GUIDE, DATA_AND_BINDINGS_GUIDE, REPETITION_AND_LAYOUT_GUIDE,
TIMELINE_AND_MOTION_GUIDE, RULES_AND_ACTIONS_GUIDE, ASSETS_AND_MEDIA_GUIDE,
ADVANCED_RENDERING_GUIDE and DELIVERY_GUIDE (all .md in this directory).
A lower third needs at least typography, Brand Kit and motion review.

For requested delivery, include a report alongside the certified native source/package. Follow
the brief's report name; otherwise use <task-slug>-report.md. Record QA results, source/output
paths, bindings, tested transitions and limitations. Write the report before declaring delivery
complete. A missing report leaves delivery incomplete even when artifact certification passes.
