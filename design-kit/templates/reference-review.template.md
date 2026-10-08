# Fillable feature-level reference review

Use this review alongside the existing native design package. It contains editorial evidence
and decisions; it does not define new native properties or provide automatic visual approval.
Replace every bracketed instruction. Copy final choices into `brief.references`,
`brief.limitations`, `brief.visualReview` and the actual native operations/checks.

## Identity

- Design/workspace: [name and path]
- User's required appearance and motion: [specific brief requirement]
- Original image/code/written sources: [paths, versions, hashes]
- Current native design/master/package: [paths and hashes]
- Review frame/data/runtime: [nominal or observed frame, payload, renderer/profile]

## Visible-part inventory

For every required visible part, including logos and small labels, supply a row. A schema
field or a reference image containing it does not prove a resource or rendered layer exists.

| Part / role | Visible image treatment | Written/CSS definition     | Native element / layer     | Real resource / data field         | Used / not needed with reason / blocked |
| ----------- | ----------------------- | -------------------------- | -------------------------- | ---------------------------------- | --------------------------------------- |
| [part]      | [appearance]            | [source values or missing] | [actual kind and selector] | [existing asset hash or field key] | [decision]                              |

## Conflict decisions

Do this per feature; a single package-wide priority must not hide a missing visible part.

| Feature   | Conflicting source values/treatments | Selected authority and rationale | Exact native values, units and provenance                                      | Native operations required                 | Acceptance evidence and unresolved gap |
| --------- | ------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------ | -------------------------------------- |
| [feature] | [all conflicting sources]            | [choice tied to user intent]     | [known x/y/size/face/frame from source/model; new choices explicitly authored] | [real current MCP operation IDs/selectors] | [numeric check plus rendered review]   |

Do not measure a known coordinate/font/timing value from an image. Where a required visual
treatment lacks a numerical definition, record a deliberate new authored value and rationale;
do not label it an exact source measurement. Keep typed native definitions linked to the
generated field/operation guides. Unsupported/missing capability and missing design input are
different statuses.

## Asset and operator-copy readiness

- Required logos/images/fonts/media: [real file, checksum, provenance/license metadata, crop/alpha intent]
- Missing resource behavior: [explicit fallback; no claim of completed artwork]
- Full-copy limits and minimum readable size: [actual constraints]
- Maximum valid glyph-fit result: [actual/expected/delta/tolerance and data case]
- Overflow decision: [full-copy alternate layout, explicit ellipsis/abbreviation, or blocked]
- Original operator data preservation and preview: [where full data remains visible/editable]

## Review outcomes

- Numeric/model: [pass/fail/not measured plus evidence]
- Data/schema: [pass/fail/not measured plus evidence]
- Browser/fonts: [pass/fail/not measured plus evidence]
- Runtime: [pass/fail/not measured plus lifecycle/update/seek evidence]
- Reference visual: [reviewed appearances and concrete differences; no automatic PASS from numeric parity]
- Certification/artifacts: [identified bytes and certification result]
- Background review: [black/white/checker/still/video, exact source and review scope]
- Remaining input/decision: [exact missing item and proposed next action]
