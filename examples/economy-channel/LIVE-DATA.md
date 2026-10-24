# Economy channel: market data

This example uses genuine public Coinbase Exchange observations and ECB daily currency reference
rates delivered by Frankfurter. No API key is required. It does not pretend to carry Nasdaq stock
quotes, a consolidated US equity feed, or streaming FX prices.

## Start the local relay

From the Studio source checkout, with Node 22 or newer:

```sh
node examples/economy-channel/market-feed.mjs
```

The service binds only to the local computer. `ECONOMY_FEED_PORT` overrides the default 5250.

- `http://127.0.0.1:5250/market.json` — the current normalized market snapshot
- `http://127.0.0.1:5250/health` — 200 when both feeds are current; 503 while connecting/degraded
- `http://127.0.0.1:5250/events` — server-sent snapshots for a local playout adapter

The snapshot endpoint returns 200 while degraded so a connected graphic can display its explicit
status and last received value. No values exist at startup until the actual upstream request
succeeds. Per-symbol errors, exchange trade timestamps, fetch times and FX publication dates are
included in the JSON. The cache is in memory and is not presented as new data after a restart.

Coinbase quotes refresh every 15 seconds, their rolling 24-hour comparison open every 60 seconds,
and the daily FX source once an hour. Requests are staggered, have an 8-second timeout, and retry
with bounded exponential backoff. Last good values remain available through provider failures.
A crypto value is marked stale after 90 seconds without a fresh trade or successful refresh.
FX remains labelled **ECB REFERENCE** with its actual publication date: weekends and holidays do
not turn it into a live rate. Failed FX refreshes become stale after six hours; a reference older
than seven days is also stale.

## Studio bindings

Data → Connections supports a JSON URL and dot-separated paths. Bind these paths to ordinary
data fields in each relevant template. Set the connection to enabled, a 5,000 ms refresh, and
**Keep last** for missing values.

| Path                                                       | Field type | Usage                                                       |
| ---------------------------------------------------------- | ---------- | ----------------------------------------------------------- |
| `cryptoItems`                                              | array      | Bind to the native ticker's complete `items` property       |
| `fxItems`                                                  | array      | Second ticker, same binding                                 |
| `cryptoStatus`, `fxStatus`                                 | string     | Visible source/freshness strips                             |
| `cryptoFresh`, `fxFresh`                                   | boolean    | Rules or operator health indicators                         |
| `btcPrice`, `btcChange`, `btcAsOf`                         | string     | Quote card; repeat with `eth`, `sol`, `xrp`, `link`, `avax` |
| `btcColor`                                                 | color      | Signed change color; same six prefixes                      |
| `btcStale`                                                 | boolean    | Quote stale indicator; same six prefixes                    |
| `mover1Symbol`, `mover1Price`, `mover1Change`              | string     | Ranked board rows 1 through 6                               |
| `mover1Color`                                              | color      | Ranked row color, rows 1 through 6                          |
| `usdeur`, `usdgbp`, `usdjpy`, `usdchf`, `usdtry`, `usdcad` | string     | Daily currency pairs                                        |
| `fxDate`, `source`, `asOf`                                 | string     | Attribution and source time                                 |

The first six quote fields use USD. Change percentages are calculated against the provider's
rolling 24-hour open, not the prior equity-market closing price. Ranked movers sort those same
six observed crypto instruments by 24-hour change; they are not Nasdaq movers.

Ticker items use complete native text elements, stable IDs (`crypto-btc`, `fx-eur`), fixed widths
and colored runs. This package deliberately uses **Immediately**: every received quote replaces
its visible symbol, price, percentage, direction icon and color together. Scrolling keeps its
phase and fixed item widths. Feed refresh is independent of scrolling; do not restart the ticker.
The font is
Roboto Condensed with Arial Narrow and Arial fallbacks; the template must package its chosen font.

Studio connections are editor-preview connections; they are not exported network credentials
or background HTTP tasks. An external OGraf controller should fetch the normalized snapshot and
pass exposed fields through standard OGraf `updateAction`; coordinated sets target the appropriate
lane/template using their exported actions. Keep transition control separate from feed refreshes.
Do not send `playAction` for a quote update. A controller should compare relevant data fields and
send only changed values; `generatedAt` alone is not a reason to restart animation.

## Keep Studio's combined output live

For independent lanes in Preview & Export, run the companion bridge after opening and loading
the economy template set. Pass that set's actual ID from `ograf_get_template_set`:

```sh
node examples/economy-channel/studio-bridge.mjs --studio http://127.0.0.1:5242/mcp --set SET_ID
```

It updates only settled, already on-air lanes named `identity`, `crypto`, `fx`, `strip` and `board`.
The default `--target preview` controls the visible combined Preview & Export output. Use
`--target live` only for the separate live/MCP session. Both inspection and update calls use the
same target so one session can never accidentally receive another session's revision or data.
It uses declared data keys, checks the set ID, guards the current state and revision, and skips
identical values. It never changes authoring defaults, loads a set or takes a graphic in/out.
Pending transitions and paused output are left alone until they finish/resume. Uncertain requests
reuse their original idempotency key. Opening another set or modifying the loaded source stops
feed writes until the expected set is loaded again. This bridge also avoids depending on whether
Studio's Data → Connections tab is currently mounted. The headline remains fully editorial.
If the relay stops while Studio stays connected, the bridge marks its last received data as
disconnected/stale on screen without inventing new prices. Reconnecting resumes observed values.

## Licensed US equities

For Nasdaq-listed equities, replace or extend the relay with the channel's licensed provider,
preserving the same ticker/quote interface. Keep provider API keys on the relay server and out of
`.ogs`, `.ograf.zip` and browser URLs. Use the provider's actual exchange timestamps, market-session
status, delay and attribution; label delayed or end-of-day quotes visibly.

Twelve Data is one possible adapter: its documented default real-time US equities feed represents
a subset of total US trading activity. Its redistribution add-on and relevant display rights
must be arranged for external distribution. A paid data subscription alone must not be assumed
to grant television redistribution rights. The present example makes no requests to Twelve Data
and contains no untested key-dependent adapter.

## Source documentation

- [Coinbase last-trade snapshot](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker)
- [Coinbase rolling 24-hour statistics](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-stats)
- [Coinbase public request limits](https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits)
- [Frankfurter rates, provider selection and daily frequency](https://frankfurter.dev/)
- [Twelve Data US equities coverage and external distribution](https://support.twelvedata.com/en/articles/9935903-us-equities-market-data)

Read the provider's applicable data-use terms before broadcasting publicly. Public unauthenticated
access is not itself a statement that all downstream redistribution is unrestricted.

Focused normalization/freshness checks:

```sh
node --test examples/economy-channel/market-feed.test.mjs
node --test examples/economy-channel/studio-bridge.test.mjs
```
