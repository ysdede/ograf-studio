# Built-in broadcast recipes

Use **+ Recipe…** above the canvas or the matching `ograf_apply_operations` operation for an
editable starting graphic. Read `semantics`, `designSystem`, `elements`, `loops` and `bindings`
capabilities as needed before changing its advanced features.

| Starter       | Operation            | Primary features                                                                                 |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| Lower Third   | `create_lower_third` | Headline/subheadline fields, Brand Kit styling, clipped reveal, editable lifecycle motion        |
| Bug / DOG     | `create_bug`         | Compact identity field, material styling and lifecycle motion                                    |
| Ticker        | `create_ticker`      | Native mixed-content feed, transparent edge fades, Next appearance updates, bidirectional travel |
| Scoreboard    | `create_scoreboard`  | Team/score fields, constrained scores and rolling text updates                                   |
| Clock / Timer | `create_clock`       | Live system clock, count up/down, automatic/manual source, formats and time zones                |
| Countdown     | `create_countdown`   | Timer controls and editable five-second/zero alarm Rules                                         |

Recipes require a pausable OGraf Step. Shared `motion` overrides use `wipe`, `stagger`, `slide` or
`none` with editable entrance/exit keys. Durations must fit their lifecycle windows. Material
styling, source components, fields, effect stacks and tracks remain ordinary editable Studio data;
no downloaded shader/animation pack or executable renderer plugin is needed to create these starters.

Default placements reserve separate areas: scoreboard at the top left; bug, clock and countdown
down the right; lower third above the bottom ticker. Explicit placement overrides still win.
Clock/timer motion stays in its row by entering and leaving from the right; the lower third
leaves to the left, so its exit does not cross the ticker. Explicit motion overrides still win.
Recipe text retains its full authored boxes with native shrink-to-fit, so
center/right and vertical alignment remain meaningful. Do not add Max Text Width indiscriminately
to these boxes: it intentionally reduces their geometry to the glyph bounds. News/Sports label
defaults are 32 px at the reference layout; Brand Kit values remain editable.

Recipe hierarchy supplies clipping, not automatic transform inheritance. Their ordinary editable
tracks carry the panel translation into otherwise stationary descendants, including nested timer
digit windows. Review entrance and exit together: text must travel with its panel, while a wipe's
moving clipping edge must not pull its content along. Keep authored independent child motion,
Text FX, bindings, alarm Rules, easing and lifecycle timing intact.

New default panels use a native shader fill: News signal grid, Sports velocity diagonals,
Entertainment studio ribbons, or Documentary contour atlas. `ink` and `accent` follow their
validated Brand Kit color bindings; `strength` and `speed` remain editable. Applying a different
built-in kit swaps an untouched built-in motif, including linked component sources/instances,
while preserving overridden values and edited/custom shader sources. Custom gradient/media paints
and explicit recipe themes stay authoritative. These shaders appear in Resources → Shaders.
Generated ink/accent fields follow the same token defaults as the native paint. Preserve their
exposure choices and genuine Data overrides; keep inherited component/field baselines aligned
when changing kits, so a palette refresh does not become a false instance override.

The panel shader includes the travelling reflection; new accents use native gradients/glow, so
six starters do not double their WebGL context count. Existing saved/custom accent shaders remain
intact. Reserve post-process shaders for artwork that needs an input image; ordinary decoration
must not flatten/copy a shader effect through Canvas 2D every frame. Review continuous ticker
movement alongside the materials; a still PNG cannot reveal rendering stalls. Do not reduce
scrolling speed or authored transition durations to hide them.

## Linked assets and safe editing

News and Sports starters use **Roboto Condensed**, the embedded headline family from Signal Blue.
Headlines and display values use weight 900; secondary text and ticker copy use weight 600,
with compact line height and restrained tracking. The variable font (100–900) is an ordinary
licensed project asset, included before the component source is created. Repeated recipes reuse
one family resource; compact sets pool identical bytes and independent exports carry their font
and license. No installed system font or online font service is required for these defaults.
Existing custom Brand Kit families and user-provided normal Roboto Condensed faces remain in use.
Entertainment and Documentary retain their chosen typography. Check the resolved font when reviewing
captures so a fallback is not mistaken for the bundled face.

Recipes become linked component assets with a placed instance by default. Returned semantic blocks
include `componentId` and `instanceId` when linked, plus stable `layers`, `fields`, `groupId` and
`timelineGroupId` mappings. Edit the component source to update all its instances; instance edits
remain overrides. Use `asComponent:false` to keep an independent grouped starter.

Treat returned layer IDs as opaque. Query roles/tags with `ograf_query_scene` rather than relying
on a fixed layer count or display name. Keep source `.ogs` files for editing; compiled coordinated
packages do not reconstruct component sources.

## Native ticker

`create_ticker` retains `content.label`, `content.text`, `fieldKeys.label` and `fieldKeys.text`.
`result.layers.crawl` remains an ID alias for the native ticker layer. The headline binding is
`items.headline.content`; it is no longer a `text.crawl` binding.

Configure native `items`, `speedPixelsPerSecond`, `gap`, `direction`, `textDirection`,
`updatePolicy`, `entryFade`, `exitFade` and `fadeSoftness`. `direction:"left"` means right-to-left
travel and is the default; RTL text layout is separate. Explicitly saved directions are retained.
**Next appearance** is the default: existing
visible passes finish with their original content and dimensions, while edits and inserted/removed
items are admitted safely offscreen. Pending indicators reflect this queue. Choose `immediate`
explicitly for immediate feed replacement. See [native ticker](./native-ticker.md) for item paints,
shaders, media preparation, whole-feed data updates and export behavior.

Supplying `items` or `fieldKeys.feed` creates a whole-feed array field bound to `items`, with no
conflicting per-headline binding. The separate category-label field remains editable. The default
headline starter exposes only label/text controls, avoiding a structural feed control until requested.

## Clock, timer and alarm Rules

`create_clock` defaults to a live system clock. Configure `mode:"clock"|"count-up"|"count-down"`,
`source:"automatic"|"manual"`, `format`, `timeZone`, `hourCycle:"12"|"24"` and `durationSeconds`.
Use `fieldKeys.value` for the manual-value field. Explicit `content.hours`/`content.minutes` or
`fieldKeys.hours`/`fieldKeys.minutes` preserves the legacy static two-field recipe.

`create_countdown` defaults to a countdown with `alarms:true`; `alarms:false` omits its starter
alarm Rules. Alarm Rules are ordinary editable Rules targeting the timer. Change their actions
there; do not invent a second alarm execution mechanism. Start/Pause/Reset/Restart use the existing
generated clock custom actions, and Reset/Restart rearm alarm crossings. Manual data stays externally
controlled. Read [clocks and timers](./clocks-and-timers.md) for exact units, crossing semantics and
coordinated `template.action` routing.

## Template-set transitions and exports

Recipes create scene content; they do not silently add lanes, conflicts or make-room dependencies
to a template set. Configure those deliberately in **Transitions**, and operate playback from
**Preview & Export** or **Playout Controls**. Native ticker travel and clock elapsed time are separate
from the editable entrance/exit tracks. Preserve that separation when restyling or reusing a starter.

Expose only intended operator fields in **Data → Expose**. Validate and certify the edited source
before single or coordinated export; selected features must be supported by the current exporter.
