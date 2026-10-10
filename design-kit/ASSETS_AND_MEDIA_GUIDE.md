# Assets and media authoring guide

This file tells you how to author assets, fonts and media as native objects.

**Done when:** every asset, font and media cue has a native record and evidence, and the package validates.

## Choose the native representation

Match each need to its native representation.

- [ ] 1. Use `Asset` (`kind: image`) for a still raster or SVG image.
      - An Image layer or an image field references it.
      - Import it with Resources or `ograf_import_asset`.
      - Reference it as `asset:<id>`.
- [ ] 2. Use `Asset` (`kind: font`) for a font.
      - Give it family, weight and style, and optional license metadata.
      - Import the font with its descriptors.
      - Use its family in Text layers.
- [ ] 3. Use `Asset` (`kind: source`) for another bundled file.
      - Supported text MIME values are CSS and plain text.
      - Import it with `ograf_import_asset`.
      - An unknown extension needs an explicit supported `mimeType`.
- [ ] 4. Use an Image Sequence element for ordered still frames.
      - Its `frames` are asset references, its `fps` is frames per second, and its `loop` is boolean.
      - Import each frame and reference each as `asset:<id>`.
- [ ] 5. Use a Lottie element for a self-contained vector animation.
      - It embeds `animationData`.
      - Import or select a complete JSON animation in Studio.
      - Its JSON is part of the element, not an asset registry entry.
- [ ] 6. Use a Sound Event for a timeline sound marker.
      - A Sound Event is an edge-triggered one-shot on the composition timeline.
      - Import audio under Resources → Audio.
      - Then use Add at Playhead or drag onto the ruler.
- [ ] 7. Use a composition-level Media Cue for advanced audio, video or live playback.
      - Import the clip first.
      - Then add or update the cue with native media cue operations.
- [ ] 8. Do not represent playback as a canvas image or a generic attachment.
- [ ] 9. The MCP operation schema is strict.
      - It uses the native `add_media_cue`, `update_media_cue` and `remove_media_cue` operations.
- [ ] 10. A Media Cue owns trigger, source selection, trimming, duration, speed, loop, volume, mute, retrigger and transition.
- [ ] 11. Video and live sources can target one paintable layer.
      - Audio remains nonvisual.
- [ ] 12. The system does not convert legacy experimental audio layers into cues.

## Import and resource records

- [ ] 1. The `ograf_import_asset` MCP tool accepts a workspace-relative `path` and `expectedRevision`.
- [ ] 2. Optional inputs are `compositionId`, display `name`, `mimeType`, font descriptors, `packagePath`, `licenseName`, `licenseUrl` and `licenseText`.
- [ ] 3. The tool embeds the file bytes and returns an `asset:<id>` reference.
- [ ] 4. The tool enforces allowed workspace paths and a 32 MiB per-file limit.
- [ ] 5. The tool supports these extension mappings.
      - Supported extensions are PNG, JPEG, GIF, WebP, SVG, MP4, WebM, MP3, WAV, OGG, TTF, OTF, WOFF, WOFF2, CSS and TXT.
- [ ] 6. An unrecognized extension maps to `application/octet-stream`.
      - The import fails unless you supply a supported MIME explicitly.
- [ ] 7. `ograf_import_svg_bundle` accepts SVG and companion CSS, image and font files.
      - It allows up to 64 paths and 64 MiB total, with 32 MiB each.
      - Use it for a referenced SVG bundle.
- [ ] 8. Native `Asset` metadata includes `id`, `name`, `kind`, `dataUri`, `mimeType`, `originalFileName`, `byteSize`, `durationMs` and `packagePath`.
      - `originalFileName` is optional.
      - `kind` is one of `image`, `media`, `audio`, `font` or `source`.
      - Font fields are `fontFamily`, `fontWeight` and `fontStyle`.
      - Optional license fields are name, URL and text.
- [ ] 9. The importer derives `kind` from the MIME type.
      - `durationMs` applies to decoded audio and video.
- [ ] 10. No waveform or thumbnail field is required.
- [ ] 11. The current MCP `ograf_import_asset` path embeds bytes and import metadata.
      - It does not decode or populate `durationMs`.
      - Editor media import can supply the decoded duration.
- [ ] 12. Do not assume an MCP-imported cue has a known clip duration.
- [ ] 13. Read the actual asset record and measure the source independently.
      - Author explicit `durationFrames` or `trimEndMs` when you need a known cue length.
- [ ] 14. A null duration with an unknown source length falls back to the composition end.
      - It is not a measured clip duration.
- [ ] 15. Keep provenance sufficient for reuse.
      - Record the exact source filename, the MIME format and the asset identity.
      - Record license or permission evidence for supplied artwork, footage, audio, fonts and attachments.
- [ ] 16. License metadata fields are optional in the native schema.
      - Their presence does not prove rights or grant a license.
- [ ] 17. Confirm redistribution and embedding rights before export.
- [ ] 18. Do not put local machine paths, private device or camera data, credentials or transient URLs into a portable project.
- [ ] 19. Use `packagePath` only as a relative package path.
      - The native helper rejects absolute paths, backslashes, drive-prefixed paths and `..` segments.
- [ ] 20. Export writes registered assets once as package resources.
      - Data references resolve them in the editor and runtime.
- [ ] 21. Audit the package manifest and the actual resource bytes when you package.
- [ ] 22. For fonts, provide family, weight and style descriptors.
      - The exported runtime then registers the embedded file.
- [ ] 23. Prefer documented license metadata where it applies.
- [ ] 24. Verify the selected face, glyph coverage, shaping and fit in the target renderer.
      - The descriptor alone is not a visual or legal check.
- [ ] 25. Lottie currently requires a complete self-contained document.
      - It needs positive `fr`, `w` and `h`.
      - It needs finite `ip` and `op`, with `op` greater than `ip`.
      - It needs a `layers` array and embedded image data.
      - It needs no external font path.
- [ ] 26. The supported light Canvas profile rejects segmented JSON and luma mattes.
- [ ] 27. The Canvas renderer ignores expressions and reports a warning.
- [ ] 28. The 20 MiB JSON limit is specific to Lottie import.
      - It differs from the generic asset-import limit.

## Media Cue authoring card

- [ ] 1. The native cue shape is in `packages/scene-model/src/types.ts`.
      - `packages/agent-tools/src/schemas.ts` validates the strict input fields.
- [ ] 2. Add requires all cue fields except the generated optional `id`.
      - Update accepts a strict partial patch.
      - Nested values replace whole nested objects.
      - Remove takes `cueId`.
- [ ] 3. All three run through revision-checked `ograf_apply_operations`.
      - Native operation application is transactional.
- [ ] 4. The included scenario is a raw operation template.
      - Resolve references and import real approved assets before use.
- [ ] 5. `id` is optional on add.
      - It is a nonempty string when supplied.
      - It is the stable cue identity.
      - Omit it and the system generates one.
- [ ] 6. `name` is required on add.
      - It is a nonempty string.
      - It is the human-readable label.
- [ ] 7. `sources` is required on add.
      - It is an array with at least one source.
      - Each source has a unique authored ID and name in practice.
      - A clip source has `mediaType` audio or video and a nonempty `src`.
      - A live source has a nonempty `tag` and an optional fallback.
- [ ] 8. `activeSourceId` is required on add.
      - It is a string or null.
      - It selects one `sources[].id`.
      - A native update resets to the first source when the selected ID is absent.
- [ ] 9. `trigger` is required on add.
      - It is a timeline `{startFrame: integer >= 0}`, a lifecycle `{keyframeId}`, a custom action `{actionId}`, or manual.
      - Timeline uses zero-based frames.
      - Lifecycle anchors to a keyframe.
      - A custom action dispatches from a runtime action.
      - Manual is a preview or manual trigger.
- [ ] 10. `trimStartMs` is required on add.
      - It is a number >= 0.
      - It is the source offset in milliseconds.
- [ ] 11. `trimEndMs` is required on add.
      - It is a positive number or null.
      - Null uses the imported source duration where known.
      - When set, it must exceed the trim start for meaningful playback.
- [ ] 12. `durationFrames` is required on add.
      - It is a positive integer or null.
      - Null derives duration from source trim and speed when duration metadata exists, else the composition end.
      - An explicit duration overrides.
      - The frame count uses the composition frame rate.
- [ ] 13. `loop` is required on add.
      - It is a boolean.
      - It is the repeat policy.
- [ ] 14. `speed` is required on add.
      - It is a number from 0.1 to 16.
      - It is the playback rate multiplier.
- [ ] 15. `volume` is required on add.
      - It is a number from 0 to 1.
      - It is the linear authored volume.
- [ ] 16. `muted` is required on add.
      - It is a boolean.
      - It mutes playback.
- [ ] 17. `retrigger` is required on add.
      - Its values are `restart`, `resume` and `ignore`.
      - It sets the behavior for a repeated trigger while playing.
- [ ] 18. `transition` is required on add and is an object.
      - `type` is cut or crossfade.
      - `durationFrames` is an integer >= 0.
      - `audio` is follow-picture, cut or crossfade.
      - `onFailure` is keep-current, fallback or transparent.
- [ ] 19. The `transition` frame count is a zero-based duration.
      - The failure policy applies when the incoming source fails.
- [ ] 20. `visual` is required on add and is an object.
      - `targetLayerId` is nullable.
      - `fit` is cover, contain or fill.
      - `positionX` and `positionY` are each 0 to 1.
- [ ] 21. `visual` describes video and live presentation.
      - A non-null target must resolve to an existing paintable layer.
      - Audio needs no target.
      - The position is a normalized focal point.
- [ ] 22. A clip `src` accepts a URL, a data URI or an `asset:<id>`.
      - Use imported assets for portable packages.
- [ ] 23. Live sources use a renderer tag and an optional image or video fallback.
- [ ] 24. The hook is `zd-ograf-media` version 1 and declares `ZeroDensityHTML >= 1.0`.
      - Remote URLs need public reachability and CORS.
- [ ] 25. Webcam permission and device selection stay local and are not serialized.
- [ ] 26. The hook declaration does not prove the target renderer supplies a live feed.
- [ ] 27. Media Cue operations force `supportsRealTime=true` and `supportsNonRealTime=false`.
- [ ] 28. The cue profile is real-time-only.
- [ ] 29. Crossfade double-buffers audio and video.
      - The outgoing video capture waits for the incoming source to become ready.
- [ ] 30. Static schema tests do not certify synchronization, crossfade quality, failure handling or live availability.
- [ ] 31. Use runtime playback and exact-target certification.

## Package assets versus direct MCP import

- [ ] 1. In a design-kit package, list real resources in the top-level `assets[]` with its generated schema.
- [ ] 2. The canonical `buildPackage` helper verifies confined paths and byte hashes.
      - It calls the standalone `ograf_import_asset` for each resource before scene batches.
      - It resolves `$asset:<key>` to the returned reference.
- [ ] 3. Do not insert `import_asset` into `batches[].operations`.
      - The MCP import tool and the native batch operations are different contracts.
- [ ] 4. Package asset entries do not accept `mimeType`.
      - Known file extensions supply the import MIME type.
- [ ] 5. Direct MCP use can call `ograf_import_asset` separately with its own schema.
      - It can include an explicit supported `mimeType` when needed.
- [ ] 6. The native batch `add_asset` operation is another route.
      - It takes MIME metadata and inline base64 `data`.
      - It is not a filesystem import-tool invocation.
- [ ] 7. Use the exact generated contract for the route you choose.
- [ ] 8. The sources are `scripts/design-kit/kit.ts` and `scripts/design-kit/schema.ts`.
      - `kit.ts` holds the asset import loop.
      - `schema.ts` holds the package asset schema.
      - The operations and import tool inventories are in `packages/agent-tools/src/toolRecords.ts`.

## Native authoring templates

- [ ] 1. The human input card is `templates/assets-media-fields.template.json`.
      - It is a questionnaire for decisions and evidence.
      - It is not executable source and not a new scene DSL.
      - Replace every `REPLACE` value.
      - Include supplied resource and license details.
      - Record unavailable evidence explicitly.
- [ ] 2. The raw operation example is `templates/assets-media-scenario.template.json`.
      - Resolve its composition, layer, source, keyframe and asset placeholders from a real project.
      - Submit it through `ograf_apply_operations` with the current revision.
      - Import bytes first with `ograf_import_asset`.
      - The example does not define a parallel DSL.

## Evidence boundary

- [ ] 1. Native contract tests can prove schema acceptance and rejection, helper arithmetic, reference resolution and model mutations.
- [ ] 2. They do not decode real user media or measure font glyphs.
- [ ] 3. They do not prove licensing or show artwork fidelity.
- [ ] 4. They do not test device permissions or synchronize actual playback.
- [ ] 5. They do not validate a live hook or certify browser and package playback.
- [ ] 6. Keep those gates open until you review and exercise the exact files and runtime target.

## Validate the projected profile

- [ ] 1. A successful MCP transport response is not a valid-project assertion.
- [ ] 2. A schema-valid dry-run can return `validation.valid:false` with profile errors.
      - It leaves the native session unchanged.
- [ ] 3. Check those errors before the live apply.
- [ ] 4. The design-kit inspection and CLI acceptance gate also requires native validation to pass.
- [ ] 5. Media Cue creation and update select real-time output.
      - A later request for non-real-time support with cues fails native project validation.
- [ ] 6. Do not infer profile compatibility from `isError` alone.

## Update and remove registered assets

- [ ] 1. `update_asset` changes metadata only.
      - It does not replace uploaded bytes or the MIME type.
- [ ] 2. A nullable `packagePath` explicitly clears the path.
- [ ] 3. `remove_asset` is guarded.
      - Without `force`, removal fails atomically while consumers use `asset:<assetId>`.
      - Those consumers are native image, audio and image-sequence references.
      - They also include media-paint clip and fallback references.
      - They also include root image-url and file-path field defaults.
- [ ] 4. `force:true` clears those consumers in the same authoring transaction.
      - Image and audio sources become null.
      - Sequence entries are filtered.
      - Paint fallback and clip references are detached or replaced with a neutral paint.
      - These root field defaults become empty strings.
- [ ] 5. **Current gap:** `composition.mediaCues[].sources` can hold `asset:<assetId>` in a clip `src` or a live-source `fallback`.
      - `remove_asset` does not scan or clear those references.
- [ ] 6. A cue can retain a dangling asset reference after removal.
      - Inspect cues before you remove media assets.
- [ ] 7. Removing a font can leave text layers requesting the removed family.
      - It emits a fallback-font warning.
- [ ] 8. Inspect operation warnings and the resulting references.
      - Force does not rewrite arbitrary strings or external payloads.
- [ ] 9. Source files are `packages/agent-tools/src/schemas.ts` and `packages/authoring-core/src/operations.ts`.
      - `schemas.ts` holds `add_asset`, `update_asset` and `remove_asset`, around lines 676 to 728.
      - `operations.ts` holds the asset cases around lines 1381 to 1519.
      - Removal enumerates `composition.layers` and `composition.dataFields`, but not `composition.mediaCues`.
- [ ] 10. The cue source type is `MediaCueSource` in `packages/scene-model/src/types.ts`, around lines 990 to 1006.
      - The native layer-consumer behavior test is `scripts/design-kit/native-surgery.test.ts`.
      - The Media Cue reference-gap regression is `scripts/design-kit/media-cue-asset-removal.test.ts`.
- [ ] 11. The isolated `scripts/design-kit/media-cue-asset-removal.test.ts` reproduces this cue-reference gap in dry-run.
      - It covers both guarded and forced removal.
- [ ] 12. Native validation returns a missing-asset error while the projected cue keeps its reference.
      - The committed project and revision remain unchanged.
- [ ] 13. Remove or replace the cue source before asset removal.
      - Then validate the exact batch.
- [ ] 14. This operation provides no automatic cue cleanup.
- [ ] 15. Nested object and array default values are also omitted from the removal consumer scan.
- [ ] 16. The asset-removal regression separately reproduces retained object and array defaults for both force values.
      - It verifies native validation rejects the projected missing references without committing.
- [ ] 17. Clear or replace those defaults explicitly before removal.
- [ ] 18. The operation does not recursively clean native data defaults.

## Font license metadata and compiled-package round trips

- [ ] 1. A font asset with nonblank `licenseText` compiles an explicit `licenseSource` package path.
      - Studio compiles the path `licenses/<font-asset-id>-LICENSE.txt`.
      - It carries a nonempty `licenseName`.
- [ ] 2. Export emits the license text at that path.
- [ ] 3. On package import, an explicit path is normalized and resolved to that exact packaged license file.
      - The importer preserves the decoded license text, including a UTF-8 BOM.
      - It uses the descriptor's nonempty `licenseName` as supplied.
- [ ] 4. Separate paths let font records with identical font bytes keep distinct license content and labels.
- [ ] 5. An explicit but unsafe, missing or unresolvable `licenseSource` produces a warning.
      - The importer does not guess a replacement association from copyright text in that case.
      - Unassociated packaged license files are retained as separate source assets.
- [ ] 6. Compiled descriptors without `licenseSource` keep the legacy copyright-family matching heuristic.
      - This compatibility path can be ambiguous.
      - Do not treat it as a proven legal or per-font association.
- [ ] 7. Exact duplicate font faces still collapse during import.
      - They collapse when the package font path, family, weight and style are identical.
- [ ] 8. A collapsed face with another distinct license path can keep that license as a standalone source asset.
      - That asset has no per-font association.
- [ ] 9. Review warnings and the resulting asset records when you import such packages.

## Asset path base

- [ ] 1. `assets[].path` is relative to the Studio repository or MCP workspace root.
      - It is not relative to `graphic.design.json`.
      - It is not relative to the shell working directory.
- [ ] 2. A file at `design-workspaces/my-graphic/assets/fonts/MyFont.ttf` needs that full repository-relative path.
      - Write that full path in the design package.
- [ ] 3. The path `assets/fonts/MyFont.ttf` instead refers to the repository's root `assets/` directory.
- [ ] 4. Helpers use the repository root as their base.
      - Keep imported files inside that root.
      - Record their actual byte hashes.
- [ ] 5. This rule also applies to connected workspaces.
      - Use the canonical source-root path printed by the workspace helper.

## Effective raster pixel budgets

- [ ] 1. Before you import or replace raster plates, read [OUTPUT_QUALITY_WORKFLOW.md](OUTPUT_QUALITY_WORKFLOW.md).
- [ ] 2. Record the decoded source dimensions, the used crop and the largest final output placement.
      - Record them in the existing image intent `resolution`, `crop` and `aspect`.
- [ ] 3. A high-resolution full image can still supply too few pixels inside a small used crop.
- [ ] 4. A budget of >=1 source pixel per final display pixel is a preflight, not visual certification.
- [ ] 5. Native image `contain` fitting and Media Cue `visual.fit` are different contracts.
      - Use discovered properties and exact native masks.
      - Do not invent an image-fit key.
