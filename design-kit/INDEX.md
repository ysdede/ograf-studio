# Design-kit index

Every document in this directory, in one place.

This file exists because 24 of these documents were reachable from nowhere. They are not duplicates and they are not stale. Each one is indexed here, so a document that no other file names can still be found.

**Done when:** you can name the document that answers your question.

## Read first

| document                   | use it for                                             |
| -------------------------- | ------------------------------------------------------ |
| `START-HERE.md`            | the order of work for one task. Read this first.       |
| `README.md`                | what this directory is, and what it is not.            |
| `AUTHORING_PROTOCOL.md`    | the native operation order and the revision rules.     |
| `CREATIVE_AGENT_PROMPT.md` | the art-direction constraints for a broadcast graphic. |

## Author the design

Read the guide for each feature the task uses. Read only those guides.

| document                         | use it for                                                                |
| -------------------------------- | ------------------------------------------------------------------------- |
| `VISUAL_STRUCTURE_GUIDE.md`      | the composition, transforms, groups, guides, layer flags and semantics.   |
| `ELEMENTS_GUIDE.md`              | the native element kinds and the authoring surface.                       |
| `TYPOGRAPHY_GUIDE.md`            | the text contract, fitting modes, font rules and typography checks.       |
| `TIMELINE_AND_MOTION_GUIDE.md`   | timelines, motion, lifecycle and retiming.                                |
| `REPETITION_AND_LAYOUT_GUIDE.md` | repeated data, runtime collections, auto-layout, hug sizing and capacity. |
| `DATA_AND_BINDINGS_GUIDE.md`     | data fields, bindings and the required key list.                          |
| `RULES_AND_ACTIONS_GUIDE.md`     | ordered per-layer rules, triggers, conditions and actions.                |
| `PAINT_AND_EFFECTS_GUIDE.md`     | paint kinds, blend modes, gradients, effects and shaders.                 |
| `BRAND_KIT_GUIDE.md`             | the `brandKit`: tokens, palette, typography and bindable targets.         |
| `ASSETS_AND_MEDIA_GUIDE.md`      | assets, fonts and media as native objects.                                |
| `ADVANCED_RENDERING_GUIDE.md`    | advanced render paths and their constraints.                              |
| `UPSTREAM_EFFECTS_GUIDE.md`      | glass panels and shader overlays.                                         |
| `RUNTIME_CASES.md`               | declared runtime update cases for a live graphic.                         |
| `MOCKUP_AUTHORING_PROTOCOL.md`   | turning a generated mockup into a native graphic.                         |
| `FFRAMES_PORTING_GUIDE.md`       | porting an approved fframes prototype to native, with verified recipes.   |

## Verify and deliver

| document                       | use it for                                                                |
| ------------------------------ | ------------------------------------------------------------------------- |
| `OUTPUT_QUALITY_WORKFLOW.md`   | raster and final-output quality.                                          |
| `DESIGN_REVIEW_CHECKLIST.md`   | the completeness review before delivery.                                  |
| `ACCEPTANCE_LEDGER.md`         | the linked evidence ledger, and how to record each gate.                  |
| `FEATURE_EVIDENCE_GUIDE.md`    | how to fill the family decisions, and which check proves which claim.     |
| `DELIVERY_GUIDE.md`            | the save, certify, export and round-trip sequence.                        |
| `BROWSER_PROBE.md`             | the owned headless browser probe.                                         |
| `tools/README.md`              | the five verification tools. These run in this workspace.                 |
| `CONNECTION_AND_READINESS.md`  | the connected-workspace readiness diagnostic.                             |
| `REPLAY_DESIGN_INPUT_GUIDE.md` | replaying a retained native design input.                                 |
| `MOCKUP_AUTHORING_PROTOCOL.md` | what a mockup is worth, and what it is not.                               |
| `REFERENCE_AUTHORITY_GUIDE.md` | which reference wins when two references conflict.                        |
| `OFFICIAL_STANDARD.md`         | the official OGraf standard and the Studio boundary.                      |
| `FIELD_AND_ASSET_INTENT.md`    | the intent an `assets[]` entry and a `fieldIntents[]` entry must declare. |

## Boundaries and setup

| document                                     | use it for                                                        |
| -------------------------------------------- | ----------------------------------------------------------------- |
| `CAPABILITIES_AND_LIMITS.md`                 | what is available and what is not, before you claim a capability. |
| `SOURCE_SNAPSHOT.md`                         | what the generated source lock covers, and what it does not.      |
| `EXTERNAL_PROJECTS_GUIDE.md`                 | how a full Studio checkout binds an external projects root.       |
| `PROJECT_WORKSPACE_BOOTSTRAP.md`             | installing the workspace adapters into a projects repository.     |
| `templates/project-workspace/README.md`      | the workspace adapter template.                                   |
| `templates/project-workspace/PORTABILITY.md` | making a workspace portable across machines.                      |

## Compiled-field decisions

These six records state the proposed compiled status and the evidence for each compiled field. They are decision records, not procedures. Each one is marked as a draft.

| document                              | use it for                                       |
| ------------------------------------- | ------------------------------------------------ |
| `GRAPHIC_FIELD_DECISION_DRAFT.md`     | the 18 `CompiledGraphicDescriptor` fields.       |
| `LAYER_FIELD_DECISION_DRAFT.md`       | the `CompiledLayer` fields.                      |
| `COLLECTION_FIELD_DECISION_DRAFT.md`  | the runtime collection fields and paint order.   |
| `LIFECYCLE_FIELD_DECISION_DRAFT.md`   | the 19 lifecycle fields.                         |
| `BINDING_FIELD_DECISION_DRAFT.md`     | `CompiledLayerBinding` and the font fields.      |
| `VISUAL_RULE_FIELD_DECISION_DRAFT.md` | the compiled visual-rule contract.               |
| `COMPILED_FIELD_COVERAGE_GUIDE.md`    | how to review a compiled field and its decision. |

## Generated, machine-readable

These files are generated. Treat one as reference material until you refresh it.

| document                       | use it for                                                       |
| ------------------------------ | ---------------------------------------------------------------- |
| `generated/FIELD_GUIDE.md`     | every native operation, its fields and its type constraints.     |
| `generated/EVIDENCE_MATRIX.md` | the source evidence and coverage status for each feature family. |

## Worked examples

| document                                            | use it for                                              |
| --------------------------------------------------- | ------------------------------------------------------- |
| `examples/README.md`                                | the two kinds of example material in this kit.          |
| `examples/civic-live-101/README.md`                 | a 13-asset native end-to-end test.                      |
| `examples/civic-live-101/BRIEF.md`                  | its requirements and its stated limits.                 |
| `examples/civic-live-101/MEDIA_GUIDE.md`            | placing a preview background, a local clip and a still. |
| `examples/harbor-sf102/README.md`                   | 17 graphics and one editable overview.                  |
| `examples/harbor-sf102/BRIEF.md`                    | its contents and what it does not claim.                |
| `examples/harbor-sf102/prompts/imagegen-prompts.md` | the prompts that rebuild the SF102 raster plates.       |

## Templates

| document                                        | use it for                                            |
| ----------------------------------------------- | ----------------------------------------------------- |
| `templates/mockup-and-native-brief.template.md` | the fillable brief for one graphic.                   |
| `templates/reference-review.template.md`        | the fillable reference review for one design package. |
| `templates/CLIP_REVEAL_RECIPE.md`               | one worked clip-reveal effect, step by step.          |

## Execution prerequisites

For measured DOM spacing and full-copy text checks, read
[BROWSER_LAYOUT_GUIDE.md](BROWSER_LAYOUT_GUIDE.md). It supplements native numeric checks.

Run `node tools/ograf.mjs info` and `doctor` from the bound projects root. Source helpers run
from a complete Studio checkout after `npm ci`. The template adapter is provisioning material;
use the installed projects-root adapter. Run `doctor --live` before live MCP operations.
Media helper commands require their declared tools, such as ffmpeg; check them on the host.
Do not infer missing dependencies or tool prefixes from a benchmark snapshot.

## Execution prerequisites

Run `node tools/ograf.mjs info` and `doctor` from the bound projects root. Source helpers run
from a complete Studio checkout after `npm ci`. The template adapter is provisioning material;
use the installed projects-root adapter. Run `doctor --live` before live MCP operations.
Media helper commands require their declared tools, such as ffmpeg; check them on the host.
Do not infer missing dependencies or tool prefixes from a benchmark snapshot.
