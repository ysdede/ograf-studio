# fixture-set-child-edits

Fixture for the upstream PR branch "set child edits are not lost when an agent batch changes the project id".
Built with upstream OGraf Studio (7deec70) through its MCP server, in the visible `editor` session (template sets exist only there).

Files: `fixture-set-child-edits.ogs` (certified-by-save, whole-set `.ogs`, compact schema 6), `child-lower-third.ograf.zip` and
`child-studio-bug.ograf.zip` (certified per-child packages, `scope:"template"`), `capture.png` (= `capture-lower-third.png`),
`capture-studio-bug.png`, `template-set-at-save.json` (set read at save time: ids, project ids), `repro-set-child-edits.mjs`
(scripted repro), `repro-output-7deec70.txt` (observed output), `build-result.json`.

NOTE: a whole-set coordinated `.ograf.zip` / `.html` export was attempted (`ograf_export_package scope:"set"`) and failed with
`compilation-failed: Set up and apply playout transitions before exporting a coordinated package.` (needs Transition Logic;
not authored for this fixture). The per-child packages above are the certified exports.

## Contents

Set "fixture-set-child-edits", two set children (templates), each with a persistent canvas group containing child layers:

| Template (child) | template id | project id at save | group | child layers |
|---|---|---|---|---|
| Lower third | `template-10274a13-1c5b-424f-bc7e-5703490cf433` | `project-018158f6-87c7-4e81-ad8a-05727c6beacb` | Title block | Plate child, Accent child, **Title child** (text, bound to field `headline`) |
| Studio bug | `template-6e28ef64-0dcf-4f73-b247-b00ccaa2bdb4` | `project-95347fd1-3933-401a-a522-260cbdca0bea` | Bug group | Bug plate child, **Bug label child** (bound to `label`) |

Editable set-child properties used by the repro: any property of **Title child** (e.g. `fontSize` 64, `color` #1A2230) and
set-level overrides of a child (`ograf_update_template_set` `set_setting_override`, e.g. key `frameRate`).

## Exact steps to reproduce (edit set child -> agent batch that changes the project id -> check the edit survives)

1. Start Studio + MCP, open `fixture-set-child-edits.ogs` in the visible editor (File > Open; MCP cannot open set archives).
   "Lower third" is the active child. `ograf_get_template_set` shows both templates; note `templates[].projectId`.
2. Agent batch that changes the project id of the active child:
   `ograf_apply_operations {sessionId:"editor", expectedRevision:<project rev>, mode:"apply",
   operations:[{type:"set_project_metadata", id:"lower-third-new-id"}]}`.
3. Edit the set child: `operations:[{type:"update_element", compositionId:<main comp>, layerId:<Title child id>, patch:{fontSize:72}}]`
   (or in the UI change the font size of "Title child" in the Title block group). The live project shows 72.
4. Check it survives: `ograf_update_template_set activate_template` on "Studio bug" and back on "Lower third" (or save the set with
   `ograf_save_project scope:"set"` and reopen), then `ograf_get_project include:["layers","elements"]` -> "Title child"
   `element.fontSize` must still be 72 and `ograf_get_template_set includeProjects:true templateIds:[<lower third>]` must
   show the same value and the new project id.
   Run `node repro-set-child-edits.mjs` (from the Studio checkout so `@modelcontextprotocol/sdk` resolves) to do all of it.

Pass after the fix: fontSize 72 after switching away and back; set `templates[].projectId` == the new id.

## Observed at upstream dev 7deec70 (before the fix)

`repro-output-7deec70.txt`: after step 2 the live project id is `lower-third-...` but `ograf_get_template_set` keeps reporting the
old `projectId`; the edit in step 3 is applied to the live project (72) but the set's stored copy of the child still has the old value
(88 in that run); activating another child and coming back re-hydrates the stored copy: the edit is gone and the project id is back to
the original. The script prints `FAIL: set child edit lost`. (The same sequence in the order edit -> id change keeps the edit,
because the child was synchronized into the set before the id changed.) See `out/_bugs/fixture-set-child-edits.md`.

## Studio / MCP steps used

`ograf_update_template_set` (create, new_template, rename_template, activate_template) in the `editor` session, `ograf_apply_operations`
(set_project_metadata, set_data_field, add_layer, set_layer_bindings, group_layers, set_layer_motion), `ograf_capture`,
`ograf_save_project scope:"set"` (compact), `ograf_certify_project` + `ograf_export_package scope:"template"` per child.
