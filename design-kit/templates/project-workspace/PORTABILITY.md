# Portable OGraf workspace

This file tells you how to set up, start and configure a portable OGraf workspace.

**Done when:** both cloned repositories match the reviewed source digest and `node tools/ograf.mjs start` brings up the workspace.

## Steps

- [ ] 1. Enable Git long paths before you clone on Windows.
      - Run: `git config --global core.longpaths true`

- [ ] 2. Clone the customized Studio source.
      - Run: `git clone --branch dev git@github.com:yd-zd/ograf-studio.git ograf-studio`

- [ ] 3. Clone the projects repository as a sibling.
      - Run: `git clone git@github.com:yd-zd/ograf-projects.git ograf-projects`

- [ ] 4. Install the Studio dependencies.
      - Run: `cd ograf-studio`
      - Run: `npm ci`

- [ ] 5. Bootstrap the projects workspace against the Studio source.
      - Run: `cd ../ograf-projects`
      - Run: `node tools/ograf.mjs bootstrap --studio-source ../ograf-studio`
      - Note: The default source binding is `../ograf-studio`.
      - Note: An environment or ignored local binding can override the default binding.
      - Note: The `info` command prints the physical source paths and the binding origin.
      - Note: `tools/ograf.mjs` cannot run in this workspace: `ograf-projects.json` and `node_modules/tsx` are absent.
      - Note: `../ograf-studio` — That path is absent in this workspace.

- [ ] 6. Check the source lock.
      - Run: `node tools/ograf.mjs check-lock`
      - Expect: both repositories match the reviewed source digest in `ograf-projects.json`.
      - Expect: source drift fails readiness.
      - If it fails: review source changes before you update the snapshot and the pin.
      - Note: Moving folders does not recertify historical designs.
      - Note: `ograf-projects.json` — That path is absent in this workspace.

- [ ] 7. Create a new design workspace with `prepare`.
      - Run: `node tools/ograf.mjs prepare <slug>`
      - Note: `prepare` can adopt a folder that contains reference files.
      - Note: `prepare` refuses an initialized workspace.

- [ ] 8. Start or resume the workspace.
      - Run: `node tools/ograf.mjs start`
      - Note: The startup verifies the MCP projects/source identity and the editor source identity.

- [ ] 9. Run the live doctor.
      - Run: `node tools/ograf.mjs doctor --live`
      - Note: A passing doctor does not establish visual fidelity, motion approval or production acceptance.
      - Note: A successful native certification does not establish those either.

- [ ] 10. Confirm the browser runtime.
      - Note: Browser provisioning installs pinned Playwright and Chromium beneath `.runtime` in the projects repository.
      - Note: It does not use an external browser cache.
      - Note: `.runtime` — That path is absent in this workspace.

- [ ] 11. Switch an identified older Studio pair.
      - Run: `tools/start-studio.ps1 -RestartMcp`
      - Note: Preserve its editor work before you switch.
      - Note: `tools/start-studio.ps1` (the file exists only at `design-kit/templates/project-workspace/tools/start-studio.ps1`) — That path is absent in this workspace.

- [ ] 12. Configure the Codex or Oh My Pi client.
      - Note: Codex uses `.codex/config.toml`.
      - Note: Oh My Pi uses `.omp/mcp.json`.
      - Note: Both use the same `ograf-studio` stdio bootstrap and the same tracked skill adapters.
      - Note: The bootstrap starts the verified services and the owned editor before it forwards native tools.
      - Note: Start a fresh session or a reloaded session after you change the configuration.
      - Expect: `.codex/config.toml` resolves in this workspace.
      - Expect: `.omp/mcp.json` resolves in this workspace.

- [ ] 13. Verify the OMP session.
      - Run: `/mcp list`
      - Run: `/mcp test ograf-studio`
      - Run: `/skill:ograf-workspace`
      - Note: Read the canonical instructions as the physical files that `info` prints.
      - Note: Do not traverse `skill://` to find the source contracts.
      - Note: The official OMP configuration is at https://github.com/can1357/oh-my-pi/blob/main/docs/mcp-config.md

- [ ] 14. Run the adapter checks.
      - Run: `node --test tools/*.test.mjs`
      - Note: `tools/*.test.mjs` (the files exist only at `design-kit/templates/project-workspace/tools/`) — That path is absent in this workspace.

- [ ] 15. Keep the local artifacts local.
      - Note: Videos, raw captures, reports and runtime dependencies remain local and ignored.
      - Note: Supply missing media from the preserved originals.

## Absent paths

These paths do not resolve in this workspace. That path is absent in this workspace.

- `../ograf-studio`
- `../ograf-projects`
- `ograf-studio`
- `ograf-projects`
- `ograf-projects.json`
- `tools/ograf.mjs` (the file exists only at `design-kit/templates/project-workspace/tools/ograf.mjs`)
- `tools/start-studio.ps1` (the file exists only at `design-kit/templates/project-workspace/tools/start-studio.ps1`)
- `tools/*.test.mjs` (the files exist only at `design-kit/templates/project-workspace/tools/`)
- `.runtime`
