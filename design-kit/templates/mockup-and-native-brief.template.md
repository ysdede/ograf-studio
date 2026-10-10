# Fillable mockup and native implementation brief

This brief covers the mockup prompt and the native implementation for one graphic.

**Done when:** every bracketed field is filled and the graphic is ready to build and review.

Replace the bracketed fields. Use this brief with reference-review.template.md and the existing
native v2 schema and guides. This brief is review and prompt support, not a second scene format.

## 1. Reference identity and scope

- Workspace / graphic / purpose: [local path, name, audience and broadcast use]
- Authoritative inputs: [path/hash and role: visual inspiration, exact written values, native constraint]
- New generated reference or original reconstruction: [choose explicitly]
- Required fidelity: [inspiration / exact reconstruction; unresolved visual differences block exact acceptance]
- Native HOLD baseline: [actual rendered frame, packaged resources, input hash; separate from independent concept approval]
- Candidate version / designer review: [version, reviewer, selected/rejected parts]
- Copy scope / deferred cases: [actual routine samples and named backlog entries]

## 2. Imagegen prompt

```text
Use case: ui-mockup
Asset type: one full-page broadcast [graphic] mockup, HOLD state
Primary request: [one original graphic; visual purpose and chosen art direction]
Scene/backdrop: [actual transparency request or named calibration matte/background]
Style/medium: [palette, typography character, shape/material language]
Composition/framing: [canvas/aspect, broadcast slot, hierarchy and safe margins]
Visible parts: [every required surface, signal, text, logo/resource and marker]
Text (verbatim): "[exact copy]"
Constraints: [one frame; required and avoided treatments; no editor UI/collage/watermark]
Output role: new static art-direction candidate; exact native math/fonts/motion in companion sheet
```

For transparent output, set the tool's transparent_background=true. Keep the original generated
bytes, prompt, dimensions, hash and source path in the workspace. Do not infer an exact recovery
of the original image.

## 3. Native build sheet — fill existing design-package fields

| Domain                     | Fill / decide                                                                 | Existing destination                                          |
| -------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Canvas                     | width, height, FPS, alpha, intended renderer/profile                          | canvas, delivery                                              |
| Brand                      | tokens, actual linked values, style decisions                                 | domains.brandKit, native operations                           |
| Geometry                   | semantic role/name, kind, z-order, x/y/w/h, parent/clip, path and constraints | batches, checks                                               |
| Typography                 | real face bytes/license, family/weight/style, size/floor, runs, fit/alignment | assets, native text operations, browserLayoutChecks           |
| Data                       | root/leaf key, type, default, limits, binding, missing/invalid behavior       | native field/binding operations, fieldIntents, dataCases      |
| Motion                     | Start/IN/HOLD/UPDATE/OUT/End, per-layer property keys and easing              | lifecycle, native tracks, runtimeCases                        |
| Assets/media               | actual file/hash/provenance, crop/alpha; source/trigger/fallback              | assets, domains.assetsMedia                                   |
| Rules/collections/advanced | used, not needed with reason, or exact blocked requirement                    | all required domain decisions and native operations           |
| Acceptance                 | measured targets/tolerances, renderer/frame/data, expected visible parts      | checks, browserLayoutChecks, runtimeCases, brief.visualReview |

Each numeric choice: [written-exact / native-measured / newly-authored, with path/hash/rationale].
Keep initial authored boxes, fitted glyph size, hug-width HOLD bounds and painted extents distinct.

## 4. Review and delivery

- Required visible-part mapping and source conflicts: [filled reference-review table]
- Numeric / data / fonts / runtime / visual / certification: [separate evidence and actual status]
- Exact master/export/captures: [paths/hashes and profile]
- Open differences and backlog: [specific issue; no automatic PASS or promise of perfection]

## 5. Raster and final-output quality

Fill this section when you use rasters, reference reconstruction or video delivery. Otherwise,
state not needed. Follow [OUTPUT_QUALITY_WORKFLOW.md](../OUTPUT_QUALITY_WORKFLOW.md). This section
records review decisions. Use the existing asset intents and six-gate evidence, not new
design-package keys.

- Logical canvas / native FPS: [dimensions, FPS]
- Final video / capture: [output dimensions/FPS, viewport/DPR, verified PNG dimensions]
- Raster pixel budget per resource: [hash, decoded dimensions, used source crop, largest final
  placement including transforms/output scale, minimum density, exception/replacement decision]
- Native cutout fit: [image frame/aspect, exact mask, focal point, integer measured geometry]
- Imagegen resource scope: [clean-plate prompt, actual dimensions, reconstructed versus original]
- Media panes: [native interior rectangles, source/crop resolution, trim/loop/fit, excluded clips,
  native cue versus external composition, target renderer/profile]
- Encoding/resampling: [codec/quality/pixel format, composite resolution, downsample count/filter,
  native versus upscaled footage]
- Final evidence: [quality-helper JSON, lossless overlay and decoded full-size video frame hashes,
  1:1 edge/text/photo review, source/intermediate/output hashes, actual commands]
- Timing: [authoring, build/certification, retries, corrections, generation, render, packaging;
  actual call count or not instrumented]
