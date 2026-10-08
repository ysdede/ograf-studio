# Assets and Media Authoring Guide

## assetsMedia

### Choose the native representation

| Need                               | Native representation                                                                                     | Authoring route                                                                                                 |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Still raster or SVG image          | `Asset` (`kind: image`) referenced by an Image layer or image field                                       | Resources import or `ograf_import_asset`; use `asset:<id>`                                                      |
| Font                               | `Asset` (`kind: font`) with family, weight, style and optional license metadata                           | Import font with descriptors; use its family in Text layers                                                     |
| Other bundled file                 | `Asset` (`kind: source`); supported text MIME values are CSS and plain text                               | `ograf_import_asset`; an unknown extension needs an explicit supported `mimeType`                               |
| Ordered still frames               | Image Sequence element whose `frames` are asset references, `fps` is frames/second, and `loop` is boolean | Import each frame; reference each as `asset:<id>`                                                               |
| Self-contained vector animation    | Lottie element embedding `animationData`                                                                  | Import/select a complete JSON animation in Studio; its JSON is part of the element, not an asset registry entry |
| Timeline sound marker              | Sound Event, an edge-triggered one-shot on the composition timeline                                       | Import audio under Resources → Audio, then Add at Playhead or drag onto ruler                                   |
| Advanced audio/video/live playback | Composition-level Media Cue                                                                               | Import clip, then add/update cue using native media cue operations                                              |

Do not represent playback as a canvas image or generic attachment. The MCP operation schema is strict; use native `add_media_cue`, `update_media_cue`, and `remove_media_cue` operations. A Media Cue owns trigger, source selection, trimming, duration, speed, loop, volume, mute, retrigger and transition. Video/live can target one paintable layer; audio remains nonvisual. Legacy experimental audio layers are not converted into cues.

## Import and resource records

The `ograf_import_asset` MCP tool accepts a workspace-relative `path` and `expectedRevision`; optional inputs include `compositionId`, display `name`, `mimeType`, font descriptors, `packagePath`, and `licenseName`, `licenseUrl`, `licenseText`. It embeds the file bytes and returns an `asset:<id>` reference. The MCP tool enforces allowed workspace paths and a 32 MiB per-file limit. Supported extension mappings are PNG, JPEG, GIF, WebP, SVG, MP4, WebM, MP3, WAV, OGG, TTF, OTF, WOFF, WOFF2, CSS and TXT. An unrecognized extension maps to `application/octet-stream` and import fails unless a supported MIME is explicitly supplied. `ograf_import_svg_bundle` separately accepts SVG and companion CSS/image/font files, up to 64 paths and 64 MiB total (32 MiB each); use it for a referenced SVG bundle.

Native `Asset` metadata includes `id`, `name`, `kind` (`image`, `media`, `audio`, `font`, or `source`), `dataUri`, `mimeType`, optional `originalFileName`, `byteSize`, decoded `durationMs`, `packagePath`, font `fontFamily`/`fontWeight`/`fontStyle`, and optional license name, URL and text. The importer derives kind from MIME; `durationMs` applies to decoded audio/video. No waveform or thumbnail field is required. The current MCP `ograf_import_asset` path embeds bytes and import metadata but does not decode or populate `durationMs`; editor media import can supply decoded duration. Do not assume an MCP-imported cue has known clip duration. Read the actual asset record, measure the source independently and author explicit `durationFrames` or `trimEndMs` when a known cue length is required. A null duration with unknown source length falls back to the composition end; it is not a measured clip duration.

Keep provenance sufficient for reuse: exact source filename, MIME/format, asset identity, and license or permission evidence for supplied artwork, footage, audio, fonts and attachments. License metadata fields are optional in the native schema; their presence does not prove rights or grant a license. Confirm redistribution and embedding rights before export. Do not put local machine paths, private device/camera data, credentials or transient URLs into a portable project. Use `packagePath` only as a relative package path; the native helper rejects absolute paths, backslashes, drive-prefixed paths and `..` segments. Export writes registered assets once as package resources; data references resolve them in editor/runtime. Audit the package manifest and actual resource bytes when packaging.

For fonts, provide family, weight and style descriptors so the exported runtime can register the embedded file. Prefer documented license metadata where applicable. Verify the selected face, glyph coverage, shaping and fit in the target renderer; the descriptor alone is not a visual or legal check. Lottie currently requires a complete self-contained document: positive `fr`, `w`, `h`, finite `ip`/`op` with `op > ip`, a `layers` array, embedded image data and no external font path. Segmented JSON and luma mattes are rejected by the supported light Canvas profile. Expressions are ignored with a warning. The 20 MiB JSON limit is specific to Lottie import and differs from the generic asset-import limit.

## Media Cue authoring card

The native cue shape is in `packages/scene-model/src/types.ts`; `packages/agent-tools/src/schemas.ts` validates the strict input fields. Add requires all cue fields except the generated optional `id`; update accepts a strict partial patch (nested values replace whole nested objects); remove takes `cueId`. All three run through revision-checked `ograf_apply_operations`; native operation application is transactional. The included scenario is a raw operation template: resolve references and import real approved assets before use.

| Field            | Required on add | Type and native bounds                                                                                                                          | Dependency / meaning                                                                                                                                                       |
| ---------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`             | No              | nonempty string when supplied                                                                                                                   | Stable cue identity; generated if omitted                                                                                                                                  |
| `name`           | Yes             | nonempty string                                                                                                                                 | Human-readable label                                                                                                                                                       |
| `sources`        | Yes             | array, at least one source                                                                                                                      | Each source has unique authored ID/name in practice; clip: `mediaType` audio/video plus nonempty `src`; live: nonempty `tag`, optional fallback                            |
| `activeSourceId` | Yes             | string or null                                                                                                                                  | Should select one `sources[].id`; native update resets to first source if selected ID is absent                                                                            |
| `trigger`        | Yes             | timeline `{startFrame: integer >= 0}`, lifecycle `{keyframeId}`, custom action `{actionId}`, or manual                                          | Timeline uses zero-based frames; lifecycle anchors to keyframe; custom action dispatches from runtime action; manual is preview/manual trigger                             |
| `trimStartMs`    | Yes             | number >= 0                                                                                                                                     | Source offset in milliseconds                                                                                                                                              |
| `trimEndMs`      | Yes             | positive number or null                                                                                                                         | Null uses imported source duration where known; when set it must exceed trim start for meaningful playback                                                                 |
| `durationFrames` | Yes             | positive integer or null                                                                                                                        | Null derives duration from source trim and speed when duration metadata exists, else composition end; explicit duration overrides; frame count uses composition frame rate |
| `loop`           | Yes             | boolean                                                                                                                                         | Repeat policy                                                                                                                                                              |
| `speed`          | Yes             | number 0.1..16                                                                                                                                  | Playback rate multiplier                                                                                                                                                   |
| `volume`         | Yes             | number 0..1                                                                                                                                     | Linear authored volume                                                                                                                                                     |
| `muted`          | Yes             | boolean                                                                                                                                         | Mute playback                                                                                                                                                              |
| `retrigger`      | Yes             | `restart`, `resume`, `ignore`                                                                                                                   | Repeated trigger while playing behavior                                                                                                                                    |
| `transition`     | Yes             | object: `type` cut/crossfade; `durationFrames` integer >=0; `audio` follow-picture/cut/crossfade; `onFailure` keep-current/fallback/transparent | Frame count is zero-based duration; failure policy applies when incoming source fails                                                                                      |
| `visual`         | Yes             | object: nullable `targetLayerId`; fit cover/contain/fill; `positionX`,`positionY` each 0..1                                                     | Video/live visual presentation. A non-null target should resolve to an existing paintable layer. Audio needs no target. Position is normalized focal point.                |

Clip `src` accepts URL, data URI or `asset:<id>`; use imported assets for portable packages. Live sources use a renderer tag and optional image/video fallback. The hook is `zd-ograf-media` version 1 and declares `ZeroDensityHTML >= 1.0`; remote URLs need public reachability and CORS. Webcam permission/device selection stays local and is not serialized. Hook declaration does not prove the target renderer supplies a live feed.

Media Cue operations force `supportsRealTime=true` and `supportsNonRealTime=false`. The cue profile is real-time-only. Crossfade double-buffers audio/video; outgoing video capture waits for the incoming source to become ready. Static schema tests do not certify synchronization, crossfade quality, failure handling or live availability. Use runtime playback and exact-target certification.

## Package assets versus direct MCP import

In a design-kit package, list real resources in top-level `assets[]` using its generated schema.
The canonical `buildPackage` helper verifies confined paths and byte hashes, calls standalone
`ograf_import_asset` for each resource before scene batches, and resolves `$asset:<key>` to the
returned reference. Do not insert `import_asset` into `batches[].operations`; the MCP import tool
and native batch operations are different contracts. Package asset entries do not accept
`mimeType`. Known file extensions supply the import MIME type.

Direct MCP use can call `ograf_import_asset` separately with its own schema, including an explicit
supported `mimeType` when needed. The native batch `add_asset` operation is another route: it
takes MIME metadata and inline base64 `data`, not a filesystem import-tool invocation. Use the
exact generated contract for the route you choose. Source: `scripts/design-kit/kit.ts` asset
import loop, `scripts/design-kit/schema.ts` package asset schema, and the separate operations/import
tool inventories in `packages/agent-tools/src/toolRecords.ts`.

## Native authoring examples

Human input card: `templates/assets-media-fields.template.json`. It is a questionnaire for decisions and evidence, not executable source or a new scene DSL. Replace every `REPLACE` value, include supplied resource/license details, and record unavailable evidence explicitly.

Raw operation example: `templates/assets-media-scenario.template.json`. Resolve its composition, layer, source, keyframe and asset placeholders from a real project, then submit through `ograf_apply_operations` with the current revision. Import bytes first with `ograf_import_asset`. The example does not define a parallel DSL.

## Evidence boundary

Native contract tests can prove schema acceptance/rejection, helper arithmetic, reference resolution, and model mutations. They do not decode real user media, measure font glyphs, prove licensing, show artwork fidelity, test device permissions, synchronize actual playback, validate a live hook, or certify browser/package playback. Keep those gates open until the exact files and runtime target are reviewed and exercised.

### Validate the projected profile

A successful MCP transport response is not a valid-project assertion. A schema-valid dry-run can return `validation.valid:false` with profile errors; it leaves the native session unchanged. Check those errors before live apply. The design-kit inspection/CLI acceptance gate also requires native validation to pass. Media Cue creation/update selects real-time output; a later request for non-real-time support while retaining cues fails native project validation. Do not infer profile compatibility from `isError` alone.

## Updating and removing registered assets

`update_asset` changes metadata only; it does not replace uploaded bytes or MIME type. A nullable `packagePath` explicitly clears the path. `remove_asset` is guarded: without `force`, removal fails atomically while native image/audio/image-sequence references, media-paint clip/fallback references, or root image-url/file-path field defaults use `asset:<assetId>`. `force:true` clears those consumers in the same authoring transaction (image/audio sources become null, sequence entries are filtered, paint fallback/clip references are detached or replaced with a neutral paint, and these root field defaults become empty strings). **Current gap:** `composition.mediaCues[].sources` may also contain `asset:<assetId>` in a clip `src` or live-source `fallback`, but `remove_asset` does not scan or clear those references. A cue can therefore retain a dangling asset reference after removal; inspect cues before removing media assets. Removing a font can leave text layers requesting the removed family and emits a fallback-font warning. Inspect operation warnings and resulting references; force does not rewrite arbitrary strings or external payloads.

Source: `packages/agent-tools/src/schemas.ts` (`add_asset`, `update_asset`, `remove_asset` around 676–728); `packages/authoring-core/src/operations.ts` (asset cases around 1381–1519; removal enumerates `composition.layers` and `composition.dataFields`, but not `composition.mediaCues`); cue source type: `packages/scene-model/src/types.ts` (`MediaCueSource`, around 990–1006); native layer-consumer behavior test: `scripts/design-kit/native-surgery.test.ts`; Media Cue reference-gap regression: `scripts/design-kit/media-cue-asset-removal.test.ts`.

The isolated `scripts/design-kit/media-cue-asset-removal.test.ts` reproduces this cue-reference gap for both guarded and forced removal in dry-run. Native validation returns a missing-asset error while the projected cue keeps its reference; the committed project/revision remain unchanged. Remove or replace the cue source before asset removal, then validate the exact batch. No automatic cue cleanup is provided by this operation.

Nested object/array default values are also omitted from the removal consumer scan. The asset-removal regression separately reproduces retained object and array defaults for both force values and verifies native validation rejects the projected missing references without committing. Clear or replace those defaults explicitly before removal. The operation does not recursively clean native data defaults.

### Font license metadata and compiled-package round trips

When a font asset has nonblank `licenseText`, current Studio code compiles an explicit `licenseSource` package path (`licenses/<font-asset-id>-LICENSE.txt`) and carries a nonempty `licenseName`. Export emits the license text at that path. On package import, an explicit path is normalized and resolved to that exact packaged license file; the importer preserves the decoded license text, including a UTF-8 BOM, and uses the descriptor's nonempty `licenseName` as supplied. Separate paths let font records sharing the same font bytes keep distinct license content and labels.

An explicit but unsafe, missing, or unresolvable `licenseSource` produces a warning. The importer does not guess a replacement association from copyright text in that case; unassociated packaged license files are retained as separate source assets. Compiled descriptors without `licenseSource` keep the legacy copyright-family matching heuristic. This compatibility path can be ambiguous and should not be treated as a proven legal or per-font association.

Exact duplicate font faces still collapse during import when package font path, family, weight, and style are identical. If a collapsed face has another distinct license path, that license can remain as a standalone source asset without a per-font association. Review warnings and the resulting asset records when such packages are imported.

### Asset path base (local design workspaces)

`assets[].path` is relative to the Studio repository/MCP workspace root, **not** to
`graphic.design.json` or the shell working directory. For a file stored at
`design-workspaces/my-graphic/assets/fonts/MyFont.ttf`, write that full repository-relative
path in the design package. `assets/fonts/MyFont.ttf` instead refers to the repository's
root `assets/` directory. Run helpers from the repository root; keep imported files inside
that root and record their actual byte hashes. This rule also applies to connected workspaces:
use the canonical source-root path printed by the workspace helper.

## Effective raster pixel budgets

Before importing/replacing raster plates, follow [OUTPUT_QUALITY_WORKFLOW.md](OUTPUT_QUALITY_WORKFLOW.md).
Record decoded source dimensions, the used crop and largest final output placement in existing
image intent `resolution`/`crop`/`aspect`. A high-resolution full image may still supply too few
pixels inside a small used crop. Budget >=1 source pixel per final display pixel is a preflight,
not visual certification. Native image `contain` fitting and Media Cue `visual.fit` are different
contracts; use discovered properties and exact native masks rather than an invented image-fit key.
