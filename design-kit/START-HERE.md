# Start here — Studio source and creative projects

This kit belongs to the Studio source checkout. Creative work belongs to a separate projects
root. Resolve both roots from the installed projects adapter; do not infer them from old chats
or a benchmark's staging copy.

## 1. Establish the workspace

Read the applicable `AGENTS.md`. From the projects root run:

```text
node tools/ograf.mjs info
node tools/ograf.mjs doctor
node tools/ograf.mjs check-lock
```

If readiness fails, inspect the reported source path, dependency state, drift and expected pin.
Do not refresh a lock or historical design target merely to silence drift. Source helpers require
the complete Studio checkout and its dependencies (`npm ci` there).

Use `node tools/ograf.mjs prepare <slug>` for a new design or `node tools/ograf.mjs start` for
existing work. For a fresh isolated projects root, run Studio's
`node design-kit/provision-projects.mjs <target-directory>`. Do not clone another design workspace
by copying its machine configuration.

## 2. Read the actual brief and discover tools

Use the user's task and the project's `BRIEF.md` as requirements. A benchmark may supply an
`agent-task.md`; it is an optional task input, not a universal dependency. Record required data
keys, states, deliverable names and acceptance checks without inventing replacements.

Read `skills/ograf-authoring/SKILL.md` in the resolved physical source path, then
`AUTHORING_PROTOCOL.md`, `CREATIVE_AGENT_PROMPT.md` and relevant family guides in `INDEX.md`.
Discover the MCP names exposed by the current client. Server/client prefixes vary. The native
names include `ograf_get_capabilities`, `ograf_query_scene`, `ograf_apply_operations` and
`ograf_capture`; never invent a render tool or copy another client's doubled prefix.

Run `node tools/ograf.mjs doctor --live` before live MCP work. Verify source/projects identity
and editor readiness independently. A headless owned editor is valid; a visible browser is not
a prerequisite for automated certification.

## 3. Author and verify

Inspect before editing. Use native revision-checked operations and stable returned IDs.
Keep text, geometry, fields and bindings editable. Use dry-run for destructive batches and re-read
state after a revision conflict. Never hand-write native `.ogs` or `.ograf.zip` artifacts.

Validate the filled design with `node tools/ograf.mjs validate <design.json>`. Use the owned
pipeline when captures, runtime checks or certification are needed:

```text
node tools/ograf.mjs probe --design design-workspaces/<slug>/graphic.design.json --certify
```

Read `BROWSER_PROBE.md` for prerequisites and scope. Keep numeric/data, browser captures,
runtime replay, native certification and human visual/motion review separate. A schema PASS or
certified artifact does not establish visual fidelity. Preserve original reports and hashes.

## 4. Deliver with explicit status

Use certified native save/export tools for requested deliverables. Report exact file paths,
source/artifact identities, completed checks, blocked or pending gates and the next review step.
Follow `DELIVERY_GUIDE.md`; do not call a partial probe or an unreviewed picture production-ready.
