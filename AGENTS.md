# OGraf Studio source

This repository owns the editor, runtime, MCP server and native authoring skill. Read CONTRIBUTING.md before source changes. Keep changes focused and validate with npm run verify.

The separate ograf-toolkit repository owns design-kit tools, project templates and creative workflow skills. Personal designs and evidence belong in ograf-projects. Resolve both through the projects adapter; do not copy them into Studio.

Native MCP operations do not require toolkit installation. Optional project bootstrap delegates to OGRAF_TOOLKIT_ROOT; OGRAF_WORKSPACE_ROOT identifies the external projects root. Preserve user work and upstream behavior. Keep fork changes in focused commits on the current upstream dev base.
