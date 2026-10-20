# Official OGraf standard and Studio boundaries

This file states the official OGraf standard and the Studio boundary.

**Done when:** you can name each official reference, each local schema artifact and each unresolved interoperability gate.

Checked on **2026-10-01**. Official project: [EBU OGraf](https://github.com/ebu/ograf). The current target is **OGraf Version 1**. The official repository dates Graphics v1 to 2025-09-17 and Server API v1 to 2026-08-13. It identifies both as stable.

## Official references

| Reference                                                                                              | Role                                                                    |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| [Graphics specification](https://ograf.ebu.io/v1/specification/docs/Specification.html)                | Normative graphic packaging, Web Component and renderer-facing behavior |
| [Graphics manifest schema](https://ograf.ebu.io/v1/specification/json-schemas/graphics/schema.json)    | Normative manifest validation                                           |
| [Server API specification](https://ograf.ebu.io/v1/specification/docs/Specification_Server_API.html)   | Controller-to-renderer service contract                                 |
| [Server API OpenAPI](https://github.com/ebu/ograf/blob/main/v1/specification/open-api/server-api.yaml) | Machine-readable service definitions                                    |
| [Official changelog](https://ograf.ebu.io/CHANGELOG.html)                                              | Published version changes                                               |

## What a graphic contains

- [ ] 1. A graphic comprises a manifest, its JavaScript module and resources.
- [ ] 2. The module exports a custom element.
- [ ] 3. Lifecycle/action methods include load/dispose/play/stop/update/custom.
- [ ] 4. Non-real-time support adds timestamp seeking and replaceable action schedules.
- [ ] 5. Ready/load sequencing, skip-animation behavior, step results and overlapping calls require behavioral evidence.
- [ ] 6. Manifest validation alone does not prove them. See the [Graphics specification](https://ograf.ebu.io/v1/specification/docs/Specification.html).

## Studio boundaries

- [ ] 7. Studio's `.ograf.zip` is its export container convention.
- [ ] 8. EBU does not require that container.
- [ ] 9. Editable `.ogs`, layers, native elements, Brand Kit, collections, shaders, media cues and MCP authoring belong to Studio or its renderer.
- [ ] 10. Trace their compiled mapping and restrictions.
- [ ] 11. Studio's MCP is distinct from the [EBU Server API](https://ograf.ebu.io/v1/specification/docs/Specification_Server_API.html).

## Local implementation

- [ ] 12. `fixtures/ograf-schema/` contains the vendored schema closure.
- [ ] 13. `officialSchemas.ts` and `validateManifest.ts` under `packages/validation/src/` load and validate it.
- [ ] 14. `packages/ograf-types/src/index.ts` describes hand-maintained interface mirrors.
- [ ] 15. These are local types, not automatically regenerated proof of the latest official specification.
- [ ] 16. `packages/codegen/src/assembleManifest.ts`, `buildExportArtifacts.ts` and `exportProfiles.ts` implement output manifests, resources, modules and realtime/non-realtime/dual profiles.
- [ ] 17. `ZeroDensityHTML` requirements identify a vendor renderer dependency.
- [ ] 18. Native authoring support must not be reported as universal renderer interoperability.

## Verified schema comparison

- [ ] 19. A seven-file transitive manifest-schema closure was compared against a clean official EBU checkout.
- [ ] 20. The checkout commit is `8a74757bc4919fd898db1f562b14ad18fe22bc77`, accessed on 2026-10-01.
- [ ] 21. All seven schemas have equal canonical JSON definitions.
- [ ] 22. All seven raw byte hashes differ.
- [ ] 23. The canonical closure SHA-256 on both sides is `73b1b3fa5dcad789f8b51a9e8013d64719e5b7b25207afe2bdc464e114fc855d`.
- [ ] 24. This is evidence of equality with the identified current comparison revision.
- [ ] 25. The original vendoring/import commit and date are unknown.
- [ ] 26. This comparison does not recover historical provenance.
- [ ] 27. Bundled AJV validation and schema equality do not establish independent renderer/server interoperability.
- [ ] 28. Runtime lifecycle conformance and independent interoperability remain pending.
