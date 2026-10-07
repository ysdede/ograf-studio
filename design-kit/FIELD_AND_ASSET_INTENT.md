# Asset and operator field intent

The v2 envelope records design decisions. Native operations remain the only scene definition.
Read the generated field guide for types, limits and defaults; do not copy those definitions into
another schema. A `production` declaration requires the intent below. Starters and bounded examples
may omit it, but they do not establish production completeness.

## Assets

Every production `assets[]` entry requires `intent`:

```json
{
  "purpose": "Home team emblem at the left end of the scorebug",
  "provenance": {
    "source": "Original emblem supplied by the rights holder",
    "rights": "Permission to package and display this resource in broadcast graphics"
  },
  "missing": { "behavior": "block", "reason": "Exact emblem fidelity requires the original file" },
  "use": {
    "kind": "image",
    "crop": "Show the complete emblem without cropping",
    "aspect": "Preserve the source aspect ratio inside the native image box",
    "alpha": "required",
    "resolution": "Vector original preferred; validate raster legibility at the final output size"
  }
}
```

Supply a real file and its SHA-256 alongside this declaration. The validator confines real paths to
the MCP workspace and verifies bytes before import. It does not grant rights or manufacture missing
files. `fallback` requires an explicit description instead of `block.reason`.

| `use.kind`   | Required decisions                                                                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `font`       | `scripts[]`, `fallbackFamily`; exact native `fontFamily`, `fontWeight`, `fontStyle` registration. Production fonts also require `licenseName` and license text or URL. |
| `image`      | `crop`, `aspect`, `alpha` (`required`, `opaque`, `either`), `resolution`; include SVG assets here.                                                                     |
| `media`      | `source`, `timing`, `triggers`, `failure`; implement those decisions through native media operations and check the target renderer/profile.                            |
| `attachment` | `use`, explaining the resource's role.                                                                                                                                 |

These intent fields do not configure cropping, playback or a fallback automatically. Configure actual
native elements/cues and test them. A font-loading event or inferred family name does not prove
captured glyph fidelity; compare rendered evidence and measure representative text.

## Operator fields

`fieldIntents[]` is required for production, including an explicit empty list for a graphic with no
exposed fields. Coverage is checked against the **final native composition**, after recipes and
shader controls have created their fields. Run offline validation to obtain `fieldIntentReview.inventory`.
It includes native definitions and compiled constraints; it is not a second authored field schema.

```json
{
  "schemaPath": "/properties/identity/properties/name",
  "purpose": "Presenter's on-air display name",
  "units": "Text; native compiled maxLength applies",
  "update": "Send the complete identity object to retain its role sibling",
  "missing": "Reject required omissions in operator preflight before calling load/update",
  "null": "Reject null through the compiled non-nullable schema",
  "invalid": "Reject wrong types and over-limit names in operator preflight",
  "representativeCase": "Normal presenter",
  "adversarialCases": ["Long Turkish presenter", "Missing required name"]
}
```

Pointers address the compiled schema, with standard JSON Pointer escaping: `~` becomes `~0`, `/`
becomes `~1`. An array item uses `/items`, for example `/properties/teams/items/properties/name`.
That pointer identifies an item schema; it does **not** enable an unsupported array binding path.
Declare intent for containers and explicit native item definitions as well as leaves. Automatically
generated shader field keys can depend on generated layer IDs; use deliberate stable native fields
and bindings where supported. Stable generated-field intent selectors remain a tooling gap.

Every intent must name an expected-valid representative payload that actually supplies this field,
and one or more existing adversarial cases that vary this field. Changing another field does not
satisfy coverage. Unknown/stale pointers, duplicate declarations and missing production coverage
fail. Compile/schema and native binding expectations are checked separately in `dataCases`.

Policy text declares the intended operator/controller behavior. Named static cases do not prove
live update locality, fallback enforcement, overlap handling or animation. Keep runtime gates pending
until those behaviors are exercised.

### Current native runtime facts

Source: `packages/ograf-runtime/src/GraphicElement.ts`, `runtimeBindings.ts`, and
`packages/codegen/src/compileDataSchema.ts` in the locked checkout.

- `load` uses the supplied data; it does not inject JSON Schema defaults into the payload.
- `update` merges top-level keys. Replacing a nested object replaces that object, including siblings
  omitted from it. Use complete root-object replacements or an explicitly tested controller adapter.
- An undefined binding source leaves the authored element value. It does not select the field's
  schema default. Explicit null is a supplied value, not an omission.
- Generic runtime payloads are not universally AJV-validated. Operator/controller preflight must
  enforce the compiled schema; do not promise automatic runtime rejection.
- Array schema support does not imply arbitrary nested array traversal. Runtime collections select
  an item before object source-path resolution; sorting/paging must use the selected source index.

Test normal, long, missing, null, empty, zero, false and invalid cases as applicable. Declare reasons
for irrelevant cases and retain frame/payload/artifact context with evidence.

Known resource kinds are derived from the native MCP import extension/MIME mapping.
Image/SVG and audio/video resources cannot be labeled attachment to bypass their use policies.
This classification follows native path-based import; it is not independent content sniffing.
