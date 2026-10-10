# Project workspace bootstrap

Install the generic workspace adapters into a separate projects repository.

**Done when:** the adapters are installed in a copied projects repository, and its relocation tests pass.

## Steps

- [ ] 1. Install the generic adapters into a separate projects repository.
      - Read `design-kit/templates/project-workspace/README.md`. It gives the install steps.
      - Expect: the generic adapters in the projects repository.

- [ ] 2. Keep the Studio checkout separate from the projects repository.
      - The Studio checkout is the source of truth for authoring rules, contracts, generators, probes and MCP tools.
      - A projects repository stores user briefs, references, assets and native design outputs.
      - The projects repository root is the configured MCP workspace root.
      - Each design directory is a child working directory. Example: `design-workspaces/graphic-a`.
      - That path is absent in this workspace.
      - Selecting a design directory through MCP must not rewrite the configured root binding.

- [ ] 3. Keep the bootstrap drift guard.
      - Before it writes a local Studio binding, the template bootstrap verifies four items.
      - The four items are required source entrypoints, source-lock hashes, the expected source digest, and the `tsx` dependency.
      - Keep that drift guard.
      - An outdated lock or expected digest is a compatibility review task.
      - Do not regenerate those values merely to force the bootstrap through.

- [ ] 4. Confirm every part of the workspace adapter.
      - The adapter holds:
        - tracked agent skill adapters
        - an Oh My Pi HTTP MCP config
        - a Codex MCP config
        - a CLI wrapper
        - relocation tests
        - a Windows development startup helper
      - The startup helper checks that an existing server belongs to OGraf before it stops that server.
      - The startup helper verifies the served MCP workspace root.
      - Browser module and executable paths vary per host.

- [ ] 5. Run the relocation and source checks.
  - [ ] 5.1 Run the relocation test.
        - Run: `node --test design-kit/templates/project-workspace/tools/workspace-context.test.mjs`
        - Expect: 5 passing checks.
        - If it fails: read the failure. The test covers moves with spaces, invalid environment overrides, bootstrap output, source drift rejection, and missing source or dependencies.
        - These are relocation and bootstrap checks. They are not end-to-end rendering certification.
        - In a copied projects repository, run `node --test tools/workspace-context.test.mjs` instead.
  - [ ] 5.2 Run the source-binding checks.
        - Run: `node tools/ograf.mjs info`
        - Run: `node tools/ograf.mjs doctor`
        - Run: `node tools/ograf.mjs check-lock`
        - Expect: the source binding and the source lock agree.
        - These three commands cannot run in this workspace. The file is `design-kit/templates/project-workspace/tools/ograf.mjs`. It needs `ograf-projects.json` and `tsx`. Both are absent here.

- [ ] 6. Create a design workspace through MCP.
  - [ ] 6.1 Call `ograf_bootstrap_workspace` with `{"name":"weather-bug"}`.
        - Expect: a return value that names the new workspace path.
  - [ ] 6.2 Confirm the source-development server validates its authoring source lock first.
        - The server creates `design-workspaces/weather-bug` inside the configured projects root only after that check.
        - That path is absent in this workspace.
  - [ ] 6.3 Read the return value.
        - It holds `recommendedCwd`, physical source entrypoints, and source CLI commands.
        - The source CLI commands carry an explicit execution directory and a projects-root environment.
  - [ ] 6.4 Treat the generated starters as unreviewed.
        - The generated design, the brief, the assets directory and the evidence ledger are unreviewed starters.
  - [ ] 6.5 Do not reuse an existing workspace name or a linked output root.
        - The command refuses both.
  - [ ] 6.6 Open the returned `AGENTS.md`.
        - Have the calling harness change its cwd.
  - [ ] 6.7 Know what MCP does not do.
        - MCP does not change the caller's cwd.
        - MCP does not select the live editor project.
        - MCP does not install dependencies.
        - MCP does not certify or export the starter.
  - [ ] 6.8 Fill the brief and the native fields.
        - Run the returned validation command before live authoring.

- [ ] 7. Meet the command requirements.
      - The command requires the full source authoring kit.
      - If it fails: a standalone distribution without that kit reports the command unavailable.
      - To provision the projects repository root itself, install the template adapters first. Then bind the real source checkout.
