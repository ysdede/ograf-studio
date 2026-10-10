# Asset and operator field intent

This file states the intent that a production `assets[]` entry and a production `fieldIntents[]` entry must declare.

**Done when:** every production `assets[]` entry carries `intent`, and `fieldIntents[]` covers every field of the final native composition.

## Steps

- [ ] 1. Read the generated field guide, `design-kit/generated/FIELD_GUIDE.md`, for types, limits and defaults.
      - Do not copy those definitions into another schema.
      - The v2 envelope records design decisions.
      - Native operations remain the only scene definition.

- [ ] 2. Declare `intent` on every production `assets[]` entry.
      - Starters and bounded examples may omit `intent`.
      - An omitted `intent` does not establish production completeness.

- [ ] 3. State the asset decisions in `intent`.
      - `purpose` names the asset's role in the composition.
      - `provenance.source` names the resource's origin.
      - `provenance.rights` states the permission to package and display the resource in broadcast graphics.
      - `missing.behavior` and `missing.reason` state the missing-file behavior.
      - `use` holds the kind-specific decisions.

- [ ] 4. Use this declaration shape.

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

- [ ] 5. Supply a real file and its SHA-256 alongside this declaration.
      - The validator confines real paths to the MCP workspace.
      - The validator verifies bytes before import.
      - The validator does not grant rights or manufacture missing files.
      - `fallback` requires an explicit description instead of `block.reason`.

- [ ] 6. Declare the required decisions for the chosen `use.kind`.
      - `font`: `scripts[]`, `fallbackFamily`; exact native `fontFamily`, `fontWeight`, `fontStyle` registration. Production fonts also require `licenseName` and license text or URL.
      - `image`: `crop`, `aspect`, `alpha` (`required`, `opaque`, `either`), `resolution`; include SVG assets here.
      - `media`: `source`, `timing`, `triggers`, `failure`. Implement those decisions through native media operations and check the target renderer/profile.
      - `attachment`: `use`, explaining the resource's role.

- [ ] 7. Configure the actual native elements and cues.
      - These intent fields do not configure cropping, playback or a fallback automatically.
      - Test the configured elements and cues.

- [ ] 8. Prove captured glyph fidelity with rendered evidence.
      - A font-loading event or inferred family name does not prove captured glyph fidelity.
      - Compare rendered evidence and measure representative text.

- [ ] 9. Declare `fieldIntents[]` for production.
      - Use an explicit empty list for a graphic with no exposed fields.
      - The system checks coverage against the **final native composition**, after recipes and shader controls have created their fields.

- [ ] 10. Obtain `fieldIntentReview.inventory` from offline validation.
      - It includes native definitions and compiled constraints.
      - It is not a second authored field schema.

- [ ] 11. State each operator field's intent in this shape.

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

- [ ] 12. Address the compiled schema with standard JSON Pointer escaping.
      - `~` becomes `~0`.
      - `/` becomes `~1`.
      - An array item uses `/items`, for example `/properties/teams/items/properties/name`.
      - That pointer identifies an item schema; it does not enable an unsupported array binding path.

- [ ] 13. Declare intent for containers, explicit native item definitions and leaves.
      - Automatically generated shader field keys can depend on generated layer IDs.
      - Use deliberate stable native fields and bindings where supported.
      - Stable generated-field intent selectors remain a tooling gap.

- [ ] 14. Satisfy field coverage.
      - Every intent names an expected-valid representative payload that supplies this field.
      - Every intent names one or more existing adversarial cases that vary this field.
      - Changing another field does not satisfy coverage.
      - Unknown or stale pointers, duplicate declarations and missing production coverage fail.
      - The system checks compile/schema and native binding expectations separately in `dataCases`.

- [ ] 15. State the intended operator/controller behavior in the policy text.
      - Named static cases do not prove live update locality, fallback enforcement, overlap handling or animation.
      - Keep runtime gates pending until the system exercises those behaviors.

- [ ] 16. Read the native runtime source in the locked checkout.
      - The sources are `packages/ograf-runtime/src/GraphicElement.ts`, `packages/ograf-runtime/src/runtimeBindings.ts` and `packages/codegen/src/compileDataSchema.ts`.

- [ ] 17. Apply the `load` and `update` contract.
      - `load` uses the supplied data; it does not inject JSON Schema defaults into the payload.
      - `update` merges top-level keys.
      - Replacing a nested object replaces that object, including siblings omitted from it.
      - Use complete root-object replacements or an explicitly tested controller adapter.

- [ ] 18. Apply the binding and validation contract.
      - An undefined binding source leaves the authored element value; it does not select the field's schema default.
      - Explicit null is a supplied value, not an omission.
      - Generic runtime payloads are not universally AJV-validated.
      - Operator/controller preflight must enforce the compiled schema; do not promise automatic runtime rejection.

- [ ] 19. Apply the array contract.
      - Array schema support does not imply arbitrary nested array traversal.
      - Runtime collections select an item before object source-path resolution.
      - Sorting and paging must use the selected source index.

- [ ] 20. Cover the value cases.
      - Cover normal, long, missing, null, empty, zero, false and invalid cases as applicable.
      - Declare reasons for irrelevant cases.
      - Retain frame, payload and artifact context with the evidence.

- [ ] 21. Classify resource kinds from the native MCP import mapping.
      - Known resource kinds come from the native MCP import extension/MIME mapping.
      - Image/SVG and audio/video resources cannot be labeled `attachment` to bypass their use policies.
      - This classification follows native path-based import; it is not independent content sniffing.
