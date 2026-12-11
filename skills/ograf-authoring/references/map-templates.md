# Map templates

A map template is an OGraf graphic with a **map slot**: a box on the frame where the broadcast map
server puts the map picture, pins, place names, distance rings and a callout. At playout a rundown
or map desk sends an intent (where, how wide, which look); the server answers with the template's
data and the graphic shows it with `updateAction`. Studio's map server is set by the host
(`OGRAF_MAP_SERVER`, default `http://zdaidev.local:7681`).

## Make one through MCP

1. `ograf_create_project`, then `ograf_map_server action=starters` lists the starters.
2. `ograf_apply_operations` with `{type:"add_map_slot", starter:"incident-fs"}` adds a slot from a
   starter. Pass options next to `starter` to change it (`box`, `looks`, `rings`, `ringLabels`, `ringLabelFormat`,
   `callout`, `edge`, `feather`, `colors`, `labelFont`...). Without a starter, `box` is required.
3. Restyle the generated layers like any other layers: they are native, editable and grouped
   under the slot's name. After moving or resizing the map, plate or pins, run
   `{type:"update_map_slot", slotId}` so the declaration follows the layers.
   `{type:"remove_map_slot", slotId}` removes the slot, its fields, Function and layers.
4. `ograf_map_server action=looks` lists the looks the server has now; `action=coverage` lists
   where street tiles exist. Never hard-code a look list.
5. `ograf_map_server action=fill` with a `place` (a town, city or country, or `"lat, lon"`) and
   `extentKm` fills the slot from the current project without registering it. Read `warnings`.
   Pass the returned `captureData` to `ograf_capture` as `dataOverrides` to see it.
6. `ograf_map_server action=validate` checks the slot block; `action=register templateId=...`
   exports a certified package and registers it on the map server. Rundowns and the map desk
   (`<server>/desk`) can then fill it.

## Starters

| Id                   | For                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `incident-fs`        | Full-screen incident map: 10, 20 and 30 km rings with labels, BREAKING kicker, place and sub-label on a blue plate |
| `incident-inset`     | Frameless inset over picture, edges fade to alpha                                                                  |
| `region-map`         | Country or region map for weather and elections                                                                    |
| `outline-over-video` | Coast and borders over video, transparent ground                                                                   |

## Looks

| Look                     | Map                                                       | Works where               |
| ------------------------ | --------------------------------------------------------- | ------------------------- |
| `weather-map/basemap`    | Light street map without names (the template draws names) | Street tiles              |
| `street/dark-basemap`    | Dark street map without names                             | Street tiles              |
| `weather-map/natural`    | Green land, relief, rivers; sea transparent               | Everywhere, country scale |
| `weather-map/silhouette` | Dark land, white coast, borders                           | Everywhere                |
| `weather-map/outline`    | Coast and borders only, over video                        | Everywhere                |
| `weather-map/dots`       | Land as a dot grid                                        | Everywhere                |

`locator/street` and `street/dark` burn names into the picture; a slot that draws its own names
shows them twice. A Natural Earth look on a close picture uses its street counterpart, and a street
look where no tiles exist uses Natural Earth; both say so in `warnings`.

## Fields

| Role                                                       | Fields                                                                          | Operator     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------ |
| Place, sub-label, kicker                                   | `place`, `sub`, `kicker` (empty hides the chip)                                 | yes          |
| Ready                                                      | `mapReady`: 0 hides the slot; set 1 only after a fill answered `prepared: true` | yes          |
| Pictures, pins, names, rings, ring labels, callout, credit | `mapUrl`, `mapPin1X`, `mapRing1Label`...                                        | GDD `hidden` |

The map server writes every hidden field. Reality Hub's operator form still shows them; `hidden`
only keeps them out of item labels. Never mark them read-only: the form's writes would fail.

The server writes ring labels too: it formats each distance with the slot's `ringLabelFormat`
(default "{km} KM", in the fill's `lang`) and places it on its ring clear of pins, names and the
callout. A fill's `ringLabels` gives a ring its own text; `null` keeps the format. A label with no
room is hidden and listed in `warnings`.

## Rules

- Districts and addresses are not in the gazetteer: send `"lat, lon"` and the names yourself.
- A fill never fails because of layout: names that do not fit are dropped and listed in `warnings`.
- The slot's Function makes the template real-time only (filled by `updateAction`).
- The map server's token never goes in tool arguments, files or URLs. The MCP host reads it from
  `OGRAF_MAP_SERVER_TOKEN`; a 401 means the host was started without it.
