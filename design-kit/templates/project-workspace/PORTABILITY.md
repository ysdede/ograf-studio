# Portable OGraf workspace

Clone the customized source and projects as siblings. On Windows enable Git long paths before cloning.

```powershell
git config --global core.longpaths true
git clone --branch dev git@github.com:yd-zd/ograf-studio.git ograf-studio
git clone git@github.com:yd-zd/ograf-projects.git ograf-projects
cd ograf-studio
npm ci
cd ../ograf-projects
node tools/ograf.mjs bootstrap --studio-source ../ograf-studio
node tools/ograf.mjs check-lock
node tools/ograf.mjs start
node tools/ograf.mjs doctor --live
```

The default source binding is ../ograf-studio. An environment or ignored local binding can override it; info prints the physical source paths and binding origin. Both repositories must match the reviewed source digest in ograf-projects.json. Source drift fails readiness. Review source changes before updating the snapshot and pin. Moving folders does not recertify historical designs.

Use prepare <slug> for new work and start to resume. Prepare can adopt a folder containing reference files, but refuses an initialized workspace. Browser provisioning installs pinned Playwright and Chromium beneath .runtime in the projects repository. It does not use an external browser cache. Startup verifies MCP projects/source identity and editor source identity. To switch an identified older Studio pair, use tools/start-studio.ps1 -RestartMcp after preserving its editor work.

Codex uses .codex/config.toml; Oh My Pi uses .omp/mcp.json. Both use the same ograf-studio stdio bootstrap and tracked skill adapters. The bootstrap starts the verified services and owned editor before forwarding native tools. Start a fresh or reloaded session after configuration changes. In OMP run /mcp list and /mcp test ograf-studio, then /skill:ograf-workspace. Read canonical instructions as physical files printed by info; do not traverse skill:// to find source contracts.

Videos, raw captures, reports and runtime dependencies remain local and ignored. Supply missing media from preserved originals. Run node --test tools/*.test.mjs for adapter checks. A passing doctor or successful native certification does not establish visual fidelity, motion approval or production acceptance.

Official OMP configuration: https://github.com/can1357/oh-my-pi/blob/main/docs/mcp-config.md
