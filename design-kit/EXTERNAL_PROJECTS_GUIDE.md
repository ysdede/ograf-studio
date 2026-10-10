# OGraf Studio external projects root

This file describes how a full Studio checkout binds an external projects root.

**This workspace is a staging copy. It has no sibling projects root.**

**Done when:** the projects root is bound, and every project path stays inside its canonical root.

## Steps

- [ ] 1. Treat the resolved physical path as authoritative.
      - The bootstrap configuration binds a projects workspace to a Studio source checkout.
      - The resolved physical path can vary by machine.
      - Treat that resolved path as authoritative, not a copied example path.
      - If it fails: an explicit projects-root setting must resolve to an existing absolute directory.

- [ ] 2. Do not treat this workspace as a projects root.
      - This workspace is a staging copy.
      - It has no sibling projects root.
      - The `ograf.mjs` workflow does not apply in this workspace.
      - The wrappers and commands below belong to a complete Studio checkout.
      - If it fails: do not run `ograf.mjs` here.

- [ ] 3. Keep Studio source and creative project files in separate roots.
      - Studio source owns the OGraf application and MCP code.
      - It owns the installed Node dependencies, the authoring contracts and skills, the source locks, and the scripts.
      - Run source scripts from this checkout.
      - The projects root owns the creative workspaces, briefs, native designs, project assets, mockups, selected deliverables, and runtime evidence or reports.

- [ ] 4. Bind the projects root with the bootstrap templates.
      - For a new projects repository, use the reusable workspace bootstrap templates.
      - Read [PROJECT_WORKSPACE_BOOTSTRAP.md](PROJECT_WORKSPACE_BOOTSTRAP.md).
      - Expect: the bootstrap binds the projects workspace to the Studio source checkout.

- [ ] 5. Set the two root variables explicitly.
      - `OGRAF_PROJECTS_ROOT` selects the root for project, design, and media inputs.
      - `OGRAF_WORKSPACE_ROOT` selects the MCP root for native saves and exports.
      - The project wrappers set both variables explicitly.
      - Project-relative design and media references resolve under the projects root.
      - Native saves and exports stay inside their configured roots.

- [ ] 6. Run the projects-root wrappers when a projects root exists.
      - Use the projects root's `tools/ograf` and `tools/start-studio` wrappers when available.
      - These wrappers run the design-kit implementation from the bound Studio source.
      - From that root, run these commands:
      - Run:
        ```powershell
        node .\tools\ograf.mjs info
        node .\tools\ograf.mjs check-lock
        node .\tools\ograf.mjs init my-next-design
        node .\tools\ograf.mjs validate .\design-workspaces\my-next-design\graphic.design.json
        node .\tools\ograf.mjs probe --design .\design-workspaces\my-next-design\graphic.design.json --certify
        .\tools\start-studio.ps1
        ```
      - `tools/ograf` does not resolve in this workspace. That path is absent in this workspace.
      - `tools/start-studio` does not resolve in this workspace. That path is absent in this workspace.
      - `ograf.mjs` cannot run here. It reads an `ograf-projects.json` file that this workspace does not have.
      - `node_modules/tsx` is absent, so `ograf.mjs` cannot execute its TypeScript.
      - The command paths under `design-workspaces` are absent in this workspace.
      - If it fails: confirm the MCP server identity and the reported root before you treat it as ready.

- [ ] 7. Restart an MCP only when you switch a server to the configured projects root.
      - Confirm the server identity and the reported root before you treat it as ready.
      - Editor and MCP source plus runtime dependencies remain in Studio source.
      - Project data and outputs remain in the projects root.
      - Follow [BROWSER_PROBE.md](BROWSER_PROBE.md) for browser module, executable, and certification scope.

- [ ] 8. Keep generated workspaces and reports in their place.
      - Keep generated workspaces under `design-workspaces/<slug>`.
      - Keep probe reports under `design-kit/reports`.
      - Keep project workspaces as direct children of `design-workspaces`.
      - `design-workspaces` does not resolve in this workspace. That path is absent in this workspace.
      - `design-kit/reports` does not resolve in this workspace. That path is absent in this workspace.
      - If it fails: keep the workspace under the configured projects root.

- [ ] 9. Handle an absent projects-root binding.
      - When either variable is absent, direct source-checkout commands retain their compatibility default.
      - Old connected workspaces without an explicit projects-root binding retain their established behavior.
      - This fallback supports development and migration.
      - A resolved path is not automatically validated, saved, or certified.

- [ ] 10. Keep every authoring and export path inside its canonical root.
      - The source identity remains the bound Studio checkout.
      - Contracts, scripts, and dependency resolution do not move into the projects root.
      - An explicit projects-root setting must resolve to an existing absolute directory.
      - Authoring and export paths must remain inside the configured canonical roots.
      - Symlink and junction escapes are rejected.
      - If it fails: reject the escape and rebind the canonical root.

- [ ] 11. Manage project contents and Git.
      - Use `design-workspaces/<slug>` for a self-contained active design.
      - A self-contained design holds the brief and reference interpretation, the native design JSON, and the source assets.
      - It also holds the generated package outputs and the linked evidence.
      - Keep reusable visual references and source kits in `mockups`.
      - Catalogue selected approved deliverables under `outputs`.
      - Large source videos and raw runtime reports can stay on disk.
      - Git ignores those large files. Ignore rules do not delete files.
      - Version lightweight source designs, briefs, required small assets, and selected deliverables intentionally.
      - Inspect ignored status before you assume media was committed.
      - `mockups` does not resolve in this workspace. That path is absent in this workspace.
      - `outputs` does not resolve in this workspace. That path is absent in this workspace.

- [ ] 12. Keep historical evidence immutable.
      - A move preserves bytes only when the copy or move and the hash checks prove it.
      - A move does not update the absolute paths embedded in raw reports.
      - A move does not change the original source digest.
      - A move does not re-certify a design.
      - Keep historical reports and acceptance records byte-for-byte.
      - Use a migration map to relate old paths to new roots.
      - Never edit an old report to make it look like a new-root run.
      - If the current source, paths, runtime, or design need fresh acceptance, run a new probe.
      - Retain that new probe as a new report.
      - Relocation and recertification are different events.

- [ ] 13. Use the source-connected bootstrap utility only in a full checkout.
      - The source-connected bootstrap utility is `scripts/design-kit/workspace-cli.ts`.
      - `scripts/design-kit/workspace-cli.ts` exists, but it cannot execute here.
      - `node_modules/tsx` is absent, so the TypeScript tooling cannot run.
      - For browser capture, certification, and report semantics, read [BROWSER_PROBE.md](BROWSER_PROBE.md).
