---
name: ograf-project-workflow
description: Automatically create and initialize an OGraf project from supplied design mockups, start MCP and an editor browser, load the current native authoring contracts, then author, validate, refine and deliver editable OGraf graphics. Use for new-project, mockup-to-OGraf and resume-project requests.
---

# Automated OGraf project workflow

This skill orchestrates the existing OGraf authoring skill and source-derived contract kit. It does not replace them or introduce a scene format.

## Bootstrap without a manual command checklist

1. Locate the projects root from `ograf-projects.json`: this skill is under `<projects>/.agents/skills/ograf-project-workflow`. From the Studio source workspace the sibling projects root is `../ograf-projects`. Run `node <projects>/tools/ograf.mjs info` to resolve the actual roots; do not follow historical `N:` paths in old reports.
2. For a new project, choose a simple lowercase slug from the user's name and execute `node <projects>/tools/ograf.mjs prepare <slug> [--mockup <supplied-file|folder>]...`; repeat `--mockup` for multiple inputs (a folder expands recursively). The command initializes a v3 workspace, copies reference originals, verifies source identity, starts/reuses MCP and connects an owned editor browser when needed. If `design-workspaces/<slug>` already exists but is uninitialized (no `graphic.design.json`), the command adopts that folder without touching its files; with no `--mockup` it then auto-discovers references from `<slug>/mockup/**` and root-level image files. It refuses an initialized, linked or non-directory slot and never overwrites existing scaffold files. To resume an initialized project use `start`; never delete or overwrite a project to retry.
3. For an existing project, preserve its files and execute `node <projects>/tools/ograf.mjs start`. Inspect its AGENTS.md, brief, design, references and latest evidence before changing it.
4. The project MCP configuration uses `tools/mcp-bootstrap.mjs`: a fresh agent session starts services/browser before MCP tool discovery. Existing sessions may need the client's MCP reload once after configuration changes. If native tools are not yet mounted, the shell wrappers remain usable; do not claim tool discovery solely from a config file. Do not bypass client trust or safety approval. Browser-backed operations (capture, strips, measurement, certification) run in the owned headless editor worker that the bootstrap starts and reconnects; never ask the user to open a visible browser, and if the editor is disconnected run `node tools/ograf.mjs start` and retry.
5. Read the canonical `skills/ograf-authoring/SKILL.md`, `design-kit/AUTHORING_PROTOCOL.md`, `design-kit/CREATIVE_AGENT_PROMPT.md`, `design-kit/OUTPUT_QUALITY_WORKFLOW.md` and relevant feature guides from the resolved Studio source root. Read the generated source lock, design-package schema, MCP schemas and field contracts. Preserve exact version/digest; never regenerate locks just to silence drift.

## Proceed from mockups to editable native graphics

- Treat supplied mockups as reference inputs, not flattened native deliverables. Read their actual pixels and identify visible components, hierarchy, masks, fonts, assets and data fields. State whether the user requested exact reconstruction or inspiration. Record inferred dimensions/fonts/motion and missing original resources rather than inventing provenance.
- Fill the generated BRIEF.md and graphic.design.json using current native operation schemas, all twelve domain decisions, asset hashes/licenses, data cases, lifecycle and measurable acceptance checks. The pending ledger does not authorize production acceptance.
- Use the current OGraf MCP tools for scene creation, asset import and revision-checked native operations. Keep user editor projects intact; work in a separately named session. Import resources before referring to returned asset IDs. Keep text, vector geometry and operator bindings editable.
- Validate with `node <projects>/tools/ograf.mjs validate design-workspaces/<slug>/graphic.design.json`. Its report includes the advisory design QA (EBU R 95 title-safe, font floor, contrast, packaged fonts, plus browser stress text when the editor worker is connected); treat warnings as work items and re-run it after every feedback revision.
- Run the owned pipeline from the projects root with `node tools/ograf.mjs probe --design design-workspaces/<slug>/graphic.design.json --certify`. The wrapper provisions/resolves its own Playwright runtime and Chromium; explicit browser flags remain supported. The canonical source launcher owns isolated ports and preserves the user's services.
- Inspect full-size native renders, font fitting, crops, IN/HOLD/UPDATE/OUT, transparent endpoints and runtime updates. Correct visible/model failures and re-run affected checks. Keep distinct evidence for numeric, data, browser, runtime, visual and certification gates.
- If the user requests files, save `.ogs` and export `.ograf.zip` only through certified Studio operations. Keep exact artifact identities and source digest. No handwritten OGraf package, imaginary PASS, silent scope reduction or automatic human-production approval.
- Continue automatically through executable steps. Ask only about material missing design decisions, unavailable required assets, client safety/trust approval or human production approval—not for commands or paths that the workspace tools can resolve.

## End state

Report the workspace and editable/exported output paths, executed checks, reference deviations and remaining approval scope. A completed starter or successful numeric test is not a completed design. Historical evidence remains immutable; new authoring creates new evidence.
