# Upstream dev integration —21 October2026

Fork baseline: dca46e9ae279c29902e0446719e965d844d5e32c. Upstream: savasalkim/ograf-studio dev,5b519c7f200a41cea835956bfb9dcba4addc05d6. Merge base:4efb0e98fe8b9fa366aac8bf5e1bc04f45ced034. The branches differed by50 fork-side and33 upstream-side commits before this merge.

The integration retains upstream FramePlayer, modifiers, chart-mark paints/animation, clocks/timer alarms, coordinated templates/playout/export and preview/camera features. It preserves fork workspace/bootstrap/source identity, complete text-layout measurement, native label/font-license import metadata, broadcast QA, update cancellation/opacity and authored final-Step OUT behavior.

Important conflict decisions:

- PreviewExportPanel follows the upstream SingleTemplatePreviewExportPanel split; that panel already carries source overlays, QA, shader preview reuse and project-scoped form sessions.
- Captures combine fork content visibility/full-text measurement with upstream freshly sampled motion paths, modifiers and chart mark animation. Fonts/layout settling re-renders from authored samples rather than accumulating derived geometry.
- Font fitting retains the full text-layout probe and adds upstream cache/gradient/count-roll behavior. Measurement clones clear entrance blur; live glyph animation is unaffected. Upstream fake DOM fixtures were updated to model the probe wrapper/range API while retaining their assertions.
- Fork lifecycle regression fixtures now expose the new frame-based timeline API, preserving tests for phased OUT, schedule data/opacity and update teardown. No GSAP runtime compatibility shim was added.
- Heartbeat latency remains advisory for bounded authoring/capture requests when no document-readiness probe is pending. A changed-template readiness probe remains required; live playout retains heartbeat admission. Existing timeout/expiry tests remain intact.
- The upstream native popup re-entry regression was fixed by retiring the popup boundary on actual pointer re-entry; the existing test now passes without changing its expectation.
- Modifier/component operations received primary design-kit domains and evidence decisions. Nine changed/new compiled members were explicitly reviewed; see design-kit/UPSTREAM_20261021_FIELDS.md. No source-drift or evidence guard was disabled.

Validation: npm run verify exited0: skill package, MCP contract, in-app prompt, full formatting, lint, typecheck,421 Vitest files/3572 tests and all workspace builds. Lint advisory warnings are reported by the configured gate; there were no lint errors. Source-lock and compiled-field checks passed; source snapshot advertises33 MCP tools,99 authoring operations,12 domains and zero unreviewed operations.

This is source/build/test evidence. Native showcase browser, shader/GPU, visual and certified export evidence is recorded separately in the sibling projects repository. Historical project targets/artifact hashes remain unchanged. The completed VERSUS32 gallery serves its bundled exports independently of this source update.

Showcase follow-up: the upstream Northline rehearsal logged successful transitions but kept all composition hosts hidden. The composition mount deliberately starts hidden during resource preparation; the page now reveals prepared shared hosts and active template hosts after rendering their authoritative pose, and hides inactive hosts. The real-browser lower-third/ticker/Breaking pixel-change check failed before this repair and passed afterward; its reproducible runner is `../ograf-projects/design-workspaces/feature-showcase-20261021/check-coordinated.mjs`. The five native examples and coordinated UI-downloaded source archive have separate evidence in that workspace. After this repair, snapshot and example/template targets were regenerated, and the full verification again passed all 421 files / 3572 tests and builds. The reviewed source digest is `5c223c450a79abbc2626062a36503407533f1427b25ce02b49de1e7d2e878915`.
