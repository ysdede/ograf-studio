# Functions and state logic

Use **Window → Functions** for reusable calculations, interactions, state machines, and games that
need more than literal Rules actions. Keep the visible result as ordinary editable layers, text,
components, and runtime collections. Do not replace the composition with an opaque web page or
renderer plugin to implement gameplay.

Discover `bindings.functions` in capabilities before authoring. `set_logic_functions` replaces the
current composition's complete function list in one revision-checked transaction:

```json
{
  "type": "set_logic_functions",
  "compositionId": "existing-composition-id",
  "functions": [
    {
      "type": "javascript",
      "version": 1,
      "id": "counter",
      "name": "Counter",
      "enabled": true,
      "source": "({state,event}) => event.type === 'custom-action' ? {state:{count:state.count+1},data:{score:state.count+1}} : {}",
      "inputs": {},
      "outputs": { "score": "existing-score-field-id" },
      "actions": ["counter.increment"],
      "initialState": { "count": 0 },
      "timeoutMs": 250
    }
  ]
}
```

Create referenced fields, custom actions, and Media Cues first. Pass `functions: []` to remove all
functions. Rules can invoke the registered custom actions from clicks or keyboard events; use
paired key-down/key-up actions for held controls. A function is composition-owned rather than
owned by whichever object stores the input Rule.

## Explicit mappings

- `inputs` maps safe aliases to field IDs whose current values the function may read.
- `outputs` maps aliases to field IDs it may update. One function owns each output field; two
  aliases must not compete for the same output. A function may read and write the same field.
- `actions` lists existing public custom-action IDs delivered to the function.
- Optional `emits` maps aliases to existing custom-action IDs the function may request.
- Optional `media` maps aliases to existing Media Cue IDs the function may control.

Aliases are JavaScript identifiers; `__proto__`, `constructor`, and `prototype` are forbidden.
Remove or reconfigure a function before removing its referenced fields, actions, or cues. Input
reads and output writes appear in the field-usage audit. Functions and their configuration belong
to authoring metadata, not the operator's data form. Mark internal state and output fields with
`exposeToOgraf: false`; expose only intentional operator controls. Existing bindings and Rules
continue to receive the local data output.

## Execution contract

`source` is a synchronous function expression, or an IIFE returning one. It receives:

```ts
{
  state,                 // previous JSON state, initially initialState
  data,                  // values keyed by declared input aliases
  event: {
    type,                // load | play | out | data | blur | tick | custom-action
    actionId?, payload?, changed?
  },
  nowMs                  // supplied runtime clock
}
```

Return only a JSON result object:

```ts
{
  state?,
  data?: { outputAlias: value },
  actions?: [{ name: emitAlias, payload? }],
  media?: [{
    name: mediaAlias,
    command: 'play' | 'restart' | 'pause' | 'resume' | 'stop' | 'controls',
    gain?, muted?
  }],
  wakeAt?: number | null
}
```

Omitted state retains prior state. `wakeAt` is an absolute time in the supplied clock: a number
requests a future tick, `null` cancels, and omission preserves the existing wake unless the current
tick consumed it. The host clamps very short wake intervals. Use explicit state and the supplied
clock instead of private timers, mutable globals, wall-clock guesses, or DOM reads. Worker-local
closures are not persistent state: a fresh isolated worker executes each invocation. For seeded
games, keep the generator state in returned JSON.

Only declared output/action/media aliases are accepted. No play/restart or emitted action should
run while loading or off air; stop/pause/control requests may release or silence resources.
Stop or pause loops on Out, blur, fault, and disposal as appropriate. Use existing embedded audio
assets and Media Cues rather than fetching sound during play. Browser audio may require the
operator's first actual playback gesture.

## Isolation and limits

Source never evaluates on the Studio or renderer main thread. It runs in a worker created by an
opaque-origin sandbox frame with restrictive CSP; it cannot access the project, DOM, or network.
The host controls declared data and media effects, execution deadlines, and worker termination.
Do not add `eval`/`Function` calls to the main thread as a fallback when workers are unavailable.
Configuration validation does not execute or prove the source; verify it in real playback.

- At most eight functions, with unique IDs and names.
- Source: 128 KiB UTF-8; initial state: 256 KiB finite JSON.
- Inputs/outputs: at most 128 aliases each; emits/media: 64 each.
- Execution timeout: 16–1000 ms, default 250 ms.
- Promise/async results, accessors, cycles, sparse arrays, reserved object keys, and non-JSON values
  are not valid state/results. Keep updates compact and publish changed values only.

## Saving, capture, and export

Function definitions save with the `.ogs` source. Static authoring captures and thumbnails render
authored field defaults and tracks without executing Functions; they are not gameplay tests.
These captures sample native layers directly without instantiating the interactive runtime; the
editable source and real export retain Functions. Keep useful initial field defaults so these
stills communicate the design.

Version 1 supports **standalone realtime playback only**. Installing functions selects the realtime
project profile. Non-realtime and coordinated exports reject Functions explicitly; do not strip
them from exported packages to obtain a misleading pass. Standard custom actions remain the
external OGraf control interface. Test startup, input, state/data changes, pause/restart, blur, Out,
fault cleanup and audio in Studio and the actual realtime exported runtime before delivery.
