# OGraf feature evidence guide

This companion explains how to fill the family decisions in `evidence-decisions.json`. It is a migration increment for the dev checkout, not a claim that any family has passed live Studio, renderer, certification, or re-import checks. Keep `.ogs` as editable source and author through Studio MCP. The generated matrix inventories source declarations and reports missing family resources; it cannot certify a graphic.

## Start with a real source identity

Use the current checkout root, commit, source digest, Studio version, generated `capabilities.json`, and `source-types.json`. Obtain the identity from the existing `kit.sourceIdentity()` function, which hashes the current source set; do not copy identity fields out of the generated feature index. `inventoryFromGenerated` rejects a feature-index version/digest that differs from this live identity and also checks optional identity fields in the other generated artifacts. Regenerate stale inventories and review them before making the matrix. Build the operation list from generated feature-index operation entries and properties from `sourceTypes.elementFields`; do not hand-maintain a second scene type system. Each operation row should retain source domain, required inputs and input keys. Keep the 12 IDs in `coverage.ts`. When an operation is new, `drift.missingDecisions` should expose it for review; assign it to a reviewed family before treating the decision file as current. A removed operation left in the overlay is stale and must fail validation.

Integration sketch (adapt paths to the caller's package module convention):

```ts
import { sourceIdentity } from './kit';
import { overlayFromDecisionFile } from './evidence-matrix';
const actualIdentity = await sourceIdentity();
const featureIndex = JSON.parse(
  readFileSync(`${root}/design-kit/generated/feature-index.json`, 'utf8'),
);
const capabilities = JSON.parse(
  readFileSync(`${root}/design-kit/generated/capabilities.json`, 'utf8'),
);
const nativeTypes = JSON.parse(
  readFileSync(`${root}/design-kit/generated/source-types.json`, 'utf8'),
);
const decisionFile = JSON.parse(readFileSync(`${root}/design-kit/evidence-decisions.json`, 'utf8'));
const inventory = inventoryFromGenerated(featureIndex, capabilities, nativeTypes, actualIdentity);
const { json, markdown } = generateEvidenceMatrix({
  root,
  inventory,
  overlay: overlayFromDecisionFile(decisionFile),
});
writeFileSync(
  `${root}/design-kit/generated/evidence-matrix.json`,
  JSON.stringify(json, null, 2) + '\n',
);
writeFileSync(`${root}/design-kit/generated/EVIDENCE_MATRIX.md`, markdown);
```

`overlayFromDecisionFile` preserves the existing integration inputs while keeping the reviewed JSON's 12 domain capability lists authoritative. Its shared stage defaults reject a status promotion. `generateEvidenceMatrix` accepts an optional `reviewedExecutionRecordHashes` array; leave it omitted/empty unless the caller has examined the real run output and confirms that its source identity, family scope and stage match. Updating the record or its reviewed hash invalidates the old approval and requires review again. This is a human review assertion, not a claim of cryptographic authenticity or independent verification.

For a stricter source-of-truth join, have the caller parse canonical operation schema variants from `packages/agent-tools/src/schemas.ts` or the generated MCP operation contracts and compare operation types/required inputs with `featureIndex.operations`. This increment retains feature-index operation rows and the existing MCP schema file as their evidence references; schema synthesis stays owned by the existing contract generator.

The seven stages are independent. `source-backed` means a native declaration is present. A referenced test file is only a source-test reference unless its execution is recorded; it does not show the editor or renderer ran. `schema-exposed` means the MCP schema declares a shape; it does not show that a live endpoint is connected or that a call succeeded. The validator rejects `source-tested` and `verified` labels unless they include a hashed `ograf-evidence-run/v1` JSON record naming the exact current `sourceDigest`, exact family capability IDs, stage/status, execution time/action, and an actual subject file path/role/SHA-256. Hashes establish byte consistency only; they do not prove execution. Every promotion must also pass the caller-supplied `reviewedExecutionRecordHashes` SHA-256 allowlist, which defaults to empty. Populate it only after examining the actual run output/execution and confirming its source identity, family scope, and stage. This allowlist is a reviewed assertion, not cryptographic or independent proof. The validator hashes record and subject bytes from inside the repository root; a file named `browser`, a source test reference, or a status label is insufficient. Subject roles are `test-run`, `mcp-run`, `editor-capture`, `ogs-project`, `compile-output`, `runtime-output`, and `reimport-report` for their matching stages. Keep blocked, unsupported, and unverified distinct, and give blocked/unsupported a concise reason and version/profile scope.

## Fillable family guidance

| Family              | What the designer fills                                                                                                                               | Native source route                                                                                             | Boundaries to review                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visualStructure`   | Canvas width, height, frame rate, safe areas, layer roles/order, grouping, anchors, layout constraints and intended coordinates.                      | `set_composition`, `set_composition_layout`, `set_layer_layout`, `update_transform`, guide/group operations.    | Logical composition pixels differ from screenshot pixels. Verify responsive/fitted geometry at actual frames.                                           |
| `elements`          | One element kind per layer, stable role/name, bounds and source-specific properties; recipe input fields and style choices.                           | `add_layer`/`update_element` and semantic recipes (`create_lower_third`, scoreboard, ticker, bug, clock).       | Recipes materialize editable layers. Text/data/effects/motion dependencies should be reviewed as separate families.                                     |
| `typography`        | Font family/weight, size, tracking, line height, alignment, baseline, runs, case, fitting mode, min size, overflow and representative longest values. | Text element properties on `add_layer`/`update_element`; measure actual values with the authoring workflow.     | Model font size is not proof of rendered size. Package licensed fonts and inspect Turkish glyphs, clipping and fitted bounds in browser.                |
| `paintEffects`      | Fill/stroke paints, color tokens, effect order, enabled state, blend mode/opacity and animation scope.                                                | Element paint fields plus `add_effect`, `update_effect`, `update_effects`, reorder/duplicate/remove operations. | Effects change painted bounds and can affect readability. Source contracts do not establish shader or renderer parity.                                  |
| `brandKit`          | Token names/types/values, bindings, style-pack choice and exceptions to the palette.                                                                  | `upsert_design_token`, bind/unbind, apply/remove style pack.                                                    | Record asset/font provenance and ensure token links survive the intended authoring/export path before claiming that they do.                            |
| `data`              | Field key/type, requiredness, defaults, options/constraints and element-property binding; include realistic, maximum and empty values.                | `add_data_field`, `set_layer_binding(s)` and update operations.                                                 | Validate complete nested payloads and measure data-bound text for every stress value; schema validity is not visual fit.                                |
| `repeatedData`      | Repeater source, item fields, bounds/count limits, collection identity and component mappings/independence.                                           | Repeater, runtime collection and save/instantiate/update/refresh component operations.                          | Runtime-expanded geometry and active counts require playback evidence. Keep ordinary layers editable and resolve component references deliberately.     |
| `timelineMotion`    | Lifecycle states, transition durations, keyframes, property paths, easing, loop period/phase, stagger and update behavior.                            | Lifecycle, transition, property-track/key, loop and motion operations.                                          | Use integral frames with declared frame rate. Inspect start, transition midpoints, hold, update, out, end, seek and loop seam.                          |
| `rulesActions`      | Rule selectors/conditions, action IDs/payloads, trigger and expected state change.                                                                    | `set_layer_visual_rules`, custom-action operations and native bindings.                                         | Source tests do not prove event wiring or runtime action results. Exercise trigger and re-entry cases in the intended renderer.                         |
| `assetsMedia`       | Asset bytes/path, MIME/license/provenance, image crop, sequence frames/rate, complete Lottie data or cue source/trigger.                              | Asset/media operations and workspace-confined import tools.                                                     | An image/SVG bundle remains one image layer. Lottie expressions and external assets have renderer limits; test seeking and cues on target profile.      |
| `advancedRendering` | Editable path geometry, mask source/mode, pattern symbols/layout, lighting/shader choice and fallback/profile.                                        | `edit_path`, `set_layer_mask`, tiling and lighting operations; native element fields.                           | Masks have source-type constraints. Pattern controls have finite limits. Shader/media support may depend on renderer hooks and must be verified there.  |
| `delivery`          | Intended renderer/profile, editable `.ogs` identity, output name, operator notes, certification profile and evidence artifact IDs.                    | Metadata, validation, certification, save and export tools.                                                     | Certification applies to exact compiled bytes and profile. Save/export requires live responsive editor readiness. Re-import must be checked separately. |

## Source support references and concrete starter artifacts

The design kit's generated `FIELD_GUIDE.md`, `field-contracts.json`, `source-types.json`, `capabilities.json`, and MCP schema are the field-level references. The repository authoring skill is the operating procedure: read capabilities, inspect before editing, apply revision-checked native operations, review/capture/validate, certify, then save/export only when requested. Use `design-kit/examples/lower-third.design.json` for a text/data/token example, `data-collection.design.json` for nested collections, `multi-step-loop.design.json` for lifecycle/loop structure, `development-features.design.json` for broad native operation patterns, and `upstream-effects.design.json` for glass and shader-overlay boundaries. These are contract examples, not family certifications. Follow [the effects guide](UPSTREAM_EFFECTS_GUIDE.md) for a confined projects-root replay.

Fill family-specific guide, example and test paths after reviewing their contents and assertions. The generator currently reports filename-based candidate gaps. A broad example or test can mention a feature without covering the family acceptance contract; do not clear a gap just because a path matched. When adding a reference, record a repository-relative path and evidence kind. When a test has not been executed in the current source identity, describe it as a source-test reference and leave execution/live stages unverified.

## Evidence checklist for a verified claim

For each family pilot, record source commit/digest, Studio version, MCP/session identity, renderer/profile, exact operation inputs, editor state, `.ogs` identity/hash, compile/export/certification result, playback frames or interactions, and re-import outcome. State what the evidence does not cover. Current historical reports and passing schema/type tests can guide what to inspect, but they do not substitute for fresh evidence attached to the current artifact.

## Preserve recorded artifact bytes

Execution reports, logs and native artifacts under `design-kit/reports/` are hashed as recorded.
The repository attributes preserve their original bytes, including CRLF line endings; do not
normalize or reformat an existing report after recording its hash. Source files and guides retain
the normal LF policy. The reports rule recognizes CRLF as a line terminator while retaining
ordinary whitespace checks. Use the recorded hashes to check both disk and Git-index bytes before
committing evidence. This establishes byte consistency, not execution or design approval.

## Bounded execution records

When an executed pilot covers a subset of a family's operations, attach `boundedExecutions` to the relevant stage of the overlay supplied to `generateEvidenceMatrix`. Each entry contains `capabilityIds`, `status` (`source-tested` for source, `verified` for other stages), and `executionRecord` with repository-relative `path` and SHA-256. Capability IDs must be a nonempty unique subset of that family's reviewed operation list. The run record must name exactly this subset and match the current source digest, stage, status, subject role and bytes. Its hash must be explicitly reviewed and allowlisted by the caller.

The stage status remains unchanged. Markdown reports each exact bounded slice and record path separately; neither one slice nor the union of slices automatically promotes a family. A whole-family verified claim still requires its original exact full-family record. Operation-level slices do not establish every property, profile, payload or subfeature of those operations: preserve assertion scope in the run action and subject, and keep the six graphic acceptance gates separate.

Historical runs are useful archive evidence but cannot be relabeled with the current source digest. Regenerate a fresh run when relevant source identity changes. These rules prevent partial pilot evidence or merely consistent hashes from becoming broad support claims.

## Executed current-source example

## Fresh current-source trial overlay after fitting correction

Use `reports/reviewed-trial-evidence-strict-fit-20261003/` for the c0c3bf5 source.
The earlier `reviewed-trial-evidence-20261003/` remains e9d1 source evidence; its guard correctly
rejects the newer source. The new records were rebuilt from new subject bytes, not retargeted.

The canonical generator validates 31 reviewed subsets: six families across editor adoption,
persistence, compile/export, runtime and re-import, plus Brand Kit persistence only. Every entry
records its exact subject/report hash and scope. It preserves baseline family statuses and rejects
records without the explicit review allowlist. Operation IDs identify authored capability slices;
post-import editor evidence does not establish an individual operation-call transcript.

The fresh native/UI property trace has 133 exact matches and 11 metadata differences: four
semantics losses plus ten token bindings lost across seven layers. Two field IDs regenerate;
bindings are compared by stable field key with the observed empty-root-path normalization.
This normalization is explicit evidence handling, not a claim that arbitrary paths or IDs survive.
No downstream Brand Kit, MCP transcript, visual approval, arbitrary type/profile or native60fps
claim follows from the overlay. Use the exact current pilot/trial checkpoints for their six gates.
