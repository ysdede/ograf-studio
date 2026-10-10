# Owned headless browser probes

This file describes the owned headless browser probe: its operation, its inputs and its expected result.

**Done when:** you measured the requested frames and recorded the log directory as evidence.

## Steps

- [ ] 1. Never infer a render from its file size.
      - Look at the frame itself. A file size is not a measurement.
- [ ] 2. A render is not a result until it is measured.
      - Measure the render before you report it as a result.
- [ ] 3. A graphic that throws on load renders a BLANK frame that looks like a plausible still.
      - If a frame is BLANK: fix the cause. Render it again.
- [ ] 4. Do not confuse a visible browser with an available browser.
      - The probe never opens a visible window. A visible browser is never required.
      - Do not ask the operator to open a browser for you.
      - Do not treat "no visible browser" as "no browser available".
      - If it fails: report the underlying fault, not the missing window.
- [ ] 5. The source-side launcher starts an editor, an MCP and a browser for one isolated probe.
      - It checks the selected ports before launch.
      - It records the process IDs, the logs and the cleanup status.
      - It is a source harness. It does not use or control an already-open user editor session.
- [ ] 6. The owned probe is the supported way for a creative agent to see its own work.
      - A creative agent can call it without asking.
      - Call it when captures, runtime behavior or certification are required.
      - Expect: no operator action is needed.
- [ ] 7. Call the probe through the Studio MCP.
      - Call `mcp` once with `{"server": "ograf"}` to list the exact tool names.
      - Expect: the exact list of Studio tool names.
      - Call a tool with its exact name: `mcp({"tool": "<exact name>", "server": "ograf", "args": {...}})`.
      - If it fails: do not guess a tool name.
- [ ] 8. Do not use the command line in this workspace.
      - The wrapper `design-kit/templates/project-workspace/tools/ograf.mjs` cannot run here.
      - It reads an `ograf-projects.json` file that this workspace does not have.
      - The source launcher `scripts/design-kit/probe-launcher.ts` exists but cannot execute.
      - `node_modules/tsx` is absent, so the TypeScript tooling cannot run.
- [ ] 9. The source forms belong to a complete Studio checkout.
      - Through the projects monorepo, the whole pipeline is one `ograf.mjs` `probe` command.
      - Its inputs include `--design design-workspaces/<slug>/graphic.design.json` and `--certify`.
      - The launcher runs under `node --import tsx` from the checkout root, with dependencies installed.
      - These forms do not apply in this workspace. Use the Studio MCP instead.
- [ ] 10. The `--design` input names the design package.
      - The design package is an absolute JSON file under `<projects-root>/design-workspaces`.
      - An example is `<absolute projects-root>/design-workspaces/<project>/<design>.json`.
- [ ] 11. The `--frames` input selects frames by number.
      - It requires `--design`.
      - Frame values are unique non-negative integers within the native duration.
      - An example is `--frames 0,24,48`.
- [ ] 12. Add `--certify` only when you intend the live browser/editor certification gate.
      - `--expect-transparent` is available only with both `--design` and `--certify`.
      - It accepts the phase names supported by the native probe.
- [ ] 13. The launcher requires distinct MCP and editor ports.
      - The defaults are 4319 and 5174.
      - It excludes the usual interactive service ports 4318 and 5173.
      - If it fails: choose distinct, non-excluded ports.
- [ ] 14. The probe provisions Playwright and Chromium automatically.
      - It provisions them into a runtime directory beside the projects root.
      - No machine-global cache is used. No manual browser path is needed.
      - `--playwright-module` and `--executable` stay supported for an explicit runtime.
      - Both flags are optional.
- [ ] 15. The launcher is not Windows-only.
      - On Linux or WSL, the same form applies.
      - The port checks, activation locks and process-ownership checks are platform-aware.
      - If the runtime must fetch Chromium, the download is pinned to the Playwright version recorded in the runtime metadata.
      - It lands inside the same runtime directory.
      - Chromium needs the usual system libraries: `libnss3`, `libatk-1.0`, `libgbm1`, `libasound2` and similar.
      - Chromium also needs disk for the browser build.
      - Provision before a timed run, not during one.
- [ ] 16. The launcher uses `OGRAF_PROJECTS_ROOT` when it is set.
      - Otherwise it follows the source helper's project-root resolution.
      - Keep input and generated project data within that configured root.
- [ ] 17. The probe prints the temporary log directory, the child process IDs and the cleanup result at completion.
      - Preserve those logs with the exact input package and source identity when recording evidence.
- [ ] 18. A successful process exit alone is not visual approval, runtime coverage, or a certification claim.
