# Verification tools

This file describes five tools that verify design output.

**Done when:** you can name the tool that answers your question and read its pass or fail.

Each tool answers one question about a file. A person would otherwise answer that question by looking
and guessing. Each tool exits non-zero when the answer is no. So each tool can gate a pipeline.

The tools need no install. They use plain Node and `ffmpeg`/`ffprobe` on `PATH`. This is deliberate.
A check that runs in one prepared environment only gets skipped.

**All five commands run in this workspace.** Node and ffmpeg are present. Only `probe-batch.mjs`
carries a limit: it probes through a projects root's own entry point, and that entry point is absent
here. See its section.

| tool                     | question it answers                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `verify-alpha.mjs`       | Is this frame actually transparent, opaque, or neither?                                     |
| `verify-render-pair.mjs` | Are these two renders the same bytes, and if not, where do they differ?                     |
| `verify-video.mjs`       | Does this deliverable match its declared resolution, rate, frame count, duration and audio? |
| `showcase-plan.mjs`      | Do two graphics claim the same pixels at the same time?                                     |
| `probe-batch.mjs`        | Probing a whole project's designs: what has passed, and what needs fixing?                  |

All five write their reports with `wx`. A second run cannot silently replace recorded evidence. All
five refuse to write a passing report when the check fails. A passing sidecar on disk means the check
passed. It never means "the run happened".

## verify-alpha.mjs

This tool checks whether a frame is transparent, opaque, or neither.

```text
node verify-alpha.mjs --image <png> [--expect all-transparent|any-transparent|all-opaque|any-opaque]
                      [--report <json>]
```

Run it from the workspace root.

The tool reads the decoded alpha plane through ffmpeg. It reports a histogram. The histogram holds
fully transparent, partially transparent, fully opaque and the maximum alpha value.

**The trap it exists for:** an image with no alpha channel yields **zero bytes** from `alphaextract`.
A naive byte count records a fully opaque image as an empty or failed read. The tool tests channel
presence first from the container's `pix_fmt`. The tool reports an image without alpha as opaque by
definition. The tool never reports it as transparent.

`any-transparent` means any pixel below fully opaque. That includes partial alpha. That is what the
question means in design work. `anyFullyTransparent` in the report keeps the strict reading available.

## verify-render-pair.mjs

This tool checks whether two renders are the same bytes, and where they differ.

```text
node verify-render-pair.mjs --a <png> --b <png> [--expect identical|different]
                            [--max-differing <pixels>] [--report <json>]
```

Run it from the workspace root.

The tool decodes both images to raw RGBA. It compares them pixel by pixel. It reports how many pixels
differ in colour, how many differ in alpha only, and the largest single-channel delta. A dimension
mismatch is itself a failed comparison. The tool reports it as such.

Identical bytes are **not** visual acceptance. A difference count is not a fidelity score. This tool
answers "are these the same bytes". You need that answer when you check that a refactor changed
nothing.

## verify-video.mjs

This tool checks that a deliverable matches its declared resolution, rate, frame count, duration and
audio.

```text
node verify-video.mjs --video <file.mp4>
     [--expect-width W] [--expect-height H] [--expect-fps F] [--expect-frames N]
     [--expect-duration S] [--expect-audio none|present]
     [--scene-seconds 4,12,20] [--contact-sheet <jpg>] [--report <json>]
```

Run it from the workspace root.

The tool counts **actually decoded frames** (`ffprobe -count_frames`), not the container's summary. It
cross-checks that the frame count agrees with the declared rate and duration. If those three disagree,
one of them is wrong. The report says so.

A blank encode and a finished encode can be the same file size. The tool records the file size for the
record and uses it for nothing else. The contact sheet lets a person look at frames. It carries **no
burned-in timestamps**. This host's ffmpeg has no `drawtext` filter. The report maps each tile to its
second in `contactSheetSeconds`. The report does not pretend the labels are there.

## showcase-plan.mjs

This tool checks whether two graphics claim the same pixels at the same time.

```text
node showcase-plan.mjs --plan <plan.json> [--report <json>] [--allow-outside]
```

Run it from the workspace root.

The tool checks a composition plan before anything renders. It checks that every module's rect is
inside the canvas. It checks that every `stop` comes after its `start`. It checks every pair of modules
for a **time and space** collision. It reports uncovered spans in the timeline as information, not as
errors.

The plan supplies each module's final rect. Deriving that rect from an `.ograf` package is the caller's
job. That keeps this check readable and free of an archive reader. The tool has run against a real
13-module production plan. It agreed with the plan (no collisions). It has also run against synthetic
plans built to collide, to sit outside the canvas and to run backwards.

## probe-batch.mjs

This tool probes a whole project's designs. It reports what has passed and what needs fixing.

```text
node probe-batch.mjs --projects <projects-root> --manifest <manifest.json> --out <dir>
     [--resume] [--force] [--continue-on-failure] [--report-dir <dir>]
     [--probe-args "<launcher flags>"]
```

This tool runs here. Its probing does not: it probes each design through a projects root's own entry
point, and that entry point is absent in this workspace. Use the other four tools, which need only a
file.

The tool walks a manifest of designs. It probes each design through the projects root's own entry point
(`tools/ograf.mjs probe`). Resolve this reference in the bound source checkout; if missing, report that reference as unavailable. The browser runtime, the pinned
Playwright, the Chromium path and the design-path resolution all come from the root. They do not come
from this tool.

- **The tool rewrites the progress file after every asset.** A crash costs at most the asset in flight.
- **`--resume` skips only what passed.** The tool retries a recorded failure. The reason to re-run a
  batch is almost always a fixed failure. (The recovered original skipped every recorded id. That made
  a corrected asset impossible to re-run without editing the file.)
- **The tool stops at the first failure** and keeps the log. Give `--continue-on-failure` to continue
  past a failure.
- `--force` preserves the previous record as `progress.json.previous.json`.
- `summary.json` describes the most recent run. Each run also writes an immutable
  `run-<timestamp>.json`. No earlier run's record can be lost.

Manifest shape:

```json
{
  "assets": [
    { "id": "station-clock", "design": "design-workspaces/<slug>/station-clock.design.json" },
    { "id": "overview", "design": "...", "skip": true }
  ]
}
```

The manifest path `design-workspaces/<slug>/station-clock.design.json` does not resolve. That path is
absent in this workspace.

### The frame set is derived, not assumed

The launcher requires that an explicit `--frames` list contains both `0` and the design's native
total. The launcher rejects any frame beyond that total. A fixed list therefore only suits designs that
happen to be that long. The launcher refuses to probe a 460-frame design with `0,12,24,33,42`.

By default this tool computes the total from the design's own lifecycle. The expression is
`transitions.reduce(sum durationFrames)`. That is the same expression the launcher uses. The tool
probes the settle point of every step.

```text
ogf01-canary           transitions [28,140,268,24] -> frames 0,28,168,436,460
lifecycle-anchor-test  transitions [28,20,18]      -> frames 0,28,48,66
```

The tool records a design with no usable lifecycle transitions as `NO_FRAME_SET`. It does not probe that
design with a frame set that means nothing. `--probe-args` overrides the launcher flags entirely.

### When a log reports a lifecycle mismatch

A log can read _"Final native lifecycle differs from the declared duration"_. Then the design is the
problem, not the tool. The launcher compiles the design. It refuses when the compiled composition comes
out a different length from the declared chain. This is measured on two real designs:

| design                  | declared | compiled | delta |
| ----------------------- | -------- | -------- | ----- |
| `ogf01-canary`          | 460      | 484      | +24   |
| `lifecycle-anchor-test` | 66       | 70       | +4    |

Fix the design so the two agree. Then re-run with `--resume`. Retrying exactly the failures is what
resume is for.
