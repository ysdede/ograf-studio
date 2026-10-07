# Delivery and operator workflow

## delivery

The creative agent must declare its target profile, renderer and operator behavior before authoring.
The design envelope's `delivery` records intent; native `set_project_metadata` records source flags.
Neither declaration establishes that the target renderer works.

Use [the input card](templates/delivery-fields.template.json) and
[the native scenario](templates/delivery-scenario.template.json). The scenario is an example of
ordinary operations; replace its metadata and use real IDs/revisions from the selected session.
Certification/save/export are separate MCP tools, not `apply_operations` operations.

| Input            | Requirement and native mapping                                                                                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source identity  | Required: current source lock, Studio version, exact workspace/MCP identity and project revision. Preserve the generation commit separately from later commits.                                                                   |
| Project identity | Required final nonempty `id` and `name`; description, version and author are operator-facing metadata. Declare the graphic version independently of Studio's version.                                                             |
| Profile          | Required: `realtime`, `non-realtime` or `dual`. At least one native support flag must be true. Media Cues currently reject non-real-time support.                                                                                 |
| Renderer         | Required: actual engine/version, resolution/FPS, required fonts/resources, WebGL/Lottie/media/live hooks and tested restrictions. Generic browser success is not engine parity.                                                   |
| Output alpha     | Required: intended transparent or opaque composition background. Editor presentation backgrounds do not export. Test alpha over appropriate mattes/video.                                                                         |
| Operator data    | Required for exposed fields: defaults, complete load/update examples, validation/missing policy, readable extremes and binding/update locality. Updates shallow-merge roots; a supplied object replaces its whole previous value. |
| Actions          | Conditional: Step order, play/stop/update/custom actions, durations, skipAnimation, interruption and recovery behavior. Record frames and the rounded manifest milliseconds separately.                                           |
| Output paths     | Required for delivery: workspace-confined new `.ogs` and `.ograf.zip` destinations, thumbnail frame, expected bytes/hashes and overwrite decision.                                                                                |
| Evidence         | Required for approval: six separate gate results, scene revision, source/design digest, resources, payload/frame schedule and exact output SHA-256.                                                                               |
| Import recovery  | Required for a round-trip claim: actual import mode, warnings, recovered layers/fields, metadata loss and frame comparisons. Keep `.ogs` as master.                                                                               |

### Native save and export sequence

1. Diagnose the bound workspace/endpoint. Require transport readiness for model calls, a responsive
   editor for browser checks, and `editor.certificationReady` for file output.
2. Read the selected project/revision. Validate the exact scene and compiled defaults/payloads.
   Inspect `validation.valid`, not just MCP transport success. The design-kit builder refuses a
   dry-run returning invalid or missing validation before committing that batch.
3. Finish numeric, data, browser/font, runtime and reference-based visual review. An advisory
   design score or lint warning decision is separate from certification.
4. Call `ograf_certify_project` with the intended profile. Omission uses source-declared flags.
5. Call `ograf_save_project` with `{sessionId,path,confirm:true,overwrite:false,thumbnailFrame}`.
   Saving certifies the source-declared artifact, captures a transparent thumbnail and writes the
   editable master plus PNG. An earlier certificate does not bypass this check.
6. Call `ograf_export_package` with `{sessionId,path,confirm:true,overwrite:false,profile,thumbnailFrame}`.
   It recompiles and certifies the package including the captured thumbnail. Default profile is
   `dual`; pass it explicitly so intent is reviewable.
7. Hash the returned master, ZIP, thumbnails and evidence. Retain the tool responses. Filesystem
   presence alone is not proof of certification, editability or visual fidelity.
8. Re-import a controlled copy through the editor's supported Import OGraf workflow and compare
   representative frames and native metadata. Never replace the source master with recovered output.

Profile export derives output flags and identity without changing the source: realtime adds `-rt`
to graphic ID, non-realtime adds `-nrt`, dual preserves ID. Verify package manifest identity; the
requested output path remains explicit. Declaring non-real-time requires actual deterministic
seeking tests with applicable resources. A profile flag alone does not supply this evidence.

### Operator controls and lifecycle safety

Only Step states pause. Start and End remain lifecycle boundaries. Give the operator clear names
and complete data examples; test play, each Step, repeated updates, rapid updates, stop, custom
actions and skipAnimation on the intended renderer. Unbound background layers should stay still
when one value updates. Root-key selection can animate siblings: use supported data grouping and
measure actual behavior rather than promising leaf-local updates.

Deleting a custom action clears linked local loops and text animation triggers and prunes visual
rules through native authoring. Inspect other consumers, including Media Cues, before removal;
use dry-run and resolve invalid remaining references deliberately. Missing actions are errors.

### Certification boundaries and failure cases

- A disconnected editor must reject certification/save/export and create no output files.
- `confirm:true` is required for writes; paths must use the correct extension and remain inside
  the configured MCP workspace. Existing output/thumbnail collisions need deliberate replacement.
- Both support flags false is native validation failure, even if the metadata operation parses.
- Static compilation/official-schema validation is useful evidence but is not browser certification.
- Compiled-descriptor recovery is not a lossless source backup. Compare update transitions,
  organizations/token links/font registration separately from pixel similarity.
- Identical round-trip renders establish similarity between those two artifacts, not approval
  against the supplied reference.

### Sources, tests and acceptance

Native contracts: `packages/agent-tools/src/schemas.ts`, file tool handlers and `certifiedArtifacts`
in `packages/agent-tools/src/toolRecords.ts`, `apps/mcp-server/src/editorBridge.ts`.
Compilation: `packages/codegen/src/{exportProfiles,assembleManifest,buildExportArtifacts}.ts`;
native validation: `packages/validation/src/validateProject.ts`.
Skill: `skills/ograf-authoring/SKILL.md` and `references/runtime-boundaries.md`.
Official standard references: [OFFICIAL_STANDARD.md](OFFICIAL_STANDARD.md).

`scripts/design-kit/delivery.test.ts` exercises real in-memory MCP metadata/scenario calls,
compiled profile/action-duration semantics, invalid mode declarations, missing action rollback,
and disconnected certification/file rejection. `native-batch-guard.test.ts` proves invalid dry-run
batches cannot proceed to apply. These tests do not claim successful browser certification, saved
production artifacts, actual target playback or re-import; those remain independent live gates.

### Actual UI-adopted render verification

Run `scripts/design-kit/ui-import-adoption-probe.ts` through the owned probe launcher against an exact saved certified ZIP and retained native report hashes. It uses a private browser, performs actual Import OGraf twice, checks replacement, retains editor conversion differences and saves the exact post-repeat MCP project snapshot.

Then use `node --import tsx scripts/design-kit/imported-render-probe.ts --source-root <absolute-repo> --design <absolute-design> --native-report <absolute-report> --native-report-sha256 <sha256> --retained-runtime <absolute-report-pinned-runtime> --playwright-module <absolute-module> --executable <absolute-chromium> --ui-adoption-report <absolute-UI-report> --ui-adoption-report-sha256 <sha256>`. Add `--dry-check` to verify all inputs without launching a browser. Retain the certified runtime under `design-kit/reports/retained-runtime/<sha256>/graphic-runtime.js`; mutable current dist is rejected. Omit UI report arguments for a pure-import diagnostic.

The rebuild uses the exact actual UI snapshot, production validation/codegen and the artifact-pinned runtime. Full descriptor differences, resource multisets, decoded raster/alpha and immutable original input checks are separate results. Generated rebuilds are diagnostics; certification belongs to the original Studio-exported bytes. Current lower-third32 and breaking-news48 actual UI render pairs are exact while lower-third model parity retains two intermediate width rounds. Compiled import also reports names/authoring groups/guides/constraints/unlocked metadata reconstructed from defaults: keep .ogs as editable source.

### Production boundary rejection and exact file selection

The UI import probe uploads the exact retained package as browser file bytes and verifies the browser-selected SHA twice. This avoids reliance on OS file chooser path handling; failed imports retain screenshot and visible text. These guards do not certify a rebuilt package.

### Render equality does not preserve authoring labels and links

Keep the saved .ogs master for ongoing design work. A recovered .ograf.zip scene is a conversion with explicitly reviewed losses. After package import, resolve layers by preserved IDs and inspect current names before name/semantic queries; do not silently relink tokens or claim live Brand Kit behavior was restored. The compiler omits authoring-only semantics/token links (scene-model Layer documentation), and the importer falls back to text contents or element/index names when no name is compiled.

## Final encoded-output review

For rendered video delivery, use [OUTPUT_QUALITY_WORKFLOW.md](OUTPUT_QUALITY_WORKFLOW.md).
Record logical canvas, capture DPR/actual bitmap, final dimensions/rational FPS/decoded frame
count/duration, codec/quality/pixel format, resampling and exact artifact hashes. Inspect decoded
full-size frames for text/diagonal edges and raster detail. Keep that evidence under the existing
visual/artifact gates; package certification alone does not certify an external MP4. Retain `.ogs`
and disclose authoring metadata losses and external media composition separately.

Read editor connection/latency as described in the skill: heartbeat responsiveness is advisory;
browser operation deadlines and certification readiness remain enforced. A late heartbeat alone
must not be treated as a disconnection or require foregrounding a user's browser.
