# Source snapshot status

This file states what the generated source lock covers, and what it does not.

**Done when:** you can name the Studio version, and you know what each generated artifact proves.

## Steps

### The lock and its authority

- [ ] 1. Read the current digest from `design-kit/generated/source-lock.json`.
- [ ] 2. Regenerate the lock after any source or reviewed-decision change.
- [ ] 3. Treat the lock-listed byte inventory as the compatibility authority, not this file's date.

### What the generated contracts cover

- [ ] 4. This kit is refreshed against the combined Studio **0.23.0-rc.1** source tree.
- [ ] 5. The generated source contracts inventory 29 MCP tools and 12 authoring domains.
- [ ] 6. The field contracts derive effect parameter defaults and bounds from the native catalog.
- [ ] 7. The `design-kit/examples/upstream-effects.design.json` example covers backdrop blur and the distinct generative and input-reading shader behaviors.
- [ ] 8. Its rendered and delivery gates stay unapproved until you exercise them.
- [ ] 9. The compiled descriptor baseline holds 13 declarations and 107 fields.
- [ ] 10. Each field has a source-reviewed decision.
- [ ] 11. The newly integrated crop fields and renderer-plugin snapshots are compiler outputs.
- [ ] 12. The cited tests establish bounded source projection only.

### What the authoring decisions cover

- [ ] 13. The authoring operation decisions include the current animation-preset, renderer-plugin removal and layer-crop operations.
- [ ] 14. Source and schema references do not establish live editor behavior.
- [ ] 15. `design-kit/generated/compiled-field-coverage.json` and `design-kit/generated/EVIDENCE_MATRIX.md` report source and schema scope only.
- [ ] 16. Editor interaction, persistence, export, runtime playback, visual fidelity and re-import are separate gates.
- [ ] 17. Each gate stays unverified until you attach a new identity-bound execution record.

### What the design packages cover

- [ ] 18. Design packages cover authoring-operation batches. They do not cover every MCP tool surface.
- [ ] 19. Template-set get and update commands stay outside the package envelope.
- [ ] 20. Those commands need separate validation against the current MCP contract and the visible editor behavior.

### What `fixtures/` holds

- [ ] 21. `fixtures/` holds small design inputs and licensed-font inputs.
- [ ] 22. `fixtures/` holds no pilot deliverables, no local media and no execution reports.

### Refresh and evidence rules

- [ ] 23. Use the current source-side generator and validators after any source, skill, package or decision change. - The source-side tooling is `scripts/design-kit/`. - Install source dependencies with `npm ci` in the bound Studio checkout before running source helpers. Use the projects-root adapter for project files.
- [ ] 24. Preserve the explicit evidence boundaries.
- [ ] 25. A fresh source lock is not a visual or production certification.
