# fixture-multi-effects

Fixture for the upstream PR branch that makes `reorder_effects` reject payloads that repeat an effect id.
Built with upstream OGraf Studio (7deec70) through its MCP server. Files: `fixture-multi-effects.ogs`
(certified project), `fixture-multi-effects.ograf.zip`, `capture.png`, `effect-ids.json`,
`probe-observed-7deec70.json`, `build-result.json`.

## Layers and stable effect ids

Effect ids are stored in the saved `.ogs`; they survive save/open, reorder, rename and bypass. They are only valid
for this saved file (open `fixture-multi-effects.ogs` - do not rebuild - or the ids change). Box shadow = the catalog
effect `drop-shadow`.

Layer **Card** (rectangle, 1200x400), stack order top to bottom:

| # | name | type | id |
|---|------|------|----|
| 1 | Box shadow | drop-shadow | `fx-6513a067-c177-4ae7-ac70-1922ea911c38` |
| 2 | Red edge glow | glow | `fx-aa753247-b8ea-4561-b501-b13de4011b65` |
| 3 | Saturation boost | saturate | `fx-c822c5f1-5a53-4d41-a4e6-dfbd43a34a6f` |
| 4 | Contrast lift | contrast | `fx-2da43a70-394e-4639-91a4-b2cd23a2ed65` |

Layer **Second layer** (blue plate): 1 effect "Second shadow" (`fx-e1c25470-0562-4b8a-861f-96ea998823f6`) - proves ids are scoped per layer.

Persistent canvas group **Effect group** (id `group-0eac0cde-7119-425e-90b5-605657246aba`; members Group member 1/2): three shared group effects,
materialized with the same id on every member:

| # | name | type | id |
|---|------|------|----|
| 1 | Group box shadow | drop-shadow | `fx-26e7037e-58d8-4925-9d6a-44a9149a64a7` |
| 2 | Group glow | glow | `fx-714fd7b1-71e7-4e40-ae67-14a5ab1df848` |
| 3 | Group saturation | saturate | `fx-d9c7b59b-e14d-4ddd-871f-d980f32fed9f` |

## reorder_effects payloads

Valid (every id exactly once; new order glow, shadow, contrast, saturate) - must be accepted:

```json
{
  "type": "reorder_effects",
  "layerName": "Card",
  "effectIds": [
    "fx-aa753247-b8ea-4561-b501-b13de4011b65",
    "fx-6513a067-c177-4ae7-ac70-1922ea911c38",
    "fx-2da43a70-394e-4639-91a4-b2cd23a2ed65",
    "fx-c822c5f1-5a53-4d41-a4e6-dfbd43a34a6f"
  ]
}
```

Invalid - repeats an id and omits another (must be rejected after the fix; no revision change, no effect lost):

```json
{
  "type": "reorder_effects",
  "layerName": "Card",
  "effectIds": [
    "fx-aa753247-b8ea-4561-b501-b13de4011b65",
    "fx-aa753247-b8ea-4561-b501-b13de4011b65",
    "fx-c822c5f1-5a53-4d41-a4e6-dfbd43a34a6f",
    "fx-2da43a70-394e-4639-91a4-b2cd23a2ed65"
  ]
}
```

Group variants (use `groupId` instead of a layer selector):

```json
{
  "type": "reorder_effects",
  "groupId": "group-0eac0cde-7119-425e-90b5-605657246aba",
  "effectIds": [
    "fx-d9c7b59b-e14d-4ddd-871f-d980f32fed9f",
    "fx-26e7037e-58d8-4925-9d6a-44a9149a64a7",
    "fx-714fd7b1-71e7-4e40-ae67-14a5ab1df848"
  ]
}
```

```json
{
  "type": "reorder_effects",
  "groupId": "group-0eac0cde-7119-425e-90b5-605657246aba",
  "effectIds": [
    "fx-714fd7b1-71e7-4e40-ae67-14a5ab1df848",
    "fx-714fd7b1-71e7-4e40-ae67-14a5ab1df848",
    "fx-d9c7b59b-e14d-4ddd-871f-d980f32fed9f"
  ]
}
```

Apply with `ograf_apply_operations` `{sessionId, expectedRevision, mode:"apply", operations:[{compositionId, ...payload}]}`
(`compositionId` = the project's main composition). Use `mode:"dry-run"` for a non-mutating check.

## Observed at upstream dev 7deec70 (before the fix branch)

Probed on a throwaway session opened from the saved `.ogs` (never on the fixture session):

- Single layer, duplicate id: `Operation 0: Reorder must include every effect ID exactly once.` (isError=true).
- Group, duplicate id: `Operation 0: Reorder must include every effect ID exactly once.`.
- Valid payloads: accepted in dry-run.

So at 7deec70 the MCP operation path already refuses these particular payloads (same-length list with a repeated id).
The fix branch may concern another path (editor store/UI reorder or a duplicate that still passes the length check,
e.g. `reorder_effects` after an effect was removed in the same batch, or the compatibility base-blur/base-shadow
virtual slots on legacy layers). Use this fixture to try those variants; the ids above are the stable inputs.

## How to test the fix

1. Open `fixture-multi-effects.ogs` (File > Open, or `ograf_open_project` with a fresh sessionId).
2. Send the valid payload: effect order in Properties > Effects (or `ograf_inspect_scene` effectStack) changes; the
   revision increases by one; ids are unchanged.
3. Send the invalid payload: expect a rejection with an error that names the repeated id, revision unchanged, stack
   unchanged (all four effects still present with their keys).
4. Repeat for the group payloads and check every member layer keeps the same stack.
5. Optional: add a data binding or a `set_property_track` on `effects.<id>.radius`, reorder, and confirm the track
   follows the effect id.
