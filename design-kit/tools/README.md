# Verification tools

Four small, dependency-free checks. Each one answers a question that a person would otherwise
answer by looking at a file and guessing, and each one exits non-zero when the answer is no, so it
can gate a pipeline.

They need **no install**: plain Node plus `ffmpeg`/`ffprobe` on `PATH`. That is deliberate — a check
that only runs in one prepared environment is a check that gets skipped.

| tool | question it answers |
|---|---|
| `verify-alpha.mjs` | Is this frame actually transparent, opaque, or neither? |
| `verify-render-pair.mjs` | Are these two renders the same bytes, and if not, where do they differ? |
| `verify-video.mjs` | Does this deliverable match its declared resolution, rate, frame count, duration and audio? |
| `showcase-plan.mjs` | Do two graphics claim the same pixels at the same time? |

All four **write their report with `wx`** — a second run cannot silently replace recorded evidence —
and all four **refuse to write a passing report when the check fails**. A passing sidecar on disk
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

## Not here yet

A resumable batch probe driver (walk an asset manifest, probe each design, skip the ones already
recorded, keep per-asset logs) was recovered from the same project tooling but is not ported. The
Studio already drives single probes through `scripts/design-kit/probe-launcher.ts`; what is missing
is only the resume wrapper, and it needs the Studio's `tsx` and a Chromium path, so it cannot be
dependency-free like the four above.
