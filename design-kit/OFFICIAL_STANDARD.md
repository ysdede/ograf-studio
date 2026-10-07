# Official OGraf standard and Studio boundaries

Checked on **2026-10-01**. Official project: [EBU OGraf](https://github.com/ebu/ograf).
The current target is **OGraf Version 1**. The official repository dates Graphics v1 to
2025-09-17 and Server API v1 to 2026-08-13, and identifies both as stable.

| Reference                                                                                              | Role                                                                    |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| [Graphics specification](https://ograf.ebu.io/v1/specification/docs/Specification.html)                | Normative graphic packaging, Web Component and renderer-facing behavior |
| [Graphics manifest schema](https://ograf.ebu.io/v1/specification/json-schemas/graphics/schema.json)    | Normative manifest validation                                           |
| [Server API specification](https://ograf.ebu.io/v1/specification/docs/Specification_Server_API.html)   | Controller-to-renderer service contract                                 |
| [Server API OpenAPI](https://github.com/ebu/ograf/blob/main/v1/specification/open-api/server-api.yaml) | Machine-readable service definitions                                    |
| [Official changelog](https://ograf.ebu.io/CHANGELOG.html)                                              | Published version changes                                               |

A graphic comprises a manifest, its JavaScript module and resources. The module exports a custom
element. Lifecycle/action methods include load/dispose/play/stop/update/custom; non-real-time
support adds timestamp seeking and replaceable action schedules. Ready/load sequencing,
skip-animation behavior, step results and overlapping calls require behavioral evidence, beyond
manifest validation. See the [Graphics specification](https://ograf.ebu.io/v1/specification/docs/Specification.html).

Studio's `.ograf.zip` is its export container convention; EBU does not require that container.
Editable `.ogs`, layers, native elements, Brand Kit, collections, shaders, media cues and MCP
authoring belong to Studio or its renderer. Trace their compiled mapping and restrictions. Studio's
MCP is distinct from the [EBU Server API](https://ograf.ebu.io/v1/specification/docs/Specification_Server_API.html).

## Local implementation and verified schema comparison

- `fixtures/ograf-schema/` contains the vendored schema closure; `officialSchemas.ts` and
  `validateManifest.ts` under `packages/validation/src/` load and validate it.
- `packages/ograf-types/src/index.ts` describes hand-maintained interface mirrors. These are
  local types, not automatically regenerated proof of the latest official specification.
- `packages/codegen/src/assembleManifest.ts`, `buildExportArtifacts.ts` and `exportProfiles.ts`
  implement output manifests, resources, modules and realtime/non-realtime/dual profiles.
- `ZeroDensityHTML` requirements identify a vendor renderer dependency. Native authoring
  support must not be reported as universal renderer interoperability.

The seven-file transitive manifest-schema closure was compared against a clean official EBU
checkout at commit `8a74757bc4919fd898db1f562b14ad18fe22bc77`, accessed on 2026-10-01.
All seven schemas have equal canonical JSON definitions; all seven raw byte hashes differ.
The canonical closure SHA-256 on both sides is:

`73b1b3fa5dcad789f8b51a9e8013d64719e5b7b25207afe2bdc464e114fc855d`

This is evidence of equality with the identified current comparison revision. The original
vendoring/import commit and date are unknown; this comparison does not recover historical provenance.
Bundled AJV validation and schema equality do not establish independent renderer/server
interoperability. Runtime lifecycle conformance and independent interoperability remain pending.
