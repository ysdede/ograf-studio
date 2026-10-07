# Versioned chart renderer plugins

Discover `get_capabilities` with `sections:["plugins"]` before using this contract. Supported kinds
are chart providers, data-only layer animation presets and GLSL shader packs; read
[animation-plugins.md](animation-plugins.md) and [shader-plugins.md](shader-plugins.md) for those packs.
New layer kinds, property schemas, runtime animation engines and per-letter text
animation plugins are unsupported. Charts are plugin-only; native text animation remains available.

Plugin installation, review, trust, enable/disable, removal, and new-chart defaults are human
actions in **Configuration → Plugins**. MCP has no installation or trust mutation. Do not
fabricate plugin snapshots or treat embedded JavaScript as automatically trusted.

Configuration groups Applications & adapters by adapter ID and distinguishes upstream library
version/publisher/license from the Studio integration code's version/publisher/license. Metadata
is declared, not authenticated or legally verified. Update review rejects a different ID or
identical bytes and reports component/preset changes; approval installs alongside old versions.
Use for new charts is an explicit default change, never a current-template auto-upgrade. Full
source/notices remain in the package, not the configuration UI. API v1 cannot independently install/swap raw vendor code or
implement commercial BYOL. Never treat a permissive library label as covering the adapter.

The **Plugins** toolbar is the visible creation entry point. Enabled, trusted providers appear
automatically, grouped by plugin ID; a gallery version selector chooses the exact pin. Creating
from that button must not substitute another global-default provider. Toolbar icons are optional
embedded PNG/WebP manifest metadata, not code or external assets. The toolbar's Manage control
opens Configuration, and unavailable providers vanish without rewriting existing chart pins.

Read `get_project include:["plugins"]` for composition catalogs: it returns manifest, digest,
and byte counts without module source. Chart `provider` pins `{id,version,sha256}`; absent/null
means unconfigured, not a fallback. Use only a matching snapshot already present in that composition when
editing a chart's provider through `update_element`. Installing or choosing a new default does
not upgrade existing charts. Unavailable/disabled/untrusted versions fail rendering and
certification; ask the operator to review the exact version instead of silently falling back.
For `add_layer.kind:"chart"`, provide `element.provider` explicitly from the composition's catalog.
Never manufacture snapshots to bypass installation/trust. Unconfigured legacy charts are editable
but fail export until repaired. Local bundles use `.ogsplugin.zip`.

Use `remove_renderer_plugin` only for explicitly requested catalog cleanup, with an exact
`reference:{id,version,sha256}`. Dry-run first. It refuses pins used by any layer, guide, collection
prototype, or saved component; retarget those consumers explicitly before removal. It changes
template source only, not machine installation, trust, or previously exported packages.

An `.ogs` carries the exact renderer source/license, and exported OGraf graphics carry that
pinned code without a local catalog or CDN dependency. A receiver opening editable source must
approve unfamiliar code; exported playout executes packaged code under its host's trust policy.

For a provider change, capture a held nonzero frame, seek backward, and certify the actual
compiled package under the requested realtime/non-realtime profile. Provider initialization may
be asynchronous, but subsequent frame sampling is synchronous and must use composition frames,
not wall-clock animation. Media, effect, binding, and lifecycle contracts stay unchanged.

Chart renderer plugins are trusted page-level JavaScript, not a sandbox. A digest proves identity, not safety
or authorship. Do not install unreviewed downloaded code to complete an authoring task. See
the repository's `docs/RENDERER_PLUGINS.md` for bundle format and provider API.
