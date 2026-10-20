# Brand Kit authoring guide

This file tells a creative agent how to author the OGraf `brandKit`.

**Done when:** your token, palette, style-pack and binding edits match the native contract, and you can name every remaining unproven claim.

## Evidence boundary

- [ ] 1. This guide describes the checked-out source contract visible on 2026-10-01.
- [ ] 2. Source declarations and in-memory tests establish model behavior.
- [ ] 3. They do not establish that a live editor session is connected.
- [ ] 4. They do not establish that a browser rendered a particular project.
- [ ] 5. They do not establish that OGraf certified an artifact.
- [ ] 6. They do not establish that a downstream playout renderer matches Studio.
- [ ] 7. Treat every acceptance claim as artifact-specific and version-specific.

## Start with the live scene

- [ ] 1. Call `ograf_get_capabilities` with `sections:["designSystem"]` to discover the running server's current Brand Kit API and catalog.
- [ ] 2. Read the live composition through `ograf_get_project` or `ograf_inspect_scene` before editing.
- [ ] 3. Keep the returned composition ID, revision, layer IDs and field IDs.
- [ ] 4. Apply a revision-checked `ograf_apply_operations` batch.
- [ ] 5. Use preview and propose for visually consequential palette or type changes.
- [ ] 6. Inspect the result, validate it, and certify only when the editor reports certification-ready.
- [ ] 7. Read `skills/ograf-authoring/SKILL.md` for the repository workflow and exact readiness boundaries.

## Canonical sources

| source                                                                                                     | what it declares                     |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `packages/scene-model/src/types.ts`                                                                        | the canonical scene model            |
| `designSystem.ts`, `stylePacks.ts`, `stylePackPalette.ts`, `stylePackColorLinks.ts`, `stylePackRestore.ts` | mutation and compatibility semantics |
| `packages/agent-tools/src/schemas.ts`                                                                      | MCP operation inputs                 |
| `design-kit/generated/capabilities.json`                                                                   | the generated source-linked index    |
| `design-kit/generated/mcp-contracts.json`                                                                  | operation contracts                  |
| `design-kit/generated/field-contracts.json`, `design-kit/generated/FIELD_GUIDE.md`                         | native field types                   |

- [ ] 1. Pause and reconcile if generated data disagrees with current source or live capabilities.
- [ ] 2. Treat generated files as evidence aids, not as a second schema.

## Token contract: kinds, values and units

A token is authoring metadata. It has `id`, unique intended `key`, display `name`, `type`, `value` and `description`.

Native kinds are exactly these five kinds.

| `tokenType`   | Value contract                                                                                               | Intended uses / unit                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `color`       | String `#RRGGBB` or `#RRGGBBAA`; alpha is optional                                                           | Solid color values; gradients and effects own opacity separately                                                                                                                                                                                                                                                                                                                                                                                                           |
| `number`      | Finite JSON number; the operation schema accepts a number; model logic checks target compatibility and range | Context determines the unit. Text `fontSize`, shape `strokeWidth`, and corner or effect radii use composition-space pixels. Effect `offsetX/Y` also use composition-space pixels. Effect opacity is 0..1. Brightness, contrast and saturation amount is 0..4. Hue angle is degrees. Style-pack type sizes, panel radius and text stroke width are reference values at 1080 composition height. They scale with composition height. Motion durations and stagger are frames |
| `text`        | String                                                                                                       | Labels and categorical values. Style-pack IDs and easing names are text tokens. A text token is not a font-family or font-weight token                                                                                                                                                                                                                                                                                                                                     |
| `font-family` | String family/stack                                                                                          | Text `fontFamily`; the string does not package a font or prove glyph availability                                                                                                                                                                                                                                                                                                                                                                                          |
| `font-weight` | Number                                                                                                       | Text `fontWeight`. Materialization rounds to an integer and clamps to at least 1. The token type is distinct even though its value is numeric                                                                                                                                                                                                                                                                                                                              |

- [ ] 1. Read the effect parameter specs for exact ranges; a generic `number` token has no global unit or range.
- [ ] 2. Give a color effect parameter a color token.
- [ ] 3. Expect unknown effect IDs, unknown parameters and wrong token kinds to reject.
- [ ] 4. Read `packages/scene-model/src/effectStack.ts` and `packages/scene-model/src/designSystem.ts`.

Current standard stack parameters hold these ranges:

- blur, drop-shadow and glow `radius` 0..256 px;
- drop-shadow `offsetX/Y` -2048..2048 px;
- box-shadow `blur` 0..256 px, `spread` -256..256 px, `offsetX/Y` -2048..2048 px and `opacity` 0..1;
- drop-shadow and glow `opacity` 0..1;
- brightness, contrast and saturate `amount` 0..4;
- hue-rotate `angle` -3600..3600 degrees.

## Bindable layer targets and compatibility

`bind_design_token` takes a `targetProperty` from this native vocabulary. The selected layer and target must already exist and satisfy the listed kind requirement.

| Target                                                                                                             | Supported element / token                                                                          | Effect                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fill`                                                                                                             | rectangle, ellipse, path, pattern, text / color                                                    | Writes a solid color. Binding to an existing gradient replaces it with a solid. Whole shader or media fill bindings are rejected. Use an existing gradient stop for a gradient                                                                                      |
| `fill.stops[N].color`                                                                                              | existing zero-based stop on an existing gradient / color                                           | Changes the stop color only; preserves stop alpha/opacity, offset, angle and motion; a missing stop rejects                                                                                                                                                         |
| `dropShadowColor`                                                                                                  | layer with shadow color / color                                                                    | Changes shadow hue; preserves blur, opacity and enabled state                                                                                                                                                                                                       |
| `strokeColor`                                                                                                      | rectangle, ellipse, text, path, pattern / color                                                    | Changes stroke color                                                                                                                                                                                                                                                |
| `strokeWidth`                                                                                                      | rectangle, ellipse, text, path, pattern / number                                                   | Non-negative width in composition pixels; a matching one-key baseline is updated too                                                                                                                                                                                |
| `borderRadius`, `borderRadiusTopLeft`, `borderRadiusTopRight`, `borderRadiusBottomRight`, `borderRadiusBottomLeft` | rectangle / number                                                                                 | Corner radius in composition pixels; non-negative                                                                                                                                                                                                                   |
| `color`                                                                                                            | text / color                                                                                       | Changes text color, and solid text fill when present                                                                                                                                                                                                                |
| `fontFamily`                                                                                                       | text / font-family                                                                                 | Changes the authored family string only                                                                                                                                                                                                                             |
| `fontSize`                                                                                                         | text / number                                                                                      | Changes size in composition pixels, while retaining the existing minimum-size ratio subject to the new size                                                                                                                                                         |
| `fontWeight`                                                                                                       | text / font-weight                                                                                 | Rounds to integer and clamps to at least 1                                                                                                                                                                                                                          |
| `effects.<effectId>.<parameter>`                                                                                   | existing effect stack entry and its exposed parameter / color or number according to the parameter | Supported parameter names are `color`, `radius`, `blur`, `spread`, `offsetX`, `offsetY`, `opacity`, `amount` and `angle`. The effect must exist and expose that parameter. Use the exact ID returned by `add_effect` or observed in the stack. Do not guess that ID |

- [ ] 1. The operation schema regex accepts the vocabulary above.
- [ ] 2. `designSystem.ts` performs the deeper element, type and presence checks.
- [ ] 3. There is no generic token binding to transforms, arbitrary CSS, image paths, text tracking or line-height.
- [ ] 4. There is also no generic binding to shader or media whole paints, or to arbitrary effect internals.

## Tokens, links and data fields

- [ ] 1. `upsert_design_token` creates a token when `tokenId` is omitted.
- [ ] 2. To update an existing token, pass its actual `tokenId` with `key`, `tokenType` and `value`.
- [ ] 3. `name` and `description` are optional.
- [ ] 4. An existing key sent without its `tokenId` rejects as a duplicate.
- [ ] 5. Model code enforces the color syntax and value-kind checks.
- [ ] 6. Use a stable namespaced key such as `station.brand.accent` for a custom token.
- [ ] 7. `bind_design_token` needs exactly one layer selector: `layerId` or `layerName`.
- [ ] 8. It also needs a `targetProperty` and either `tokenId` or `tokenKey`.
- [ ] 9. The binding records a token ID plus a target property.
- [ ] 10. A token edit synchronizes all bound element values.
- [ ] 11. The binding does not create a runtime dependency in OGraf output.
- [ ] 12. `unbind_design_token` removes that target link but leaves its last materialized value.
- [ ] 13. `remove_design_token` takes the token ID.
- [ ] 14. It refuses tokens with layer, field-default or active palette links unless `force:true`.
- [ ] 15. Forced removal detaches those links but retains the last materialized element and default values.
- [ ] 16. Prefer unbind, then inspect, then remove.
- [ ] 17. The source schema's `force` default is false.
- [ ] 18. `add_data_field` and `update_data_field` may set `defaultTokenId`.
- [ ] 19. This link is legal only for a native `color` field that points to a `color` token.
- [ ] 20. The field `defaultValue` is copied from the token and synchronizes on token changes.
- [ ] 21. `defaultTokenId:null` detaches; an explicit field default edit also detaches.
- [ ] 22. This defaultTokenId link concerns the authored default only.
- [ ] 23. At playback, supplied runtime data overrides a field default.
- [ ] 24. A missing or undefined source keeps the authored element value.
- [ ] 25. The `load` operation does not inject the schema default.
- [ ] 26. Do not assume generic payloads are automatically schema-validated.
- [ ] 27. Read `FIELD_AND_ASSET_INTENT.md` for current runtime merge, null and preflight boundaries.
- [ ] 28. Style-pack palette links are separate from runtime operator input.
- [ ] 29. They synchronize authored root color field defaults and selected existing palette tokens.
- [ ] 30. Runtime updates and nested or collection data keep their ordinary binding semantics.

## Style packs, authored variants and restoration

- [ ] 1. Choose one of the four built-in catalog IDs: `news`, `sports`, `entertainment`, `documentary`.
- [ ] 2. The built-in catalog is immutable and copies into ordinary editable tokens.
- [ ] 3. There is no playout style-pack dependency.
- [ ] 4. Applying a pack names the Brand Kit `<Pack> Brand Kit`.
- [ ] 5. It refreshes the 24 standard token keys.
- [ ] 6. It materializes compatible semantic-layer styles.
- [ ] 7. It resolves the data update transition duration.
- [ ] 8. It routes the pack palette through existing compatible color controls.
- [ ] 9. `apply_style_pack` defaults `bindLayers:true`.
- [ ] 10. Set `bindLayers:false` to suppress semantic style binding.
- [ ] 11. Palette routing can still update existing color controls.
- [ ] 12. Recipe operations such as `create_lower_third` and `create_scoreboard` accept an optional `stylePack`.
- [ ] 13. Explicit theme or motion arguments remain deliberate overrides.

Catalog color palette and typography reference defaults:

| Pack          | Background / surface / accent / primary text / secondary text / outline | Font stack                      | display / headline / subheadline / label / value px at 1080 | display / headline / body weight | radius / text stroke px at 1080 |
| ------------- | ----------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------: | -------------------------------: | ------------------------------: |
| News          | `#081A33` / `#123A63` / `#E11D2E` / `#FFFFFF` / `#C7D5EA` / `#020617`   | Arial, Helvetica, sans-serif    |                                      96 / 64 / 38 / 26 / 72 |                  800 / 700 / 500 |                          10 / 3 |
| Sports        | `#071014` / `#13232A` / `#00E5FF` / `#FFFFFF` / `#B8C7CC` / `#000000`   | Arial Narrow, Arial, sans-serif |                                     112 / 68 / 40 / 26 / 88 |                  900 / 800 / 600 |                           6 / 4 |
| Entertainment | `#160B2B` / `#351B59` / `#FF3CAC` / `#FFFFFF` / `#E7D9FF` / `#120018`   | Trebuchet MS, Arial, sans-serif |                                     104 / 66 / 40 / 28 / 78 |                  800 / 700 / 500 |                          18 / 3 |
| Documentary   | `#171714` / `#302F28` / `#D6A85F` / `#F4F0E6` / `#C9C1B2` / `#11110F`   | Georgia, Times New Roman, serif |                                      92 / 58 / 36 / 24 / 70 |                  700 / 700 / 400 |                           4 / 2 |

Motion convention values in frames; easing is a categorical token:

| Pack          | Entrance / exit / update / stagger frames | Entrance / exit easing   |
| ------------- | ----------------------------------------- | ------------------------ |
| News          | 10 / 8 / 6 / 2                            | `cubic-out` / `cubic-in` |
| Sports        | 8 / 6 / 5 / 2                             | `expo-out` / `cubic-in`  |
| Entertainment | 12 / 10 / 8 / 3                           | `back-out` / `quart-in`  |
| Documentary   | 12 / 12 / 10 / 4                          | `sine-out` / `sine-in`   |

There are 24 standard keys.

| group         | keys                                                                                                 | kind                    | scales with composition height |
| ------------- | ---------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------ |
| pack          | `brand.pack.id`                                                                                      | `text`                  | no                             |
| colors        | `brand.color.background`, `.surface`, `.accent`, `.text.primary`, `.text.secondary`, `.text.outline` | six `color`s            | no                             |
| font          | `brand.font.family`                                                                                  | `font-family`           | no                             |
| type sizes    | `brand.type.display`, `.headline`, `.subheadline`, `.label`, `.value`                                | five `number`s          | yes, relative to 1080          |
| weights       | `brand.weight.display`, `.headline`, `.body`                                                         | three `font-weight`s    | no                             |
| shape         | `brand.shape.radius`, `brand.text.strokeWidth`                                                       | two `number`s           | yes, relative to 1080          |
| motion frames | `motion.entrance.frames`, `motion.exit.frames`, `motion.update.frames`, `motion.stagger.frames`      | four `number`s          | no                             |
| motion easing | `motion.entrance.easing`, `motion.exit.easing`                                                       | two `text` easing names | no                             |

The five type-size tokens, radius and stroke width are marked to scale with composition height relative to 1080. Frame counts do not scale.

Semantic routing depends on `layer.semantics.role`.

| property                 | role                     | maps to        |
| ------------------------ | ------------------------ | -------------- |
| `fill`                   | background               | background     |
| `fill`                   | accent/icon              | accent         |
| `fill`                   | container/mask           | surface        |
| text `color`             | subheadline/label/ticker | secondary text |
| text `color`             | other text               | primary text   |
| `fontSize`               | headline                 | headline       |
| `fontSize`               | subheadline              | subheadline    |
| `fontSize`               | score/value              | value          |
| `fontSize`               | otherwise                | label          |
| `fontWeight`             | score/value              | display        |
| `fontWeight`             | headline                 | headline       |
| `fontWeight`             | otherwise                | body           |
| `strokeColor`            | —                        | outline        |
| `strokeWidth`            | —                        | text stroke    |
| rectangle `borderRadius` | —                        | radius         |

Font family is shared. The automatic pack materializer skips mask-only, mask-role and light layers. It also skips gradient, shader and media whole-fill materialization. Existing score or value text gets stroke styling when relevant.

- [ ] 1. Set meaningful semantics before applying a pack.
- [ ] 2. Untagged layers do not receive a semantic role by inference.

**Replaceable inputs.** Designers supply these values:

- the station or brand name;
- the choice of a built-in pack or an explicit custom palette;
- color values in six or eight-digit hex;
- the family stack and the actual font assets and license where a packaged font is required;
- type size and weight choices;
- per-layer role and target assignments;
- gradient stop and alpha decisions;
- shape radius;
- operator color-field defaults;
- any custom token IDs, keys, names or descriptions.

- [ ] 1. For a built-in pack, treat those inputs as starting defaults.
- [ ] 2. Use normal token edits or rebind to custom tokens for an authored variant.
- [ ] 3. If a design needs custom style packs as reusable presets, no operation extends the immutable built-in catalog.
- [ ] 4. Represent that preset with ordinary editable tokens and bindings.

The first application records a baseline.

- [ ] 1. Pack switching retains that baseline.
- [ ] 2. Do not use the previous pack's output as the new original.
- [ ] 3. That rule avoids cumulative palette darkening.
- [ ] 4. `remove_style_pack` restores the recorded pre-pack appearance, prior token values and bindings, color defaults and update timing.
- [ ] 5. Content and layout edits and unrelated tokens survive.
- [ ] 6. The baseline persists in `.ogs`.
- [ ] 7. Legacy applied packs without a saved baseline can only detach; do not claim restoration.
- [ ] 8. `stylePacks.test.ts` and `stylePackPalette.test.ts` unit-test current behavior.
- [ ] 9. Those are model tests, not live renderer tests.

## Native operation examples

These are operation payloads for `ograf_apply_operations`. Include the current `expectedRevision` at the batch envelope supported by the running tool.

- [ ] 1. Read actual IDs and names first.
- [ ] 2. If target layers are created earlier in the same batch, prefer returned IDs in a subsequent batch.
- [ ] 3. Do not guess generated IDs.

```json
[
  { "type": "apply_style_pack", "stylePack": "news", "bindLayers": true },
  { "type": "set_design_system_name", "name": "Harbor News Brand Kit" },
  {
    "type": "upsert_design_token",
    "key": "station.brand.alert",
    "name": "Alert accent",
    "tokenType": "color",
    "value": "#F04438",
    "description": "Station alert accent"
  },
  {
    "type": "bind_design_token",
    "layerName": "Alert panel",
    "tokenKey": "station.brand.alert",
    "targetProperty": "fill"
  },
  {
    "type": "bind_design_token",
    "layerName": "Alert heading",
    "tokenKey": "station.brand.alert",
    "targetProperty": "color"
  }
]
```

- [ ] 1. Use `apply_style_pack` alone for the four built-ins.
- [ ] 2. To edit a token, read its actual `tokenId` from the current native project.
- [ ] 3. Pass that ID with the same `key` and the new value to `upsert_design_token`.
- [ ] 4. A key-only request for an existing token rejects as a duplicate.
- [ ] 5. To link a color field default, use `add_data_field` or `update_data_field` with the actual token ID.
- [ ] 6. That field must be color.
- [ ] 7. Read `templates/brand-kit-fields.template.json` for the fillable decisions and dependencies.
- [ ] 8. To detach a link, use `unbind_design_token` with the exact layer ID or unique layer name and target.
- [ ] 9. Inspect the result.
- [ ] 10. To remove a token, call `remove_design_token` with its actual token ID.
- [ ] 11. Use `remove_style_pack` only to restore the recorded baseline.

## Fillable mini-scenario

The native operation list is at `templates/brand-kit-scenario.template.json`. Its five entries are actual operation shapes and sample values.

- [ ] 1. The list contains no composition, session or revision envelope; pass those to `ograf_apply_operations` separately.
- [ ] 2. `Harbor News Brand Kit`, `news`, `#F04438`, `Brand panel` and `Brand headline` are sample values and identifiers, not unresolved placeholders.
- [ ] 3. To run it, select a composition first.
- [ ] 4. Then create those two compatible layers, or substitute the exact unique names or IDs of existing rectangle or text layers.
- [ ] 5. Replace the sample brand name and color with approved creative inputs.
- [ ] 6. The `station.brand.alert` token is created in the same ordered batch before the binds that refer to it by key.
- [ ] 7. Apply a pack before renaming the design system.
- [ ] 8. Applying the pack writes its catalog name.
- [ ] 9. The separate field card records required, conditional and dependent designer inputs.
- [ ] 10. It does not extend or replace native schemas.
- [ ] 11. For safe authoring, obtain the current revision, then apply the operation list.
- [ ] 12. Inspect native values and rendering.
- [ ] 13. Then update an existing token by its actual token ID and verify every linked consumer changes.
- [ ] 14. Use source tests for schema boundaries.
- [ ] 15. Use the intended renderer for visual and round-trip evidence.

## Supported boundaries and acceptance

Supported natively:

- [ ] 1. Five token kinds.
- [ ] 2. Compatible color, typography, shape, standard effect and effect-stack parameter links.
- [ ] 3. Color field default links.
- [ ] 4. The four named immutable packs.
- [ ] 5. Semantic style materialization.
- [ ] 6. Authored pack variants via ordinary token edits.
- [ ] 7. Gradient stop recoloring that preserves alpha, position and motion.
- [ ] 8. Shared palette links for compatible existing controls.
- [ ] 9. Pack removal with source baseline.

Unsupported or not established here:

- [ ] 1. Arbitrary custom token kinds or units.
- [ ] 2. Automatically created or inferred font files or license.
- [ ] 3. Generic runtime token evaluation.
- [ ] 4. Whole gradient, shader or media paint tokenization.
- [ ] 5. Arbitrary CSS or transform target links.
- [ ] 6. User-defined pack catalog entries.
- [ ] 7. Automatic photo or logo role or palette extraction.
- [ ] 8. Blanket parity for downstream output.
- [ ] 9. Proof that a color contrast is acceptable.
- [ ] 10. Proof that a family stack covers required scripts.

Font and glyph verification requires actual assets and representative capture or text measurement.

- [ ] 11. Treat any property or operation absent from live capability and canonical operation schema as unsupported.
- [ ] 12. Do not improvise such a property via raw `.ogs` edits.

Acceptance for a Brand Kit change:

- [ ] 1. Validate the source or capability operation.
- [ ] 2. Make the compatible links inspectable in the native scene.
- [ ] 3. Confirm that token edits materialize the expected element values and field defaults.
- [ ] 4. Test runtime data precedence for any exposed color fields.
- [ ] 5. Keep gradient alpha, topology and timing intact where used.
- [ ] 6. Measure and render representative text with the intended font assets.
- [ ] 7. Check pack-switch and removal behavior against the original artifact.
- [ ] 8. Keep `ograf_validate_project` clean for applicable rules.
- [ ] 9. Perform exact artifact certification before any compatibility claim.
- [ ] 10. Treat capture, QA and model tests as evidence with distinct scopes.
- [ ] 11. Neither substitutes for certification.
