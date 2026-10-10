# OGraf design-kit — reference material

This directory holds reference documents, templates and examples for OGraf authoring.

**Start here:** `START-HERE.md` in this directory. It gives the order of work.

**Done when:** you have read `START-HERE.md` and it answered your question. If it did not, this file
tells you which document does.

## What this directory is

- It is reference material. You do not read all of it.
- `START-HERE.md` names the documents to read, and when to read each one.
- Read a document only when a step in `START-HERE.md` names it.

## What this directory is NOT

- It is not the workflow. The workflow is `START-HERE.md`.
- It is not a Studio source checkout. This workspace is a staging copy.
- It does not run the Studio command-line tooling.

Three instructions in older revisions of these documents are wrong for this workspace:

| instruction | status here |
| --- | --- |
| "run the helpers from the root of a complete source checkout" | there is no complete checkout here |
| "this is part of the full Studio source checkout" | this is a staging copy |
| run `node_modules\.bin\tsx.cmd scripts/design-kit/cli.ts …` | `node_modules/tsx` is absent, so it cannot run |

Be precise about `scripts/design-kit/`: **it exists**, and it holds 115 files, including `cli.ts`,
`probe-launcher.ts` and `output_quality.py`. It is the Studio source. It cannot run in this
workspace, because `node_modules/` and `tsconfig.json` are absent.

The Studio wrapper `design-kit/templates/project-workspace/tools/ograf.mjs` also cannot run here. It
reads an `ograf-projects.json` file that this workspace does not have, and it shells out to the
source with `tsx`, which is absent.

**Author through the Studio MCP.** `agent-task.md` states that the `ograf.mjs` workflow does not
apply to this task. Do not look for a sibling `ograf-projects` directory. Read `START-HERE.md` for
the MCP path.

## Index

Read a document only when `START-HERE.md` names it in a step.

| document | purpose |
| --- | --- |
| `INDEX.md` | every document in this directory, in one place. Use it to find one. |
| `START-HERE.md` | the order of work. Read this first. |
| `AUTHORING_PROTOCOL.md` | the native operation order and the revision rules |
| `CREATIVE_AGENT_PROMPT.md` | the art-direction constraints |
| `DELIVERY_GUIDE.md` | how to save, export and prove a round trip |
| `BROWSER_PROBE.md` | the headless render, probe and certification run |
| `ACCEPTANCE_LEDGER.md` | the gate list, and how to record each result |
| `DESIGN_REVIEW_CHECKLIST.md` | the review items |
| `CAPABILITIES_AND_LIMITS.md` | which operations are available, and which are not |
| `ELEMENTS_GUIDE.md` | layers and elements |
| `VISUAL_STRUCTURE_GUIDE.md` | composition and layout |
| `TIMELINE_AND_MOTION_GUIDE.md` | timeline, motion and states |
| `DATA_AND_BINDINGS_GUIDE.md` | data fields and bindings |
| `RULES_AND_ACTIONS_GUIDE.md` | rules and actions |
| `generated/FIELD_GUIDE.md` | the generated field reference |
| `PROJECT_WORKSPACE_BOOTSTRAP.md` | the project-root adapters |
| `TYPOGRAPHY_GUIDE.md` | type, fonts and fitting |
| `RUNTIME_CASES.md` | runtime update cases |
| `PAINT_AND_EFFECTS_GUIDE.md` | paint and effects |
| `FEATURE_EVIDENCE_GUIDE.md` | which check proves which claim |
| `EXTERNAL_PROJECTS_GUIDE.md` | binding a portable projects root |
| `SOURCE_SNAPSHOT.md` | what a generated contract is worth before a refresh |
| `templates/` | briefs, review records and operation examples |
| `examples/` | editable inputs for the design-package tools |

## Evidence boundary

Keep these results separate. Do not merge them into one claim:

- a schema or source check;
- editor persistence;
- rendered fidelity;
- playback;
- certification;
- round-trip preservation.

A check proves only what it measured. Attach the source, artifact and execution identity to a claim.
Treat a generated file as reference material until you refresh it against the current state.
