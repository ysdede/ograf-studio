# Typography authoring guide

## typography

### Current native text contract

The current development-source `TextElement` includes plain `content`, optional rich `runs` (`text`, `color`, `fontWeight`, `fontStyle`, `fontFamily`), `direction` (`auto|ltr|rtl`), a `language` tag, and `textAnimation`, in addition to family/weight/size, alignment, line-height, tracking, transform, baseline, stroke, `minFontSize`, `autoFit`, and `overflowPolicy`. Its `TextAnimation` declares `type` (`none|typewriter|fade|rise|pop|word-reveal`), `split` (`grapheme|word`), frame duration, cursor style/blink, replay-on-update and optional custom-action ID. These declarations are current native features; use current source lock and generated capability report before authoring.

Treat these properties as one contract per text role. Record bounds at required frames; actual operator field and binding path; max/min length; family/style/weight and asset provenance; explicit line-break/wrap/ellipsis behavior; minimum readable size; direction/language; run concatenation; animation segmentation/timing; and the behavior when valid content still does not fit. Runs should concatenate to `content` exactly. Runtime Content bindings clear authored runs and display the replacement as plain text. Test the exact load/update/action path and typography after that replacement.

### Fit modes and overflow

| `autoFit`       | Native behavior                                                                                                                                                                                      | Guidance                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `auto-size`     | Keeps authored type size; the authored box/layout can grow with content.                                                                                                                             | Use only when layout may respond to content. In fixed broadcast geometry, prove collision and safe-area effects.        |
| `shrink-to-fit` | Uniformly reduces size to fit both axes, down to `minFontSize`. If the floor still fails, output is marked degenerate; this is a failure.                                                            | Preferred bounded adaptation. Specify a role-specific readable floor and route/reject a valid payload that fails there. |
| `fit-to-width`  | Uniform proportional sizing against fixed width and height; can grow and has implementation floor 0.1 px. It uses explicit lines rather than automatic word wrap. It does not enforce `minFontSize`. | Apply a separate readable-floor acceptance check. A technical fit below that floor fails the contract.                  |
| `squeeze`       | Scales X and Y independently to force content into the box, deforming glyph proportions.                                                                                                             | Only when distortion is expressly approved. Record scales and review visually.                                          |
| `fixed`         | Leaves authored font size unchanged.                                                                                                                                                                 | Choose explicit overflow behavior and test extremes.                                                                    |

In the current DOM renderer, `visible` does not override the content clipping imposed by `shrink-to-fit` or `fit-to-width`. `squeeze` uses a separate natural-size flow and overrides its content overflow to visible. With `fixed`, a visible policy permits content overflow; it also selects `pre-wrap`, whereas ellipsis selects `nowrap`. Ellipsis adds an inner block flow with its own hidden overflow, so changing only the outer content clipping is not an equivalent diagnostic. Measure both ancestors and painted glyph edges, including negative bearings and descenders after baseline shifts. These are renderer boundaries, not permission to change a production overflow or readable-size policy. Source: `packages/ograf-runtime/src/renderElement.ts` and `packages/ograf-runtime/src/textAnimationRendering.ts`.

Overflow is `visible`, `clip`, or `ellipsis`. Ellipsis is single-line truncation behavior (not word wrap) and may hide meaning. Clip may hide glyphs; visible overflow may collide with adjacent graphics. None of these choices validates/rejects operator data. For fixed box + readable floor, use `shrink-to-fit` and preserve schema constraints. If a schema-valid value still overflows or becomes degenerate at the floor, reject/route at the data boundary with a clear message. If product requirements prohibit rejection, obtain a source-authority decision for a measured second-line layout, larger box, or explicit ellipsis contract. Until then the correct result is a policy gap. Do not lower the floor, omit required strings, or silently weaken maxLength to make tests pass.

The regression payloads keep both `ÇAĞRI ŞİMŞEK YILDIRIM DEMİRCİ AKSOY GÜNEŞ` (41 Turkish characters) and 44 wide `W` glyphs schema-valid, with floor 30 px. Both must be measured against the real box. A failed W stress case remains a recorded failure even if the required Turkish value fits. This policy is reusable; it does not alter any existing trial pin or field schema.

### Existing native ellipsis: painted marker versus full-copy fit

Do not infer marker paint from a `text-overflow` declaration alone. Keep full-text Range measurement,
floor/degenerate failure, full data preservation, painted-marker evidence and editorial policy as
separate results. Ellipsis does not approve truncation, validate operator data, pass a full-copy
requirement or establish GDD update/round-trip behavior. This isolated evidence covers plain static
DOM text, not rich/animated/Canvas text or every renderer. No core patch was needed.

### Per-binding maximum-data coverage

For every rendered text layer whose native `content` property is bound, resolve the actual `fieldId` and `sourcePath` through the current composition and compiled data schema. Record the exact leaf's finite `maxLength` and include at least one complete **schema-valid** payload that supplies that leaf at exactly `maxLength` Unicode code points (`Array.from(value).length`). A default, empty or omitted optional leaf, an over-limit invalid payload, a different sibling leaf's maximum, or an exact-length value rejected by the compiled `pattern` does not count. Include a separately named over-limit case when useful; it is not the positive maximum case. Array item text may satisfy data-length coverage only when exactly one runtime collection explicitly lists the text layer in prototypeLayerIds, its fieldId matches the bound array, the native and compiled item paths resolve to text and string leaves, and a complete schema-valid payload contains an exact maximum item. Preserve the itemIndex. Runtime-selected/repeated item slot, visibility, caller ordering or paging, rendering, and font fit remain separate unevaluated review items; data coverage does not pass them.

### Wrapping, runs, direction and language

Current runtime DOM text uses CSS wrapping according to fit/overflow mode; explicit line breaks and whitespace matter. `fit-to-width` measures explicit lines rather than adding wrapped lines. The authoring-core SVG preview is a separate approximation and cannot prove actual browser line wrapping or font metrics.

Rich runs style segments of the one canonical text content. Validate that joined run text equals `content`, and test explicit content replacement/update behavior because a replacement may not preserve previous styling. Runs do not themselves declare script/language per segment. `direction` and `language` are element-level metadata for bidi/shaping and word segmentation. Test representative RTL mixed with numbers/punctuation, auto direction, language-specific breaks, accented Turkish, combining marks and emoji. Do not infer font glyph coverage from these metadata fields.

`TextAnimation.split: grapheme` uses Unicode grapheme segmentation when the target provides `Intl.Segmenter`; the source fallback uses code points and does not promise intact combining/ZWJ sequences. Verify that dependency on the actual renderer. `word` preserves word tokens/whitespace. `word-reveal` selects word segmentation. Animation is sampled on fixed OGraf frames for deterministic seeks; verify start, intermediate, end, backward seek, realtime/non-realtime and replay-on-update. This API is for native whole-text reveal presets, not a promise of arbitrary per-run stagger or renderer parity. Probe sequences with combining marks, surrogate-pair emoji and ZWJ family emoji to ensure no partial grapheme appears. Validate cursor and custom-action constraints through current MCP operations.

### Font bytes, identity and glyph evidence

Record actual family, style, weight or variable range, MIME type, package-relative path, SHA-256 of bytes, source/provenance and license text/name/URL. Inspect binary metadata; filenames do not establish the face. Runtime registers packaged FontFace entries on the owning document by family/weight/style/source and waits for loads, with authored CSS stack fallback on failure.

A matching hash proves byte identity, not successful target loading, selected face, or script coverage. `ograf_measure_text` currently reports font resolution as `inferred`; say so. Wait for fonts readiness, check target document face availability/computed font, inspect glyphs for tofu/substitution and measure after fonts settle. Test every required script, accent/combining sequence, punctuation, digits and symbols. Repeat in the packaged renderer. Keep fallback evidence separate from intended-face evidence.

### Required browser and native-operation tests

1. Read current source identity/capabilities and inspect the actual layer, bounds, fields, bindings, runs, direction/language and animation at relevant frames.
2. Use actual connected-browser `ograf_measure_text` after fonts settle for authored content, representative values, exact required Turkish name, 44-W boundary, schema min/max, empty/whitespace and caller-supplied cases. Save width/height/box/lines/applied size and ratios/overflow/degenerate/clipping/font-resolution metadata. Record whether clipping is intentional and whether pixels are actually clipped. A diagnostic own-box-overhang label with CSS overflow visible is not by itself clipping; inspect the full text range, overflow, ancestor clip paths and painted output. A degenerate fit or unintended lost glyph remains a failure.
3. Run `ograf_validate_project(browserTextOverflow:true, detail:"full", testValues:...)`. Verify whether current validator stress paths include fields with nested binding source paths; do not assume a root-object string is a semantically valid full payload. Include leaf-level cases deliberately.
4. Exercise current MCP `add_layer` + `update_element` with a valid run list, RTL/LTR/auto, BCP-47 language and typewriter/grapheme or word-reveal configuration. Query the scene back and run project validation. Negative tests must cover run text/content mismatch, unsupported direction, malformed language tag and missing animation custom-action reference; preserve diagnostics. Test partial textAnimation patch normalization where intended.
5. Run controlled fitting-algorithm tests separately from browser tests. They can verify the 30px floor search and explicit degenerate boundary using supplied metrics, but cannot prove a real font, shaping, wrapping or glyph result.
6. Review runtime playback and visual captures over representative bright/dark footage. Numeric/layout success does not grant visual approval, renderer parity or exact-artifact certification.

### Trial evidence that motivated this policy

The fresh trial's browser measured the 41-character Turkish name at 719.81/720 px, size 32.3 px, with no measured clipping. The native worst-case stress still found a valid name of 44 W characters at 1277/720 px at the 30px floor (degenerate), role at 912/630, organization at 709/630, status at 185/170. Preserve these as a policy gap; don't edit their schema/pin or floor to obtain PASS. A separate reference review also found board/build-sheet visual conflicts, so type metrics are not visual authority.

### Integrated templates and measured baseline

Use [the text input card](templates/typography-fields.template.json) and [native scenario](templates/typography-scenario.template.json). The canonical typography tests are registered in the design-kit Vitest configuration and exercise actual in-memory MCP operations and controlled fit boundaries. Browser/fonts, playback and visual review remain independent evidence.

### Numeric figure styles — current source increment

Use optional static `TextElement.fontVariantNumeric` with `normal`, `tabular-nums` or `proportional-nums`. Factory/migration omission defaults to normal; malformed present values are rejected rather than silently normalized. Native solid/gradient DOM text, its actual fit probe and SVG projection carry the property. The selected licensed Barlow Condensed Bold browser control measured normal56.328125 px versus tabular63.75 px at64 px. This is that face's evidence, not a guarantee for every font.

Shader fill/stroke and Media fill use Canvas glyph masks. Non-normal numeric styles there are unsupported and rejected by native add/update operations, ordinary/component validation, export validation and runtime mask creation. Inspector explains and disables the combination. Keep this boundary in the brief before authoring. The feature is static: no animation or data-binding target was added.

### Flat strings and unbroken maximum-copy cases

`shrink-to-fit` with `overflowPolicy: visible` or `clip` uses `pre-wrap` in the current DOM renderer, allowing ordinary whitespace line breaks. `ellipsis` selects `nowrap`. The visible policy still does not remove shrink-to-fit's own clipping. A 64-codepoint unbroken token does not gain a break opportunity merely because its box has room for two lines. Native `overflowWrap: normal | anywhere` is now under verification: normal preserves existing breaks, anywhere allows emergency intra-word breaks when white-space permits wrapping. Ellipsis, fit-to-width, auto-size and squeeze retain their non-wrapping modes. Test the exact maximum payload, not only spaced representative prose.

### Resolve capacity before production

### Rendered ellipsis support and animation boundary

Native DOM rendering now places plain and rich ellipsis text in an inner block flow while the outer flex container retains vertical alignment and baseline shift. The browser regression compares actual pixels with an independently fitted prefix plus U+2026, preserving the full operator string and readable floor. CSS ellipsis is painted output; it does not replace the source text or make a degenerate full-text fit pass.

Animated ellipsis is verified for `fade`. Its marker appears at `durationFrames`, after the fade completes; earlier frames clip the revealing text so the marker cannot leak before the entrance. Forward, backward and repeated samples include frames 0, 6, 11, 12, 13 and 24 for a 12-frame fade. Exact comparisons cover the full-text clipped reference at frame 11 and the settled ellipsis at frames 12, 13 and 24.

Do not assume this proves ellipsis inside an oversized atomic word for `rise`, `pop`, `word-reveal` or `typewriter`: their inline-block segments retain a clipping limitation or remain unverified. Use a layout/data policy that fits the complete source, or record the unresolved combination as a blocked requirement. `squeeze` retains natural text scaling rather than truncating its line. These browser checks cover native solid-color DOM text, not Canvas shader/media masks or general renderer parity.

## Requested weight, glyph bounds and raster evidence

Treat these as independent measurements:

1. Record the authored/requested CSS weight and the exact embedded font face descriptor and actual variable axes. A loaded face and computed weight800 do not prove that a font contains an800-axis instance. Preserve source requests without inventing font capabilities.
2. Measure descendant Text nodes with TreeWalker(SHOW_TEXT), per-node Range.getClientRects(), and their union. Range.selectNodeContents() on a block wrapper can report allocated layer width rather than glyph width. Keep wrapper bounds separately.
3. Compare rendered pixels against a source-authorized reference. Matching glyph bounds or paint extents does not prove identical raster output. Use regions that isolate the actual text rows; overlapping regions cannot attribute a difference to one layer.

For capacity tests, exercise a live update from a representative payload to the schema maximum. Retain complete strings, fitted font, glyph Range, available box, clipping/ellipsis evidence, API results and matte captures. The independent trial W×64 source occupied1297.84375px of1300px after realtime update; this is a measured2.15625px clearance for the identified package and renderer, not a generic capacity guarantee.

## Integer layer geometry and fractional glyph placement

Studio normalizes authored x, y, width and height to integer pixels (`packages/scene-model/src/authoredTransform.ts`). Reading a fractional input in an operation does not prove that the native model retained it: measure the returned keyframes and compiled result. Keep geometry tolerances strict and report normalization explicitly. The scorebug fractional-y candidate reproduced ten failures rather than silently accepting a half-pixel difference.

For text placement, the native `baselineShift` property uses CSS pixels; positive values move the baseline down. The DOM renderer applies this offset independently of the integer layer box. A measured fractional text offset can therefore use this property without changing the box or its numeric checks. Record the source Text-node Range, native Range, offset, fitted size and clipping context, then verify the actual exported pixels and live variants. Do not assume shifting text preserves clipping, every text fitting mode or animated behavior without evidence. The source-alignment candidate is under native and reference verification; integer authored geometry is an intentional model boundary, not a demonstrated renderer defect.

A baseline shift can change fitting: the scorebug negative offset in a77pxhost reduced actual64pxscores to62.4px despite authored64px and numericPASS. Verify applied size and sourceglyph geometry after any baseline/line-height/box edit, including representative payloads—not just maximum strings. Preserve the fit floor; increase or reposition an explicitly measured integer enclosure where justified rather than accepting smaller source typography. Exact export/import pixels cannot close this source-font failure.

### Measured ink can differ despite matching text ranges

The latest native score enclosure retains the required rendered 64 px size. Independent source comparison across black, white and checker mattes verified all 20 default/Turkish Text-node Ranges exactly. Default differences are 59,011 pixels with maximum RGB delta 1. Turkish differences are 58,711 pixels with five above 1 (maximum 82), at (1155,976) and (567–570,980). This is a residual painted-ink difference requiring investigation; matching Range bounds is insufficient to approve glyph fidelity. No tolerance or fullcopy requirement has been relaxed. Evidence: `design-workspaces/team-pulse-scorebug-pilot-20261001/evidence/score-enclosure-reference-independent-review-20261003/independent-review.json`.

### Five Turkish ink pixels: clipping isolated — 2026-10-03

The native scorebug ellipsis SPAN and flex content DIV each clip text. A controlled black-matte test changed only their overflow CSS, independently and together, keeping the original Turkish payload and all 10 Text-node Ranges unchanged. Each individual change produced byte-identical native output. Removing both clips changed exactly five pixels, recovering the left bearing at (1155,976) and bottom glyph pixels (567–570,980); source differences above RGB delta1 fell from five to zero. This isolates painted-ink clipping for the tested package/payload. It does not adopt visible overflow for production, resolve maximum-name capacity, or approve source pixel equality. The next supported native diagnostic is fixed text with visible overflow, measured afresh for single-line geometry and original numeric/fullcopy checks. Evidence: `design-workspaces/team-pulse-scorebug-pilot-20261001/evidence/score-name-ink-clipping-controls-20261003/root-independent-review.json`.

### Supported native source-visible name diagnostic — 2026-10-03

Fresh MCP authoring with name `autoFit: fixed` and `overflowPolicy: visible` reproduces all 20 default/Turkish source Text-node Ranges exactly with single-line 18px names. All six black/white/checker comparisons have maximum RGB delta1 and no larger differences; default has59,011 differing pixels and Turkish58,709. The earlier five clipped glyph pixels are recovered using native properties, without a runtime patch or CSS artwork. The 198px reservation,14pxminimum,64pxscores and every original data case/check remain. Wide maximum names can still exceed this reservation; this explicitly named diagnostic is not an approved production overflow solution. Source fonts are externally registered from exact native package bytes; original standalone font loading is not certified. Evidence: `design-workspaces/team-pulse-scorebug-pilot-20261001/evidence/score-fixed-visible-source-reference-20261003/root-independent-review.json`.

### Emergency wrapping verification in progress

The optional native `overflowWrap` defaults to `normal` for old and new documents. `anywhere` preserves the flat content string, field schema maximum and readable floor; it changes line break opportunities, not the available geometry. Canvas shader/media masks currently reject anywhere together with rich runs or text animation because their line extraction cannot reproduce nested flows. Plain static Canvas paint verification is pending. Word-reveal can retain atomic word boxes; do not infer intra-word breaks there. The authoring-core SVG preview remains an approximation and does not establish browser line wrapping.

The first focused browser run confirms W64 becomes two lines. At authored52/min44/line-height1.02 in1492x112, the fitted44px text still exceeds the height. In1492x124 the native result is nondegenerate at50.7px but its Text-node Range begins at-0.046875px. Native `textLayoutFitsBox` uses its existing0.5px allowance; the independent strict0.001px acceptance check fails. Neither the property nor a nondegenerate flag proves the complete production contract. Preserve exact bounds and the negative check while reviewing actual glyph paint and a supported native layout. No acceptance tolerance, cap or floor was weakened.

### Requested reference weight versus supplied variable-face range

The two corrected pilot candidates retain geometry, data limits, font-size floors and all declared
checks. Fresh native certification, actual Studio import and104 sampled export/import pairs pass
their scoped technical checks. All104 formerly unmeasurable font assertions now execute; newly
revealed status Range overhang and fitting excesses remain FAIL. A font correction is not an
overflow policy or a production approval. Text-node Ranges, line boxes and painted glyph ink still
require separate interpretation. See each pilot's `valid-font-weight-checkpoint-20261003.json`.

Gate clarification: actual `uiImport` and native validation PASS for both candidates. Lower-third pure-import semantic parity is FAIL; expected editor-normalization parity is PASS. Breaking pure-import parity is PASS. Full descriptor equality remains false for both, despite sampled pixel equality. These candidates retain their example stage and are not accepted production submissions.

## Distinguish line-box, text Range and painted glyphs

Before changing geometry because text exceeds its own line box, identify the declared requirement:
full text-layout containment, painted glyph containment in a badge, or intentional parent reveal.
Record all three measurements separately. A browser Range can exceed an authored line box even
when the reference CSS has the same geometry and the glyph paint is fully inside its plate.

For a paint/clipping investigation:

1. Keep the exact certified package, payload, frame, browser and font bytes identified.
2. Read native text/plate/parent geometry and actual DOM clipping/overflow/mask styles.
3. Capture isolated text paint without changing layout, typography or original clipping.
4. Capture a separately labelled unclipped diagnostic; compare decoded pixel arrays, not only bounds.
5. Measure nonzero-alpha pixels against the actual plate and compare the original reference.
6. Preserve a failed Range requirement as failed. A supplementary paint result neither changes its
   tolerance nor silently replaces it. Review the reference authority before changing the specification.

Current example: the lower-third status reference and certified native render share Range y849..874
outside their y853..871 line box. Default LIVE paint is y855..868 inside the y844..880 plate.
Five current-source status cases match the reference exactly; all original/unclipped captures also
match. See `design-workspaces/editorial-paper-lower-third-pilot-20261001/evidence/source-css-strict-status-v3-20261003/`.
This is static HOLD status evidence, including Turkish/max-length/empty cases, not a whole-scene
or motion approval. Do not move the label to satisfy a Range test when that would move source-matched paint.
