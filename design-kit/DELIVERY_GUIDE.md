# Delivery and operator workflow

This file states the delivery declarations, the native save and export sequence, and the evidence gates.

**Done when:** `benchmark01-news.ogs`, `benchmark01-news.ograf.zip` and `benchmark01-report.md` exist in the workspace, with the tool responses retained.

## Step 1 — Fix the three deliverable names

- [ ] 1.1 Save the editable master as `benchmark01-news.ogs`. Use that exact name.
- [ ] 1.2 Export the playout package as `benchmark01-news.ograf.zip`. Use that exact name.
- [ ] 1.3 Write the report as `benchmark01-report.md`.
      - The completion contract names these three deliverables. Only the content is yours to choose.
      - A correct design saved under a creative name is not a deliverable. The check looks for these exact names and finds nothing else.

## Step 2 — Declare the delivery intent before you author

- [ ] 2.1 Declare the target profile, the renderer and the operator behavior before you author.
      - The design envelope's `delivery` field records intent.
      - The native `set_project_metadata` operation records source flags.
      - Neither declaration establishes that the target renderer works.
- [ ] 2.2 Use the input card at `templates/delivery-fields.template.json`.
- [ ] 2.3 Use the native scenario `templates/delivery-scenario.template.json` as the example.
      - The scenario is an example of ordinary operations.
      - Replace its metadata, and use real IDs and revisions from the selected session.
- [ ] 2.4 Treat certification, save and export as separate MCP tools.
      - They are not `apply_operations` operations.
      - Call Studio tools through the `mcp` tool.
      - Pass each call as `mcp({"tool": "<exact name>", "server": "ograf", "args": {...}})`.
      - The harness prefixes every Studio tool with the server name.
      - Studio's `ograf_certify_project` is called as `ograf_ograf_certify_project`.
      - Studio's `ograf_save_project` is called as `ograf_ograf_save_project`.
      - Studio's `ograf_export_package` is called as `ograf_ograf_export_package`.

## Step 3 — State every delivery input

Each item states one input, its requirement and its native mapping.

- [ ] 3.1 State the source identity.
      - Required: the current source lock, the Studio version, the exact workspace/MCP identity and the project revision.
      - Preserve the generation commit separately from later commits.
- [ ] 3.2 State the project identity.
      - Required: a final, nonempty `id` and `name`.
      - The description, version and author are operator-facing metadata.
      - Declare the graphic version independently of Studio's version.
- [ ] 3.3 State the profile.
      - Required: `realtime`, `non-realtime` or `dual`.
      - At least one native support flag must be true.
      - Media Cues currently reject non-real-time support.
      - If both support flags are false: native validation fails, even if the metadata operation parses.
      - Declaring non-real-time requires actual deterministic seeking tests with applicable resources.
      - A profile flag alone does not supply that evidence.
- [ ] 3.4 State the renderer.
      - Required: the actual engine and version, the resolution and FPS, and the required fonts and resources.
      - Required: the WebGL/Lottie/media/live hooks, and the tested restrictions.
      - Generic browser success is not engine parity.
- [ ] 3.5 State the output alpha.
      - Required: the intended transparent or opaque composition background.
      - Editor presentation backgrounds do not export.
      - Test the alpha over appropriate mattes or video.
- [ ] 3.6 State the operator data.
      - This input is required for exposed fields.
      - Give the defaults, complete load and update examples, and a validation and missing-value policy.
      - Give the readable extremes, and the binding and update locality.
      - Updates shallow-merge roots. A supplied object replaces its whole previous value.
- [ ] 3.7 State the actions.
      - This input is conditional.
      - Give the Step order, play/stop/update/custom actions, durations, skipAnimation, interruption and recovery behavior.
      - Record frames and the rounded manifest milliseconds separately.
- [ ] 3.8 State the output paths.
      - Required for delivery: new workspace-confined `.ogs` and `.ograf.zip` destinations.
      - Use the exact names from Step 1.
      - Give the thumbnail frame, the expected bytes and hashes, and the overwrite decision.
- [ ] 3.9 State the evidence.
      - Required for approval: six separate gate results, the scene revision, and the source and design digest.
      - Also give the resources, the payload/frame schedule, and the exact output SHA-256.
      - Static compilation and official-schema validation are useful evidence. They do not replace browser certification.
- [ ] 3.10 State the import recovery.
      - Required for a round-trip claim: the actual import mode, warnings, recovered layers and fields, metadata loss, and frame comparisons.
      - Keep the `.ogs` file as the master.
      - Compiled-descriptor recovery is not a lossless source backup.
      - Compare update transitions, organizations, token links and font registration separately from pixel similarity.
      - Identical round-trip renders establish similarity between those two artifacts. They are not approval against the supplied reference.

## Step 4 — The native save and export sequence

- [ ] 4.1 Diagnose the bound workspace and endpoint.
      - Require transport readiness for model calls.
      - Require a responsive editor for browser checks.
      - Require `editor.certificationReady` for file output.
      - If it fails: a disconnected editor rejects certification, save and export. It creates no output files.
- [ ] 4.2 Read the selected project and revision.
      - Validate the exact scene, and the compiled defaults and payloads.
      - Inspect `validation.valid`, not just MCP transport success.
      - If the dry-run returns invalid or missing validation: the design-kit builder refuses to commit that batch.
- [ ] 4.3 Finish every review.
      - Finish the numeric, data, browser and font, runtime, and reference-based visual reviews.
      - An advisory design score or lint warning decision is separate from certification.
- [ ] 4.4 Call `ograf_ograf_certify_project` with the intended profile.
      - If you omit the profile: the call uses the source-declared flags.
- [ ] 4.5 Call `ograf_ograf_save_project` with `{sessionId,path,confirm:true,overwrite:false,thumbnailFrame}`.
      - Use the exact name `benchmark01-news.ogs`.
      - The save certifies the source-declared artifact.
      - The save captures a transparent thumbnail.
      - The save writes the editable master plus the PNG.
      - An earlier certificate does not bypass this check.
      - Writes require `confirm:true`.
      - The path needs the correct extension and must stay inside the configured MCP workspace.
      - If the output or thumbnail already exists: replace it deliberately.
- [ ] 4.6 Call `ograf_ograf_export_package` with `{sessionId,path,confirm:true,overwrite:false,profile,thumbnailFrame}`.
      - Use the exact name `benchmark01-news.ograf.zip`.
      - The export recompiles and certifies the package, including the captured thumbnail.
      - The default profile is `dual`. Pass it explicitly so intent is reviewable.
- [ ] 4.7 Check the profile export output.
      - Profile export derives the output flags and identity without changing the source.
      - `realtime` adds `-rt` to the graphic ID.
      - `non-realtime` adds `-nrt`.
      - `dual` preserves the graphic ID.
      - Verify the package manifest identity.
      - The requested output path stays explicit.
- [ ] 4.8 Hash the returned master, ZIP, thumbnails and evidence.
      - Retain the tool responses.
      - Filesystem presence alone is not proof of certification, editability or visual fidelity.
- [ ] 4.9 Re-import a controlled copy through the editor's supported Import OGraf workflow.
      - Compare representative frames and native metadata.
      - Never replace the source master with recovered output.

## Step 5 — Operator controls and lifecycle safety

- [ ] 5.1 Apply the lifecycle rule.
      - Only Step states pause.
      - Start and End remain lifecycle boundaries.
- [ ] 5.2 Give the operator clear names and complete data examples.
- [ ] 5.3 Test play, each Step, repeated updates and rapid updates on the intended renderer.
      - Also test stop, custom actions and skipAnimation on the intended renderer.
- [ ] 5.4 Keep unbound background layers still when one value updates.
- [ ] 5.5 Know the root-key risk.
      - Root-key selection can animate siblings.
      - Use supported data grouping.
      - Measure the actual behavior. Do not promise leaf-local updates.
- [ ] 5.6 Know the custom-action deletion effects.
      - Deleting a custom action clears linked local loops and text animation triggers.
      - The deletion also prunes visual rules through native authoring.
      - Inspect other consumers, including Media Cues, before removal.
      - Use a dry-run, and resolve invalid remaining references deliberately.
      - Missing actions are errors.

## Step 6 — Sources, tests and acceptance

- [ ] 6.1 Read the native contracts.
      - The schema contracts are in `packages/agent-tools/src/schemas.ts`.
      - The file tool handlers and `certifiedArtifacts` are in `packages/agent-tools/src/toolRecords.ts`.
      - The editor bridge is `apps/mcp-server/src/editorBridge.ts`.
- [ ] 6.2 Read the compilation and validation contracts.
      - Compilation: `packages/codegen/src/{exportProfiles,assembleManifest,buildExportArtifacts}.ts`.
      - Native validation: `packages/validation/src/validateProject.ts`.
- [ ] 6.3 Read the skill and the official standard.
      - The authoring skill is `skills/ograf-authoring/SKILL.md`.
      - The source also cites `skills/ograf-authoring/references/runtime-boundaries.md`.
      - That reference file is absent in this workspace.
      - The official standard references are in `design-kit/OFFICIAL_STANDARD.md`.
- [ ] 6.4 Know what the source tests prove.
      - `scripts/design-kit/delivery.test.ts` exercises these cases:
        - real in-memory MCP metadata and scenario calls;
        - compiled profile and action-duration semantics;
        - invalid mode declarations, and missing action rollback;
        - disconnected certification and file rejection.
      - `scripts/design-kit/native-batch-guard.test.ts` proves invalid dry-run batches cannot proceed to apply.
      - The tests do not claim successful browser certification, saved production artifacts, actual target playback or re-import.
      - Those checks remain independent live gates.
      - The `scripts/design-kit/` tree exists in this workspace, but it cannot execute here.
      - `node_modules/` and `tsconfig.json` are absent from this workspace.

## Step 7 — Actual UI-adopted render verification

- [ ] 7.1 Know the UI import adoption probe.
      - The probe is `scripts/design-kit/ui-import-adoption-probe.ts`.
      - It operates through the owned probe launcher.
      - It takes an exact saved certified ZIP and the retained native report hashes.
      - It uses a private browser, and performs the actual Import OGraf twice.
      - It checks replacement, and retains the editor conversion differences.
      - It saves the exact post-repeat MCP project snapshot.
- [ ] 7.2 Know the rebuild probe.
      - The probe is `scripts/design-kit/imported-render-probe.ts`.
      - It uses the `node --import tsx` launcher.
      - Inputs: `--source-root <absolute-repo>`, `--design <absolute-design>`, `--native-report <absolute-report>`.
      - Inputs: `--native-report-sha256 <sha256>`, `--retained-runtime <absolute-report-pinned-runtime>`.
      - Inputs: `--playwright-module <absolute-module>`, `--executable <absolute-chromium>`.
      - Inputs: `--ui-adoption-report <absolute-UI-report>`, `--ui-adoption-report-sha256 <sha256>`.
      - `--dry-check` verifies all inputs without launching a browser.
      - Omit the UI report arguments for a pure-import diagnostic.
      - Retain the certified runtime at `design-kit/reports/retained-runtime/<sha256>/graphic-runtime.js`.
      - The mutable current dist is rejected.
- [ ] 7.3 Know what the rebuild proves, and what it does not.
      - The rebuild uses the exact actual UI snapshot, production validation/codegen, and the artifact-pinned runtime.
      - Full descriptor differences, resource multisets, decoded raster/alpha, and immutable original input checks are separate results.
      - Generated rebuilds are diagnostics. Certification belongs to the original Studio-exported bytes.
      - The current lower-third32 and breaking-news48 actual UI render pairs are exact.
      - The lower-third model parity retains two intermediate width rounds.
      - Compiled import reports names, authoring groups, guides, constraints and unlocked metadata reconstructed from defaults.
      - Keep `.ogs` as the editable source.
- [ ] 7.4 Know the production boundary and file selection rules.
      - The UI import probe uploads the exact retained package as browser file bytes.
      - The probe verifies the browser-selected SHA twice.
      - This avoids reliance on OS file chooser path handling.
      - Failed imports retain a screenshot and the visible text.
      - These guards do not certify a rebuilt package.
- [ ] 7.5 Know what render equality does not preserve.
      - Render equality does not preserve authoring labels and links.
      - Keep the saved `.ogs` master for ongoing design work.
      - A recovered `.ograf.zip` scene is a conversion with explicitly reviewed losses.
      - After package import, resolve layers by preserved IDs.
      - Inspect the current names before name or semantic queries.
      - Do not silently relink tokens. Do not claim live Brand Kit behavior was restored.
      - The compiler omits authoring-only semantics and token links (scene-model Layer documentation).
      - The importer falls back to text contents or element and index names when no name is compiled.

## Step 8 — Final encoded-output review

- [ ] 8.1 For rendered video delivery, read `design-kit/OUTPUT_QUALITY_WORKFLOW.md`.
- [ ] 8.2 Record the encoded-output facts.
      - The logical canvas, and the capture DPR/actual bitmap.
      - The final dimensions, rational FPS, decoded frame count and duration.
      - The codec, quality and pixel format.
      - The resampling, and the exact artifact hashes.
- [ ] 8.3 Inspect decoded full-size frames for text/diagonal edges and raster detail.
- [ ] 8.4 Keep that evidence under the existing visual/artifact gates.
      - Package certification alone does not certify an external MP4.
- [ ] 8.5 Retain the `.ogs` file.
      - Disclose the authoring metadata losses and the external media composition separately.
- [ ] 8.6 Read the editor connection and latency rules in `skills/ograf-authoring/SKILL.md`.
      - Heartbeat responsiveness is advisory.
      - Browser operation deadlines remain enforced.
      - Certification readiness remains enforced.
      - A late heartbeat alone is not a disconnection. Do not treat it as one.
      - Do not foreground a user's browser over a late heartbeat.
