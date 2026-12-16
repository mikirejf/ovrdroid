# Startup: time to paint

Measured on Droid 0.218.1, Bun 1.3.14, an M-series Mac, 2026-09-13 and 2026-09-14. Time to paint is
the moment the input box border appears in a real PTY. The zod constructor fix has its own file,
[zod.md](zod.md).

The sections below were measured on 0.218.1 with a paint marker that matches the early input shell
(next section on 0.245.0). Treat their absolute times as old; the deltas between variants still
stand.

## Shipped: session creation walks no project folders, 2026-12-07

Droid 1.28.0, darwin-arm64, Bun 1.4.3, load average 5 to 39 (other agents launching Droid). Creating
a session no longer lists or probes the project folders of `~/.factory/sessions` before paint, in
either of the two places that did it. On this host (6,871 folders), the final control (adopt check
already skipped) spent 83 to 123 CPU samples before paint in cloud sync's lookup of the new
transcript; the patched build spent 0 or 1, and 0 under `findSessionFile`, in all four profiles.
Wall-clock paint, both steps together (`probe ab -r 24`, load 4 to 10): the build installed before
these patches against the full set, which also carries the two model selector patches
([model-switch.md](model-switch.md)), both in `/tmp/ovr-final` (12 entries). Paint median 477ms
against 403ms, paired mean -71.0ms, sd 25.2ms, 95% CI -81.6 to -60.4. Quit is not resolved (mean
3.1ms, CI -20.3 to 26.6).

Two patches, in `src/patch/adopt-scan-patches.ts`:

1. `minted-session-skips-adopt-scan` (with `-mark`) skips the adopt check for an ID this process has
   just minted.
2. `new-transcript-seeds-session-path-lookup` (with `session-path-lookup-seedable`) hands cloud
   sync's session path lookup the transcript path that session creation has just written.

### Step 1: the adopt check, for minted IDs only

**Cause.** `createSessionWithIdInternal` always awaits `findTranscriptToAdopt`, which calls
`findSessionFile({searchAllProjects:!0})`: after the cwd, base and btw folders it runs one
`existsSync(<folder>/<id>.jsonl)` per project folder, after a `readdirSync` of the store in
`getAllProjectDirectories`. It exists to refuse a requested ID whose transcript lives in another
folder. A UUID that `createNewSession` minted a moment ago (`let s=be()`) can never be on disk, so
for it the loop always runs to the end. The cost grows with the store: 504 folders in October, 6,871
now. The gate runs under a scratch HOME and never sees it.

**Patch.** `createNewSession` adds `$ODminted:!0` to the options it passes to `createSessionWithId`,
which hands the same object to `createSessionWithIdInternal`; there
`Ir=t.$ODminted?null:await this.findTranscriptToAdopt(...)`. Every ID that arrives from outside (SDK
or daemon `initialize_session`, a sub-agent child, `exec --worktree`, imported history) goes through
`createSessionWithId` directly and keeps the full check.

Which entry paths mint in process, read from an instrumented build that logged each
`findTranscriptToAdopt` call with its pid, duration and stack (`probe build --extra`), stock control
against the patch:

| Entry                  | Where the ID is minted                                             | Control scan |          Patched |
| :--------------------- | :----------------------------------------------------------------- | -----------: | ---------------: |
| TUI start, no flags    | App pre-create, `ensureCurrentSession` → `createNewSession`        |  41 to 337ms |          skipped |
| `/clear`               | `_createSessionImpl` without `sessionId` → `createNewSession`      |   64 to 68ms |          skipped |
| `droid exec "…"`       | `_createSessionImpl` without `sessionId` → `createNewSession`      |        600ms |          skipped |
| Task sub-agent (child) | parent `initializeSession`: `e.sessionId??mt()`, sent to the child |   31 to 44ms | 20 to 28ms, kept |

No path scans twice. The TUI's agent host re-creates the pre-created ID through `_createSessionImpl`
with a `sessionId`; that call finds the transcript in the cwd folder at the first `existsSync`
(0.02ms) and loads it instead of creating.

Evidence, built from the stock 1.28.0 into `/tmp/ovr-scan/bin/` (holding only those two):

```bash
bun run probe build --without minted-session-skips-adopt-scan -o /tmp/ovr-scan/bin/droid-control
bun run probe build -o /tmp/ovr-scan/bin/droid-patched
bun run probe cpu -o /tmp/ovr-scan/cpu-<arm>-<n> /tmp/ovr-scan/bin/droid-<arm>   # n=4 per arm, alternating
bun run probe ab -r 24 /tmp/ovr-scan/bin/droid-control /tmp/ovr-scan/bin/droid-patched
```

Samples before paint under `findSessionFile`: its `existsSync` loop, plus the `readdirSync` in
`getAllProjectDirectories`; the second line counts the cloud-sync lookup (`touchSession` ←
`enqueueCreate` ← `syncSessionCreate`) in the same profiles.

| Profile (cut at paint)           | Control `findSessionFile` (existsSync + readdir) | Patched | Control cloud sync | Patched cloud sync |
| :------------------------------- | -----------------------------------------------: | ------: | -----------------: | -----------------: |
| run 1 (cold, paint 4.4s, no cut) |                                2074 (1934 + 140) |       0 |                  0 |                149 |
| run 2                            |                                   153 (135 + 18) |       0 |                 52 |                 87 |
| run 3                            |                                   166 (149 + 17) |       0 |                 20 |               1367 |
| run 4                            |                                    114 (114 + 0) |       0 |                 22 |                 77 |

The scan was gone, but the cost moved: with the first walk skipped, cloud sync's walk was the first
to touch the cold directory entries and paid for them itself (patched run 3: about 465ms, paint at
1.02s). Scan plus walk together: control 205, 186 and 136 samples, patched 87, 1367 and 77.
`probe ab`, n=24, load 15 rising to 39: paint `mean 10.2ms sd 260.0ms 95% CI -99.6 to 120.1`, quit
`mean -17.9ms sd 88.1ms 95% CI -55.1 to 19.3`; neither resolved (smallest resolvable effect
109.8ms). So step 1 alone is not a robust win.

### Step 2: cloud sync's lookup of the transcript it was just handed

**Cause.** `syncSessionCreate` queues the create; the first `touchSession` for the ID builds the
session's identity, which reads the organization recorded in the transcript (`Et(t)`:
`s=ma({factoryHome:re(),factoryDirName:ne(),sessionId:t}); return s?await hv(s):void 0`). `ma`
checks `sessions/<id>.jsonl`, `sessions/btw/<id>.jsonl` and a path cache (`P`, keyed
`${resolve(sessions)}\0${id}`, filled by `fe`), then `readdirSync(sessions)` and one `existsSync`
per `-` folder until it finds the file, and caches the hit. For a brand-new session the cache is
always empty, so it walks, although `createSessionWithIdInternal` has just written the transcript to
`Bt` = `getSessionMessagesPath(u, getSessionsDirectory(W))` =
`sessionsDir/<project folder>/<id>.jsonl`, with `sessionsDir` = `join(re(),ne(),"sessions")`, the
same root `ma` uses.

**Patch.** The lookup's module publishes
`globalThis.$ODseedSessionPath=(id,path)=>{…if(basename(dirname(path)).startsWith("-"))fe(`${resolve(dirname(dirname(path)))}\0${id}`,path)}`,
and `createSessionWithIdInternal` calls it with `(u,Bt)` right after the transcript is written,
before any cloud-sync call. The entry is exactly what the walk would have cached: same key, and a
value whose file the lookup re-checks with `existsSync` before it returns it. A transcript outside a
`-` folder, or under another sessions root, makes no entry, and the lookup walks as stock. Loads,
resumes and handoffs never seed, so they keep the walk. No new cache: the stock one, with its 4,096
entry bound, is filled one walk earlier.

**Evidence.** Control = the tree with step 1
(`--without session-path-lookup-seedable new-transcript-seeds-session-path-lookup`), patched =
everything; `probe cpu`, n=4 per arm, alternating order, load 18 to 26:

| Run                                     | Control cloud sync | Control `findSessionFile` | Patched cloud sync | Patched `findSessionFile` |
| :-------------------------------------- | -----------------: | ------------------------: | -----------------: | ------------------------: |
| 1 (paint 2.59s / 2.62s, patched no cut) |                120 |                         0 |                  1 |                         0 |
| 2                                       |                 83 |                         0 |                  1 |                         0 |
| 3                                       |                 91 |                         0 |                  1 |                         0 |
| 4                                       |                123 |                         0 |                  0 |                         0 |

The lookup's own duration and answer, from a build that logs `Et` (`probe build --extra`), one run
per path:

| Path                                          |      Control |      Patched | Organization read |
| :-------------------------------------------- | -----------: | -----------: | :---------------- |
| TUI start (`probe clear`)                     |       23.4ms |       0.06ms | same, both arms   |
| `/clear` (`probe clear`)                      |       29.1ms |       0.04ms | same              |
| `droid exec` (`probe system-prompt`)          |       16.6ms |       0.07ms | same              |
| Task sub-agent children (`probe roster-view`) | 20.4, 30.3ms | 0.06, 0.06ms | same              |
| TUI start under `roster-view`                 |       66.9ms |       0.06ms | same              |

The agent host loading the TUI's session (a load, not a creation) still walks: 123.6ms control,
28.8ms patched, in its own process.

`src/patch/__tests__/adopt-scan-patches.test.ts` runs the shipped lookup from the stock binary with
the seed patch against a scratch store: a seeded new transcript comes back as the same path the walk
returns, with 0 `readdirSync` and 3 `existsSync`; an unseeded session still walks. The seeded case
fails without the seed. `probe clear`, `probe first-send` and `probe highlight` pass on the patched
build.

### What sits between `first_paint` and `input_mounted`

With the early shell, `App` renders `null` until `useDeferredValue(!u2&&!p2)` flips, then mounts the
chat screen. Logged per run on 1.28.0 (patched and control, n=4 each): the auth check (`uD`) and the
IDE extension check settle within 10ms of `first_paint`; the pre-created session
(`X1.ensureCurrentSession()`) resolves 40 to 85ms later; its `.then` (`initializeSession`, file
snapshot service start, which parses `~/.factory/snapshots/.index.json`, 2.5MB) is followed by an
App re-render 40 to 60ms on, and `input_mounted` 25 to 40ms after that. So the input waits on
session creation, not on a subprocess or the network, in a quiet spell.

**Feature flags are not that wait.** `createSessionWithIdInternal` first awaits
`ensureFeatureFlagsSettled` (a race of the flag fetch against 2000ms). A build that logged it, run
from a scratch home (`FACTORY_HOME_OVERRIDE`, a stub API through `FACTORY_API_BASE_URL`, a fake
`FACTORY_API_KEY`) whose `/api/feature-flags` either answered or never answered, saw it settle in
0ms in every run: the startup bootstrap has settled the flags by then. The wait that a stalled flag
fetch does cause sits before paint, in the bootstrap's `feature_flags_warm` phase, and only when no
matching flag cache is on disk (`~/.factory/cache/feature-flags.json`; with one, the flags load from
it at once and refresh in the background):

| Scratch home                              |                   Paint |                                                     `input_mounted` |
| :---------------------------------------- | ----------------------: | ------------------------------------------------------------------: |
| no cache, flags answered (n=2)            |               5.3, 3.1s |                                                         3.07, 3.07s |
| no cache, flags never answered (n=4)      | 13.0, 13.0, 13.0, 13.2s | 13.00, 13.23s (last two; the first two runs stopped watching at 9s) |
| cache on disk, flags never answered (n=3) |       3.07, 3.06, 3.04s |                                                   3.06, 3.05, 3.04s |

Droid's own log names the phase: `feature_flags_warm` `durationMs: 10069`, ending in
`Failed to fetch feature flags, using default values`; the budget is `j=1e4` in the flags module.
The scratch home's ~3s baseline is the setup, not the flags. So a user on a dropped connection waits
about 10s with no app on screen only on the first launch, or after the account or org changes (the
cache must match the principal); every later launch reads the cache. The real cache exists and was
last rewritten today, so the ~260ms of sample-less time in the earlier loaded run is not the flags;
it stays unexplained.

### Open items

- Sub-agent children still run the adopt check, 20 to 44ms each, for an ID their parent minted.
  Skipping it means trusting a claim that arrives over JSON-RPC, so it stays.
- The agent host's load of the TUI's own session walks the store in cloud sync (28 to 124ms), off
  the TUI's main thread.
- `readdirSync` of `~/.agent-browser` (1,984 stale `*.target`, `config` and `lock` entries) in the
  agent-browser socket cleanup, ~7ms before paint. Grows with leftovers, not sessions.
- `readPersistedIndex` (~11ms) is the file snapshot eviction index, `JSON.parse` plus a zod parse of
  2.5MB, not the session index.
- The store itself (`ls ~/.factory/sessions`, 2026-12-07): 6,871 project folders, 2,748 for
  `/private/tmp` paths and 2,648 for `/private/var/folders` paths; 2,506 are empty, and 4,729 were
  made in November. The largest groups are `mot-work` scratch runs (about 1,400),
  `ovrdroid-task-ab-*` (367), `ovrdroid-stale-edit-*` (210) and `ovrdroid-stacked*` (134). The
  probes deleted the sessions they created but left the project folder behind; they now remove it
  once it is empty (`src/probe/owned-sessions.ts`). Every walk the two patches leave in place
  (loads, resumes, outside IDs) still scales with this count.
- Later on 2026-12-07 every project folder for a `/private/tmp` or `/private/var/folders` path was
  deleted (4,244 folders, 3,826 of them with transcripts, 0.5GB), leaving 551 folders. Reading the
  root and every project folder with `readdirSync` went from a median of 105ms to 50ms (21 runs
  each, warm cache).

## Droid 1.3.0 copy check, 2026-11-04

darwin-arm64, patched digest `6e038377039f`, Bun 1.4.3. Stock and patched copies sit together in
`/tmp/ovrdroid-update-1.3-bin/` as `droid.orig` and `droid`; timing probes ran serially. Commands:
`probe ab -r 24`, `probe typing-start -r 10`, each with stock then patched. Typing-start makes its
own side-by-side copies.

| Measure                     |   n | Stock median | Patched median | Paired mean difference, 95% CI |
| :-------------------------- | --: | -----------: | -------------: | :----------------------------- |
| App paint, no typing        |  24 |        424ms |          375ms | -54.4ms, -109.7 to 0.9         |
| App paint, keys every 25ms  |  10 |        854ms |          804ms | -131.9ms, -307.2 to 43.4       |
| App paint, keys every 100ms |  10 |        639ms |          562ms | -95.5ms, -255.3 to 64.3        |

All pass the regression checks; none resolves a speed difference. Quit likewise does not resolve a
difference (-16.8ms, CI -40.8 to 7.3). `typing-start --check-borders` passes the first shell,
typing, resize to 100 columns and app handoff, preserving `startup-border` without submitting it.

## The early input shell and the real app frame

Droid 0.245.0 draws an early input shell (`startEarlyInputShell`, startup boundary `shell_paint`)
about 80 to 100ms after spawn: logo, tip and a boxed input (stock uses `╭│╰`), no footer, written
without synchronized output. The real app frame arrives later and is the first output that contains
`\e[?2026h` (synchronized output start). The shell is off under `--resume`.

Until 2026-10-21 `probe ab` and every probe that waits for paint matched `╰`, so they timed the
shell. A startup regression anywhere after ~100ms was invisible to `ab`, and probes that type at
paint typed into the shell. `paintDetector` in `src/probe/launch.ts` now reports paint only once a
`\e[?2026h` has been seen and a whole input box follows it (same chunk or later; the sync start can
arrive in a chunk of its own).

Since Droid 1.1.0 the patched build draws no corners or sides on that box (`copy-select-*`), so `╰`
no longer marks it. The detector now looks for the box itself, in either shape: stock is a `╭` line,
a `│ >` row and a `╰` line; patched is a `─` or `━` rule, a `  >` row and a second rule. Whatever
reads the box goes through `src/probe/input-box.ts`. Checked on a stock and a patched launch
(120x40, saved trimmed as `src/probe/__tests__/app-frame-*.fixture.json`): the shell chunks never
count, and both builds count in chunk 13 of the capture, the chunk where the old `╰` match fired on
stock (the old match never fires on the patched capture).

On Droid 1.2.0, `copy-select-early-input-flat` also flattens the separate manual shell renderer:
four corners become `─` and both side cells become spaces. Layout, wrapping, cursor placement and
the Windows-like branch stay unchanged. Initial paint, typing redraws and resize use this same
renderer; the shell still accepts input immediately and hands its draft to the full app. The shell
has no model/footer data yet, so this matches input borders, not the entire startup screen.

Checked 2026-11-04, Droid 1.2.0, one border check per build:

```bash
bun run probe typing-start ~/.local/bin/droid ~/.local/bin/droid --check-borders
bun run probe typing-start ~/.local/bin/droid /tmp/ovrdroid-input-border.AFnu9W/droid --check-borders
```

The previous installed digest `66a5dc7925db` failed at the first shell (rounded). Candidate
`34742133feaa`, Bun 1.4.3, passed first shell and typing at 120 columns, then resize and app handoff
at 100 columns, preserving `startup-border` throughout. No prompt was submitted.

`probe ab` on 2026-10-21, Droid 0.245.0, time to the real app frame in ms, paired and interleaved,
load average 3.5 to 7 (22 other Droid sessions open):

| Where the binaries sit                             | n   | Stock median | Patched median | Patched - stock, paired       |
| -------------------------------------------------- | --- | -----------: | -------------: | ----------------------------- |
| `~/.local/bin` (`droid.orig`, `droid`), 79 entries | 12  |          363 |            333 | -25.5ms, CI -38.6 to -12.3    |
| `/tmp/odbin`, a copy of `~/.local/bin`'s names     | 12  |          357 |            333 | -27.1ms, CI -42.9 to -11.2    |
| `/tmp` itself, 3480 entries                        | 10  |          731 |            335 | -402.7ms, CI -417.6 to -387.7 |

The installed `~/.local/bin/droid` was an older patch digest (watchers on a 400ms timer); the
`/tmp/odbin` and `/tmp` rows use the current build (`settings-watch-after-paint`). Stock is a copy
of `/tmp/droid-test.orig`, byte-identical to `~/.local/bin/droid.orig`. Where users run Droid, the
patched build gains ~25ms. The ~400ms gap in `/tmp` is stock's pre-paint watcher crawl run from a
crowded directory (next section); the patched build moves that crawl after paint, so it does not
care where it sits. Quit time shows the same effect: from `/tmp`, patched quit 109ms faster (CI 38
to 180); from `~/.local/bin` the difference was not resolved.

An earlier table here (`-r 8`, stock 762, patched 332) was taken from `/tmp` and overstated the gain
by about 16 times.

## The binary's directory sets the price of every `fs.watch`

On macOS each `FSEventStreamStart` costs time in proportion to the number of entries in the
directory holding the **running executable**. The watched paths and the working directory make no
difference, and a symlink costs what its target's directory costs. Measured 2026-10-21, Darwin
24.6.0, 60 watches on plain files, ms per call:

| Executable's directory | Entries | Bun 1.4.2/1.4.3 `fs.watch` | C `FSEventStreamStart`+`Stop` |
| ---------------------- | ------: | -------------------------: | ----------------------------: |
| `/tmp/odw/sub`         |       1 |                       0.45 |                          0.35 |
| `/tmp/odw/n1500`       |    1500 |                        1.7 |                             - |
| `/tmp/odw/n3400`       |    3400 |                        2.9 |                           3.2 |
| `/tmp/odw/n6000`       |    6000 |                    4.3-5.2 |                       5.0-5.8 |
| `/tmp`                 |    3480 |                        4.1 |                       4.6-5.0 |

The cost is linear in the entry count; an earlier note that it was not monotonic did not hold up. A
30-line C client shows the same scaling, so the cost sits in `fseventsd`, not Bun. Bun makes it
worse: `FSEventsLoop::schedule` rebuilds the whole stream for every new watcher and holds the loop
mutex through `FSEventStreamStart`, so N synchronous `fs.watch` calls wait for N restarts in a row
(`sample` shows the JS thread in `os_unfair_lock_lock_slow` while the CF thread sits in
`FSEventStreamStart` -> `f2d_register_rpc`). Stock's ~110-path crawl therefore costs ~60ms from a
small directory and ~400ms from `/tmp`. A Bun issue draft is in `/tmp/bun-fswatch-issue.md`, not
filed.

Quit pays it too: on Droid 0.247.0 (2026-10-22, `probe ab -r 12`) stock quit in ~117ms from a
one-entry directory and ~269ms from `/tmp`. A patched build in `/tmp` against stock in a small
directory read as a 118ms quit regression and a 232ms resume regression; side by side in small
directories the patched build was faster on both.

Measure startup with both binaries in the same directory, and in a small one or `~/.local/bin`.
`probe typing-start` copies both into one fresh scratch directory for this reason, and the gate runs
every check on the clones it places side by side in its scratch HOME. `probe ab` measures binaries
where they are, so pass it two paths in the same directory.

## Probe sessions start only once Droid has loaded the org policy

Every probe that launches Droid waits for its ledger's SessionStart (or SessionEnd) hook before it
presses Ctrl-C, so it can delete the session afterwards. Droid paints first, and only then starts
the agent that creates the session: `connectOnce` in the in-process agent host awaits
`waitForOrgSettingsHydration`, which fetches the organization policy from the Factory API with a 15s
timeout (`JC=15000` on 0.245.0). The hook fires ~20ms after
`[Daemon] Hosting Droid agent in process` in every run logged.

So how late the hook arrives depends on the network, not on the machine or the binary's directory.
On 2026-10-21 it arrived 0.5 to 1.2s after spawn in good spells and 2 to 17s in bad ones, with Droid
logging changelog and feature-flag `TimeoutError`s at the same moments. With every Factory request
sent to a proxy that accepts and never answers, it arrived at 17.3s after spawn in 4 of 4 runs,
stock and patched alike. The probe used to give up at 15s and failed with "Droid ran neither the
probe's SessionStart nor its SessionEnd hook within 15000ms". Every `probe ab` failure reported that
day was this, whichever binary or directory it named: the same pairs passed when re-run in a good
spell. `START_HOOK_BOUND_MS` is now 30s, and `probe ab` passes against the dead proxy. The first
keypress after paint was slow on the patched build at the time: four runs per build of the
`measureTails` press sequence, started 700ms after paint, put the first echo's first byte at 6 to
60ms on stock (last byte up to 195ms) and 188 to 462ms on the patched build (every run), against 2
to 14ms for every later key. The cause was the 400ms watcher timer, and
[`settings-watch-after-paint`](#shipped-settings-watch-after-paint) now starts the watchers at the
app frame instead (see there for the cause and the new readings). The first echo trial keeps its
700ms quiet window.

## Summary

- Stock paints in ~600ms on a quiet machine. The two largest shipped startup wins are the settings
  watcher delay (89ms) and the original zod fix (47 to 80ms on 0.218.1, since replaced, see
  [zod.md](zod.md)).
- The pinned newer Bun build is worth more than either (173ms, see `AGENTS.md`).
- Only ~40% of time to paint is CPU. The rest is waiting on the keychain and file I/O. No CPU
  optimisation touches that 60%.
- Several things that look like big costs in Droid's own trace are not costs at all. Stub before you
  believe a phase duration ([method.md](method.md)).

## CPU against waiting

From `probe cpu` on stock, cut at paint: 1420 samples at a 0.41ms median period, 587.9ms of CPU in a
1400.8ms window. So roughly 40% of the time to paint is CPU.

## Shipped: `settings-watch-after-paint`

`SettingsManager.enableWatching()` ran before paint. It walks seven collections of settings sources
and calls `startWatching()` on each, and each one creates `fs.watch` handles and crawls its tree
(chokidar, one handle per skill folder and command file, ~110 paths on this host). The crawl is one
synchronous burst: 93.7ms of CPU on 0.218.1, the largest pre-paint item, 50 to 100ms on 0.245.0, and
~400ms when the binary sits directly in `/tmp`
([the binary's directory](#the-binarys-directory-sets-the-price-of-every-fswatch)).

The patch sets the `watchingEnabled` flag at once and defers only the `startWatching()` calls until
the app's first frame has reached the terminal. Three patches share two globals:

```js
// chunk with SettingsManager (cqh3epz0 on 0.245.0)
enableWatching(){if(this.watchingEnabled)return;this.watchingEnabled=!0;let $ODgen=this.$ODgen=(this.$ODgen??0)+1,$ODdone=!1,$ODgo=()=>{if($ODdone||this.$ODgen!==$ODgen)return;$ODdone=!0,this.$ODwatch()};if(globalThis.$ODpainted)return $ODgo();(globalThis.$ODafterPaint??=[]).push($ODgo),setTimeout($ODgo,2500).unref?.()}$ODwatch(){if(!this.watchingEnabled)return;this.watchingEnabled=!0,
// early input shell, where it hands the terminal to the app (31wcg22t)
n=r.write(`${je.SYNC_OUTPUT_START}${t}${e}${je.SYNC_OUTPUT_END}`);if(!globalThis.$ODpainted)globalThis.$ODpainted=!0,setTimeout(()=>{for(let $ODgo of globalThis.$ODafterPaint?.splice(0)??[])$ODgo()},0);if(d=!1,s=0,m=!0,
// Ink, for runs without the shell such as --resume (a2jqw7fx)
renderInteractiveFrame(e,i,l,r){if(this.options.stdout===process.stdout)if(!globalThis.$ODpainted)...;let E=l!=="",
```

**Where "painted" is.** With the early shell, Ink renders into the shell's `PassThrough`
(`prepareForAppRender`), not the terminal. The shell buffers those frames and writes the app's first
whole frame itself, wrapped in `\e[?2026h`, once the app has committed (`markAppRenderCommitted`)
and caught up with the draft; that `r.write` is what the terminal sees as the app frame. Ink's
`renderInteractiveFrame` runs ~110 to 190ms earlier, into the buffer (logged 2026-10-21: first Ink
frame at 45977ms, terminal sync frame at 46118ms), so hooking Ink alone starts the crawl before
paint. The Ink hook therefore fires only when Ink writes to the real `process.stdout`. Starts are
drained on a zero timer, after the frame write. A run that never paints (`droid exec`) starts them
at the 2.5s fallback.

Four details make it correct:

1. **The flag is set at once.** Sources read the flag when they are built:
   `this.folderFactory(this.folderPath, this.watchingEnabled)`, and the constructor starts watching
   only if that flag is true. Sources are built lazily, so a patch that leaves the flag false during
   startup creates sources that never watch. Three earlier attempts broke on this.
2. **The `$ODwatch()` guard and the generation.** `disableWatching()` can run before paint
   (`McpService.withTargetedOperation`, `stopWatching()`, `resetInstance()`). The guard keeps a
   disabled manager stopped; the per-call generation means a disable and enable before paint starts
   the watchers once, not once per closure.
3. **After paint, start at once.** A manager enabled after paint starts immediately, as stock does.
   This is what the 400ms timer got wrong (next section).
4. **`.unref?.()`.** The fallback timer must not hold the event loop open. `--version` exits in
   0.10s.

### Why the watchers started twice with the 400ms timer

Logged on 2026-10-21 with stack traces (`startWatching`/`stopWatching` of the settings folder,
`enableWatching`, `disableWatching`): a second `SettingsManager` is created after paint
(`initializeWithManager` from `_createSessionImpl`) and enabled at once, and ~5ms later plugin sync
calls `refresh({scope:"paths"})` (`refreshSettingsForSync`), which `reset()`s the first manager's
sources. Folders are shared per path with a subscriber set and stop when the last subscriber leaves.
On stock the second manager's sources already subscribe, so `~/.factory` stays up. With the 400ms
timer the second manager's starts were deferred, so `~/.factory` lost its last subscriber, stopped,
and was rebuilt with a full second crawl, and the second manager's own deferred starts ran 400ms
later, right where the first key after paint lands. Starting at once after paint makes the log match
stock: `~/.factory` starts once. Stock itself re-crawls the agent folders (`~/.agents`, 106 files,
and the repo's `.agents`) after that `refresh`; that is stock behaviour and is left alone.

### Readings, 2026-10-21

Droid 0.245.0, all binaries in `/tmp/odfix/` (stock copied from `/tmp/droid-test.orig`, fixed and
the 400ms build from `probe build`), interleaved, app paint = `? for help` on screen, ms from spawn:

| Typing during startup | n   | Stock median | Fixed median | Fixed - stock, paired          |
| --------------------- | --- | -----------: | -----------: | ------------------------------ |
| none                  | 10  |          346 |          336 | -12.6ms, CI -16.6 to -8.6      |
| a key every 25ms      | 9   |          765 |          746 | -14.1ms, CI -37.2 to 9.0 (n/s) |
| a key every 100ms     | 20  |          678 |          448 | -166.9ms, CI -263.3 to -70.6   |

Typing paint is dominated by the shell's input-idle gate (500ms after the first key), not the
watchers; the 100ms row is bimodal on both builds. The 400ms build read 737 (25ms) and 333 (none).
With the binaries directly in `/tmp`, no typing, n=5: stock 716 to 745, fixed 328 to 342, so the
~700ms stock figure in `probe ab` against `/tmp/droid-test.orig` is mostly the `/tmp` crawl cost.

CPU profile of a 25ms typing run (`BUN_OPTIONS=--cpu-prof`, n=2 per build): fixed has no
`_watchWithNodeFs` samples before paint (69 and 95 after); stock has 32 and 44 before paint (115 to
197ms); the 400ms build has 30 and 40 before paint (481 to 554ms).

First keypress after paint (`measureTails`, 700ms quiet then one key, n=5): from `/tmp/odfix/`, the
first echo's first byte took 3 to 11ms on stock and 3 to 8ms on fixed. From `/tmp` directly, where
each crawl costs ~400ms: stock 6 to 89ms, fixed 7 to 39ms in three runs and 365 and 471ms in two,
the 400ms build 347 to 614ms in every run. The residual in `/tmp` is the moved crawl plus stock's
agent re-crawl both landing after paint.

Behaviour test: with `FACTORY_HOME_OVERRIDE` pointing at a scratch home (copy of `settings.json`,
the `auth.v2.*` files linked), create `.factory/commands/zq.md` 1.5s after paint, type `/zq`, and
require its description in the menu. Fixed and stock pass; a build whose `enableWatching` returns
early fails. The logging build showed one settings-folder start. Getting the test to fail on stock
first, on 0.218.1, took four fixes: a real profile (a fresh home lands on the login screen), keys
~40ms apart, a short name (the menu filters fuzzily), and matching the description rather than the
typed name, which the input box echoes.

The attempts that failed:

| Attempt                                         | Paint                   | Behaviour |
| :---------------------------------------------- | :---------------------- | :-------- |
| `setTimeout(...,0)` around the call             | not resolved            | fine      |
| Hold a closure, release it at `first_paint`     | watcher still pre-paint | fine      |
| Hold a closure, release it at `input_mounted`   | watcher still pre-paint | broken    |
| Set the flag, defer the starts 400ms            | -89.2ms on 0.218.1      | verified  |
| Release at Ink's first `renderInteractiveFrame` | crawl still pre-paint   | fine      |

The 400ms timer shipped until 2026-10-21. It fired inside the typing window (the shell holds
deferred startup until input is idle) and deferred the post-paint second manager, causing the double
start above.

## Where the CPU goes before paint

From the same profile split at paint (paint at 1017ms on a loaded run):

| Frame                                  |    CPU | What it is                                      |
| :------------------------------------- | -----: | :---------------------------------------------- |
| `watch` / `FSWatcher` under `fs/watch` | 93.7ms | Settings watcher crawl, now moved after paint   |
| `spawnSync` under `commandExists`      | 18.3ms | A blocking `which` probe                        |
| `memoryUsage`                          | 10.4ms | Repeated `process.memoryUsage()` calls          |
| `Collator`                             |  9.3ms | Intl collator construction                      |
| Zod schema construction                |  7.9ms | What was left after the original zod fix        |
| `JSON.parse` under `loadFromDisk`      |  6.8ms | Parsing the session index (4.67MB on this host) |

After paint and before the first key, 179.5ms of CPU runs. The largest items are the session-index
scan (`readdirSync` under `refresh`, 28.8ms over 13,174 session files) and its buffers (15.8ms).
That scan already runs after paint, so deferring it gains nothing.

Every startup number here was taken on a machine with 13,174 sessions in 504 directories. The
session-index share grows with that count.

## Module evaluation

3817 modules evaluate before paint, for 184 to 205ms in total. 3779 of them cost under 1ms each and
add up to ~89ms. The largest single body is 9.7ms (highlight.js registering languages). No single
module in the tail is worth touching. Only shipping fewer modules moves it, and that is upstream.

The first pass reported 153ms across 156 modules, because the dump dropped every body at or under
0.2ms.

On 1.28.0 (2026-12-07) `probe modules` reports 574 modules. Since the split-chunk layout (0.220.0)
most module bodies run at chunk top level, outside the two wrappers the probe times, so the 3817
figures above describe the older layout and the probe now covers only lazily wrapped modules.

## Null: the settings phases are not work

`settings_local` lasts 121ms, but it only brackets awaits: credentials storage, keytar, dotenv and
telemetry init, plus the terminal probes and the keychain read nested inside it.

| Test                                   | Result           | Meaning                          |
| :------------------------------------- | :--------------- | :------------------------------- |
| Run from depth 18 against depth 2      | -2ms, CI -26..22 | Folder depth does not matter     |
| `FACTORY_AIRGAP_ENABLED=true`          | 12ms, CI -4..28  | Network is already off this path |
| Folder-discovery walk deleted entirely | -3ms, CI -14..7  | The walk costs nothing           |

The walk stops at the Git root and only `stat`s `.factory`, `.agents` and `.agent` at each level.

## Null: the terminal probes are not on the critical path

The truecolor probe, the kitty probe and terminal-appearance detection run in series, and render
awaits the end of that chain. That reads like a 112ms stall. Replacing the whole chain with a
constant made paint **15.8ms slower** (n=14, CI 2.3 to 29.3), so the chain overlaps other work. Only
`kitty-probe-timeout` matters here, because a timeout fires when the terminal sends no reply.

## Small experiments

Measured before the leaked-environment fix ([method.md](method.md)), 72 samples per arm, control is
the patch set of that time:

| Experiment                             | Saving | Verdict               |
| :------------------------------------- | -----: | :-------------------- |
| `lazy-highlight-languages`             |   12ms | real, small, not kept |
| `skip-sandbox-ensure`                  |   11ms | real, small, not kept |
| `ensure-built-in-droids-no-block`      |    3ms | noise                 |
| `ink-maxfps-60`                        |    0ms | noise                 |
| `defer-resource-monitor-terminal-caps` |   -1ms | noise                 |
| `defer-tools-module`                   |   -5ms | noise                 |
| `defer-cloud-session-defaults`         |   -5ms | void: env disabled it |

`defer-cloud-session-defaults` is void. The leaked `FACTORY_DISABLE_SETTINGS_PERSISTENCE=true` made
that code return before doing any work, so the experiment could only ever measure zero.

## Open items

- A residual ~44ms of `fs.watch` still runs before paint with the watcher patch, so at least one
  watcher starts outside `enableWatching`.
- `commandExists` runs a blocking `spawnSync("which", ...)` before paint for 18.3ms. `Bun.which` or
  a cached lookup would remove it.
- Re-run `defer-cloud-session-defaults` in a clean environment.
- The 64ms untraced gap at 392 to 457ms has no known owner.
- Re-measure against an empty `~/.factory/sessions` to split the fixed cost from the part that grows
  with session count.
- The harness answers four terminal queries, but stock 0.218.1 sent three. The DCS truecolor query
  is skipped when `COLORTERM=truecolor` is inherited, so a clean environment may add a probe.

## Typing during startup: `probe typing-start`

`probe typing-start [-r N] [--gaps 25,100] <stock> <target>` answers whether keys typed while Droid
starts delay the real app frame. Droid's early input shell holds deferred startup work back until
input is idle (100ms quiet, capped 500ms after the first key), so a patch that moves work to after
paint can land that work in the typing window. `probe ab` never types and cannot see it.

Each run spawns the build, waits for a complete round or flat input box before any sync frame,
writes `/` then backspace every gap ms until the app frame (`paintDetector`), then exits as `launch`
does. It reports shell paint and app paint in ms from spawn and how many key pairs were typed. Runs
are paired and interleaved per gap; the probe fails when the target is slower than stock with
confidence, Bonferroni-corrected across the gaps. It also fails if the app never paints within 20s
or paints with no shell to type into.

`probe typing-start <stock> <target> --check-borders` checks only the target, without submitting a
prompt: the first shell, pre-handoff typing, a 120-to-100-column resize and the app handoff must all
have flat input borders. It fails if handoff happens before those early redraws are captured.

Both binaries are copied into one fresh scratch directory under the temp dir and measured from
there: each `fs.watch` costs in proportion to the entries in the binary's directory (~10 times more
directly in `/tmp` than in a small one), so measuring the two from different directories would bias
the comparison. The copies are deleted afterwards.

First reading, 2026-10-21, Droid 0.245.0, `-r 4`, stock `/tmp/droid-test.orig` against the patched
`/tmp/droid-test` (the build at the time, not a verdict on any patch):

| Gap   | Stock app paint (median) | Patched (median) | Paired difference                 |
| ----- | -----------------------: | ---------------: | --------------------------------- |
| 25ms  |                    786ms |            767ms | -21.1ms, CI -41.2 to -1.1         |
| 100ms |                    477ms |            623ms | +57.5ms, CI -496.2 to 611.1 (n/s) |

At 100ms the gap sits on the idle threshold, so app paint is bimodal: some runs paint at ~370ms (the
quiet window opened between two keys) and others at 600 to 800ms. Both builds do this, so a 100ms
reading needs many more runs than four to resolve anything below a few hundred ms.
