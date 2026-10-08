# Production authoring fork

This integration starts at upstream `dev` commit `bb584b006b3bddd3f5433d46775970b4a34778da` (Studio 0.23.0-rc.1). Our prior 0.22 distribution had independent Git history, so reviewed application and harness changes were ported in separate commits. The original customized snapshot remains available locally; its historical commits and personal projects are not published as ancestors of this branch.

## What belongs here

Application, MCP and runtime code; the canonical `skills/ograf-authoring` entry point; `design-kit` contracts and guides; source generators and verification tools; bounded regression fixtures with license provenance. Creative designs, raw captures, footage, local server state and private settings belong in an external projects workspace and remain ignored here.

## Work across machines

Install dependencies in this checkout. From a projects workspace, bind its bootstrap to the actual physical Studio checkout. Read the canonical skill and [external-root guide](../../design-kit/EXTERNAL_PROJECTS_GUIDE.md). Compare the expected source digest deliberately when upgrading; never rewrite historical acceptance records to match a new source.

The full source design-kit workflow requires this checkout. The upstream packaged authoring skill is a separate distribution and cannot substitute for the full source kit.

## Update the fork

Fetch `upstream/dev`, compare the current branch, and integrate on a review branch. Preserve new upstream charts, crop, template sets and plugins when touching shared renderer/model paths. Regenerate source contracts after reviewed schema or source changes; run the affected tests and separate numeric, visual and runtime evidence.

Run `npm run fork:check` before pushing. The guard checks changed committed paths, a 16 MiB per-file ceiling and known credential signatures. It is not a comprehensive security audit. Existing upstream sample assets remain unchanged. The pre-push hook also checks the upstream skill archive against its sources.

See [INTEGRATION.json](INTEGRATION.json) for base identity, dispositions and bounded verification scope. Native smoke artifacts are retained externally; project certification alone does not grant visual or production approval.
