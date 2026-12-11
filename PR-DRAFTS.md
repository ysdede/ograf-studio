# PR drafts (not opened, not pushed; for owner approval)

Target branch: `dev` of zerodensity/ograf-studio. Upstream `main` is the 0.21 line and has no Logic
Functions, and `stable` is 65 commits behind `dev`, so both branches are cut from `dev` (ef0e5402).

---

## PR 1 - `feat/logic-function-reject`

**Title:** Let a Logic Function reject data on load and update

### Problem

A Logic Function can return state, data, actions, media or `wakeAt`, and always runs after the data
is merged. A graphic whose layout cannot fit the operator's data (a name too long for its plate, a
value out of range) therefore cannot say so. `updateAction` answers `200`, and the picture keeps
stale or authored sample content. The playout system believes the update worked, and wrong or
placeholder content can go to air.

### Design

- A Function opts in with `validate: true` in its definition (`set_logic_functions`, or the
  **Validate data** checkbox in the Functions panel).
- It then receives a `validate` event on its ordinary queue, with the candidate values of its mapped
  inputs and a copy of its state. Returning `{ reject: 'reason' }` refuses the data. Everything else
  in a validate result is ignored; nothing is committed (no state, data, actions or media).
- `updateAction` validates before anything is applied. A refusal answers
  `{ statusCode: 422, statusMessage: reason }`, merges nothing, and the previous frame stays.
- `load` validates the defaults merged with the loaded data. A refusal answers `422`; the graphic
  finishes loading but renders fully transparent, and `playAction` refuses IN with `422`. Out and
  Clear still work. The first update that validates lifts the block.
- A Function that throws or times out while validating is disabled like in any other event, and the
  data is accepted.

### API example

```json
{
  "type": "set_logic_functions",
  "functions": [
    {
      "type": "javascript",
      "version": 1,
      "id": "fit",
      "name": "Fit",
      "enabled": true,
      "validate": true,
      "source": "(ctx) => ctx.event.type === 'validate' && String(ctx.data.title).length > 24 ? { reject: 'title is longer than 24 characters' } : {}",
      "inputs": { "title": "<field id>" },
      "outputs": {},
      "actions": []
    }
  ]
}
```

```js
await graphic.updateAction({ data: { title: 'a very long title that cannot fit' } });
// { statusCode: 422, statusMessage: 'title is longer than 24 characters' }
```

### Compatibility

Nothing changes for a Function that does not declare `validate`: it is never sent a `validate`
event, and a graphic with no such Function takes the same code path as before (no added await).
`validate` is an optional definition key and `reject` an optional result key, so saved projects and
exported packages stay valid. Coordinated sets cannot contain Functions and are unaffected.

### Tests

- Runtime unit tests: only opted-in Functions are asked, candidate inputs and cloned state, nothing
  committed, queue ordering, throw and non-string `reject` disable the Function.
- Graphic unit tests (queue and replace update modes): 422 keeps the previous frame, load rejection
  blanks and refuses IN, recovery on a valid update, no change without `validate`.
- Schema, scene-model and MCP contract tests for the `validate` key.
- Chromium end-to-end test of an exported graphic (`npm run e2e:logic-reject`): update reject
  returns 422 and keeps the frame, load reject returns 422 and renders transparent and refuses IN,
  a recovering update returns 200, a Function without `validate` behaves as before.
- `npm run verify` (format, lint, typecheck, full test suite, build, contract and prompt checks).

---

## PR 2 - `feat/field-read-only`

**Title:** Add read-only data fields

### Problem

Templates often ship fixed configuration beside the editable text: a layout descriptor, a lookup
table, fixed coordinates or limits. The standard data schema is the right home, because its default
travels with the package and survives export byte for byte. But every field in the schema is an
operator field, so the operator sees the configuration and can break the graphic by editing it.

### Design

- `FieldDefinition.readOnly?: boolean` (also on object properties and array items).
- `compileDataSchema` emits the standard JSON Schema `"readOnly": true` for the property, nested
  properties and array items included.
- Data panel checkbox (fields and nested properties); `add_data_field` / `update_data_field` accept
  `readOnly`; MCP contracts regenerated; OGraf import restores the flag.
- Studio's preview data form, the coordinated operator form and the offline preview skip read-only
  fields, like the shared web player already does.
- Advisory, as in JSON Schema: the runtime still applies the default and `updateAction` can still
  change the field. Only the operator forms lock it. This keeps the change small and cannot break
  hosts that set such fields deliberately.

### API example

```json
{
  "type": "add_data_field",
  "key": "layout",
  "fieldType": "object",
  "defaultValue": { "columns": 3 },
  "readOnly": true
}
```

Exported schema property: `"layout": { "type": "object", "readOnly": true, "default": { "columns": 3 } }`.

### Compatibility

Optional and absent by default: no change to existing projects, exported packages, or the runtime.
Projects with the flag open in older Studio builds as ordinary fields. A consumer that validates the
manifest against the official schema is unaffected (`readOnly` is a standard JSON Schema keyword).

### Tests

Schema emission (top-level, nested, array items, absent flag, default byte for byte), authoring
operations and MCP schema, validation, migration, OGraf import, store update, preview and operator
forms, offline preview runtime, `npm run verify`.
