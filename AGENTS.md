# OGraf Studio source

This checkout owns the editor, MCP server, canonical authoring skill and design-kit contracts.
Read CONTRIBUTING.md before source changes. Keep designs and run outputs in the sibling
ograf-projects checkout. Preserve existing work and upstream features.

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
