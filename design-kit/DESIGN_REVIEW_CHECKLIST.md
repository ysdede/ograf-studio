# Designer completeness review

Record a decision for every applicable row: **used**, **not needed — reason**, or **blocked — missing
capability/asset/decision**. Copy design-specific unresolved items into `brief.limitations` and visual
questions into `brief.visualReview`. This is a creative/production checklist, not a claim that all
these controls exist in OGraf. Only native-supported behavior goes into operations.

| Domain           | Decisions that must not be implicit                                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intended use     | Program/audience, graphic purpose, art direction, hierarchy, reference authority, delivery profile and operator context.                                                                           |
| Canvas           | Logical resolution, FPS, pixel aspect expectation, alpha intent, intended output/color environment, title/action safe exceptions. Studio does not expose a complete HDR/color-management workflow. |
| Geometry         | Exact boxes, anchors, spacing, alignment, paint order, negative space, intentional overlap, safe bounds, rotation origins, responsive resize behavior.                                             |
| Typography       | Actual font files/families/styles/weights, license, case, line breaks, tracking, line height, minimum readable size, fitting mode, ellipsis policy and permitted fallback.                         |
| Language         | Turkish characters and other required glyphs, longest real names, multi-line copy, numeral punctuation, RTL/shaping needs. Verify in the browser rather than infer from Unicode acceptance.        |
| Brand            | Palette and typography tokens, token links, use of theme variants, live palette fields, asset identities, distinction between artwork and external video bed.                                      |
| Assets           | Every logo/portrait/background/icon exists, checksum and provenance, crop/aspect intent, transparency, missing-image behavior, resolution adequacy, resource size.                                 |
| Native structure | Which element type implements each visible part, semantic names, group/parent/mask differences, components/prototypes, unsupported visual techniques.                                              |
| Data             | Field key/type/default/required/description, nested shape, options, bounds, strings/arrays capacity, source paths, targets, value maps, zero/false/empty handling.                                 |
| Data updates     | Replacement versus merge, smallest root field for animation locality, complete nested update payloads, rapid/repeated updates, out-of-order operator input expectations.                           |
| Motion           | FPS and integral frames, Start/Steps/End, reveals rather than accidental fades, stagger, easing/overshoot, frame endpoints, optional expanded states, reverse/skip behavior.                       |
| Hold / loops     | Static hold or loop, local phase, activation, duration/count, intentional wrap mask, seam/end equality and rewind determinism. A static screenshot cannot specify motion.                          |
| Collections      | Object-item schema, grouped contiguous prototype, capacity, offsets, sort keys, stable item keys, page selection, truncation, empty/full/over-capacity payloads, clipping and count changes.                                                    |
| Masks / effects  | Source versus target, alpha/path/inversion, source visibility, chains, blur/stroke/shadow extents, blend behavior against available internal layers.                                               |
| Actions          | Supported play/stop/update schedules, custom action payload/loop/text/media behavior and skipAnimation, external production cues such as source switching and who implements them.                                                  |
| Operator UX      | Descriptive labels, constraints, safe defaults, editable versus fixed content, source filename versus package name, project/recipe distinction.                                                    |
| Performance      | Target playout environment, simultaneous graphics, resource/decode cost, layer/effect/collection count, long-running loops and memory. No FPS/performance promise from schema validation.          |
| Interchange      | Required editability, native source retained, fonts/resources preserved, compiled re-import losses accepted or tested, output profile.                                                             |
| Acceptance       | Geometry metrics with tolerances; correct data-resolution assertions; browser font/fit; realtime updates; deterministic seeks; visual review; final certification.                                 |

Additional 0.22 decisions:

- Shader source/license, supported inputs, pragma controls, numeric channel paths, key/data precedence.
- Media/audio source, target layer, trim/speed, trigger, retrigger, cut/crossfade, failure policy,
  live-source hook and real-time output requirement; sound timing must be measured in playback.
- Visual-rule trigger, conditions, target IDs, order/conflicts, state versus event lifetime, delay,
  reset and pointer versus scheduled behavior.
- Rich-text runs, text animation; auto-layout size/gap/wrapping behavior; motion-path source and seek;
  stretchInsets; motion-preset side replacement and phase retiming effects on hand-authored keys.

For each blocked requirement give the exact gap and a reviewable proposal. Do not check all rows as
complete merely because a package validates. Use source measurements for geometry; use the reference
for art direction; when they conflict, explain the chosen interpretation before changing the design.

## Raster/video quality closeout

For relevant rows, complete [OUTPUT_QUALITY_WORKFLOW.md](OUTPUT_QUALITY_WORKFLOW.md): used-crop
pixel budget at maximum placement; exact native fit/mask and measured geometry; semantic reference
corrections; actual capture/output/encoding settings; decoded full-size video edge/photo review;
source versus normalized media hashes; native cue versus external composite scope; `.ogs` master
versus recovered package metadata; separate authoring/certification/render timings. Do not grant
visual acceptance from numeric/certification PASS or claim quality from a contact sheet.
