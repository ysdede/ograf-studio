# OGraf Studio source

This repository owns the editor, runtime, MCP server and native authoring skill. Read CONTRIBUTING.md before source changes. Keep changes focused and validate with npm run verify.

The separate ograf-toolkit repository owns design-kit tools, project templates and creative workflow skills. Personal designs and evidence belong in ograf-projects. Resolve both through the projects adapter; do not copy them into Studio.

Native MCP operations do not require toolkit installation. Optional project bootstrap delegates to OGRAF_TOOLKIT_ROOT; OGRAF_WORKSPACE_ROOT identifies the external projects root. Preserve user work and upstream behavior. Keep fork changes in focused commits on the current upstream dev base.

## Provision or update a projects root

`design-kit/templates/project-workspace/` holds the tracked adapters for a projects root. Never
copy an existing projects checkout by hand and never commit one into this repository. Provision a
fresh, isolated root:

```text
node design-kit/provision-projects.mjs <target-directory>
```

Then bring an older root up to this Studio's adapters without touching the creative work inside it:

```text
node design-kit/provision-projects.mjs --update <target-directory>
```

Update replaces only files it installed and that nobody has edited since; a locally changed adapter
is reported as a conflict instead of being overwritten. Give each sandbox or parallel workspace its
own root, so one job's project state cannot reach another's.

For native graphics work, run `node ../ograf-projects/tools/ograf.mjs info` and `doctor`.
Read the canonical skill and guides at the physical paths printed by that command.
Use `prepare <slug>` for new designs and `start` for existing ones. The source lock and
expected projects baseline must match before authoring. Never refresh locks to hide drift.
Use native tools for certified saves and exports. Keep numeric, data, browser, runtime,
visual and certification results separate. Follow the canonical skill for authoring details.

## Headless browser

Save, export, certification and captures need a connected editor, but not a *visible* one. The
owned headless probe starts its own editor, MCP and browser, and a creative agent may run it
without asking the operator. Provisioning is automatic (Playwright and Chromium land in the
projects runtime directory; no machine-global cache, no manual browser path). Run it through the
sibling projects monorepo:

```text
node ../ograf-projects/tools/ograf.mjs probe --design <design.json> --certify
```

Read `design-kit/BROWSER_PROBE.md` before a first run. A missing or invisible browser is never a
valid blocker.
