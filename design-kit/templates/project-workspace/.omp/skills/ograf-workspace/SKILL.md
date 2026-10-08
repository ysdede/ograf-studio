---
name: ograf-workspace
description: Port reference designs and author editable OGraf Studio broadcast graphics from this projects workspace using the source-grounded authoring skill, native MCP operations and measured verification.
---

# OGraf projects workspace

Find the ancestor containing `ograf-projects.json`. Run `node tools/ograf.mjs info` and
`node tools/ograf.mjs doctor` from that directory. If unbound after relocation, run
`node tools/ograf.mjs bootstrap --studio-source <actual Studio checkout>` first.

Open the canonical skill and required guide files by the absolute filesystem paths printed
by `info` or `.ograf/agent-context.md`. Read the canonical `ograf-authoring` skill, authoring
protocol, creative-agent prompt, external-projects guide and output-quality workflow.
Those source files hold the maintained workflow; this adapter does not duplicate it.
Do not resolve `../../design-kit` against this adapter or through `skill://` traversal.

Run the harness through `tools/ograf.mjs`. Source/dependencies/contracts stay in the Studio
checkout; designs, assets, saves/exports and reports stay in this projects root. Root diagnostics
are prerequisites, not a visual-quality PASS. Require a matching source lock, numeric/data
verification, rendered visual/motion inspection, runtime checks and certified native save/export.
Keep the six gate claims separate. Never hand-write `.ogs` or playout ZIPs.

For Oh My Pi use `/mcp list` and `/mcp test ograf-studio` to confirm `.omp/mcp.json` discovery.
Use prepare/start for automatic source-checked service and browser readiness. The shared stdio bootstrap connects the owned editor before native tool discovery. Read the sibling ograf-project-workflow skill for orchestration.
