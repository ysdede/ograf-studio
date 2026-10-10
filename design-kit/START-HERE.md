# START HERE — the OGraf task path

Read this file first. It gives one order of work. Each step states what to run, the result to expect,
and what to do when it fails.

**This file is the same in every task. The task's own facts live in `agent-task.md`.**
Read a fact from there. Never read it from this file, and never read it from memory.

**Done when:** the files named in `agent-task.md` exist in the workspace, and every gate that
`agent-task.md` names reports nothing.

## Step 0 — Read the contract before you design anything

- [ ] 0.1 Open `agent-task.md`. Read the sections `## Required behavior` and `## Completion contract`.
      - Expect: the data keys, the state names, the gate names and the deliverable names.
      - Write all four lists down. Copy them character for character.
- [ ] 0.2 Confirm the data keys from `agent-task.md`.
      - Each key must exist as a data field with a binding.
      - If it fails: a renamed or "equivalent" key set does not satisfy the contract. Add the keys.
- [ ] 0.3 Confirm the state names from `agent-task.md`.
      - Author each state the contract names. Do not invent a state and do not drop one.
- [ ] 0.4 Confirm the deliverable names from `agent-task.md`.
      - Copy each name character for character, including the prefix number.
      - If it fails: the check reads the contract's names and finds nothing else. A correct design
        saved under a creative name scores zero.

> **The data keys, the state names and the file names are fixed. Only the content is yours.**

## Step 1 — Discover the MCP tools before you call one

- [ ] 1.1 Call the `mcp` tool once with `{"server": "ograf"}`.
      - Expect: the exact list of Studio tool names.
- [ ] 1.2 Note the naming rule. The harness prefixes every Studio tool with the server name.
      - Studio's `ograf_save_project` is called as `ograf_ograf_save_project`.
      - Call a tool as `mcp({"tool": "<exact name>", "server": "ograf", "args": {...}})`.
      - If it fails: **do not guess a name.** A wrong name is the most common way this task fails.

## Step 2 — Bootstrap the workspace

- [ ] 2.1 Call `ograf_ograf_bootstrap_workspace` with a `name`.
      - Expect: a path under `design-workspaces/<name>/`.
      - Work inside that directory. Do not choose another directory.
- [ ] 2.2 Call `ograf_ograf_get_capabilities`.
      - Expect: the operations this Studio supports.
      - Read it before you author. Do not assume an operation exists.

## Step 3 — Author the graphic through the MCP

- [ ] 3.1 Read `skills/ograf-authoring/SKILL.md`. Read all of it.
- [ ] 3.2 Read `design-kit/AUTHORING_PROTOCOL.md`.
- [ ] 3.3 Read `design-kit/CREATIVE_AGENT_PROMPT.md` and apply its art-direction constraints.
- [ ] 3.4 Author every element through the MCP:
      `ograf_ograf_apply_operations`, `ograf_ograf_query_scene`, `ograf_ograf_measure_text`,
      `ograf_ograf_render_frame`.
- [ ] 3.5 Keep text, vector geometry and bindings editable and independently operable.
- [ ] 3.6 Do not hand-write `.ogs` JSON. Do not assemble the `.ograf.zip` yourself.
      - A hand-built package is not an authored graphic. It counts as a failed delivery.
- [ ] 3.7 Do not modify the Studio application or its validation code. Do not substitute an external
      browser mockup for the Studio project.

## Step 4 — Clear every gate the contract names

- [ ] 4.1 Read the gate names from `agent-task.md`. Run each one.
      - If the contract names `broadcastLint`: the flag defaults to OFF, so a validation without it
        tells you nothing about that gate. Call `ograf_ograf_validate_project` with
        `broadcastLint: true`.
      - If it fails: a gate the contract names GATES delivery. It overrides the tool's own hint that
        its checks are non-gating.
- [ ] 4.2 Clear **every** warning each gate reports.
      - If the contract names `broadcastLint`: the lint composites each text layer against a neutral
        matte on purpose. An overlay may sit over any feed, so a backing elsewhere in the composition
        does not clear the warning. Arguing the layer is legible in place does not clear it either.
        Give each text layer its own backing. Re-run until the lint reports nothing.
- [ ] 4.3 Exercise the runtime actions the contract names, where the Studio supports them.
- [ ] 4.4 Test the extremes the contract names.
      - If the contract names none: test a long text value and a high numeric value.
      - Expect: no overlap, no disappearance, no silent clip. Use a fit and wrap policy, not type
        compression.

## Step 5 — Look at the frames

- [ ] 5.1 Render and inspect at least five frames with `ograf_ograf_render_frame`:
      - one entrance frame, one hold frame per state the contract names, and one exit frame.
- [ ] 5.2 Look at each frame. Do not infer a render from a file size.
      - A graphic that fails on load renders a blank frame. A blank frame looks like a still.
      - If a frame is blank: fix the cause. Render it again.
- [ ] 5.3 Check the transparency with the workspace tool. Run:
      `node design-kit/tools/verify-alpha.mjs --image <frame.png> --expect any-transparent`
      - Expect: a histogram, and a non-zero exit when the frame is fully opaque.
      - The clearing state must return the whole overlaid area to transparent. This proves it.
      - If it reports the frame as opaque by definition: the image has no alpha channel. That is a
        defect in the export, not in the tool.
- [ ] 5.4 Compare two renders when you change the design. Run:
      `node design-kit/tools/verify-render-pair.mjs --a <before.png> --b <after.png>`
      - Expect: a differing-pixel count. Use it to confirm a change changed what you meant to change.
- [ ] 5.5 Confirm the states share a recognizable anchor.
      - The transition must feel authored and spatially continuous.
      - Do not stack a second rectangle on the first.

## Step 6 — Deliver the files

- [ ] 6.1 Call `ograf_ograf_save_project` for the `.ogs` file. Use the contract's exact name.
- [ ] 6.2 Call `ograf_ograf_certify_project`.
- [ ] 6.3 Call `ograf_ograf_export_package` for the `.ograf.zip`. Use the contract's exact name.
- [ ] 6.4 Write the report as the contract's `.md` name.
      - State the actual QA results, the source and output paths, the bindings, the tested
        transitions, and any limitation. Include the preview captures.
- [ ] 6.5 Read the file names from the contract again. Do not read them from memory.
- [ ] 6.6 Confirm each file exists at the path you intended.
      - Run: `ls -l` on each path.
- [ ] 6.7 Report every gate you could not run as blocked.
      - Never claim a PASS you did not execute. A passing validation is not a delivery.

## Step 7 — Know what does not apply here

- [ ] 7.1 Do not run `ograf.mjs` commands. Do not use the upstream projects-workspace tooling.
      - The Studio source is at `scripts/design-kit/`. It cannot run here: `node_modules/tsx` is absent.
      - `agent-task.md` states that the `ograf.mjs` workflow does not apply to this task.
      - Author through the MCP.
- [ ] 7.2 Do not look for a sibling `ograf-projects` directory or an `ograf-projects.json` file.
      - This workspace is a staging copy. Those paths belong to a full Studio checkout.
- [ ] 7.3 Consult the kit only when a step above names a document.

## Reference documents

Read a document only when a step above names it.

| document | read it for |
| --- | --- |
| `AUTHORING_PROTOCOL.md` | the native operation order and the revision rules |
| `CREATIVE_AGENT_PROMPT.md` | the art-direction constraints |
| `CAPABILITIES_AND_LIMITS.md` | which operations are available, and which are not |
| `DESIGN_REVIEW_CHECKLIST.md` | the review items |
| `ACCEPTANCE_LEDGER.md` | the gate list, and how to record each result |
| `DELIVERY_GUIDE.md` | save, certify, export and round-trip evidence |
| `BROWSER_PROBE.md` | the headless render and certification run |
| `ELEMENTS_GUIDE.md` | layers and elements |
| `VISUAL_STRUCTURE_GUIDE.md` | composition and layout |
| `TIMELINE_AND_MOTION_GUIDE.md` | timeline, motion and states |
| `DATA_AND_BINDINGS_GUIDE.md` | data fields and bindings |
| `RULES_AND_ACTIONS_GUIDE.md` | rules and actions |
| `generated/FIELD_GUIDE.md` | the generated field reference |
| `PROJECT_WORKSPACE_BOOTSTRAP.md` | the project-root adapters |
| `tools/README.md` | the verification tools: alpha, render pair, video, showcase, probe batch |
| `TYPOGRAPHY_GUIDE.md` | type, fonts and fitting |
| `RUNTIME_CASES.md` | runtime update cases |
| `PAINT_AND_EFFECTS_GUIDE.md` | paint and effects |
| `FEATURE_EVIDENCE_GUIDE.md` | which check proves which claim |
