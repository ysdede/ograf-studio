# OGraf Studio external projects root

Keep Studio source and creative project files in separate roots. The bootstrap configuration binds a projects workspace to a Studio source checkout; its resolved physical path can vary by machine. Treat that resolved path, not a copied example path, as authoritative.

| Root          | Owns                                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Studio source | OGraf application and MCP code, installed Node dependencies, authoring contracts and skills, source locks, and scripts. Run source scripts from this checkout. |
| Projects root | Creative workspaces, briefs, native designs, project assets, mockups, selected deliverables, and runtime evidence or reports.                                  |

The projects-root wrappers run the design-kit implementation from the bound Studio source while setting `OGRAF_PROJECTS_ROOT` and `OGRAF_WORKSPACE_ROOT` explicitly. Project-relative design and media references resolve under the projects root; native saves and exports are confined to their configured roots. Keep generated workspaces under `design-workspaces/<slug>` and probe reports under `design-kit/reports`.

For a new projects repository, use the reusable [workspace bootstrap templates](PROJECT_WORKSPACE_BOOTSTRAP.md).

## Start and use the wrappers

Use the projects root's `tools/ograf` and `tools/start-studio` wrappers when available. From that root, the typical commands are:

```powershell
node .\tools\ograf.mjs info
node .\tools\ograf.mjs check-lock
node .\tools\ograf.mjs init my-next-design
node .\tools\ograf.mjs validate .\design-workspaces\my-next-design\graphic.design.json
node .\tools\ograf.mjs probe --design .\design-workspaces\my-next-design\graphic.design.json --certify
.\tools\start-studio.ps1
```

Follow [BROWSER_PROBE.md](BROWSER_PROBE.md) for browser module, executable, and certification scope. Restart an MCP only when switching an identified OGraf server to the configured projects root. Confirm the server identity and reported root before treating it as ready. Editor and MCP source plus runtime dependencies remain in Studio source; project data and outputs remain in the projects root.

## Defaults and compatibility

`OGRAF_PROJECTS_ROOT` selects the root for project, design, and media inputs. `OGRAF_WORKSPACE_ROOT` selects the MCP root for native saves and exports. The project wrappers set both explicitly. When either is absent, direct source-checkout commands retain their compatibility default; old connected workspaces without an explicit projects-root binding retain their established behavior. This fallback supports development and migration. A path resolving successfully does not mean its contents are validated, saved, or certified.

The source identity remains the bound Studio checkout: contracts, scripts, and dependency resolution do not move into the projects root. An explicit projects-root setting must resolve to an existing absolute directory. Authoring and export paths must remain inside configured canonical roots; symlink and junction escapes are rejected. Keep project workspaces as direct children of `design-workspaces` and reports under `design-kit/reports`.

## Project contents and Git

Use `design-workspaces/<slug>` for a self-contained active design: brief and reference interpretation, native design JSON, source assets, generated package outputs, and linked evidence. Keep reusable visual references and source kits in `mockups`; catalogue selected approved deliverables under `outputs`. Large source videos and raw runtime reports may remain on disk while Git ignores them. Ignore rules do not delete files. Version lightweight source designs, briefs, required small assets, and selected deliverables intentionally; inspect ignored status before assuming media was committed.

## Historical evidence is immutable

A move preserves bytes only when the copy or move and hash checks prove it. It does not update absolute paths embedded in raw reports, change the original source digest, or re-certify a design. Keep historical reports and acceptance records byte-for-byte; use a migration map to relate old paths to new roots. Never edit an old report to make it look like a new-root run. If the current source, paths, runtime, or design need fresh acceptance, run a new probe and retain it as a new report. Relocation and recertification are different events.

The source-connected bootstrap utility is `scripts/design-kit/workspace-cli.ts`. For browser capture, certification, and report semantics, see [BROWSER_PROBE.md](BROWSER_PROBE.md).
