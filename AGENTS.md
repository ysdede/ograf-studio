# OGraf Studio source

This repository owns the editor, runtime, MCP server and native authoring skill. Read CONTRIBUTING.md before source changes. Keep changes focused and validate with npm run verify.

The separate ograf-toolkit repository owns design-kit tools, project templates, projects-root provisioning, the headless browser probe and creative workflow skills. Personal designs and evidence belong in ograf-projects. Resolve both through the projects adapter; do not copy them into Studio.

Native MCP operations do not require toolkit installation. Optional project bootstrap delegates to OGRAF_TOOLKIT_ROOT; OGRAF_WORKSPACE_ROOT identifies the external projects root. Preserve user work and upstream behavior. Keep fork changes in focused commits on the current upstream dev base.

For native graphics work, run `node ../ograf-projects/tools/ograf.mjs info` and `doctor`.
Read the canonical skill and guides at the physical paths printed by that command.
Use `prepare <slug>` for new designs and `start` for existing ones. The source lock and
expected projects baseline must match before authoring. Never refresh locks to hide drift.
Use native tools for certified saves and exports. Keep numeric, data, browser, runtime,
visual and certification results separate. Follow the canonical skill for authoring details.

Provision a projects root and run the headless probe through the toolkit and projects wrapper; see the toolkit's `design-kit/provision-projects.mjs` and `design-kit/BROWSER_PROBE.md`.
