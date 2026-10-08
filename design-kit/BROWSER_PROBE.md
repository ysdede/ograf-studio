# Owned headless browser probes

The source-side launcher starts an editor, MCP, and browser for one isolated probe. It checks the
selected ports before launch and records process IDs, logs, and cleanup status. It is a source
harness; it does not use or control an already-open user editor session.

Run from the root of a complete Studio checkout with dependencies installed:

```powershell
node --import tsx scripts/design-kit/probe-launcher.ts `
  --playwright-module '<absolute Playwright module path>' `
  --executable '<absolute browser executable path>'
```

For a design-package probe, pass an absolute JSON file under
`<projects-root>/design-workspaces`:

```powershell
node --import tsx scripts/design-kit/probe-launcher.ts `
  --playwright-module '<absolute Playwright module path>' `
  --executable '<absolute browser executable path>' `
  --design '<absolute projects-root>/design-workspaces/<project>/<design>.json' `
  --frames 0,24,48
```

`--frames` requires `--design`; frame values must be unique non-negative integers within the
native duration. Add `--certify` only when the live browser/editor certification gate is intended.
`--expect-transparent` is available only with both `--design` and `--certify`, and accepts the
phase names supported by the native probe. The launcher requires distinct MCP and editor ports;
defaults are 4319 and 5174. It excludes the usual interactive service ports 4318 and 5173.

The launcher uses `OGRAF_PROJECTS_ROOT` when set and otherwise follows the source helper's
project-root resolution. Keep input and generated project data within that configured root. It
prints the temporary log directory, child process IDs, and cleanup result at completion. Preserve
those logs with the exact input package and source identity when recording evidence. A successful
process exit alone is not visual approval, runtime coverage, or a certification claim.
