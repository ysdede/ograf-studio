# Civic Live101

Thirteen timed modules authored from one supplied transparent style board, plus an overview.

| | |
|---|---|
| reference | `reference.png`, 1672x941 |
| modules | 13 in `designs/`, each on its own 1920x1080 transparent canvas |
| overview | `graphic.design.json` reproduces the relative board placement |
| motion | 24-frame IN, 18-frame OUT, authored and disclosed |

## What makes it worth reading

- **One reference, many modules.** The board supplies relative placement; every module resolves
  against it. `graphic.design.json` shows that placement reproduced as a single composition.
- **Video panes are negative vector geometry, not black rectangles.** A pane is a hole in the
  graphic, so whatever plays underneath shows through. Getting this wrong is invisible in a still
  and obvious in a video.
- **A disclosed motion budget.** The brief states the IN/OUT frame counts outright instead of
  implying the original timing was recovered.
- **`MEDIA_GUIDE.md`** covers how stills and clips sit under a graphic layer, including filling a
  split pane with a local clip.

## What it does not claim

The brief says the reference "is visual authority" and then, in the same breath, that **exact
underlying geometry, font and timing metadata was not supplied** — the native coordinates are
authored decisions, not recovered source values. Read the numbers as worked reasoning reviewed
against the image, never as a measurement of the original broadcast graphic.

## Where to start

`designs/live.design.json` is the smallest module (25 KB). Read it, then `station-clock` (a small
corner element), then `three-person` (88 KB) to see how a multi-part card is assembled. The thirteen
modules share one vocabulary; the first two teach it.
