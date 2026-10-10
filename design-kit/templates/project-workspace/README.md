# OGraf project workspace bootstrap template

This directory holds reusable workspace adapters copied from the OGraf projects monorepo.

It holds no personal designs, no media, no generated reports and no delivery assets.

**Done when:** `node design-kit/provision-projects.mjs <target-directory>` installs every adapter below and the relocation tests pass.

## What this directory is not

- It is not a projects repository root. The root holds `ograf-projects.json`. That path is absent in this workspace.
- It is not a full Studio source checkout. It has no `node_modules/` and no `tsconfig.json`.
- It is not a design workspace.

## Steps

- [ ] 1. Provision a projects root from a Studio checkout.
      - Run: `node design-kit/provision-projects.mjs <target-directory>`
      - Expect: The command copies every adapter listed below.
      - Expect: It applies the `.template` renames.
      - Expect: It aligns the digest pin with the reviewed lock.
      - Expect: It binds the target to the Studio checkout.
      - Expect: It creates the standard directory skeleton.
      - Expect: It runs `info`, `doctor`, `check-lock` and the relocation tests.
      - If it fails: The command exits 2 for a usage error. It exits 1 when it refuses or fails. Read the printed reason, then run the command again.
- [ ] 2. Update an existing projects root when the template moves on.
      - Run: `node design-kit/provision-projects.mjs --update <target-directory>`
      - Expect: The command brings an existing root up to the current adapters.
      - Expect: It leaves the creative work inside the root untouched.
      - Expect: It replaces only files it installed and nobody edited since.
      - Expect: A manifest under `.ograf/` records their hashes. That path is absent in this workspace.
      - If it fails: The command reports an edited adapter as a conflict and exits 3. It leaves the edited file alone.
- [ ] 3. Keep the three operator files after provisioning.
      - Expect: The provisioner seeds `ograf-projects.json`, `AGENTS.md` and `.gitignore` once.
      - Expect: The provisioner never overwrites those three files.
      - `ograf-projects.json` — That path is absent in this workspace.
- [ ] 4. Edit `ograf-projects.json` to match the actual layout.
      - Expect: The file matches the layout and the reviewed Studio source baseline.
      - Expect: The included default expects the projects repo beside `ograf-studio`. That path is absent in this workspace.
      - Expect: The template configuration records its reviewed source digest.
      - CAUTION: Keep the pin only if it matches the reviewed checkout. Bootstrap refuses source-lock drift.
      - For a different source, perform a compatibility review. Then update the source baseline deliberately.
- [ ] 5. Bootstrap the workspace binding in the projects repository root.
      - Run: `node tools/ograf.mjs bootstrap --studio-source <actual Studio checkout>`
      - Cannot run here: `ograf-projects.json` is absent and the Studio checkout is absent.
      - Expect: The command writes the machine-local binding and `.ograf/agent-context.md`. That path is absent in this workspace.
      - Expect: Both files belong in `.gitignore`.
      - Expect: The binding points the adapters at the canonical skill and the source design kit.
- [ ] 6. Check the workspace from the projects repository root.
      - Run: `node tools/ograf.mjs info`
      - Run: `node tools/ograf.mjs doctor`
      - Run: `node tools/ograf.mjs check-lock`
      - Cannot run here: the same `ograf-projects.json` and Studio checkout are absent.
      - Expect: `info`, `doctor` and `check-lock` report the workspace state.
- [ ] 7. Run the relocation tests.
      - Run: `node --test tools/workspace-context.test.mjs`
      - Expect: 5 tests pass and 0 tests fail.
      - If it fails: Read the failing test name, then check the workspace binding.

## What the provisioner installs

- The complete `tools/` directory: wrapper, startup, browser runtime, supervisor, stdio bootstrap and tests.
- `.agents/skills/ograf-workspace/SKILL.md`
- `.omp/skills/ograf-workspace/SKILL.md` and `.omp/mcp.json`
- `.codex/config.toml`
- `ograf-projects.json.template` as `ograf-projects.json`
- `AGENTS.md.template` as `AGENTS.md`
- `.gitignore.template` as `.gitignore`. Merge its entries with the repository policy. Do not replace existing rules.

## Workspace facts

- The projects repository root is the MCP workspace root.
- A design workspace is a child such as `design-workspaces/<design-name>`. That path is absent in this workspace.
- A design workspace is the individual design's working directory.
- It must not silently replace the configured repository root.
- Use `ograf_bootstrap_workspace` to create an unreviewed design directory.
- Have the calling agent change its cwd to the returned `recommendedCwd`.
- MCP does not change the editor project or the caller cwd.
- Preserve the root-level source binding. Verify MCP health reports the expected projects root.
- Install Studio dependencies in the Studio checkout with its lockfile before you invoke the design CLI.
- The prepare, start and probe wrappers provision a pinned project-local browser runtime.
- Both Codex and OMP use the tracked stdio bootstrap.
- The adapters route agents to canonical source instructions. They do not certify visual fidelity.
- Follow the source quality workflow. Report numeric/data, visual/motion, runtime and native save/export gates separately.
