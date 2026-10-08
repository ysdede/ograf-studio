# Mockup to native OGraf protocol

Use this with [the existing creative entrypoint](CREATIVE_AGENT_PROMPT.md),
[reference review](templates/reference-review.template.md) and
[native package template](templates/graphic.template.json). The goal is repeatable, reviewable
implementation. An image prompt alone cannot guarantee pixel-exact fonts, geometry or motion.

## Two coordinated deliverables

1. **Visual concept:** one large full-frame HOLD mockup per graphic from built-in imagegen.
2. **Native build sheet:** exact written choices linked to the current v2 design specification,
   real resources, operator data, motion and measurable checks. No second native scene schema.

## Authority and handoff

| Topic                                    | Authority                                                    | Required handoff                                                                    |
| ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Art direction and hierarchy              | Identified generated concept, selected by the designer/agent | Full-frame PNG, prompt, hash, visible-part inventory and review notes               |
| Canvas, geometry, palette and typography | Written authored values/current native operations            | Actual coordinates, units, font bytes/metadata, tokens, clipping and z-order        |
| Fitted text and hugged geometry          | Actual loaded-font/native browser measurements               | Frame/data, measured bounds, applied size and failure scope                         |
| Data and updates                         | Compiled native schema and observed runtime                  | Complete initial data, root-replacement packets, selected cases and affected layers |
| Motion                                   | Explicit authored tracks/lifecycle                           | FPS, IN/HOLD/UPDATE/OUT, per-property easing and timeline samples                   |
| Pixels and delivery                      | Identified native renders and certified artifact bytes       | Renderer, payload/frame, visual review and .ogs/.ograf.zip identities               |

Generated concepts may propose art that needs a deliberate numeric design decision. Record each
new choice as **authored**, then implement it with supported native operations. Known written/model
values are never replaced by measurements guessed from the raster. Static art cannot define motion.
Keep original references, new revisions and native outputs separately identified.

## Prompt format that worked in this trial

Use case / asset type / primary request / scene and matte / art direction / composition / hierarchy
and verbatim copy / constraints. Ask for **one complete graphic in one full frame**, not a collage.
State named roles, safe margins and required parts. Keep animation and numeric acceptance in the
companion sheet. Do not import the mockup as a flattened replacement for editable native text/shapes.

The three first-pass concepts preserve the requested palette, hierarchy, short copy and visible
roles. They visibly vary exact positioning, width, type weight and shape details despite numeric
prompting. Consequently, this format is useful for art direction; the companion native operations
are essential for precision. There is no evidence that a longer image prompt eliminates that drift.

## Execution

1. Check source identity. After reviewed source changes, regenerate **both** the contract and
   examples/starter. The first command does not refresh the latter:

```powershell
node --import tsx scripts/design-kit/cli.ts snapshot
node --import tsx scripts/design-kit/examples.ts
node --import tsx scripts/design-kit/cli.ts check-lock
```

2. Bootstrap a fresh workspace using `cli.ts init-workspace <name>`; preserve existing work.
3. Generate selected concepts using built-in imagegen, copy original outputs into the workspace,
   and retain prompts/hashes/roles. Keep mockups as review references rather than native artwork.
4. Fill existing `brief.references/visualReview/limitations`, all domain decisions, assets, data
   cases/field intents, lifecycle, native operation batches and numeric/browser/runtime checks.
5. When deferring a case, keep the original report, name it in backlog, and reconcile references
   in field intents/browser checks/domain acceptance. Unknown case names correctly prevent export.
6. Author through canonical in-memory MCP for inspection, then the owned native launcher for
   browser/certification/save/export. Exercise exact exported bytes through public runtime methods.
7. Review native frames and motion against selected art direction and exact written choices;
   record concrete deviations. Keep the six gates separate and identify the tested copy scope.

## Acceptance and current user scope

Routine copy, real fonts, required visible parts, editable native structure, data/update behavior,
IN/HOLD/OUT and artifact certification stay active. Large schema-valid text capacity is explicitly
deferred by the user in. Original maxima, floors and failures remain in
historical pilots. A bounded fixture does not claim that every string allowed by its schema fits.
A generated concept does not establish original-art recovery, motion quality or external renderer
compatibility. Reusing prior exact-artifact evidence requires an explicit identity match.

## Exact-reference acceptance after the native trial

The full-page trial exposes substantial band-width and typography differences in Lower Third and
Scorebug. Numeric checks and a successful export cannot close these visual differences. Declare
whether an input is inspiration or an exact reconstruction target before authoring; do not quietly
change that role when the native result differs. For an exact target, keep the visual gate open
until the required proportions, hierarchy, shapes and actual fonts are reconciled.

For precise reusable test designs, first fill the native specification and render its HOLD with
actual packaged resources. Retain that identified native frame as the implementation baseline.
Imagegen can explore art direction; select and explicitly reconcile any proposed change into the
native spec before using it as an exact target. A native baseline proves implementation consistency,
not independent approval of a generated concept. Static HOLD never supplies motion acceptance.
