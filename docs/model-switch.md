# Switching models: the label, the picker and the status line

Measured 2026-12-07 on Droid 1.28.0 with `probe model-switch`. Read this before you touch how the
footer shows the model or effort, or how the `/model` picker takes a selection.

## Result

Four symptoms, all in stock Droid, all fixed by patches in `src/patch/model-select-patches.ts`:

- **The effort label flips at startup.** The footer shows `Anthropic 1 (Medium)`, then
  `(Extra High)`, then `(Medium)` again within about 50ms of the app drawing. Patch:
  `display-effort-follows-default`.
- **Enter on a typed filter keeps the current model.** You open `/model`, type a filter, see your
  target as the top match, press Enter, and the model you already had stays selected. Patch:
  `model-picker-search-selects-top-match`.
- **The status line vanishes after `/clear`.** The custom line under the input box (the one that
  shows the model) goes blank until its command has run for the new session. Patch:
  `status-line-stays-across-clear`. Cause 3 below.
- **Tab flips the effort label back.** Tab right after a fresh start shows `(High)`, then
  `(Medium)`, then `(High)` again. Cause 4 below.

Every other way of switching held without a wrong frame on stock and on the patched build: the
picker on a fresh start, Ctrl+N, picking right after paint, after a finished turn, while a reply
streams, right after `/clear`, across providers, and with `settings.json` rewritten by other Droids.
No symptom was specific to the ovrdroid patch set: stock, the installed build and a fresh full build
broke the same way.

## Cause 1: the placeholder effort uses the model's default

Before the session exists, the footer reads the effort from placeholder settings that carry no
effort:

```js
getDisplayReasoningEffort() {
  return this.sessionSettings.reasoningEffort ?? oh(this.getDisplayModel(), void 0);
}
getDisplayModel() {
  return this.sessionSettings.model ?? C().getModel();
}
```

(`work/readable/1.28.0/chunk-jmg8vsp6.jsx:73133` and `:73582`.) `getDisplayModel` falls back to the
configured default model, but the effort falls back to `oh(model, undefined)`, which is the model's
own default (`xhigh` for the stub model). The session that gets created next takes the configured
default instead (`sessionDefaultSettings.reasoningEffort`, medium), through
`getConfiguredReasoningEffort` (`chunk-jmg8vsp6.jsx:74496-74501`, the method is at
`chunk-frshr6hj.jsx:1924`). So the label shows the configured effort, then the model's, then the
configured one again.

The patch makes the placeholder ask the same question the session creation asks, only while the
session settings carry no model:

```js
getDisplayReasoningEffort(){return this.sessionSettings.reasoningEffort??oh(this.getDisplayModel(),this.sessionSettings.model===void 0?C().getConfiguredReasoningEffort():void 0)}
```

With a session model and no effort it behaves as stock, and a session effort wins as before.

## Cause 2: the picker anchors the selection to the current model

The picker gives the list selection hook an `anchorKey` naming the current model
(`chunk-16m211eb.jsx:140681-140697`). The hook resolves `selectedKey ?? anchorKey`
(`chunk-g01m8c1p.jsx:476-480`, helper at `:412`). While the filter box has focus no row is
highlighted, but the selection still exists, and Enter takes it
(`chunk-16m211eb.jsx:140796-140801`). So when the current model also matches the typed filter, Enter
picks the current model, not the top match you can see.

That happens more often than it sounds. The filter is a fuzzy search over each row's
`id displayName shortDisplayName` (`chunk-16m211eb.jsx:140613-140634`), so letters scattered across
the ID count. In the probe the text "Chat 1" still matched the current model `Anthropic 1`, whose ID
is `custom:anthropic-1`. Custom models that share a long ID prefix match almost any filter.

The patch gives no anchor while a filter is typed:

```js
hasSearchRegion:!0,anchorKey:u2.trim()?null:V1==="spec"&&X&&q?"clear-spec-model":T2?"fusion":!J2?null:
```

`u2` is the filter text. It is trimmed because the filter itself treats a search of only spaces as
empty and shows the whole list, where the first row is not a model. Accepted behaviour change: with
a filter typed and no arrow key pressed, Enter picks the top match even when the current model is
also in the results. With an empty filter nothing changes. One case is left as it is: when the top
match is a favorite the organization has disabled, Enter does nothing and the arrow keys are needed.

## Evidence

Stub model and scratch home, no real model calls. "held k/n" is k of n runs with no wrong frame.
Runs were interleaved on a loaded machine, so verdicts come from frame sequences, not milliseconds.
The stock and installed columns are the earlier measurement; the last column is the build made after
both patches landed (the whole shipped set), from the commands below.

| Scenario                                                      | stock `droid.orig`                                     | installed patched (before these fixes) | with the fix                                   |
| ------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------- | ---------------------------------------------- |
| `/model` on a fresh start                                     | held 1/1                                               | held 1/1                               | held 1/1                                       |
| Ctrl+N cycle list                                             | held 1/1                                               | held 1/1                               | held 1/1                                       |
| Startup label while the app started, before the picker opened | broken 4/5 (`Medium → Extra High → Medium`)            | broken 5/5                             | held 5/5                                       |
| Picking right after paint                                     | held 5/5                                               | held 5/5                               | held 5/5                                       |
| After one finished turn                                       | held 1/1                                               | held 1/1                               | held 1/1                                       |
| While the reply streams                                       | held 3/3                                               | held 4/4                               | held 1/1                                       |
| Right after `/clear`                                          | held 1/1                                               | held 1/1                               | held 1/1                                       |
| `/clear` and no further input (`clear-idle`), status line     | broken 3/3 (gone 4-8ms after Enter, back at 179-187ms) | not measured                           | held 3/3 (present in all 4 frames after Enter) |
| Filter "Chat 1", Enter (current model also matches)           | broken 8/8                                             | broken 8/8                             | held 3/3                                       |
| `settings.json` rewritten while idle, then a turn             | held 1/1                                               | held 1/1                               | held 1/1                                       |
| Picker open while `settings.json` is rewritten                | held 3/3                                               | held 3/3                               | held 1/1                                       |
| After a turn, switch to a Chat Completions model, run a turn  | held 1/1                                               | held 1/1                               | held 1/1                                       |

The last column is the one measured with the final build, one run per scenario except the two that
were the point: the startup label held 5/5 (twice, in two separate paired runs) and the filter-Enter
case held 3/3. In those paired runs stock broke the startup label in 4 of 5 runs, then in 2 of 5
(the flip is a race, so the rate moves), and broke the filter-Enter case in 3 of 3.

Where a switch held, the label went from old to new in one change 20 to 90ms after the key, and the
custom status line followed in 140 to 260ms.

Commands (each from the repo root; the patched build goes into a scratch folder, never over the
installed Droid):

```bash
bun run probe build -o /tmp/ovr-modelfix/droid
bun run probe model-switch ~/.local/bin/droid.orig /tmp/ovr-modelfix/droid -s startup -r 5
bun run probe model-switch ~/.local/bin/droid.orig /tmp/ovr-modelfix/droid -s providers -r 3
bun run probe model-switch /tmp/ovr-modelfix/droid
bun run probe highlight /tmp/ovr-modelfix/droid
bun run probe builds
```

`probe model-switch --help` lists the scenario names for `-s`. The filter-Enter case is inside
`providers`. After a full run `/tmp/ovrdroid-model-switch` holds no `run-*` folders: `removeWorld`
waits for the processes Droid leaves behind at exit (the `exit-courier` helpers, which write
`exit-spool`, and logs) before it removes the scratch home. Before that, one run in about ten left a
folder because those processes recreated `home/.factory` after it was removed.

## Cause 3: a new session blanks the status line

Droid 1.41.0 moved the status line out of its own component into a hook in the App body, so menus
and the model picker no longer unmount it, and its service keeps the last result. That replaced the
five patches which kept it mounted and showed the cached text.

One gap is left. The hook shows a result only when it was computed for the current session, so after
`/clear` the line is gone until the command has run once for the new session: 159 to 358ms with the
probe's Python script. `status-line-stays-across-clear` keeps the last line until then, as long as
the status line setting is the same. Accepted: any session switch does this, so a resumed session
can show the previous session's line for that moment.

`clear-idle` types `/clear`, presses Enter and gives no more input until the screen is quiet for
2.5s. The label and the status line must show their value from before `/clear` in every frame after
Enter. `picker-esc` opens `/model`, presses Esc, and judges from the first frame that shows the
footer label again.

Measured on Droid 1.41.0 (2026-12-24), 3 runs each, held k/n:

| Scenario     | stock | patched |
| ------------ | ----- | ------- |
| `clear-idle` | 0/3   | 3/3     |
| `picker-esc` | 3/3   | 3/3     |
| `tab-effort` | 3/3   | 3/3     |
| `tab-paint`  | 0/3   | 3/3     |

The `startup` scenario fails on stock and on the patched build (0/4 each). It opens the picker
before the status line command has returned once, so the line first appears with the old model, 73
to 244ms before the new one. Accepted: any other pick shows the old model for the same moment, and
the line always ends on the picked model.

## Cause 4: Tab on a new session flips the effort label

Measured 2026-12-08 on Droid 1.29.0. Tab cycles the effort (`keybindings.reasoningCycle`, handler
`J1e` at `work/readable/1.29.0/chunk-8zj8mmj1.jsx:188571-188587`, which calls `updateSettings`).

**The label flips back when Tab lands while the session is being created.** Droid starts creating
the session right after paint (`P1`, `chunk-8zj8mmj1.jsx:160578`): it reads the settings (`yv()`,
`chunk-jvvj6kq8.jsx:1019`), takes the stashed patch, then awaits `initializeTuiSession`. A Tab in
that wait goes to `updateSettings` (`Gt`, `chunk-8zj8mmj1.jsx:160903`), which finds no session id
yet, writes the new effort straight into the session store and stashes the patch for after creation.
The daemon then answers creation with the settings the session was created with: a
`settings_updated` notification (`chunk-00k5ve8f.jsx:24742-24760`) and the initialize reply
(`installInitializedSession`, `chunk-00k5ve8f.jsx:20022-20025`) both write the old effort into the
store, and only then does creation send the stashed patch. An instrumented build logged it: Tab at
69ms writes `high`, the notification at 1055ms writes `medium` and the label draws `medium`, the
stashed patch at 1132ms writes `high` again. A plain direct write is the only path that skips the
pending-settings bookkeeping (`beginLocalSettingsUpdate`, `chunk-00k5ve8f.jsx:25308`) that keeps a
daemon echo from overwriting a change still in flight.

Patches:

- `settings-held-while-session-starts`: a settings change while creation is in flight is also
  registered as a pending local update on the session's manager, and released when creation ends.
  The daemon's echo of the old settings then reconciles to the pending value.
- `session-init-keeps-pending-settings`: the initialize reply goes through
  `reconcileDaemonSettings`, as notifications already do, so it keeps a pending value too.

Until Droid 1.41.0 the status line also kept the old effort after Tab, and a queued run could paint
a stale effort last. Stock now builds the command's input from the same state the label draws and
runs only the latest request, so the five patches for that are gone.

`tab-effort` starts fresh, waits for quiet, presses Tab once, then Tab twice 150ms apart.
`tab-paint` presses Tab the moment the footer label paints. Each waits for quiet, then up to 15s for
the status line to show the label's effort, then quiet again. Label and status line must leave the
old effort, change at most once per key, never go back to a value they showed before, and end on the
effort the keys lead to; at rest both must show one effort. Coalesced intermediate frames are
allowed, a dropped key is not.

The effort the keys lead to is derived from the label before them and the stub model's cycle, which
Tab steps through in the order off, Low, Medium, High, Extra High and back to off (measured by
pressing Tab eight times from Medium: `STUB_EFFORT_CYCLE`, `src/probe/model-switch-cycle.ts`). Off
shows no effort in the label and `[off]` in the status line, so both read as no effort. From the
start effort Medium, one Tab ends on High, and the two Tabs that follow end on no effort.

| scenario, held k/n | stock `droid.orig`                                                                                                             | with the fix |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| `tab-paint`        | 0/5: label Medium, High, Medium, High in 5/5                                                                                   | 5/5          |
| `tab-effort`       | 0/5: status line stays Medium after one Tab in 5/5; after two more it shows Extra High where the label shows no effort, in 5/5 | 5/5          |

The build before the settings and status line patches (`tab-paint` 0/5, label flipping back in 5/5;
`tab-effort` 0/5, the same as stock) was measured with the earlier check, which let the two-Tab case
end on the first Tab's effort. The numbers above are the final build with the check that asserts the
end effort, 2026-12-08, 5 paired runs each.

The full default run on the fixed build held 2/2 in every scenario and exited 0, and
`probe highlight` rendered a code block without a loading error.

Commands:

```bash
bun run probe build -o /tmp/ovr-tab-fix2/droid
bun run probe model-switch ~/.local/bin/droid.orig /tmp/ovr-tab-fix2/droid -s tab-paint,tab-effort -r 5
bun run probe model-switch /tmp/ovr-tab-fix2/droid -r 2
bun run probe highlight /tmp/ovr-tab-fix2/droid
```

Accepted limits: in Spec mode with a separate Spec model, Tab changes the Spec effort and the status
line keeps the main effort, as stock does. Under `tab-paint` the status line first shows the old
effort, then the new one. Its first command starts before the key and returns the effort it was
given; the line never goes back after that.

## Open items

- On 1 of 8 stock switches from an Anthropic model to an OpenAI model the custom status line stayed
  on the old model for the whole settle window. It did not recur in 4 more paired runs. Unproven
  suspect: the 300ms status-line snapshot cache (`work/readable/1.28.0/chunk-bkmwrvh9.jsx:82-118`)
  combined with the status line re-running only when props change
  (`chunk-16m211eb.jsx:149178-149190`).
- `resolveMainReasoningEffort` has the same model-default fallback as cause 1. It feeds the status
  line and no flicker was seen, so it stays as stock.
- When no default effort is configured at user or project level, the placeholder still shows the
  model's own default, which can differ from what session creation then picks.
