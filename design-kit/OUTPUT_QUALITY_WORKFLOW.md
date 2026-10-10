# Raster and final-output quality workflow

This workflow governs raster and final-output quality for reference-image reconstruction, raster-bearing graphics and rendered video showcases.

**Done when:** Every raster, video and delivery claim has measured evidence, and each reported status stays honest.

## Steps

The two Python helpers in this file do run in this workspace. Run them. The TypeScript tooling
in `scripts/design-kit/*.ts` does not run here, because `node_modules/tsx` is absent.
A helper that reports `"status": "insufficient"` exits 1. That is a check result, not a crash.

### Declare quality before authoring

- [ ] 1. Run the geometry, data, font and runtime checks as usual.
      - This workflow supplements the existing native design package and six acceptance gates.
      - This workflow is not a second scene format.
      - Numeric or certification PASS alone does not establish visual fidelity.
      - That PASS alone does not establish source-media sharpness or final encoded quality.
- [ ] 2. Declare the quality budget before you start authoring.
      - Use the existing `canvas`, `delivery`, asset `intent.use` and `brief.visualReview` fields.
      - Record the logical canvas and FPS in the workspace brief.
      - Record the requested output dimensions and FPS.
      - Record the alpha intent and the capture viewport and DPR.
      - Record the expected bitmap dimensions and the encoder and downsample policy.
      - Do not add unknown keys to the strict design-package schemas.
      - Do not add unknown keys to the MCP schemas.
      - Attach quality reports and images to the existing visual and certification-artifact evidence.
      - This workflow adds no seventh acceptance gate.
- [ ] 3. Record the raster facts for every raster you use.
      - Record the actual decoded source dimensions.
      - Record the used source-pixel crop after fitting and masking.
      - Record the maximum final displayed dimensions.
      - Record the provenance and hash.
      - Put the numeric budget in the existing image intent `resolution` string.
      - Put the crop and focal decision in `crop` and `aspect`.
- [ ] 4. Keep native content native, and label reconstructed art.
      - Keep text, data labels, shapes and icons native when their appearance is supported.
      - Decorative photos and textures can be raster.
      - Identify generated replacement art as reconstructed artwork, not recovered original detail.
      - Correct explicit semantic mistakes, such as duplicate compass N labels.
      - Record each such correction instead of reproducing the mistake blindly.

### Check effective raster pixels and fitting

- [ ] 5. Compute the effective raster density.
      - Compute `densityX = usedSourcePixelsX / finalDisplayedPixelsX`.
      - Compute `densityY` the same way.
      - Final displayed dimensions include parent and module transforms, showcase placement and output scale.
      - Use the minimum density.
- [ ] 6. Read the density value correctly.
      - A value below 1 identifies source enlargement.
      - A value at or above 1 is only a pixel-budget check.
      - That check is not proof of focus, texture quality, correct filtering or visual fidelity.
- [ ] 7. Measure the used crop, not the whole source image.
      - Evaluate the largest intended placement.
      - Record unknown crop bounds as unresolved.
      - Do not substitute full-image dimensions and claim adequate density.
- [ ] 8. Run the raster helper to check a fitting example.
      - The helper command is: `python scripts/design-kit/output_quality.py raster --source-width 2000 --source-height 1000 --used-width 1000 --used-height 500 --display-width 600 --display-height 300 --scale 2`
      - In the example, logical 600x300 becomes 1200x600 output pixels.
      - In that example, the budget is insufficient.
- [ ] 9. Fix an insufficient raster budget.
      - Regenerate or replace the resource, or reduce its placement.
      - Alternatively disclose an accepted exception.
      - Never increase a numeric tolerance to conceal a fitting defect.
- [ ] 10. Write image-generation prompts without baked typography.
      - Request the photographic subject, subject placement, aspect and clean plate.
      - Inspect the actual returned dimensions and aspect.
      - Requested dimensions are not guaranteed.
- [ ] 11. Apply the Studio 0.22 image-fit behaviour.
      - In Studio 0.22, used by Civic/Harbor, ordinary image layers render with `objectFit = contain`.
      - The source is `packages/ograf-runtime/src/renderElement.ts`.
      - This behaviour is distinct from Media Cue `visual.fit`.
      - Do not invent an ordinary-image MCP `cover` property.
- [ ] 12. Build a fixed cutout correctly.
      - Use a source-aspect native image frame that covers the intended cutout.
      - Add a separate exact native path and alpha mask.
      - Review the coverage and the matte edges on the rendered frame.
      - Keep the original mask geometry, paint order, data and motion.
- [ ] 13. Author deliberate integer image frames.
      - Studio rounded the tested image-frame geometry to integer pixels.
      - Compare the actual native measurements.

### Inspect the actual encoded video

- [ ] 14. Choose the capture and export policy for a 1080p showcase with fine edges.
      - Prefer 1920x1080 logical capture at DPR2.
      - Verify the actual 3840x2160 PNGs.
      - Composite at 4K.
      - Downsample the opaque composition once with a documented filter.
      - A true 4K deliverable retains 3840x2160 output.
      - This policy is not a mandatory 4K native canvas or an OGraf engine change.
      - Avoid repeatedly resizing transparent overlays.
- [ ] 15. Record the encode settings.
      - Record the codec, quality setting, pixel format and any upscaling.
      - CRF14/yuv420p was the Harbor H.264 showcase choice, not an OGraf standard.
      - Chroma subsampling can affect colored edges.
- [ ] 16. Run the video helper to check the encoded file.
      - The helper command is: `python scripts/design-kit/output_quality.py video --file '<absolute showcase.mp4>' --ffprobe '<absolute ffprobe executable>' --width 3840 --height 2160 --fps 25/1 --frames 2000 --seconds 80`
      - The helper decodes and counts frames.
      - The helper checks dimensions, rational FPS, duration and hashes.
      - The helper does not test alpha, visual sharpness, native timing or all-frame determinism.
      - Save its JSON stdout as evidence.
- [ ] 17. Retain frame and overlay evidence.
      - Retain a lossless overlay PNG.
      - Retain decoded full-resolution MP4 frames at representative stages.
      - The representative stages are text, diagonal or mask, photo and media-window.
      - Review at 1:1 pixels or at an explicitly recorded zoom.
      - Review over both quiet and busy backgrounds.
      - Contact sheets are navigation previews, not sharpness evidence.
- [ ] 18. Diagnose a soft MP4.
      - Distinguish source pixels, capture scaling, resampling and encoding.
      - Do not attribute softness to the preview before you inspect the file.
- [ ] 19. Record exact hashes and commands.
      - Record the design, package, resource and video hashes and commands.
      - Distinguish original footage hashes from normalized intermediate clip hashes.
      - Treat source 4K, upscaled footage and small speaker crops as separate facts.
      - A 4K container cannot restore lost source detail.

### Keep native delivery and showcase scope separate

- [ ] 20. Keep `.ogs` as the editable master.
      - `.ograf.zip` import render parity does not prove recovery of authoring-only data.
      - That data includes groups, guides, constraints and locks.
      - Record the actual import warnings and losses.
- [ ] 21. Do not expect FFmpeg video or cat composition to embed Media Cues.
      - External FFmpeg video and cat composition does not embed Media Cues into the packages.
- [ ] 22. Use the correct path for required native media delivery.
      - Use the discovered cue and paint contract.
      - Use the target hook and profile.
      - Use actual runtime playback checks.
      - Media Cues are real-time-only in the current contract.
- [ ] 23. Declare the exact facts for split windows.
      - Declare the exact native interiors and fit and focal points.
      - Declare the source trim and loop, labels and borders, and cue timing.
- [ ] 24. Prefer adequate used-crop pixels.
      - Prefer clean single-subject footage with adequate used-crop pixels.
      - Cropping a multi-panel source can improve framing but reduce resolution.
      - Respect explicit excluded clips and content.

### Preserve honest statuses and performance measurements

- [ ] 25. Accept a missing schema only for a verified zero-field graphic.
      - A malformed or dataful schema must still fail.
- [ ] 26. Treat zero changed bindings correctly in an intentionally no-field asset.
      - Zero changed bindings in an intentionally no-field asset is a coverage scope issue.
      - It is not permission to add fake fields.
      - It is not permission to suppress other runtime failures.
      - The remaining generic changed-binding assertion gap stays documented until independently fixed and tested.
- [ ] 27. Keep the required runtime checks.
      - Heartbeat latency is advisory.
      - Connected editor state remains required.
      - Real operation deadlines remain required.
      - Certification registry checks remain required.
- [ ] 28. Use owned headless browsers through the canonical launcher.
      - Foregrounding the user's tab is not a general remedy.
- [ ] 29. Keep raw failures and scoped reviewed acceptance separate.
- [ ] 30. Note that these checks grant no human production approval.
      - Human production approval is not granted by these checks.
- [ ] 31. Measure each work type separately.
      - Measure creative authoring, native build and certification, and retries.
      - Measure visual corrections, image generation, video rendering and packaging.
      - Include the wall duration and the exact scope.
      - Count real MCP calls only if instrumented.
      - Do not compare a complete multi-asset certified or video delivery to an unmeasured six-minute generation claim.
      - Do not infer runtime FPS from pipeline time.
- [ ] 32. Prefer filtered queries and hash-linked reports over giant snapshots.
      - Supported batch reuse and compact evidence are backlog work.
      - Do not bypass isolation or certification.
      - Do not invent unsupported reuse flags to make a benchmark faster.

## Tested provenance
