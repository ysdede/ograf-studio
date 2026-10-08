# Verification tools

Five tools. Each one answers a question that a person would otherwise answer by looking at a file and
guessing, and each one exits non-zero when the answer is no, so it can gate a pipeline.

They need **no install**: plain Node plus `ffmpeg`/`ffprobe` on `PATH`. That is deliberate — a check
that only runs in one prepared environment is a check that gets skipped.

| tool | question it answers |
|---|---|
| `verify-alpha.mjs` | Is this frame actually transparent, opaque, or neither? |
| `verify-render-pair.mjs` | Are these two renders the same bytes, and if not, where do they differ? |
| `verify-video.mjs` | Does this deliverable match its declared resolution, rate, frame count, duration and audio? |
| `showcase-plan.mjs` | Do two graphics claim the same pixels at the same time? |
| `probe-batch.mjs` | Probing a whole project's designs: what has passed, and what needs fixing? |

All five **write their reports with `wx`** — a second run cannot silently replace recorded evidence —
and all five **refuse to write a passing report when the check fails**. A passing sidecar on disk
means the check passed; it never means "the run happened".

## verify-alpha.mjs

```text
node verify-alpha.mjs --image <png> [--expect all-transparent|any-transparent|all-opaque|any-opaque]
                      [--report <json>]
```

Reads the decoded alpha plane through ffmpeg and reports the histogram: fully transparent, partially
transparent, fully opaque, and the maximum alpha value.

**The trap it exists for:** an image with no alpha channel yields **zero bytes** from `alphaextract`,
so a naive byte count reads a fully opaque image as an empty or failed read. Channel presence is
tested first from the container's `pix_fmt`, and an image without alpha is reported as opaque by
definition — never as transparent.

`any-transparent` means any pixel below fully opaque, which includes partial alpha, because that is
what the question means in design work. `anyFullyTransparent` in the report keeps the strict reading
available.

## verify-render-pair.mjs

```text
node verify-render-pair.mjs --a <png> --b <png> [--expect identical|different]
                            [--max-differing <pixels>] [--report <json>]
```

Decodes both images to raw RGBA and compares them pixel by pixel: how many pixels differ in colour,
how many differ in alpha only, and the largest single-channel delta. A dimension mismatch is itself a
failed comparison, reported as such.

Identical bytes are **not** visual acceptance, and a difference count is not a fidelity score. This
answers "are these the same bytes", which is the question you need answered when you are checking
that a refactor changed nothing.

## verify-video.mjs

```text
node verify-video.mjs --video <file.mp4>
     [--expect-width W] [--expect-height H] [--expect-fps F] [--expect-frames N]
     [--expect-duration S] [--expect-audio none|present]
     [--scene-seconds 4,12,20] [--contact-sheet <jpg>] [--report <json>]
```

Counts **actually decoded frames** (`ffprobe -count_frames`), not the container's summary, and
cross-checks that the frame count agrees with the declared rate and duration — if those three
disagree, one of them is wrong and the report says so.

A blank encode and a finished encode can be the same file size, so the file size is recorded for the
record and used for nothing else. The contact sheet lets a person look at frames; it carries **no
burned-in timestamps** because this host's ffmpeg has no `drawtext` filter, so the report maps each
tile to its second in `contactSheetSeconds` instead of pretending the labels are there.

## showcase-plan.mjs

```text
node showcase-plan.mjs --plan <plan.json> [--report <json>] [--allow-outside]
```

Checks a composition plan before anything renders: every module's rect inside the canvas, every
`stop` after its `start`, and every pair of modules for a **time and space** collision. Reports
uncovered spans in the timeline as information, not as errors.

The plan supplies each module's final rect; deriving that rect from an `.ograf` package is the
caller's job, which keeps this check readable and free of an archive reader. The tool has been run
against a real 13-module production plan and agreed with it (no collisions), and against synthetic
plans built to collide, to sit outside the canvas and to run backwards.

## probe-batch.mjs

```text
node probe-batch.mjs --projects <projects-root> --manifest <manifest.json> --out <dir>
     [--resume] [--force] [--continue-on-failure] [--report-dir <dir>]
     [--probe-args "<launcher flags>"]
```

Walks a manifest of designs and probes each one through the projects root's own entry point
(`tools/ograf.mjs probe`), so the browser runtime, the pinned Playwright, the Chromium path and the
design-path resolution all come from the root rather than from this tool.

- **The progress file is rewritten after every asset**, so a crash costs at most the asset in
  flight.
- **`--resume` skips only what passed.** A recorded failure is retried, because the reason to re-run
  a batch is almost always that the failure was just fixed. (The recovered original skipped every
  recorded id, which made a corrected asset impossible to re-run without editing the file.)
- **It stops at the first failure** with the log kept, unless `--continue-on-failure` is given.
- `--force` preserves the previous record as `progress.json.previous.json`.
- `summary.json` describes the most recent run; each run also writes an immutable
  `run-<timestamp>.json`, so no earlier run's record can be lost.

Manifest shape:

```json
{ "assets": [ { "id": "station-clock", "design": "design-workspaces/<slug>/station-clock.design.json" },
              { "id": "overview", "design": "...", "skip": true } ] }
```

### The frame set is derived, not assumed

The launcher requires that an explicit `--frames` list contains both `0` and the design's native
total, and it rejects any frame beyond that total. A fixed list therefore only suits designs that
happen to be that long — probing a 460-frame design with `0,12,24,33,42` is refused outright.

By default this tool computes the total from the design's own lifecycle
(`transitions.reduce(sum durationFrames)`, the same expression the launcher uses) and probes the
settle point of every step:

```text
ogf01-canary           transitions [28,140,268,24] -> frames 0,28,168,436,460
lifecycle-anchor-test  transitions [28,20,18]      -> frames 0,28,48,66
```

A design with no usable lifecycle transitions is recorded as `NO_FRAME_SET` rather than probed with a
frame set that means nothing. `--probe-args` overrides the launcher flags entirely.

### When a log reports a lifecycle mismatch

If a log reads *"Final native lifecycle differs from the declared duration"*, the design is the
problem, not the tool: the launcher compiles the design and refuses when the compiled composition
comes out a different length from the declared chain. Measured on two real designs:

| design | declared | compiled | delta |
|---|---|---|---|
| `ogf01-canary` | 460 | 484 | +24 |
| `lifecycle-anchor-test` | 66 | 70 | +4 |

Fix the design so the two agree, then re-run with `--resume` — retrying exactly the failures is what
resume is for.
