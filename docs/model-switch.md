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
- **The status line vanishes for about 150ms after every slash command and every pane.** The custom
  line under the input box (the one that shows the model) disappears when you type `/` or open the
  model picker, and comes back empty, then fills in after its command has run again. Patches:
  `status-line-stays-mounted-under-menu`, `status-line-takes-hidden-flag`,
  `status-line-gate-uses-peek-unless-hidden`, `status-line-signature-starts-from-config` and
  `status-line-service-peeks-cached-text`.
- **Tab flips the effort label back, and the status line lags.** Tab right after a fresh start shows
  `(High)`, then `(Medium)`, then `(High)` again; and after any Tab the status line keeps the old
  effort until something else changes. Cause 4 below.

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

## Cause 3: the status line unmounts, and every mount starts empty

Measured 2026-12-07 with the `clear-idle` scenario: `/clear` typed, Enter, then no input until the
screen is quiet for 2.5s. On stock the custom status line is gone from the first frames after Enter
and comes back 179 to 187ms later, in every run. It happens after every slash command, not only
`/clear`. The footer label is not affected.

Cause, from the stock source (`work/readable/1.28.0/chunk-16m211eb.jsx`):

- Typing `/` opens the command menu, which reports itself through
  `onCommandMenuVisibilityChange={e2}` (`:187522`, state at `:182092`), and the status line renders
  only while that menu is closed: `{!z1 && <Kwe_2 … />}` (`:187591`). So the line unmounts for as
  long as the menu is open, which frees its rows for the menu.
- When the menu closes the component mounts again with no text (`useState(null)`, `:149146`),
  renders nothing until its command has run (`:149192-149194`), and runs it afresh, because the
  300ms snapshot cache (`chunk-bkmwrvh9.jsx:88`) has expired by then. The 179 to 187ms is that run:
  the probe's command is a Python script that also calls `git`.

The second half of the cause is the same for any other unmount. The model picker, like other panes
and dialogs, replaces the whole input area (`chunk-16m211eb.jsx:187627-187668` returns a different
tree), so the status line is not drawn while it is open on any build, by design. When the picker
closes the line mounts empty again and is back about 120ms after the footer.

Two mechanisms fix this. First, for the command menu, keep the component mounted and tell it when
the menu is open instead:

- `status-line-stays-mounted-under-menu`: the call site drops the `!z1 &&` guard and passes
  `$ODhidden:z1` (`kwe` forwards unknown props and still keys on the remote session id).
- `status-line-takes-hidden-flag`: the component (`Qd1`) takes `$ODhidden` in its props.
- `status-line-gate-uses-peek-unless-hidden`: its existing `q===null||!H` check becomes
  `$ODhidden||q===null||!(H??=tae().$ODpeek(oe))`: hidden draws nothing, otherwise the second
  mechanism below. No hook is added, so the hook order is stock's.

Second, for any remount, the line shows the status line service's last result at once when that
result was computed for the current state. The service (`chunk-bkmwrvh9.jsx`, class `T`) already
keeps its last result and the key it was computed for (`cachedResult`, `cachedSnapshotKey`,
`buildSnapshotKey`):

- `status-line-service-peeks-cached-text`: a new method `$ODpeek(snapshot)` returns
  `cachedResult.text` only when there is a status line, the trust gate is off, no run is pending,
  the cached result is a `text` result and `buildSnapshotKey(snapshot, config)` equals
  `cachedSnapshotKey`. Otherwise it returns null. It writes nothing. The pending check is needed
  because `startExecution` stores the new key before the new result exists: while a run is pending
  the cached text belongs to the state before it, so after a model pick or a new session the old
  value is never shown.
- `status-line-signature-starts-from-config`: the config signature state `q` starts from
  `Ewe(C().getStatusLine())` (a lazy initialiser) instead of null. Without it the first render of
  every mount returns null whatever the text is: a build without this patch broke the `picker-esc`
  scenario 3 of 3, with the line back 125 to 135ms after the footer.

While the menu is open the line draws nothing, as on stock. When it closes the line is already
mounted with its last text, so it shows at once. Accepted behaviour (the menu mechanism): the line
re-runs its command when the session, model, effort or token props change, as before, and keeps the
previous text until the new result arrives. After `/clear` or a model pick the old text stays for
the roughly 150ms the command takes, the same as stock already does on a Ctrl+N switch.

`clear-idle` judges the frames drawn after the Enter key, because at the key the menu is open and
covers the line on purpose. Both the label and the status line must show their value from before
`/clear` in every one of those frames until the screen is quiet.

| `clear-idle`                | stock `droid.orig`                                           | with the fix                      |
| --------------------------- | ------------------------------------------------------------ | --------------------------------- |
| status line                 | broken 3/3 (gone 4-8ms after Enter, back at 177-187ms)       | held 3/3 (4 frames, always shown) |
| label                       | held 2/3, broke once on `Anthropic 1 (Extra High)` (cause 1) | held 3/3                          |
| "New session created" drawn | 290-317ms after Enter                                        | 34-49ms after Enter               |

`picker-esc` types `/model`, presses Enter, waits for the picker, presses Esc and waits for quiet.
It judges from the first frame after Esc that shows the footer label again: the status line must be
shown with its value from before in every frame from there, and the label and the line must both end
on their before-values. Frames while the picker is open are not judged, the line is absent then by
design.

| `picker-esc`                                  | stock `droid.orig`                                                      | with the fix                           |
| --------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------- |
| status line, from the frame the label is back | broken 3/3 (missing when the footer is back, line back 121-124ms later) | held 3/3 (shown in the same frame)     |
| label                                         | held 3/3                                                                | held 3/3                               |
| fixed build without the signature patch       | not run                                                                 | broken 3/3 (line back 125-135ms later) |

The full default run on the fixed build, with `picker-esc` among the scenarios, held 2/2 in every
scenario and exited 0, so the switch checks after a model pick or a new session still hold.

Accepted limits:

- Remote sessions keep stock behaviour: the snapshot the component passes `execute` for a remote
  session carries an extra `tokenLimit`, so its key never equals the cached one and the peek returns
  nothing.
- After a model pick or a new session the line appears with the new value only once its command has
  run: the key differs, so the peek shows nothing, as on stock. After `/clear` or a menu close the
  previous text stays while a command is pending, as described above.
- A status line command that is still running when the menu closes: change the effort, type `/` and
  press Esc before the command has returned, and the line shows the previous effort until it
  returns, where stock shows nothing. That is the same span stock shows the previous effort for when
  the menu is not opened, and it needs a command slower than the time it takes to type `/` and Esc.

The `after-clear` scenario reads the status line the moment "New session created" is drawn. Before
this fix it read `nothing` on the patched build and `"Anthropic 1 (Medium)"` on stock only because
the patched build draws that notice 34 to 52ms after Enter, before the line was back, and stock
draws it 288 to 609ms after Enter, after the line was back. A build without
`new-session-loads-in-background`, `minted-session-skips-adopt-scan` and
`minted-session-skips-adopt-scan-mark` drew the notice at 257 to 271ms with the same status line
gap, so the difference was how fast `/clear` finishes, not the status line.

The same runs showed cause 1 after `/clear`: on stock the label passed through
`Anthropic 1 (Extra High)` in 6 of 8 runs, on the patched build it stayed `Anthropic 1 (Medium)` in
11 of 11. `display-effort-follows-default` covers the new session's placeholder too.

Commands:

```bash
bun run probe build -o /tmp/ovr-final/droid-line
bun run probe model-switch /tmp/ovr-final/droid-test.orig /tmp/ovr-final/droid-line -r 3 -s clear-idle,picker-esc
bun run probe model-switch /tmp/ovr-final/droid-line -r 2
bun run probe clear /tmp/ovr-final/droid-line
bun run probe menu /tmp/ovr-final/droid-line
bun run probe highlight /tmp/ovr-final/droid-line
```

## Cause 4: Tab on a new session, the effort label and the status line

Measured 2026-12-08 on Droid 1.29.0. Tab cycles the effort (`keybindings.reasoningCycle`, handler
`J1e` at `work/readable/1.29.0/chunk-8zj8mmj1.jsx:188571-188587`, which calls `updateSettings`).
Three stock defects, all present in the patched build before this fix.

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

**The status line stays on the old effort.** For a local session the footer hands the status line
`_().getReasoningEffort()` (`chunk-8zj8mmj1.jsx:185450`), the controller's copy, which catches up
only after the daemon answers and does not re-render the footer. The status line service keys its
cache on and builds the command input from that same copy (`buildSnapshotKey`, `buildContext` in
`chunk-csy24has.js`). So after one Tab the line keeps the old effort until something else changes,
and after two Tabs it shows the first Tab's effort.

Patches:

- `settings-held-while-session-starts`: a settings change while creation is in flight is also
  registered as a pending local update on the session's manager, and released when creation ends.
  The daemon's echo of the old settings then reconciles to the pending value.
- `session-init-keeps-pending-settings`: the initialize reply goes through
  `reconcileDaemonSettings`, as notifications already do, so it keeps a pending value too.
- `status-line-effort-follows-label`: the footer hands the status line the store effort the label
  shows, and the controller's copy while the store has none. A local session whose model is a Router
  model (`rt`, `chunk-30n20d9w.jsx:6524`) keeps stock's controller copy: its label shows the routed
  model's effort (`N1=rt(S1)?p9:null` … `UXe(N1??S1,N1!==null?Hu:…)`,
  `chunk-8zj8mmj1.jsx:190003-190010`), not the store effort, and the controller path gave the status
  line that routed effort. The payload is
  `QC=jo||Mr!=null&&!(H6&&rt(H6))?H6?UXe(H6,Mr,f9):Mr:_().getReasoningEffort()`; `rt` is captured by
  a lookup on the label's own `rt(S1)` call.
- `status-line-snapshot-carries-effort`, `status-line-key-uses-shown-effort`,
  `status-line-context-uses-shown-effort`: the status line snapshot carries that effort, and the
  cache key and the command input prefer it over the controller's copy.
- `status-line-queue-drops-stale-snapshot`: see the queued-run defect right after this list.

**Third defect: a queued status line run can overwrite the one the key just asked for.** The service
runs one command at a time and keeps one queued snapshot (`execute`, `startExecution`,
`executeQueuedSnapshot`, `work/readable/1.29.0/chunk-csy24has.jsx:82-118`). When a snapshot's key
equals the pending run's key, `execute` returns the pending promise (`:87`) but leaves an older
queued snapshot in place, and that one runs after the pending run and paints last (`:90-95`,
`:112-118`). With a command for Medium still running, Tab through High, Extra High and off (queued)
and back to Medium (matches the pending run): the line ended on the queued effort while the label
showed Medium. The patch clears `queuedSnapshot` when the key matches the pending one, so
`executeQueuedSnapshot` returns the pending run's result. `status-line-queue.test.ts` runs the
sequence on the stock line (ends on the queued effort) and on the patched one (ends on Medium).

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
