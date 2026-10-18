# Conditional lane and state action controls in OGraf Devtool

Coordinated exports label `slotId` as **Lane** and `stateId` as **Template state**.
The initial pair selects a state from the first populated lane. Each lane has a
standard JSON Schema `allOf` branch with an `if` matching its `slotId` and a `then`
containing that lane's state choices and default. **Off** (`stateId:""`) is valid
in every lane.

A form host must interpret these conditional schemas to filter its controls.
JSON Schema validates data; its `default` annotation does not itself change an
operator's selection. The flat top-level state list remains available for
controllers without conditional form support. In those controllers, choose a
state belonging to the selected lane. The graphic validates lane/state membership
when an action is submitted.

## Configure a local Devtool checkout

The optional integration adapts the local OGraf Devtool action form to these
conditional schemas. From the Studio repository, run:

```sh
node scripts/configureDevtoolConditionalForms.mjs --devtool /path/to/ograf-devtool
```

The script updates the local action form (`GraphicAction.jsx`) and adds the
conditional-form helper maintained in `scripts/integrations/ograf-devtool/`.
Rebuild the Devtool client using that checkout's normal build command, then run:

```sh
node scripts/configureDevtoolConditionalForms.mjs --devtool /path/to/ograf-devtool --refresh-client
```

This adds a content hash query to the built `index.js` entry in generated
`client/dist/index.html`. The upstream build uses a stable filename with a seven-day
cache lifetime; the query lets the browser fetch the changed client. It does not
edit additional tracked Devtool sources. Restart the server using that checkout's
normal start command, then reload using the full `remoteUrl` query pointing to the
exact exported `.ograf.json` manifest. This is a local integration, not a change
to an upstream OGraf Devtool release.

After loading a newly exported coordinated package, open **Graphic Control** and
find **Take**. Changing **Lane** now lists only that lane's states and **Off**, and
selects its first state (or **Off** for an empty lane). Choosing **Off** within the
current lane is preserved. Loading a valid supplied payload does not rewrite its
state; automatic selection happens when the operator changes lanes. Other action
fields and payloads retain their existing behavior.

## Authored actions and loop groups

**Run an on-air template action** and the loop **Pause**, **Resume**, and **Advance**
commands also use dropdowns for `actionId` and `groupId`. Each command's **Lane**
list contains only lanes with executable authored actions or controllable timed
loop groups. Defaults select the first supported lane in lane order and its first
target. Changing lanes filters the target list and selects its default in a
conditional-aware form.

The choices combine targets from the relevant template states in that lane.
The static manifest does not know which template is currently on air: take the
matching template before running its action or loop command. The runtime checks
the current on-air template and rejects an unavailable target. These dropdowns
do not activate a template or change transition timing.

If no executable authored template actions exist in the set, that manifest command
and its duration entry are omitted. If no controllable timed loop groups exist,
the three loop commands and their duration entries are omitted. Untimed lifecycle
loops do not become controllable groups. Generated clock start/pause/reset/restart
commands remain unsupported in coordinated output and are not offered as authored
template actions. The underlying runtime API retains its existing contract.

**Clear** is unchanged: its form defaults to one lane, while API callers can omit
`slotId` to clear every lane. The integration does not change transition timing,
dependencies, or runtime action semantics.
