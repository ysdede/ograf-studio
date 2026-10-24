# Native live data connections

Discover `bindings.dataConnections` and read `ograf_get_project` with
`include:["dataConnections","dataFields"]` before editing. Connections belong to one composition
and persist in standalone and compact/compatible set `.ogs` files. They map JSON dot paths or CSV
columns to existing local field IDs. No arbitrary JavaScript transform is stored in a connection.

Use revision-checked `ograf_apply_operations` batches:

```json
{
  "type": "add_data_connection",
  "connection": {
    "name": "Market quotes",
    "source": "public-markets",
    "format": "json",
    "enabled": true,
    "target": "both",
    "refreshMs": 5000,
    "missing": "keep-last",
    "publicMarkets": { "symbols": ["BTC-USD", "ETH-USD", "SOL-USD"] },
    "mappings": [{ "fieldId": "<existing-field-id>", "sourcePath": "btcPrice" }]
  }
}
```

`update_data_connection` takes `connectionId` and `patch`; `remove_data_connection` takes
`connectionId`. Creation returns `connectionId`. Use actual field IDs from that composition;
foreign/duplicate targets and unsafe source paths are rejected. Normal field deletion protects
connection mappings; explicit forced deletion clears affected mappings. Dry-run destructive edits.
Removing generated shader controls also removes mappings to those deleted controls; Undo restores
them. Do not hide unrelated invalid mappings during cleanup.

Sources are `url`, `embedded`, and `public-markets`. URL sources accept HTTP/HTTPS and JSON or CSV;
embedded sources use `embeddedText`. `refreshMs:0` is manual refresh. Destinations are
`editor-preview`, `coordinated-preview`, and `both`; old connections without a target keep their
editor-only behavior. New public-market connections default to both. **Data → Connections** owns
configuration, enabled state, refresh and status; do not create an external helper merely because
the designer closes that pane.

One application service shares identical sources across consumers. It cancels unused requests,
avoids overlapping polls and does not rebuild mappings on every animation frame. Updates use editor
test values or the existing combined-preview coordinator, never source defaults or repeated Takes.
Paused/transitioning lanes retain the newest payload until safe to deliver. A settled coordinator
may retain its `incoming` selection: determine eligibility from current state, transition and
pending state, not from the mere presence of historical incoming/outgoing selections.
Multiple sources updating one lane must serialize and coalesce their field patches so an
asynchronous update cannot replace another source's newly received values.

The built-in public provider fetches Coinbase spot quotes and rolling 24-hour opening statistics,
plus daily ECB reference FX via Frankfurter. It uses browser CORS without keys or local services.
Configured USD product IDs are unique, uppercase, and limited to 16. Requests are paced; quote,
statistics and FX refreshes retain separate source timing. Never invent fresh quotes during errors.
Provider source timestamps, stale labels and daily reference dates remain visible.

Quote fields include `btcPrice`, `btcChange`, `btcColor` and corresponding configured symbol keys;
`cryptoItems` and `fxItems` contain complete native ticker items. `mover1Symbol/Price/Change/Color`
through mover6 provide the ranked board, and `cryptoStatus`, `fxStatus`, `asOf` identify freshness.
Direction triangles derive from the signed 24-hour comparison, not the previous polling sample.
Use **Immediately** when the operator requires visible quotes to change on receipt; price,
percentage, direction and color belong to one atomic ticker item. Keep scrolling phase and fixed
item widths. **Next appearance** remains available for deliberate deferred editorial changes.

Validate with the Data pane closed and in combined fullscreen: observe genuine updates in multiple
active lanes, disable a connection, pause/resume and take a lane out/in. Confirm unaffected editorial
fields and transitions, source round trips, and no helper process dependency. Exported OGraf modules
receive standard GDD updates from their playout controller; Studio's connection lifecycle does not
turn exported deterministic graphics into network polling applications.
