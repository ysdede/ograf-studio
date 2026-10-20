# OGraf design harness

This directory contains source-workspace authoring references, templates, editable design-package
examples, and generated contract/evidence seeds. It is part of the full Studio source checkout;
it is not included in the packaged `ograf-authoring` skill ZIP. The skill describes the canonical
MCP workflow. These materials add review, provenance, and repeatable source-side checks.

## Start here

Read [START-HERE.md](START-HERE.md) for the current source/projects workflow and
[INDEX.md](INDEX.md) to select feature guides. Benchmark briefs and client-specific MCP prefixes
are task inputs; they do not replace workspace discovery.

- [Source snapshot and freshness](SOURCE_SNAPSHOT.md) explains what must be regenerated before
  using generated contracts or claiming current-source evidence.
- [Authoring protocol](AUTHORING_PROTOCOL.md) and [delivery guide](DELIVERY_GUIDE.md) describe the
  native design and acceptance workflow.
- [External projects guide](EXTERNAL_PROJECTS_GUIDE.md) explains how to bind the source checkout to
  a separate, portable creative-workspace root.
- [Feature evidence guide](FEATURE_EVIDENCE_GUIDE.md) explains the boundary between schema/source
  checks and runtime, visual, export, or round-trip evidence.
- [Glass and shader effects](UPSTREAM_EFFECTS_GUIDE.md) covers composition backdrop blur,
  transparent overlay semantics, resource editing boundaries and the executable upstream example.
- [Workspace bootstrap](PROJECT_WORKSPACE_BOOTSTRAP.md) preserves reusable project-root adapters and instructions.
- [Templates](templates/) provide briefs, review records, and operation examples.
- [Examples](examples/) are editable inputs for the source-side design package tools; they are not
  certification records.

## Source helpers

The source helpers live in `scripts/design-kit/`. They import the Studio model, MCP, compiler, and
runtime packages, so run them from the root of a complete source checkout with its dependencies
installed. They are not standalone utilities and are not available from the packaged skill.

The CLI entry point is `scripts/design-kit/cli.ts`. Use `snapshot` to derive source contracts and
`check-lock` to validate a generated workspace lock. Other commands are documented in the CLI
usage text. Browser/runtime probes require their declared local browser/editor prerequisites and
must report the exact scope they exercised.

## Evidence boundaries

A schema check or source test does not establish editor persistence, rendered fidelity, playback,
certification, or round-trip preservation. Keep those statuses separate and attach exact source,
artifact, profile, and execution identities to any claim. Historical guides and generated data are
reference material only until refreshed against the current checkout.
