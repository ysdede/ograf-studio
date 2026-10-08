# Worked examples

Two kinds of material live here.

**Single-module designs** sit at the top level as bare `*.design.json` files. They are small, complete
and self-contained — one graphic each, ready to validate and render:

| file | what it exercises |
|---|---|
| `lower-third.design.json` | the design-token system: `upsert_design_token` / `bind_design_token`, plus five property tracks |
| `multi-step-loop.design.json` | looping motion: `set_layer_loop` and `set_loop_property_track` |
| `upstream-effects.design.json` | three `add_effect` operations across twelve layers |
| `data-collection.design.json` | a runtime collection: `create_runtime_collection` with bound fields |
| `development-features.design.json` | layout, motion and visual rules on one graphic |

These five record the `sourceDigest` they were authored against (`94d7639b…`). That value is left as
it is: it is the provenance of the file, not a pin to be refreshed. They therefore read as authored
against an older source baseline, which is the truth about them.

**Two worked projects** sit in subdirectories, reduced to what an author actually needs in order to
learn from them: the brief that was given, the reference image the design was judged against, and the
design sources that came out of it. Evidence dumps, renders, archives and media are not included.

## Read the worked projects in this order

1. **`BRIEF.md`** — the task, including the reference dimensions, what was supplied, and what the
   author was explicitly *not* given. These briefs are unusually honest: they say which values are
   authored decisions rather than recovered source values.
2. **`reference.png`** — the visual authority. Every geometric claim in the brief resolves against
   this image, not against taste.
3. **One design JSON** — how the brief became geometry. Start with a small module (a clock, a
   lower third) before the multi-part cards.

## What each example shows

| example | shape | the interesting part |
|---|---|---|
| `civic-live-101` | 13 timed modules from one transparent style board, plus an overview | relative placement reproduced from a single reference; a stated motion budget (24-frame IN, 18-frame OUT); video panes built as negative vector geometry rather than black rectangles |
| `harbor-sf102` | 17 graphics plus an editable overview, over a supplied still | separating editable text/icons/panels from raster that stays raster; a documented image-generation flow for one asset (`prompts/` with the outputs in `assets/photos/`); a composed showcase that states it is external to the `.ograf` packages |

## Do not copy the numbers blind

Both briefs disclose that exact underlying geometry, fonts and timing were **not** supplied. The
coordinates in these files are authored decisions that were reviewed against the reference — they are
not measurements of the original broadcast graphics. Read them as worked reasoning, not as a
specification to reproduce.

## Dependencies

No font binaries are shipped here. Both projects use Archivo and Roboto Condensed; install the pinned
set from the kit before rendering, or the substitution silently changes metrics and every width in
these files stops meaning what it says.

## Provenance

Both are the operator's own projects, carried over from an earlier workspace layout. The briefs and
references are reproduced unchanged from those workspaces; the design JSON files are the ones that
were actually rendered, not cleaned-up rewrites.
