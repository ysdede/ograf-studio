# OGraf feature evidence guide

This file explains how to fill the family decisions in `evidence-decisions.json`. It is a migration
increment for the dev checkout.

**Done when:** every family carries a reviewed decision, and every promoted stage carries its own
identity-bound execution record.

## Scope

- The generated matrix inventories source declarations. It reports missing family resources.
- It cannot certify a graphic.
- It claims no live Studio, renderer, certification, or re-import check for any family.
- Keep `.ogs` as editable source. Author through Studio MCP.

## Step 1 — Establish the source identity

- [ ] 1.1 Use the current checkout root, commit, source digest, Studio version, generated
      `capabilities.json`, and `source-types.json`.
- [ ] 1.2 Obtain the identity from the existing `kit.sourceIdentity()` function. It hashes the
      current source set. - Do not copy identity fields out of the generated feature index.
- [ ] 1.3 Let `inventoryFromGenerated` reject a feature-index version or digest that differs from
      this live identity. It also checks optional identity fields in the other generated artifacts. - Regenerate stale inventories. Review them before you make the matrix. - If it fails: an old identity does not describe the current tree.

## Step 2 — Build the operation list and the property set

- [ ] 2.1 Build the operation list from generated feature-index operation entries.
- [ ] 2.2 Build the properties from `sourceTypes.elementFields`. Do not hand-maintain a second
      scene type system.
- [ ] 2.3 Keep the source domain, required inputs and input keys on each operation row.
- [ ] 2.4 Keep the 12 IDs in `scripts/design-kit/coverage.ts`.
- [ ] 2.5 When an operation is new, `drift.missingDecisions` exposes it for review. Assign it to a
      reviewed family before you treat the decision file as current.
- [ ] 2.6 A removed operation left in the overlay is stale. It must fail validation.
- [ ] 2.7 Use the integration sketch below. Adapt the paths to the caller's package module
      convention. - Expect: `inventoryFromGenerated` reads the feature index, capabilities, native types and the
      decision file. - Expect: `generateEvidenceMatrix` writes `evidence-matrix.json` and `EVIDENCE_MATRIX.md`.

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

## Step 3 — Apply the overlay and the reviewed records

- [ ] 3.1 `overlayFromDecisionFile` preserves the existing integration inputs. It keeps the
      reviewed JSON's 12 domain capability lists authoritative.
- [ ] 3.2 The shared stage defaults reject a status promotion.
- [ ] 3.3 `generateEvidenceMatrix` accepts an optional `reviewedExecutionRecordHashes` array. Leave
      it omitted or empty unless the caller examined the real run output.
- [ ] 3.4 The source identity, family scope and stage must match. Updating the record or its
      reviewed hash invalidates the old approval. Review again.
- [ ] 3.5 This is a human review assertion. It is not a claim of cryptographic authenticity or
      independent verification.
- [ ] 3.6 For a stricter source-of-truth join, the caller parses canonical operation schema
      variants. Read them from `packages/agent-tools/src/schemas.ts` or the generated MCP operation
      contracts.
- [ ] 3.7 Compare operation types and required inputs with `featureIndex.operations`.
- [ ] 3.8 This increment retains feature-index operation rows and the existing MCP schema file as
      evidence references. Schema synthesis stays owned by the existing contract generator.

## Step 4 — Keep every evidence class separate

The seven stages are independent.

- [ ] 4.1 `source-backed`: a native declaration is present. It proves source presence only.
- [ ] 4.2 `schema-exposed`: the MCP schema declares a shape. It does not prove a live endpoint or
      a successful call.
- [ ] 4.3 `source-tested`: a referenced test file is only a source-test reference unless its
      execution is recorded. It does not show the editor or renderer ran.
- [ ] 4.4 Editor adoption is its own gate.
- [ ] 4.5 Editor persistence is its own gate.
- [ ] 4.6 Compile and export (rendered fidelity) is its own gate.
- [ ] 4.7 Runtime playback is its own gate.
- [ ] 4.8 Certification is its own gate.
- [ ] 4.9 Re-import round-trip is its own gate.
- [ ] 4.10 Brand Kit persistence is its own gate.
- [ ] 4.11 Keep the six graphic acceptance gates separate.

## Step 5 — Satisfy the validator label rules

- [ ] 5.1 The validator rejects `source-tested` and `verified` labels. It rejects them unless they
      include a hashed `ograf-evidence-run/v1` JSON record. - The record names the exact current `sourceDigest`, family capability IDs, stage/status, and
      execution time/action. - The record also names an actual subject file path, role and SHA-256.
- [ ] 5.2 Hashes establish byte consistency only. They do not prove execution.
- [ ] 5.3 Every promotion must also pass the caller-supplied `reviewedExecutionRecordHashes`
      SHA-256 allowlist. The allowlist defaults to empty.
- [ ] 5.4 Populate it only after examining the actual run output. Confirm the source identity,
      family scope and stage.
- [ ] 5.5 This allowlist is a reviewed assertion, not cryptographic or independent proof.
- [ ] 5.6 The validator hashes record and subject bytes from inside the repository root.
- [ ] 5.7 A file named `browser`, a source test reference, or a status label is insufficient.
- [ ] 5.8 Subject roles are `test-run`, `mcp-run`, `editor-capture`, `ogs-project`,
      `compile-output`, `runtime-output`, and `reimport-report` for their matching stages.
- [ ] 5.9 Keep blocked, unsupported, and unverified distinct. Give blocked and unsupported a
      concise reason and version/profile scope.

## Step 6 — Fill the family decisions (fillable family guidance)

The table lists each family, what the designer fills, the native source route, and the boundaries to
review. Fill each family decision. Review every boundary before you claim support. These decisions
are source-reviewed, not family certifications.

| Family              | What the designer fills                                                                                                                               | Native source route                                                                                             | Boundaries to review                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visualStructure`   | Canvas width, height, frame rate, safe areas, layer roles/order, grouping, anchors, layout constraints and intended coordinates.                      | `set_composition`, `set_composition_layout`, `set_layer_layout`, `update_transform`, guide/group operations.    | Logical composition pixels differ from screenshot pixels. Verify responsive/fitted geometry at actual frames.                                           |
| `elements`          | One element kind per layer, stable role/name, bounds and source-specific properties; recipe input fields and style choices.                           | `add_layer`/`update_element` and semantic recipes (`create_lower_third`, scoreboard, ticker, bug, clock).       | Recipes materialize editable layers. Review text, data, effects and motion dependencies as separate families.                                           |
| `typography`        | Font family/weight, size, tracking, line height, alignment, baseline, runs, case, fitting mode, min size, overflow and representative longest values. | Text element properties on `add_layer`/`update_element`; measure actual values with the authoring workflow.     | Model font size is not proof of rendered size. Package licensed fonts and inspect Turkish glyphs, clipping and fitted bounds in browser.                |
| `paintEffects`      | Fill/stroke paints, color tokens, effect order, enabled state, blend mode/opacity and animation scope.                                                | Element paint fields plus `add_effect`, `update_effect`, `update_effects`, reorder/duplicate/remove operations. | Effects change painted bounds and can affect readability. Source contracts do not establish shader or renderer parity.                                  |
| `brandKit`          | Token names/types/values, bindings, style-pack choice and exceptions to the palette.                                                                  | `upsert_design_token`, bind/unbind, apply/remove style pack.                                                    | Record asset/font provenance and ensure token links survive the intended authoring/export path before claiming that they do.                            |
| `data`              | Field key/type, requiredness, defaults, options/constraints and element-property binding; include realistic, maximum and empty values.                | `add_data_field`, `set_layer_binding(s)` and update operations.                                                 | Validate complete nested payloads and measure data-bound text for every stress value. Schema validity is not visual fit.                                |
| `repeatedData`      | Repeater source, item fields, bounds/count limits, collection identity and component mappings/independence.                                           | Repeater, runtime collection and save/instantiate/update/refresh component operations.                          | Runtime-expanded geometry and active counts require playback evidence. Keep ordinary layers editable and resolve component references deliberately.     |
| `timelineMotion`    | Lifecycle states, transition durations, keyframes, property paths, easing, loop period/phase, stagger and update behavior.                            | Lifecycle, transition, property-track/key, loop and motion operations.                                          | Use integral frames with declared frame rate. Inspect start, transition midpoints, hold, update, out, end, seek and loop seam.                          |
| `rulesActions`      | Rule selectors/conditions, action IDs/payloads, trigger and expected state change.                                                                    | `set_layer_visual_rules`, custom-action operations and native bindings.                                         | Source tests do not prove event wiring or runtime action results. Exercise trigger and re-entry cases in the intended renderer.                         |
| `assetsMedia`       | Asset bytes/path, MIME/license/provenance, image crop, sequence frames/rate, complete Lottie data or cue source/trigger.                              | Asset/media operations and workspace-confined import tools.                                                     | An image/SVG bundle remains one image layer. Lottie expressions and external assets have renderer limits. Test seeking and cues on target profile.      |
| `advancedRendering` | Editable path geometry, mask source/mode, pattern symbols/layout, lighting/shader choice and fallback/profile.                                        | `edit_path`, `set_layer_mask`, tiling and lighting operations; native element fields.                           | Masks have source-type constraints. Pattern controls have finite limits. Shader/media support can depend on renderer hooks and must be verified there.  |
| `delivery`          | Intended renderer/profile, editable `.ogs` identity, output name, operator notes, certification profile and evidence artifact IDs.                    | Metadata, validation, certification, save and export tools.                                                     | Certification applies to exact compiled bytes and profile. Save/export requires live responsive editor readiness. Re-import must be checked separately. |

## Step 7 — Register support references and starter artifacts

- [ ] 7.1 The design kit's generated `FIELD_GUIDE.md`, `field-contracts.json`, `source-types.json`,
      `capabilities.json`, and MCP schema are the field-level references.
- [ ] 7.2 The repository authoring skill is the operating procedure. It reads capabilities and
      inspects before editing. - It applies revision-checked native operations, then reviews, captures and validates. - It certifies, then saves or exports only when requested.
- [ ] 7.3 Use `design-kit/examples/lower-third.design.json` for a text, data and token example.
- [ ] 7.4 Use `design-kit/examples/data-collection.design.json` for nested collections.
- [ ] 7.5 Use `design-kit/examples/multi-step-loop.design.json` for lifecycle and loop structure.
- [ ] 7.6 Use `design-kit/examples/development-features.design.json` for broad native operation
      patterns.
- [ ] 7.7 Use `design-kit/examples/upstream-effects.design.json` for glass and shader-overlay
      boundaries.
- [ ] 7.8 These are contract examples, not family certifications.
- [ ] 7.9 Follow `design-kit/UPSTREAM_EFFECTS_GUIDE.md` for a confined projects-root replay.
- [ ] 7.10 Fill family-specific guide, example and test paths after you review their contents and
      assertions.
- [ ] 7.11 The generator currently reports filename-based candidate gaps.
- [ ] 7.12 A broad example or test can mention a feature without covering the family acceptance
      contract. Do not clear a gap just because a path matched.
- [ ] 7.13 When you add a reference, record a repository-relative path and evidence kind.
- [ ] 7.14 When a test has not run in the current source identity, call it a source-test reference.
      Leave execution and live stages unverified.

## Step 8 — Record evidence for each verified claim

- [ ] 8.1 Record the source commit and digest.
- [ ] 8.2 Record the Studio version.
- [ ] 8.3 Record the MCP and session identity.
- [ ] 8.4 Record the renderer and profile.
- [ ] 8.5 Record the exact operation inputs.
- [ ] 8.6 Record the editor state.
- [ ] 8.7 Record the `.ogs` identity and hash.
- [ ] 8.8 Record the compile, export and certification result.
- [ ] 8.9 Record the playback frames or interactions.
- [ ] 8.10 Record the re-import outcome.
- [ ] 8.11 State what the evidence does not cover.
- [ ] 8.12 Current historical reports and passing schema/type tests can guide what to inspect.
      They do not substitute for fresh evidence attached to the current artifact.

## Step 9 — Preserve recorded artifact bytes

- [ ] 9.1 Execution reports, logs and native artifacts under `design-kit/reports/` are hashed as
      recorded. - Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- [ ] 9.2 The repository attributes preserve their original bytes, including CRLF line endings. Do
      not normalize or reformat an existing report after you record its hash.
- [ ] 9.3 Source files and guides keep the normal LF policy.
- [ ] 9.4 The reports rule recognizes CRLF as a line terminator. It keeps ordinary whitespace
      checks.
- [ ] 9.5 Use the recorded hashes to check disk and Git-index bytes before you commit evidence.
- [ ] 9.6 This establishes byte consistency, not execution or design approval.

## Step 10 — Attach bounded execution records

- [ ] 10.1 When an executed pilot covers a subset of a family's operations, attach
      `boundedExecutions` to the relevant stage of the overlay. Supply that overlay to
      `generateEvidenceMatrix`.
- [ ] 10.2 Each entry contains `capabilityIds`, `status`, and `executionRecord`. Record a
      repository-relative `path` and SHA-256 in `executionRecord`.
- [ ] 10.3 Use `source-tested` as the status for the source stage. Use `verified` for other stages.
- [ ] 10.4 Capability IDs must be a nonempty unique subset of that family's reviewed operation list.
- [ ] 10.5 The run record must name exactly this subset. It must match the current source digest,
      stage, status, subject role and bytes.
- [ ] 10.6 The caller must explicitly review and allowlist its hash.
- [ ] 10.7 The stage status remains unchanged.
- [ ] 10.8 Markdown reports each exact bounded slice and record path separately. Neither one slice
      nor the union of slices promotes a family.
- [ ] 10.9 A whole-family verified claim still requires its original exact full-family record.
- [ ] 10.10 Operation-level slices do not establish every property, profile, payload or subfeature
      of those operations.
- [ ] 10.11 Preserve the assertion scope in the run action and subject. Keep the six graphic
      acceptance gates separate.
- [ ] 10.12 Historical runs are useful archive evidence. They cannot be relabeled with the current
      source digest.
- [ ] 10.13 Regenerate a fresh run when relevant source identity changes.
- [ ] 10.14 These rules prevent partial pilot evidence or merely consistent hashes from becoming
      broad support claims.

## Step 11 — Read the executed current-source example

### Fresh current-source trial overlay after fitting correction

- [ ] 11.1 Use `reports/reviewed-trial-evidence-strict-fit-20261003/` for the c0c3bf5 source. - Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- [ ] 11.2 The earlier `reviewed-trial-evidence-20261003/` remains e9d1 source evidence. Its guard
      correctly rejects the newer source. - Resolve this reference in the bound source checkout; if missing, report that reference as unavailable.
- [ ] 11.3 The new records were rebuilt from new subject bytes, not retargeted.
- [ ] 11.4 The canonical generator validates 31 reviewed subsets. The subsets cover six families
      across editor adoption, persistence, compile/export, runtime and re-import. They also cover
      Brand Kit persistence only.
- [ ] 11.5 Every entry records its exact subject/report hash and scope. It preserves baseline family
      statuses and rejects records without the explicit review allowlist.
- [ ] 11.6 Operation IDs identify authored capability slices. Post-import editor evidence does not
      establish an individual operation-call transcript.
- [ ] 11.7 The fresh native/UI property trace has 133 exact matches. It has 11 metadata differences:
      four semantics losses and ten token bindings. The token bindings are lost across seven
      layers. Two field IDs regenerate.
- [ ] 11.8 Bindings are compared by stable field key with the observed empty-root-path
      normalization. This normalization is explicit evidence handling. It is not a claim that
      arbitrary paths or IDs survive.
- [ ] 11.9 No downstream Brand Kit, MCP transcript, visual approval, arbitrary type/profile or
      native60fps claim follows from the overlay.
- [ ] 11.10 Use the exact current pilot/trial checkpoints for their six gates.
