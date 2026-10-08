# Project workspace bootstrap

Use `templates/project-workspace/README.md` to install the generic adapters into a separate projects repository.

The Studio checkout is the source of truth for authoring rules, contracts, generators, probes and MCP tools. A projects repository stores user briefs, references, assets and native design outputs. Its root is the configured MCP workspace root. Each design's directory (for example `design-workspaces/graphic-a`) is a child working directory; selecting it through MCP must not rewrite the configured root binding.

The template's local bootstrap verifies required source entrypoints, source-lock hashes, the expected source digest, and the `tsx` dependency before writing a local Studio binding. Keep that drift guard. An outdated lock or expected digest is a compatibility review task; do not regenerate values merely to force bootstrap through.

The workspace adapter includes tracked agent skill adapters, an Oh My Pi HTTP MCP config, a Codex MCP config, a CLI wrapper, relocation tests, and a Windows development startup helper. The startup helper checks that an existing server belongs to OGraf before stopping it and verifies the served MCP workspace root. Browser module and executable paths vary per host.

Validation from a copied projects repository:

```text
node --test tools/workspace-context.test.mjs
node tools/ograf.mjs info
node tools/ograf.mjs doctor
node tools/ograf.mjs check-lock
```

`workspace-context.test.mjs` covers moves with spaces, invalid environment overrides, bootstrap output, source drift rejection, and missing source/dependencies. These are relocation/bootstrap checks, not end-to-end rendering certification.

## Create a design workspace through MCP

Call `ograf_bootstrap_workspace` with `{"name":"weather-bug"}`. The source-development server
validates its authoring source lock before creating `design-workspaces/weather-bug` inside the
configured projects root. It returns `recommendedCwd`, physical source entrypoints and source
CLI commands with an explicit execution directory and projects-root environment.

The generated design, brief, assets directory and evidence ledger are unreviewed starters.
Existing workspace names and linked output roots are refused. Open the returned AGENTS.md and
have the calling harness change its cwd. MCP does not change the caller's cwd, select the live
editor project, install dependencies, or certify/export the starter. Fill its brief and native
fields, then run the returned validation command before live authoring.

This command requires the full source authoring kit; standalone distributions without that kit
report it unavailable. To provision the projects repository root itself, install the template
adapters above and bind the real source checkout first.
