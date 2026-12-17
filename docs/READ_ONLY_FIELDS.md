# Read-only data fields

[Back to overview](../README.md) · [Using Studio](USER_GUIDE.md) · [AI authoring](AI_AUTHORING.md)

A data field can be marked read-only. It stays in the graphic's standard data schema and keeps its
default, but operator forms do not offer it.

## Why

Many templates ship fixed configuration next to the editable text: a layout descriptor, a lookup
table, a fixed set of coordinates or limits. The standard schema is the right place for it, because
the default travels with the package and survives export byte for byte. Without a flag, an operator
sees that configuration as just another field and can break the graphic by editing it. Any template
author can now ship fixed configuration in the standard schema without operators editing it.

## Authoring

Tick **Read-only** for a field (or for an object property) in the Data panel, or set it over MCP:

```json
{
  "type": "add_data_field",
  "key": "layout",
  "fieldType": "object",
  "defaultValue": { "columns": 3 },
  "readOnly": true
}
```

`update_data_field` accepts `readOnly: true` or `false`. Object properties and array items accept
the flag in the same way inside their field schemas.

## Export and forms

The exported schema property gets the standard JSON Schema `"readOnly": true`; nested properties and
array items are marked the same way. Studio's preview and playout forms, the offline preview and the
shared web player show no control for a read-only field (nested ones included), and the field is not
part of the data an operator sends.

## Runtime

JSON Schema defines `readOnly` as advisory, and so does Studio: the runtime does not enforce it.
The default is applied on load, and an `updateAction` that carries the field still changes it.
Only the operator forms lock it. Graphics and projects without the flag are unchanged.
