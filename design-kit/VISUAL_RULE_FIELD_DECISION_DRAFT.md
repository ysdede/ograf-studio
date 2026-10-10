# Visual-rule compiled-field decision draft

This file records the proposed field decisions for the compiled visual-rule contract.

**Done when:** every field below has a proposed status, a signature, and a stated evidence limit.

**Draft only.** This file does not update the coverage report, the source schema, or the decision baseline. The 16 entries cover 7 inherited `CompiledVisualRuleCondition` members and 9 own `CompiledLayerVisualRule` members.

The proposed status for every field is `compiler-managed-output`. The compiler resolves native rule fields and layers into runtime descriptor values. Operators author upstream `FieldDefinition` and `LayerVisualRule` data instead of filling compiled contracts.

The hashes below come from `inventoryCompiledFields` over the current `packages/ograf-types/src/descriptor.ts` bytes.

Guide: `design-kit/RULES_AND_ACTIONS_GUIDE.md`. Sections: "Choose the rule behavior," condition and operator semantics, "Action choices and precedence," and "Evidence status."

Compiler source: `packages/codegen/src/compileDescriptor.ts`, `compileRuleCondition` and `compileLayer.visualRules`.

New compiler test: `packages/codegen/src/compiledVisualRulesContract.test.ts`, "resolves condition field IDs, preserves rule semantics, and prunes unresolved inputs." The test asserts exact primary and secondary compiled conditions. It also asserts field-ID-to-data-key mapping, optional fields, and event fallback. It also asserts action filtering and dropping unresolved data rules. The fixture does not exhaustively validate source authoring rules or action payload schemas.

## Inherited `CompiledVisualRuleCondition` (7)

| Identity | Signature SHA-256 | Exact assertion and limit |
| --- | --- | --- |
| `CompiledVisualRuleCondition.dataKey` | `3254ce8e6ddfe4b5f91aee69db03462c0adc29e37e1a7d47607d438075ac740e` | The new compiler fixture asserts native field IDs become `status`, `homeScore`, and `awayScore`. The compiler drops a data rule with a missing field. The runtime test `packages/ograf-runtime/src/runtimeVisualRules.test.ts` "drives another layer from a field-to-field comparison with a guard." That test exercises runtime lookup for a comparison. The fixture does not cover all key names or missing-reference cases. |
| `CompiledVisualRuleCondition.sourcePath` | `68c6543369d977df4118a96a478f6a83a4041f3d5f397c8e9749c38f5f30d513` | The new compiler fixture asserts nested `payload.phase` and `score.home`/`score.away` arrays on output. The guide specifies object-key segments. It implies no array traversal behavior. |
| `CompiledVisualRuleCondition.operator` | `33af6b9474d23b26040a2a46b37411cefadbb75156aa259fa03b92b9a0316e2b` | The new compiler fixture asserts `one-of`, `greater-than`, and `equals` survive projection. The runtime tests exercise representative operators. They do not exercise the full operator union. |
| `CompiledVisualRuleCondition.value` | `08051200d50b77fe39e8b0453b3a7bc60c220017db2f9e5af0ae5660112a6d8d` | The new compiler fixture asserts array and object literal values survive `structuredClone` projection. The runtime test "drives another layer from a field-to-field comparison with a guard" covers a guard value as behavior. It does not cover arbitrary JSON value shapes. |
| `CompiledVisualRuleCondition.compareDataKey` | `4a4cb37a8e18956d79b717c615434bf5b437ea60d9bd292f605fd7ea307d9afd` | The new compiler fixture asserts `compareFieldId` resolves to `awayScore`. The runtime field-to-field test exercises a comparison. The compiler omits missing compare-field references. This fixture does not assert that omission separately. |
| `CompiledVisualRuleCondition.compareSourcePath` | `06531533f93bc1fbd8b00ef208bf4e07bc77984a36644b68fb9a3d7650ed550b` | The new compiler fixture asserts `['score','away']` on the compiled compare side. The runtime field-to-field test exercises a guarded comparison. Array traversal is explicitly outside the guide contract. |
| `CompiledVisualRuleCondition.ignoreCase` | `592ad103fef303593a6faad5a6d0c5bde721110c43b66de1e381b262b1fe5cf6` | The new compiler fixture asserts `true` is emitted for the primary condition. The guide documents case-insensitive text matching. The compiler intentionally omits `false`. This fixture does not assert that exact omission separately. |

## Own `CompiledLayerVisualRule` members (9)

| Identity | Signature SHA-256 | Exact assertion and limit |
| --- | --- | --- |
| `CompiledLayerVisualRule.id` | `3046801a00cfd5fd022260ff28080d070925c573443a89e554609181304f1a48` | The new compiler fixture asserts `score-rule` and `step-event` identities. The runtime fixtures exercise state and event dispatch by ID. They do not establish uniqueness validation. |
| `CompiledLayerVisualRule.name` | `5926229d7a2fefdf6466fc8cbdb96eff8012f3f2d476a42931bf72d0634edd54` | The new compiler fixture asserts `Score threshold` and `Step event`. The runtime behavior does not prove UI presentation. |
| `CompiledLayerVisualRule.enabled` | `d3323d0e066a4af1771203a583d17a68ef059a1c1da8f24cd1265cae06c0aa39` | The new compiler fixture asserts `false` and `true` on separate rules. It tests projection only. It does not test disabled-rule runtime behavior. |
| `CompiledLayerVisualRule.trigger` | `428d71b68661ecb7803d2081d5fcdeed5acaefeb328e55c0f8ba26838c015569` | The new compiler fixture asserts `data` and `step`. The runtime test `runtimeVisualRules.test.ts` "compiles pointer rules without data fields and fires them per layer." That test exercises pointer, click, and play trigger conversion and dispatch. Its scope is that fixture's supported trigger set. |
| `CompiledLayerVisualRule.conditions` | `1246ba305ab59238f064354670ee897600daa6d6702e2b24b099bc046333ddfa` | The new compiler fixture asserts the compiler builds a comparison condition and a literal condition. It also asserts the compiler prunes an unresolved field condition. The runtime field-to-field guard test checks runtime condition behavior. It does not check compiler pruning for every condition shape. |
| `CompiledLayerVisualRule.match` | `fb82a14588f05182c61a5b4ffa854e86c7c9b114f897b9145f003268b5f665df` | The new compiler fixture asserts the compiler preserves `any`. The runtime field-to-field comparison guard fixture provides behavior evidence for conditions. It makes no exhaustive `all`/`any` truth-table claim. |
| `CompiledLayerVisualRule.eventId` | `a02326d8f2418ac4582898d36dcefde1278a79d7f54935d629c5740fdcc2c36e` | The new compiler fixture asserts the step event ID `step-2`. The runtime test "matches step and custom-action triggers by event id" checks ID-specific dispatch. It does not prove live scheduling. |
| `CompiledLayerVisualRule.delayFrames` | `8778784f9d410b914c9515d29c2343a567dcf4b763d51b713f5c6a59c95a9918` | The new compiler fixture asserts the compiler retains delay `6`. The runtime test "delays and fades a toggle aimed at another layer" checks 5 frames at 25 fps. That test shows 5 frames becomes 200ms. The guide notes authoring validation does not require integral nonnegative values. |
| `CompiledLayerVisualRule.actions` | `67ea8f03abee08d8039aa514adc0d5a27f17bc639ee2c4742b9f42bcf28ff110` | The new compiler fixture asserts the valid property action survives. It asserts the compiler filters the guide-target action. It proves the compiler omits a rule with no remaining actions. The runtime rule tests exercise property, visibility, and custom-action outputs. They do not validate every action variant or browser effects. |

## Inheritance and validation boundary

`CompiledLayerVisualRule` extends `CompiledVisualRuleCondition`. This draft inventories and decides the base fields once under `CompiledVisualRuleCondition`. It does not copy them as a second identity set. The guide describes native authoring constraints and runtime limitations.

`compileDescriptor` filters unresolved data-rule primaries and unresolved extra conditions. It also filters guide-targeted actions and actionless rules. It does not validate the full Zod/native authoring contract. The runtime source tests do not establish live browser pointer input. They do not establish schedule timing, renderer appearance, export/reimport fidelity, or production execution. The focused Vitest run for this draft covers the new compiler test and the existing runtime rule suite only.
