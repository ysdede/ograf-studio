# OGraf project workspace bootstrap template

This folder contains reusable workspace adapters copied from the OGraf projects monorepo. It does not contain personal designs, media, generated reports, or delivery assets.

## Install into a projects repository

Copy these entries to the root of a separate projects repository, preserving their paths:

- The complete `tools/` directory (wrapper, startup, browser runtime, supervisor, stdio bootstrap and tests)
- `.agents/skills/ograf-workspace/SKILL.md`
- `.omp/skills/ograf-workspace/SKILL.md`, `.omp/mcp.json`
- `.codex/config.toml`
- `ograf-projects.json.template` as `ograf-projects.json`
- `AGENTS.md.template` as `AGENTS.md`
- `.gitignore.template` as `.gitignore` (merge its entries with the repository policy rather than replacing existing rules)

Then edit `ograf-projects.json` to match the actual layout and reviewed Studio source baseline. The included default expects the projects repo beside `ograf-studio`. The template configuration records its reviewed source digest. Keep the pin only if it matches the reviewed checkout; bootstrap intentionally refuses source-lock drift. For a different source, perform compatibility review and update the source baseline deliberately.

Run from the projects repository root:

```text
node tools/ograf.mjs bootstrap --studio-source <actual Studio checkout>
node tools/ograf.mjs info
node tools/ograf.mjs doctor
node tools/ograf.mjs check-lock
node --test tools/workspace-context.test.mjs
```

Bootstrap writes the machine-local binding and `.ograf/agent-context.md`; those belong in `.gitignore`. The binding points the adapters at the canonical skill and source design kit. Install Studio dependencies in the Studio checkout with its lockfile before invoking the design CLI. The prepare/start/probe wrappers provision a pinned project-local browser runtime. Both Codex and OMP use the tracked stdio bootstrap.

The projects repository root is the MCP workspace root. A design workspace is a child such as `design-workspaces/<design-name>`; it is the individual design's working directory and must not silently replace the configured repository root. Use `ograf_bootstrap_workspace` to create an unreviewed design directory. Have the calling agent change its cwd to the returned `recommendedCwd`; MCP does not change the editor project or the caller cwd. Preserve root-level source binding and verify MCP health reports the expected projects root.

The adapters route agents to canonical source instructions; they do not certify visual fidelity. Follow the source quality workflow and report numeric/data, visual/motion, runtime, and native save/export gates separately.
