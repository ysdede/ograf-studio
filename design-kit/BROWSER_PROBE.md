# Owned headless browser probes

The source-side launcher starts an editor, MCP, and browser for one isolated probe. It checks the
selected ports before launch and records process IDs, logs, and cleanup status. It is a source
harness; it does not use or control an already-open user editor session.

## Permission and provisioning

The owned probe is the supported way for a creative agent to see its own work. A creative agent
**may run it without asking**, and should run it whenever captures, runtime behavior or
certification are required. It never opens a visible window; a visible browser is never required.
Do not ask the operator to open a browser for you, and do not treat "no visible browser" as "no
browser available".

Playwright and Chromium are provisioned automatically into a runtime directory beside the
projects root, so no machine-global cache is used and no manual browser path is needed. The
`--playwright-module` and `--executable` flags stay supported for an explicit runtime, but they are
optional. Through the projects monorepo the whole pipeline is one command:

```text
node ../ograf-projects/tools/ograf.mjs probe --design design-workspaces/<slug>/graphic.design.json --certify
```

## Linux and WSL

This launcher is not Windows-only. On Linux or WSL run it exactly as above; the port checks,
activation locks and process-ownership checks are platform-aware. If the runtime has to fetch
Chromium, the download is pinned to the Playwright version recorded in the runtime metadata and
lands inside the same runtime directory. Chromium also needs the usual system libraries
(`libnss3`, `libatk-1.0`, `libgbm1`, `libasound2` and similar) and disk for the browser build:
provision before a timed run rather than during one.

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
