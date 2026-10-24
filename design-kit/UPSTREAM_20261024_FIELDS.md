# Reviewed descriptor additions from upstream dev, 24 October 2026

This review covers descriptor source signatures and their native authoring, compiler and runtime paths. It does not certify a rendered demo or approve production output. The frozen baseline advances deliberately to include the following upstream changes; no coverage guard is disabled.

| Compiled field                             | Native input and compiler responsibility                                                                                                                  | Focused evidence                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| CompiledGraphicDescriptor.dataExposure     | Per-field external-input policy emitted from the native `exposeToOgraf` choice on data fields; only branches that contain internal fields carry a policy. | codegen dataExposure tests; runtime dataExposure tests       |
| CompiledGraphicDescriptor.dataDefaults     | Defaults for every data field, including internal ones omitted from the public OGraf controller schema; the runtime merges them beneath external data.    | codegen dataExposure tests; runtime dataExposure tests       |
| CompiledGraphicDescriptor.sourceDataFields | Native data-field definitions retained for editable package recovery, outside the public GDD. Authors edit data fields natively, never this copy.         | codegen dataExposure tests; editor importOgraf recovery path |
| CompiledDataExposure.exposed               | Whether a data branch accepts external input.                                                                                                             | codegen dataExposure tests; runtime dataExposure tests       |
| CompiledDataExposure.defaultValue          | Internal default substituted when a branch is not exposed.                                                                                                | codegen dataExposure tests; runtime dataExposure tests       |
| CompiledDataExposure.properties            | Per-property policy for object fields.                                                                                                                    | codegen dataExposure tests; runtime dataExposure tests       |
| CompiledDataExposure.items                 | Per-item policy for collection fields.                                                                                                                    | codegen dataExposure tests; runtime dataExposure tests       |

`CompiledLayer.name` is now also emitted for every layer, not only tickers, so runtime ticker queue feedback and editable import share one label. Its field signature is unchanged. The integration keeps the fork's always-emitted label.

The changed enclosing declaration is CompiledGraphicDescriptor; CompiledDataExposure is new. Existing unrelated field decisions remain unchanged.
