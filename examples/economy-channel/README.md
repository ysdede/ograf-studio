# AXIS Markets

An editable 1920 × 1080, 50 fps economy-channel package for OGraf Studio.

Open **AXIS Markets.ogs**, then open **Preview & Export** or **Window → Playout Controls**.
Take each lane independently. The Market brief / alert lane offers two editorial templates.

| Lane                 | Graphic                                              |
| -------------------- | ---------------------------------------------------- |
| Identity & UTC       | Channel identity, UTC clock and feed status          |
| Digital assets crawl | Coinbase spot quotes with signed 24-hour changes     |
| FX reference crawl   | Six USD currency pairs with the ECB publication date |
| Market watch cards   | BTC, ETH and SOL prices and changes                  |
| Market brief / alert | Editable headline or amber market alert              |
| Market pulse board   | Six instruments ranked by their 24-hour change       |

Green ▲ means an increase, red ▼ a decrease, and • no change. The signed percentage remains
visible. The comparison is the provider's rolling 24-hour open. FX uses dated daily reference
rates and does not invent a live change percentage.

The quote cards reserve space above the main ticker. Taking the FX ticker first lifts the cards
and headline, then reveals the FX band. Out hides the FX band before returning that space.
Taking one lane out leaves the others running. Headline and alert replace each other in one lane.

## Live data

With Studio running at `http://127.0.0.1:5242/`, run **Start Live Data.cmd** in this folder.
Node.js 22 or newer is required. The companion processes run locally and log to this folder.
They update only this set's already-visible combined preview. They never take graphics on air
or overwrite editorial headline text. Enter fullscreen, then right-click for controls; **D**
toggles the panel and Escape exits. Keep Studio's **Sync editor and preview** disabled for playout.

The public sources need no API key: Coinbase quotes refresh every 15 seconds, and ECB/Frankfurter
FX references refresh hourly with their publication date shown. Saved defaults say **SAVED
SNAPSHOT** until the live bridge supplies current status. Quote changes update visible ticker items immediately at their
next feed refresh; price, percentage, icon and color change together while scrolling continues. A stale/disconnected
feed retains its last real values and marks their status.

This demonstration carries digital assets and FX references. A Nasdaq/US-equity provider can
replace the feed adapter using the same fields and lane controls. See [live-data contracts and
sources](LIVE-DATA.md) for provider details and external-controller integration.

## Recreate from source

The authoring scripts use Studio MCP and preserve a recovery copy of the current project before
starting a new set. Use a fresh authoring session and keep Studio visible. They need the Studio
source checkout and its dependencies:

```sh
npx tsx examples/economy-channel/build-set.mts
node examples/economy-channel/configure-playout.mjs
```

`OGRAF_MCP_URL`, `AXIS_FEED_URL` and `AXIS_BUILD_STATE` select the endpoint, feed and local authoring
checkpoint. The generated `.ogs` contains the font, linked component sources, bindings and full
transition graph; the feed scripts remain external so source data and credentials are never
embedded as executable network code in the graphic.
