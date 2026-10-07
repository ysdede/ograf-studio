# Collection and paint-order field decision draft

Draft only; this file does not change `FIELD_COVERAGE_RESULT.json`. The inventory below is signature-bound to the current `packages/ograf-types/src/descriptor.ts` AST via `inventoryCompiledFields`. Every proposed status is `compiler-managed-output`: these are generated runtime descriptor fields, not an operator-facing second schema. The native source is `Composition.runtimeCollections`, its array `FieldDefinition`, and its prototype `Layer` objects. Tests cited here are source assertions; they do not imply a fresh live browser run or production proof.

## `CompiledRuntimeCollection` (13 fields)

Guide: `design-kit/REPETITION_AND_LAYOUT_GUIDE.md`, sections “Runtime collections” and “Sorting, paging, and identity.” It covers prototype/array inputs, offsets, capacity/overflow, item identity, sorting and paging. Compiler source: `packages/codegen/src/compileDescriptor.ts`, runtime collection mapping around `collections`; missing source field and missing prototype layer throw explicit errors.

The exact compiler fixture is `packages/codegen/src/compiledCollectionContract.test.ts`, “resolves the array key, selects prototype layers, preserves collection options, and interleaves paint order.” It asserts the complete compiled collection object, array `fieldId` to `dataKey` resolution, prototype group/layer selection, and option values. Its second test asserts the compiler rejects a missing array field and missing prototype layer. These are compiler-boundary assertions only; `compileDescriptor` does not validate all authoring invariants such as group continuity, capacity ranges, field-item object schema, or duplicate collection ownership.

| Identity | Signature SHA-256 | Additional exact assertion / limit |
| --- | --- | --- |
| `CompiledRuntimeCollection.id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | New compiler fixture asserts `ranked-collection`; runtime test “creates bounded item-major layers with remapped clipping, paths, and offsets” later reads collection identity through expanded `collectionItem`. No uniqueness validation claim. |
| `CompiledRuntimeCollection.name` | `5926229d7a2fefdf6466fc8cbdb96eff8012f3f2d476a42931bf72d0634edd54` | New compiler fixture asserts `Ranked rows`. The runtime expansion does not prove UI label presentation. |
| `CompiledRuntimeCollection.dataKey` | `3254ce8e6ddfe4b5f91aee69db03462c0adc29e37e1a7d47607d438075ac740e` | New compiler fixture asserts `field.id` becomes `rankedRows`; missing field regression asserts explicit rejection. Runtime collection test checks bound row data under `leaderboard`; not every field key shape. |
| `CompiledRuntimeCollection.prototypeGroupId` | `fd765c6a742114c1379a8f0fe87c433a2e2b1e7163071d93fa5527ce7a9fe8b4` | New fixture asserts group ID comes from the first declared prototype layer. It does not test null group behavior. |
| `CompiledRuntimeCollection.prototypeLayers` | `659af0122a5fcc2f565ec3142cc064cef98563fcea07d6db8372c0975ccc8557` | New fixture asserts selected IDs/order and excludes those prototypes from top-level `layers`. Runtime collection test verifies two prototype layers are retained before expansion and produces six layers for three rows. Missing layer regression covers producer rejection. |
| `CompiledRuntimeCollection.offsetPerItem` | `bf96049ad1faef68c07ce5b3d39e5177a444792680f038f2e141e6092b4c159c` | New fixture asserts `{x:8,y:32}` retained. Runtime collection test measures the generated second-row x/y deltas as 20/70. No visual fit claim. |
| `CompiledRuntimeCollection.capacity` | `9f780005c0a91132e90a55ddd36447ee33fbe144f604308022b76dd6fe241835` | New fixture asserts capacity 4 retained. Runtime collection test expands capacity 3 to six prototype layers. Source compiler does not range-check capacity; authoring validation is outside this compiled type test. |
| `CompiledRuntimeCollection.overflow` | `bd5cc1bb33f098f906f5faa6f1ce94a387b2edc61475f3f5269e2f5992d6bc6a` | New fixture asserts `'truncate'` retained; runtime test covers bounded expansion. It does not establish display behavior beyond the helper fixture. |
| `CompiledRuntimeCollection.itemKeyPath` | `21699a66fce80f6b482d61b5e7cd9193f770f32846f626e3b7dda66b918ca55c` | New fixture asserts `['id']` retained. Runtime test “keeps text and effect bindings on the same sorted row” asserts source item key `'b'`/`'c'` after selection; this does not test absent/unresolved key fallback here. |
| `CompiledRuntimeCollection.sortPath` | `3505c951543d3c8a88cf58758afbb5c2283460c6496e85c25763d00603c1a9bc` | New fixture asserts nested path `['score','current']` retained. Runtime sorted-row test asserts ordering using `['score']`; no nested-path runtime claim. |
| `CompiledRuntimeCollection.sortDirection` | `97ffd718ec69a1e1f226b2af88198e6eb7a723c9801b9b098fd4130a4b02ce5e` | New fixture asserts `'descending'` retained. Runtime sorted-row test uses descending direction and asserts the selected record; locale/numeric tie semantics remain bounded to guide/runtime source. |
| `CompiledRuntimeCollection.pageSize` | `1f425a008ccb79b91de69e2dbd21d0a2d10dd71775819154a6540c0c3bc5fa78` | New fixture asserts `2` retained. Runtime sorted-row test cases exercise page sizes 1 and 2; this does not validate all page boundaries. |
| `CompiledRuntimeCollection.page` | `805f9a99cad38d7c12004e352e3c00a2c811ca626651565771e16751c2ab6efb` | New fixture asserts page 1 retained. Runtime sorted-row test includes page 1 and page 0 cases, asserting selected indices/keys; it does not prove scheduled browser paging. |

## `CompiledPaintOrderEntry` (alias plus four branch members)

Guides: `design-kit/VISUAL_STRUCTURE_GUIDE.md`, “Transforms and paint order” defines the composition layer-array paint order; `design-kit/REPETITION_AND_LAYOUT_GUIDE.md`, “Runtime collections” distinguishes prototypes and expanded collections. Compiler source: `packages/codegen/src/compileDescriptor.ts`, `paintOrder` emits ordinary layer entries and emits each prototype collection once at its first encountered prototype layer.

`packages/codegen/src/compiledCollectionContract.test.ts`, “resolves the array key, selects prototype layers, preserves collection options, and interleaves paint order,” asserts exact mixed entries `[layer(background), collection(ranked-collection), layer(foreground)]` and excludes the second prototype from top-level entries. `packages/ograf-runtime/src/runtimeCollections.test.ts`, “creates bounded item-major layers with remapped clipping, paths, and offsets,” covers collection expansion order but does not directly assert this compiler's mixed paint-order array. The compiler fixture does not exercise guide layers, overlapping ownership, or browser compositing.

| Identity | Signature SHA-256 | Concrete assertion / limit |
| --- | --- | --- |
| `CompiledPaintOrderEntry.[declaration]` | `dbd083fe50843c4dedffd858abfad9c37b75cb1de7d6a26d2a72e1a1986113a8` | The new compiler fixture asserts both discriminant alternatives in one ordered output. Alias is a compiler-created union, not an authoring object. |
| `CompiledPaintOrderEntry[union:0].type` | `ec93de4fddae1b058261d3e96119bd59af15bce4057e9ac919a0fec87a3a93bd` | Exact output assertion expects `'layer'` for ordinary layers. No runtime/browser stacking claim. |
| `CompiledPaintOrderEntry[union:0].id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | Exact output assertion ties layer IDs to the native background/foreground layers. |
| `CompiledPaintOrderEntry[union:1].type` | `b50237e2215f21de0853ad119b609c80a5d3272afeb35715f098b7e7355269dd` | Exact output assertion expects `'collection'` at the first prototype position. |
| `CompiledPaintOrderEntry[union:1].id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | Exact output assertion ties collection entry to `ranked-collection`; later prototype member does not duplicate it. |

## Evidence limits

The compiler test demonstrates source conversion and two explicit missing-reference failures. The runtime test is a source reference for expansion, row selection, sorting/paging, offsets and remapped relations; neither test is presented as current production execution evidence. The guide describes authoring constraints that `compileDescriptor` itself does not enforce. No author-filled template field should duplicate these compiled collection or paint-order fields.
