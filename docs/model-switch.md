# Switching models: the label, the picker and the status line

Measured 2026-12-07 on Droid 1.28.0 with `probe model-switch`. Read this before you touch how the
footer shows the model or effort, or how the `/model` picker takes a selection.

## Result

Three symptoms, all in stock Droid, all fixed by patches in `src/patch/model-select-patches.ts`:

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
