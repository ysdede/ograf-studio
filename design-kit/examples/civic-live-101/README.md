# Civic Live101

This file describes the `civic-live-101` worked example.

**Done when:** you can name the first module to read, and you can state what this example does not claim.

An author made thirteen timed modules from one supplied transparent style board, plus an overview.

| item      | value                                                          |
| --------- | -------------------------------------------------------------- |
| reference | `reference.png`, 1672x941                                      |
| modules   | 13 in `designs/`, each on its own 1920x1080 transparent canvas |
| overview  | `graphic.design.json` reproduces the relative board placement  |
| motion    | 24-frame IN, 18-frame OUT, authored and disclosed              |

## What makes it worth reading

- **One reference, many modules.** The board supplies the relative placement. Every module resolves against the board. `graphic.design.json` reproduces that placement as one composition.
- **Video panes are negative vector geometry, not black rectangles.** A pane is a hole in the graphic. Whatever plays underneath shows through. A wrong pane is invisible in a still. It is obvious in a video.
- **A disclosed motion budget.** The brief states the IN and OUT frame counts. It does not claim to recover the original timing.
- **`MEDIA_GUIDE.md`** covers how stills and clips sit under a graphic layer. It covers filling a split pane with a local clip.

## What it does not claim

The brief calls the reference "visual authority". The brief also states that exact underlying geometry, font and timing metadata was not supplied. The native coordinates are authored decisions, not recovered source values. Read the numbers as worked reasoning reviewed against the image. Do not read them as a measurement of the original broadcast graphic.

## Where to start

Read `designs/live.design.json` first. It is the smallest module (25 KB). Then read `designs/station-clock.design.json`, a small corner element. Then read `designs/three-person.design.json` (88 KB) to see how a multi-part card is assembled. The thirteen modules share one vocabulary. The first two teach it.
