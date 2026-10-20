# Worked examples

This directory holds two kinds of worked example material for OGraf authoring.

**Done when:** you know which file to open, and in what order to read the worked projects.

## Single-module designs

Single-module designs sit at the top level as bare `*.design.json` files. Each file is small, complete and self-contained. Each file holds one graphic, ready to validate and render.

| file                               | what it exercises                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `lower-third.design.json`          | the design-token system: `upsert_design_token` / `bind_design_token`, plus five property tracks |
| `multi-step-loop.design.json`      | looping motion: `set_layer_loop` and `set_loop_property_track`                                  |
| `upstream-effects.design.json`     | three `add_effect` operations across twelve layers                                              |
| `data-collection.design.json`      | a runtime collection: `create_runtime_collection` with bound fields                             |
| `development-features.design.json` | layout, motion and visual rules on one graphic                                                  |

These five files record the `sourceDigest` they were authored against (`94d7639b…`). Leave that value as it is. The value is the provenance of the file, not a pin to refresh. The five files therefore read as authored against an older source baseline. That is the truth about them.

## Two worked projects

Two worked projects sit in subdirectories. Each project keeps only what an author needs to learn from it:

- the brief that was given;
- the reference image that the design was judged against;
- the design JSON files that came out of the project.

Evidence dumps, renders, archives and media are not included.

## Read the worked projects in this order

1. **`BRIEF.md`** — the task. It gives the reference dimensions, what was supplied, and what the author was explicitly _not_ given. These briefs are unusually honest. They say which values are authored decisions, and which are recovered source values.
2. **`reference.png`** — the visual authority. Every geometric claim in the brief resolves against this image, not against taste.
3. **One design JSON** — how the brief became geometry. Start with a small module, for example a clock or a lower third. Then read the multi-part cards.

## What each example shows

| example          | shape                                                               | the interesting part                                                                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `civic-live-101` | 13 timed modules from one transparent style board, plus an overview | It reproduces relative placement from a single reference; it states a motion budget (24-frame IN, 18-frame OUT); it builds video panes as negative vector geometry, not black rectangles.                                                                 |
| `harbor-sf102`   | 17 graphics plus an editable overview, over a supplied still        | It separates editable text, icons and panels from raster that stays raster; it records a real image-generation flow for one asset (`prompts/`, with the outputs in `assets/photos/`); a composed showcase states it is external to the `.ograf` packages. |

## Read the numbers as authored decisions

Both briefs disclose that the source did not supply exact underlying geometry, fonts and timing. The coordinates in these files are authored decisions, reviewed against the reference. They are not measurements of the original broadcast graphics. Read them as worked reasoning, not as a specification to reproduce.

## Dependencies

No font binaries are shipped here. Both projects use Archivo and Roboto Condensed. Install the pinned set from the kit before you render. Without that set, font substitution changes metrics silently. Every width in these files then stops meaning what it says.

## Provenance

Both are the operator's own projects, carried over from an earlier workspace layout. The briefs and references are reproduced unchanged from those workspaces. The design JSON files are the ones that were actually rendered, not cleaned-up rewrites.
