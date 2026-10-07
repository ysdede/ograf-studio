# Raster and final-output quality workflow

Use this workflow for reference-image reconstruction, raster-bearing graphics and rendered video
showcases. It supplements the existing native design package and six acceptance gates; it is not
a second scene format. Run geometry/data/font/runtime checks as usual. Numeric or certification
PASS alone does not establish visual fidelity, source-media sharpness or final encoded quality.

## 1. Declare quality before authoring

Use existing `canvas`, `delivery`, asset `intent.use` and `brief.visualReview` fields. In the
workspace brief, record logical canvas/FPS, requested output dimensions/FPS, alpha intent,
capture viewport/DPR, expected bitmap dimensions and encoder/downsample policy. Do not add
unknown keys to the strict design-package or MCP schemas. Attach quality reports and images to
the existing visual/certification-artifact evidence; no seventh acceptance gate is introduced.

For each raster, record actual decoded source dimensions, the used source-pixel crop after
fitting/masking, maximum final displayed dimensions and provenance/hash. Put the numeric budget
in the existing image intent `resolution` string and crop/focal decision in `crop`/`aspect`.
Text, data labels, shapes and icons should stay native when their appearance is supported.
Decorative photos/textures can be raster; generated replacement art must be identified as
reconstructed artwork rather than recovered original detail. Correct explicit semantic mistakes
such as duplicate compass N labels and record the decision instead of reproducing them blindly.

## 2. Check effective raster pixels and fitting

`densityX = usedSourcePixelsX / finalDisplayedPixelsX`, likewise Y. Final displayed dimensions
include parent/module transforms, showcase placement and output scale. Use the minimum density.
A value below 1 identifies source enlargement; a value at or above 1 is only a pixel-budget check,
not proof of focus, texture quality, correct filtering or visual fidelity. Measure the used crop,
not the entire source image. Evaluate the largest intended placement. Record unknown crop bounds
as unresolved; do not substitute full-image dimensions and claim adequate density.

```powershell
python scripts/design-kit/output_quality.py raster --source-width 2000 --source-height 1000 --used-width 1000 --used-height 500 --display-width 600 --display-height 300 --scale 2
```

Here logical 600x300 becomes 1200x600 output pixels; the budget is insufficient. Regenerate or
replace the resource, reduce its placement, or disclose an accepted exception. Never increase a
numeric tolerance to conceal a fitting defect. Imagegen prompts should request the photographic
subject, subject placement, aspect and clean plate without baked typography; inspect actual
returned dimensions/aspect because requested dimensions are not guaranteed.

In the Studio 0.22 implementation used by Civic/Harbor, ordinary image layers render with
`objectFit = contain` (`packages/ograf-runtime/src/renderElement.ts`). This is distinct from
Media Cue `visual.fit`; do not invent an ordinary-image MCP `cover` property. For a fixed cutout,
use a source-aspect native image frame that covers the intended cutout and a separate exact
native path/alpha mask. Review coverage and matte edges on the rendered frame. Studio rounded
the tested image-frame geometry to integer pixels; author deliberate integer frames and compare
actual native measurements. Keep the original mask geometry, paint order, data and motion.

## 3. Inspect the actual encoded video

For a 1080p showcase with fine edges, prefer 1920x1080 logical capture at DPR2, verify actual
3840x2160 PNGs, composite at 4K, then downsample the opaque composition once with a documented
filter. A true 4K deliverable retains 3840x2160 output. This is capture/export policy, not a
mandatory 4K native canvas or an OGraf engine change. Avoid repeatedly resizing transparent
overlays. Record codec, quality setting, pixel format and any upscaling; CRF14/yuv420p was the
Harbor H.264 showcase choice, not an OGraf standard. Chroma subsampling can affect colored edges.

```powershell
python scripts/design-kit/output_quality.py video --file '<absolute showcase.mp4>' --ffprobe '<absolute ffprobe executable>' --width 3840 --height 2160 --fps 25/1 --frames 2000 --seconds 80
```

The helper decodes/counts frames and checks dimensions, rational FPS, duration and hashes. It
does not test alpha, visual sharpness, native timing or all-frame determinism. Save its JSON
stdout as evidence. Also retain a lossless overlay PNG and decoded full-resolution MP4 frames
at representative text, diagonal/mask, photo and media-window stages. Review at 1:1 pixels or
explicitly recorded zoom, over both quiet and busy backgrounds. Contact sheets are navigation
previews, not sharpness evidence. If the MP4 is soft, distinguish source pixels, capture scaling,
resampling and encoding; do not attribute it to the preview without inspecting the file.

Record exact design/package/resource/video hashes and commands. Distinguish original footage
hashes from normalized intermediate clip hashes. Source 4K, upscaled footage and small speaker
crops are separate facts; a 4K container cannot restore lost source detail.

## 4. Keep native delivery and showcase scope separate

Retain `.ogs` as the editable master. `.ograf.zip` import render parity does not prove recovery
of authoring-only groups, guides, constraints or locks; record actual import warnings/losses.
External FFmpeg video/cat composition does not embed Media Cues into the packages. If native
media delivery is required, use the discovered cue/paint contract, target hook/profile and actual
runtime playback checks. Media Cues are real-time-only in the current contract. For split windows,
declare exact native interiors, fit/focal points, source trim/loop, labels/borders and cue timing.
Prefer clean single-subject footage with adequate used-crop pixels; cropping a multi-panel source
may improve framing while reducing its resolution. Respect explicit excluded clips/content.

## 5. Preserve honest statuses and performance measurements

Missing schema is accepted only for a verified zero-field graphic; a malformed/dataful schema
must still fail. Zero changed bindings in an intentionally no-field asset is a coverage scope
issue, not permission to add fake fields or suppress other runtime failures. The remaining generic
changed-binding assertion gap stays documented until independently fixed/tested.

Heartbeat latency is advisory; connected editor state, real operation deadlines and certification
registry checks remain required. Owned headless browsers are supported by the canonical launcher;
foregrounding the user's tab is not a general remedy. Keep raw failures and scoped reviewed
acceptance separate. Human production approval is not granted by these checks.

Measure creative authoring, native build/certification, retries, visual corrections, image
generation, video rendering and packaging separately. Include wall duration and exact scope;
count real MCP calls only if instrumented. Do not compare a complete multi-asset certified/video
delivery to an unmeasured six-minute generation claim or infer runtime FPS from pipeline time.
Prefer filtered queries and hash-linked reports rather than repeated giant snapshots. Supported
batch reuse and compact evidence are backlog work; do not bypass isolation, certification or
invent unsupported reuse flags to make a benchmark faster.

## Tested provenance
