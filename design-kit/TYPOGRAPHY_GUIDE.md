# Typography authoring guide

This file states the native text contract, the fitting modes, the font rules and the typography checks.

**Done when:** each text role has a recorded contract, a measured fit result and an explicit overflow policy.

## Steps

### Current native text contract

- [ ] 1. Read the current source lock and the generated capability report before you author.
      - This step comes first. Do not start authoring before you read them.
      - `design-kit/generated/source-lock.json` and `design-kit/generated/capabilities.json` hold them.
- [ ] 2. Declare the current native `TextElement` properties.
      - The current development-source `TextElement` includes plain `content` and optional rich `runs`.
      - Each run holds `text`, `color`, `fontWeight`, `fontStyle` and `fontFamily`.
      - `TextElement` also includes `direction` (`auto|ltr|rtl`), a `language` tag and `textAnimation`.
      - It includes family, weight, size, alignment, line-height, tracking, transform, baseline and stroke.
      - It includes `minFontSize`, `autoFit` and `overflowPolicy`.

- [ ] 3. Declare the `TextAnimation` fields.
      - `TextAnimation` declares `type` (`none|typewriter|fade|rise|pop|word-reveal`).
      - It declares `split` (`grapheme|word`).
      - It declares frame duration, cursor style/blink and replay-on-update.
      - It declares an optional custom-action ID.
      - These declarations are current native features.

- [ ] 4. Treat these properties as one contract per text role.
      - Record the bounds at the required frames.
      - Record the actual operator field and the binding path.
      - Record the max and min length.
      - Record the family, style, weight and asset provenance.
      - Record the explicit line-break, wrap and ellipsis behavior.
      - Record the minimum readable size.
      - Record the direction and language.
      - Record the run concatenation and the animation segmentation/timing.
      - Record the behavior when valid content still does not fit.
      - Expect: the runs concatenate to `content` exactly.
      - Runtime Content bindings clear authored runs and show the replacement as plain text.
      - Test the exact load, update and action path and the typography after that replacement.

### Fit modes and overflow

- [ ] 5. Choose `auto-size` only when the layout may respond to content.
      - `auto-size` keeps the authored type size; the authored box can grow with content.
      - In fixed broadcast geometry, prove the collision and safe-area effects.

- [ ] 6. Prefer `shrink-to-fit` for bounded adaptation.
      - `shrink-to-fit` reduces size uniformly to fit both axes, down to `minFontSize`.
      - If the floor still fails, the output is marked degenerate; this is a failure.
      - Specify a role-specific readable floor.
      - Route or reject a valid payload that fails there.

- [ ] 7. Apply `fit-to-width` only with a separate readable-floor check.
      - `fit-to-width` sizes uniformly and proportionally against a fixed width and height.
      - It can grow and has an implementation floor of 0.1 px.
      - It uses explicit lines rather than automatic word wrap.
      - It does not enforce `minFontSize`.
      - A technical fit below that readable floor fails the contract.

- [ ] 8. Approve `squeeze` only when distortion is expressly approved.
      - `squeeze` scales X and Y independently and forces content into the box.
      - It deforms glyph proportions.
      - Record the scales and review them visually.

- [ ] 9. Use `fixed` with an explicit overflow behavior.
      - `fixed` leaves the authored font size unchanged.
      - Choose the explicit overflow behavior and test the extremes.

- [ ] 10. Know the current DOM renderer boundaries.
      - `visible` does not override the content clipping of `shrink-to-fit` or `fit-to-width`.
      - `squeeze` uses a separate natural-size flow and overrides its content overflow to visible.
      - With `fixed`, a visible policy permits content overflow and selects `pre-wrap`.
      - Ellipsis selects `nowrap`.
      - Ellipsis adds an inner block flow with its own hidden overflow.
      - Changing only the outer content clipping is not an equivalent diagnostic.
      - Measure both ancestors and the painted glyph edges.
      - Include the negative bearings and the descenders after baseline shifts.
      - These are renderer boundaries, not permission to change a production policy.
      - Source: `packages/ograf-runtime/src/renderElement.ts` and `packages/ograf-runtime/src/textAnimationRendering.ts`.

- [ ] 11. Know the three overflow values.
      - Overflow is `visible`, `clip` or `ellipsis`.
      - Ellipsis is single-line truncation, not word wrap, and may hide meaning.
      - Clip may hide glyphs; visible overflow may collide with adjacent graphics.
      - None of these choices validates or rejects operator data.

- [ ] 12. Resolve overflow against the readable floor.
      - For a fixed box and a readable floor, use `shrink-to-fit` and preserve the schema constraints.
      - If a schema-valid value still overflows or becomes degenerate at the floor, reject or route it.
      - Reject or route at the data boundary with a clear message.
      - If product requirements prohibit rejection, obtain a source-authority decision.
      - The decision covers a measured second-line layout, a larger box or an explicit ellipsis contract.
      - Until then the correct result is a policy gap.
      - Do not lower the floor, omit required strings or weaken maxLength to pass tests.

- [ ] 13. Keep the regression payloads schema-valid.
      - The payloads keep `ÇAĞRI ŞİMŞEK YILDIRIM DEMİRCİ AKSOY GÜNEŞ` (41 Turkish characters) valid.
      - The payloads also keep 44 wide `W` glyphs schema-valid.
      - The floor is 30 px.
      - Measure both against the real box.
      - A failed W stress case remains a recorded failure even if the required Turkish value fits.
      - This policy is reusable; it alters no existing trial pin or field schema.

### Existing native ellipsis: painted marker versus full-copy fit

- [ ] 14. Separate marker paint from the `text-overflow` declaration.
      - Do not infer marker paint from a `text-overflow` declaration alone.
      - Keep the full-text Range measurement, the floor/degenerate failure and the full data preservation separate.
      - Also keep the painted-marker evidence and the editorial policy as separate results.
      - Ellipsis does not approve truncation or validate operator data.
      - Ellipsis does not pass a full-copy requirement or establish GDD update/round-trip behavior.
      - This isolated evidence covers plain static DOM text only.
      - It does not cover rich, animated or Canvas text or every renderer.
      - No core patch was needed.

### Per-binding maximum-data coverage

- [ ] 15. Resolve the binding for every rendered text layer.
      - Resolve the actual `fieldId` and `sourcePath` through the current composition and the compiled data schema.
      - Record the exact leaf's finite `maxLength`.
      - Include at least one complete, schema-valid payload that supplies that leaf.
      - The payload must supply the leaf at exactly `maxLength` Unicode code points.
      - Measure the code points with `Array.from(value).length`.
      - If it fails: a default, empty or omitted optional leaf does not count.
      - An over-limit invalid payload does not count.
      - A different sibling leaf's maximum does not count.
      - An exact-length value rejected by the compiled `pattern` does not count.
      - Include a separately named over-limit case when it is useful.
      - It is not the positive maximum case.

- [ ] 16. Meet the extra conditions for array item text.
      - Exactly one runtime collection must explicitly list the text layer in prototypeLayerIds.
      - Its fieldId must match the bound array.
      - The native and compiled item paths must resolve to text and string leaves.
      - A complete schema-valid payload must contain an exact maximum item.
      - Preserve the itemIndex.
      - The runtime-selected or repeated item slot, visibility and caller ordering or paging stay unevaluated.
      - Rendering and font fit also stay separate unevaluated review items.
      - Data coverage does not pass those items.

### Wrapping, runs, direction and language

- [ ] 17. Expect CSS wrapping for the current runtime DOM text.
      - Current runtime DOM text uses CSS wrapping according to the fit/overflow mode.
      - Explicit line breaks and whitespace matter.
      - `fit-to-width` measures explicit lines rather than adding wrapped lines.
      - The authoring-core SVG preview is a separate approximation.
      - It cannot prove actual browser line wrapping or font metrics.

- [ ] 18. Treat rich runs as segments of the one canonical text content.
      - Validate that the joined run text equals `content`.
      - Test explicit content replacement and update behavior.
      - A replacement may not preserve the previous styling.
      - Runs do not themselves declare script or language per segment.
      - `direction` and `language` are element-level metadata for bidi/shaping and word segmentation.
      - Test representative RTL mixed with numbers and punctuation.
      - Test auto direction, language-specific breaks, accented Turkish, combining marks and emoji.
      - Do not infer font glyph coverage from these metadata fields.

- [ ] 19. Verify the grapheme animation behavior.
      - `TextAnimation.split: grapheme` uses Unicode grapheme segmentation.
      - It uses that segmentation when the target provides `Intl.Segmenter`.
      - The source fallback uses code points.
      - The fallback does not promise intact combining or ZWJ sequences.
      - Verify that dependency on the actual renderer.
      - `word` preserves word tokens and whitespace.
      - `word-reveal` selects word segmentation.
      - Animation is sampled on fixed OGraf frames for deterministic seeks.
      - Verify start, intermediate, end, backward seek, realtime/non-realtime and replay-on-update.
      - This API is for native whole-text reveal presets.
      - It is not a promise of arbitrary per-run stagger or renderer parity.
      - Probe sequences with combining marks, surrogate-pair emoji and ZWJ family emoji.
      - Ensure no partial grapheme appears.
      - Validate the cursor and custom-action constraints through current MCP operations.

### Font bytes, identity and glyph evidence

- [ ] 20. Record the font identity facts.
      - Record the actual family, style and weight or variable range.
      - Record the MIME type and the package-relative path.
      - Record the SHA-256 of the bytes.
      - Record the source/provenance and the license text, name and URL.
      - Inspect the binary metadata; filenames do not establish the face.
      - Runtime registers packaged FontFace entries on the owning document.
      - It registers them by family, weight, style and source and waits for the loads.
      - It uses the authored CSS stack as fallback on failure.

- [ ] 21. Keep hash identity separate from load and coverage.
      - A matching hash proves byte identity, not successful target loading, selected face or script coverage.
      - `ograf_measure_text` currently reports font resolution as `inferred`; say so.
      - Wait for fonts readiness and check the target document face availability and computed font.
      - Inspect the glyphs for tofu or substitution and measure after fonts settle.
      - Test every required script, accent/combining sequence, punctuation, digit and symbol.
      - Repeat the test in the packaged renderer.
      - Keep fallback evidence separate from intended-face evidence.

### Required browser and native-operation tests

- [ ] 22. Read the current source identity and capabilities.
      - Inspect the actual layer, bounds, fields and bindings at the relevant frames.
      - Inspect the runs, direction/language and animation at the relevant frames.

- [ ] 23. Measure text with the connected browser.
      - Use actual connected-browser `ograf_measure_text` after fonts settle.
      - Cover the authored content, representative values, the exact required Turkish name and the 44-W boundary.
      - Cover the schema min/max, empty/whitespace and caller-supplied cases.
      - Save the width, height, box, lines and applied size and the ratios.
      - Save the overflow, degenerate, clipping and font-resolution metadata.
      - Record whether the clipping is intentional and whether pixels are actually clipped.
      - A diagnostic own-box-overhang label with CSS overflow visible is not clipping by itself.
      - Inspect the full text range, the overflow, the ancestor clip paths and the painted output.
      - A degenerate fit or an unintended lost glyph remains a failure.

- [ ] 24. Run `ograf_validate_project(browserTextOverflow:true, detail:"full", testValues:...)`.
      - Verify whether current validator stress paths include fields with nested binding source paths.
      - Do not assume a root-object string is a semantically valid full payload.
      - Include leaf-level cases deliberately.

- [ ] 25. Exercise the current MCP `add_layer` and `update_element`.
      - Use a valid run list, RTL/LTR/auto, BCP-47 language and a typewriter/grapheme or word-reveal configuration.
      - Query the scene back and run project validation.
      - Cover run text/content mismatch, unsupported direction, malformed language tag and a missing custom-action reference.
      - Preserve the diagnostics.
      - Test partial textAnimation patch normalization where it is intended.

- [ ] 26. Run controlled fitting-algorithm tests separately from the browser tests.
      - They can verify the 30px floor search and the explicit degenerate boundary using supplied metrics.
      - They cannot prove a real font, shaping, wrapping or glyph result.

- [ ] 27. Review runtime playback and visual captures over representative bright/dark footage.
      - Numeric or layout success does not grant visual approval.
      - It does not grant renderer parity or exact-artifact certification.

### Trial evidence that motivated this policy

- [ ] 28. Preserve the trial measurements as a policy gap.
      - The fresh trial's browser measured the 41-character Turkish name at 719.81/720 px.
      - It measured size 32.3 px, with no measured clipping.
      - The native worst-case stress still found a valid name of 44 W characters at 1277/720 px.
      - That name was at the 30px floor and was degenerate.
      - The role was at 912/630 and the organization at 709/630.
      - The status was at 185/170.
      - Do not edit their schema, pin or floor to obtain a PASS.
      - A separate reference review also found board/build-sheet visual conflicts.
      - Type metrics are not visual authority.

### Integrated templates and measured baseline

- [ ] 29. Use the text input card and the native scenario.
      - Use [the text input card](templates/typography-fields.template.json).
      - Use [native scenario](templates/typography-scenario.template.json).
      - The canonical typography tests are registered in the design-kit Vitest configuration.
      - They exercise actual in-memory MCP operations and controlled fit boundaries.
      - The browser/fonts, playback and visual review remain independent evidence.

### Numeric figure styles — current source increment

- [ ] 30. Use the optional static `TextElement.fontVariantNumeric`.
      - Its values are `normal`, `tabular-nums` or `proportional-nums`.
      - Factory or migration omission defaults to normal.
      - Malformed present values are rejected rather than silently normalized.
      - Native solid/gradient DOM text, its actual fit probe and the SVG projection carry the property.
      - The licensed Barlow Condensed Bold browser control measured normal 56.328125 px versus tabular 63.75 px at 64 px.
      - This is that face's evidence, not a guarantee for every font.

- [ ] 31. Keep non-normal numeric styles away from Canvas masks.
      - Shader fill/stroke and Media fill use Canvas glyph masks.
      - Non-normal numeric styles there are unsupported.
      - Native add/update operations and ordinary/component validation reject them.
      - Export validation and runtime mask creation also reject them.
      - The Inspector explains and disables the combination.
      - Keep this boundary in the brief before authoring.
      - The feature is static: no animation or data-binding target was added.

### Flat strings and unbroken maximum-copy cases

- [ ] 32. Know the wrapping modes for flat strings.
      - `shrink-to-fit` with `overflowPolicy: visible` or `clip` uses `pre-wrap` in the current DOM renderer.
      - `pre-wrap` allows ordinary whitespace line breaks.
      - `ellipsis` selects `nowrap`.
      - The visible policy still does not remove the shrink-to-fit's own clipping.
      - A 64-codepoint unbroken token gains no break opportunity merely because its box has room for two lines.
      - Native `overflowWrap: normal | anywhere` is now under verification.
      - `normal` preserves the existing breaks.
      - `anywhere` allows emergency intra-word breaks when white-space permits wrapping.
      - Ellipsis, fit-to-width, auto-size and squeeze retain their non-wrapping modes.
      - Test the exact maximum payload, not only spaced representative prose.

- [ ] 33. Resolve capacity before production.

### Rendered ellipsis support and animation boundary

- [ ] 34. Know the current ellipsis rendering.
      - Native DOM rendering places plain and rich ellipsis text in an inner block flow.
      - The outer flex container retains the vertical alignment and the baseline shift.
      - The browser regression compares actual pixels with an independently fitted prefix plus U+2026.
      - It preserves the full operator string and the readable floor.
      - CSS ellipsis is painted output.
      - It does not replace the source text or make a degenerate full-text fit pass.

- [ ] 35. Know the animated ellipsis boundary.
      - Animated ellipsis is verified for `fade`.
      - Its marker appears at `durationFrames`, after the fade completes.
      - The earlier frames clip the revealing text, so the marker cannot leak before the entrance.
      - Forward, backward and repeated samples include frames 0, 6, 11, 12, 13 and 24.
      - That frame set applies to a 12-frame fade.
      - Exact comparisons cover the full-text clipped reference at frame 11.
      - They cover the settled ellipsis at frames 12, 13 and 24.

- [ ] 36. Do not extend the ellipsis proof to the other animation types.
      - The proof does not cover ellipsis inside an oversized atomic word.
      - It does not cover `rise`, `pop`, `word-reveal` or `typewriter`.
      - Their inline-block segments retain a clipping limitation or remain unverified.
      - Use a layout/data policy that fits the complete source.
      - Or record the unresolved combination as a blocked requirement.
      - `squeeze` retains natural text scaling rather than truncating its line.
      - These browser checks cover native solid-color DOM text only.
      - They do not cover Canvas shader/media masks or general renderer parity.

## Requested weight, glyph bounds and raster evidence

- [ ] 37. Record the requested weight and the actual font axes.
      - Record the authored/requested CSS weight.
      - Record the exact embedded font face descriptor and the actual variable axes.
      - A loaded face and computed weight 800 do not prove that a font contains an 800-axis instance.
      - Preserve the source requests without inventing font capabilities.

- [ ] 38. Measure the descendant Text nodes correctly.
      - Measure descendant Text nodes with TreeWalker(SHOW_TEXT).
      - Measure the per-node Range.getClientRects() and their union.
      - Range.selectNodeContents() on a block wrapper can report allocated layer width rather than glyph width.
      - Keep the wrapper bounds separately.

- [ ] 39. Compare rendered pixels against a source-authorized reference.
      - Matching glyph bounds or paint extents does not prove identical raster output.
      - Use regions that isolate the actual text rows.
      - Overlapping regions cannot attribute a difference to one layer.

- [ ] 40. Run capacity tests from a representative payload to the schema maximum.
      - Exercise a live update from a representative payload to the schema maximum.
      - Retain the complete strings, the fitted font, the glyph Range and the available box.
      - Retain the clipping/ellipsis evidence, the API results and the matte captures.
      - The independent trial W×64 source occupied 1297.84375 px of 1300 px after a realtime update.
      - This is a measured 2.15625 px clearance for the identified package and renderer.
      - It is not a generic capacity guarantee.

## Integer layer geometry and fractional glyph placement

- [ ] 41. Expect Studio to normalize the authored geometry to integer pixels.
      - Studio normalizes the authored x, y, width and height to integer pixels.
      - The source is `packages/scene-model/src/authoredTransform.ts`.
      - Reading a fractional input in an operation does not prove the native model retained it.
      - Measure the returned keyframes and the compiled result.
      - Keep the geometry tolerances strict and report the normalization explicitly.
      - The scorebug fractional-y candidate reproduced ten failures rather than silently accepting a half-pixel difference.

- [ ] 42. Place text with the native `baselineShift`.
      - The native `baselineShift` property uses CSS pixels.
      - Positive values move the baseline down.
      - The DOM renderer applies this offset independently of the integer layer box.
      - A measured fractional text offset can use this property without changing the box.
      - It does not change the box's numeric checks.
      - Record the source Text-node Range, the native Range, the offset, the fitted size and the clipping context.
      - Verify the actual exported pixels and the live variants.
      - Do not assume shifting text preserves clipping without evidence.
      - Do not assume it preserves every text fitting mode or animated behavior without evidence.
      - The source-alignment candidate is under native and reference verification.
      - Integer authored geometry is an intentional model boundary, not a demonstrated renderer defect.

- [ ] 43. Recheck the fitting after a baseline shift.
      - A baseline shift can change the fitting.
      - The scorebug negative offset in a 77px host reduced actual 64px scores to 62.4px.
      - The authored size was 64px and the numeric PASS held.
      - Verify the applied size and the source glyph geometry after any baseline/line-height/box edit.
      - Include representative payloads, not just maximum strings.
      - Preserve the fit floor.
      - Increase or reposition an explicitly measured integer enclosure where it is justified.
      - Do not accept smaller source typography.
      - Exact export/import pixels cannot close this source-font failure.

### Measured ink can differ despite matching text ranges

- [ ] 44. Keep the measured ink difference open.
      - The latest native score enclosure retains the required rendered 64 px size.
      - Independent source comparison across black, white and checker mattes verified all 20 default/Turkish Text-node Ranges exactly.
      - The default differences are 59,011 pixels with maximum RGB delta 1.
      - The Turkish differences are 58,711 pixels with five above 1 (maximum 82).
      - The differing pixels are at (1155,976) and (567–570,980).
      - This is a residual painted-ink difference requiring investigation.
      - Matching Range bounds is insufficient to approve glyph fidelity.
      - No tolerance or fullcopy requirement has been relaxed.
      - Evidence: `design-workspaces/team-pulse-scorebug-pilot-20261001/evidence/score-enclosure-reference-independent-review-20261003/independent-review.json`.

### Five Turkish ink pixels: clipping isolated — 2026-10-03

- [ ] 45. Know the clipping isolation result.
      - The native scorebug ellipsis SPAN and flex content DIV each clip text.
      - A controlled black-matte test changed only their overflow CSS.
      - The changes were independent and together.
      - The test kept the original Turkish payload and all 10 Text-node Ranges unchanged.
      - Each individual change produced byte-identical native output.
      - Removing both clips changed exactly five pixels.
      - It recovered the left bearing at (1155,976) and the bottom glyph pixels (567–570,980).
      - Source differences above RGB delta 1 fell from five to zero.
      - This isolates the painted-ink clipping for the tested package/payload.
      - It does not adopt visible overflow for production.
      - It does not resolve the maximum-name capacity or approve source pixel equality.
      - The next supported native diagnostic is fixed text with visible overflow.
      - Measure it afresh for single-line geometry and the original numeric/fullcopy checks.
      - Evidence: `design-workspaces/team-pulse-scorebug-pilot-20261001/evidence/score-name-ink-clipping-controls-20261003/root-independent-review.json`.

### Supported native source-visible name diagnostic — 2026-10-03

- [ ] 46. Know the source-visible name diagnostic.
      - Fresh MCP authoring used a name with `autoFit: fixed` and `overflowPolicy: visible`.
      - It reproduces all 20 default/Turkish source Text-node Ranges exactly.
      - The names were single-line 18px names.
      - All six black/white/checker comparisons have maximum RGB delta 1 and no larger differences.
      - The default has 59,011 differing pixels and the Turkish has 58,709.
      - The earlier five clipped glyph pixels are recovered using native properties.
      - No runtime patch or CSS artwork was used.
      - The 198px reservation, 14px minimum, 64px scores and every original data case/check remain.
      - Wide maximum names can still exceed this reservation.
      - This explicitly named diagnostic is not an approved production overflow solution.
      - The source fonts are externally registered from exact native package bytes.
      - The original standalone font loading is not certified.
      - Evidence: `design-workspaces/team-pulse-scorebug-pilot-20261001/evidence/score-fixed-visible-source-reference-20261003/root-independent-review.json`.

### Emergency wrapping verification in progress

- [ ] 47. Know the `overflowWrap` default and the `anywhere` behavior.
      - The optional native `overflowWrap` defaults to `normal` for old and new documents.
      - `anywhere` preserves the flat content string, the field schema maximum and the readable floor.
      - It changes the line break opportunities, not the available geometry.
      - Canvas shader/media masks currently reject anywhere together with rich runs or text animation.
      - Their line extraction cannot reproduce the nested flows.
      - The plain static Canvas paint verification is pending.
      - Word-reveal can retain atomic word boxes; do not infer intra-word breaks there.
      - The authoring-core SVG preview remains an approximation.
      - It does not establish browser line wrapping.

- [ ] 48. Know the first focused browser run result.
      - The first focused browser run confirms W64 becomes two lines.
      - At authored 52/min 44/line-height 1.02 in 1492x112, the fitted 44px text still exceeds the height.
      - In 1492x124 the native result is nondegenerate at 50.7px.
      - Its Text-node Range begins at -0.046875px.
      - Native `textLayoutFitsBox` uses its existing 0.5px allowance.
      - The independent strict 0.001px acceptance check fails.
      - Neither the property nor a nondegenerate flag proves the complete production contract.
      - Preserve the exact bounds and the negative check while reviewing the actual glyph paint.
      - Review a supported native layout too.
      - No acceptance tolerance, cap or floor was weakened.

### Requested reference weight versus supplied variable-face range

- [ ] 49. Know the corrected pilot candidates' status.
      - The two corrected pilot candidates retain geometry, data limits, font-size floors and all declared checks.
      - Fresh native certification, actual Studio import and 104 sampled export/import pairs pass their scoped technical checks.
      - All 104 formerly unmeasurable font assertions now execute.
      - The newly revealed status Range overhang and fitting excesses remain FAIL.
      - A font correction is not an overflow policy or a production approval.
      - The Text-node Ranges, line boxes and painted glyph ink still require separate interpretation.
      - See each pilot's `valid-font-weight-checkpoint-20261003.json`.

- [ ] 50. Know the gate clarification.
      - Actual `uiImport` and native validation PASS for both candidates.
      - Lower-third pure-import semantic parity is FAIL; expected editor-normalization parity is PASS.
      - Breaking pure-import parity is PASS.
      - Full descriptor equality remains false for both, despite sampled pixel equality.
      - These candidates retain their example stage.
      - They are not accepted production submissions.

## Distinguish line-box, text Range and painted glyphs

- [ ] 51. Identify the declared requirement before you change geometry.
      - Text can exceed its own line box.
      - Identify whether the requirement is full text-layout containment.
      - Identify whether it is painted glyph containment in a badge.
      - Identify whether it is intentional parent reveal.
      - Record all three measurements separately.
      - A browser Range can exceed an authored line box even when the reference CSS has the same geometry.
      - The glyph paint can still be fully inside its plate.

- [ ] 52. Run the paint/clipping investigation steps.
      - Keep the exact certified package, payload, frame, browser and font bytes identified.
      - Read the native text/plate/parent geometry and the actual DOM clipping/overflow/mask styles.
      - Capture isolated text paint without changing the layout, typography or original clipping.
      - Capture a separately labelled unclipped diagnostic.
      - Compare the decoded pixel arrays, not only the bounds.
      - Measure the nonzero-alpha pixels against the actual plate and compare the original reference.
      - Preserve a failed Range requirement as failed.
      - A supplementary paint result neither changes its tolerance nor silently replaces it.
      - Review the reference authority before changing the specification.

- [ ] 53. Know the current lower-third example.
      - The lower-third status reference and the certified native render share Range y849..874.
      - That Range is outside their y853..871 line box.
      - The default LIVE paint is y855..868 inside the y844..880 plate.
      - Five current-source status cases match the reference exactly.
      - All the original/unclipped captures also match.
      - See `design-workspaces/editorial-paper-lower-third-pilot-20261001/evidence/source-css-strict-status-v3-20261003/`.
      - This is static HOLD status evidence, including Turkish/max-length/empty cases.
      - It is not a whole-scene or motion approval.
      - Do not move the label to satisfy a Range test when that would move source-matched paint.
