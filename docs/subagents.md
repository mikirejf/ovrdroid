# Subagents and machine memory

Measured on Droid 0.238.0, 2026-10-10 and 2026-10-11. The question: what does a subagent cost, and
would running each one as its own process be lighter? Load average was 40 to 200 on 10 cores, so CPU
numbers are noisy and n is small. Memory numbers are steadier.

## Summary

- Subagents run **inside the parent TUI process**, because the `shared_process_agents` flag is on
  for this account (cached in `~/.factory/cache/feature-flags.json`).
- Separate processes are heavier. A patch that forced them was built, measured and dropped.
- In the earlier measurements below, the parent's higher footprint after subagents ended was not a
  leak. Saved helper previews had a separate lifecycle bug, fixed below.
- What fills the machine is orphaned dev servers, not subagents.

## How subagents run

`Sc()` picks the host. With `SharedProcessAgents` on, the in-process host builds a fresh runtime
scope per subagent with 44 services (settings, the MCP hub, skills, the droids catalog, the tool
registry, the session services) and tears it down when the subagent ends. With the flag off, each
subagent would be a `droid exec --input-format stream-jsonrpc` child.

All in-process subagents share the parent's JS thread, so the parent's event loop is where their
cost adds up.

Droid 1.9.0 removed nested delegation: Task lineage depth is fixed at 1, so subagents cannot launch
subagents. The daemon session cap is stock's `maxDaemonSessions`, default 50. The `nesting-*`
patches were deleted with nested delegation.

## Fixed: reading finished helpers must not reopen their runtimes

Investigated 2026-11-04, reported on Droid 0.251.0 and still present in stock 1.2.0. In session
`7fbbe3b8-c06a-45da-bd61-55eed7d04317`, the log recorded six active descendants at 2026-11-03
23:12:49 UTC, but 49 registered helper runtimes at 23:12:56. Together with the parent they filled
the in-process host's hard limit of 50. The working-helper count in the UI was not the number of
occupied host slots.

The session roster reads saved replies for finished helpers through `daemon.get_session_messages`.
The client ran `ensureSessionLoaded` before that read, reopening a full runtime when the helper was
known but unloaded. The TUI disables inactivity cleanup by default, and evicting the UI's cached
session does not close the runtime. Preview reads could therefore leave finished helpers occupying
slots indefinitely. The daemon's history handler already reads the saved transcript directly and
does not need a running agent.

Droid 1.31.0 fixed this upstream: the client's before-request hook now only waits for a load already
in flight before `daemon.get_session_messages` and never starts one, so the patch that skipped the
load was removed.

`probe history-preview <binary>` finishes stub-model helpers, opens their roster previews and checks
the process's log for runtime reloads, which stock 1.31.0 no longer makes. It requires a saved reply
to appear and hosting logs to be present, so an unexercised run cannot pass. It makes no paid model
calls.

On copied Droid 1.2.0 binaries with the same existing patch set, the control reopened all three
completed helpers when their saved replies appeared. With the history exemption, the same probe
showed the saved replies and reopened none. Both runs confirmed that hosting logs were captured from
the tested process. The probe explicitly enables in-process hosting and expands the Done group,
rather than relying on feature-flag defaults or accepting a collapsed roster as a pass.

The rebuilt copy also launched and rendered its lazy-loaded JavaScript highlighting. The highlight
probe now supplies its code block through the existing local stub server, so this required smoke
check no longer spends model credits.

Running sessions need a restart after installing the fix to release runtimes already reopened by the
old code. No task-store deletion is needed.

## In-process is lighter

Sleeping subagents, peak footprint of the whole process tree:

| Subagents | Host       | Peak tree footprint | CPU                    |
| --------: | :--------- | ------------------: | :--------------------- |
|        10 | in-process |              +308MB | 9.9 cpu-seconds        |
|        10 | processes  |              +930MB | 13.7 cpu-seconds       |
|         4 | in-process |      +112 to +228MB | 5.2 to 5.8 cpu-seconds |
|         4 | processes  |             ~+700MB | 8.6 to 9.7 cpu-seconds |

Each child process pays for its own runtime. Stock already picks the lighter host, so the
`subagent-process-host` patch was dropped.

## Working subagents load the parent lightly

Each subagent reads 4 files and writes a summary:

| Subagents | Parent CPU while running | Event loop busy |  Worst stall |
| --------: | -----------------------: | --------------: | -----------: |
|         4 |   11.4 to 12.8 cpu-s/min |     2.5 to 6.4% | 154 to 263ms |
|        10 |   11.0 to 13.0 cpu-s/min |        4 to 10% | 244 to 799ms |

With 10 subagents the parent averaged 0.13 cores. The busiest 5 seconds were the spawn burst at 0.80
to 0.85 cores. Each spawn also adds a ~30 to 80MB spike.

## Shipped: the task store patches

`~/.factory/state/task-invocations.json` is shared by every Droid. Stock never prunes it and
rewrites it synchronously several times per subagent. Each rewrite:

1. Takes a lock, then reads and parses the file.
2. Validates it.
3. Pretty-prints it.
4. Writes a temp file, copies the old one to `.bak`, and renames.

At 2.8MB and 2,580 entries one rewrite took ~83ms on the parent's thread. At 0.44MB compact it took
~2ms.

- `task-store-prunes-old-invocations` drops entries older than 48h that are not pending or running.
- `task-store-writes-compact-json` writes without indentation.

Two losses: `WaitFor` on a task older than 48h finds no such job, and undelivered background
completions older than 48h are not replayed. With the store already small, an A/B showed no CPU or
lag difference (n=2 per arm). The patches keep the store from growing back. They are not a measured
speed-up.

## Shipped: a subagent's steps in the detailed view

The detailed view (Ctrl+O) reads a direct subagent's steps live from the session store. Stock reads
the tool's progress updates, which stay empty for a foreground Task, so stock shows
`Initializing...` for the whole run.

Until Droid 1.9.0 the same patch file also drew a subagent's own subagents (a grandchild's latest
step under the child's, and a Task box that grew to 4 rows). 1.9.0 removed nested delegation, so
those patches were deleted and only the detailed-view steps remain.

## Shipped: the model in the 0.244 sub-agent lists

0.244.0 shows sub-agents in two places. The session roster opens with ↓ from the
` N droid working   ↓ to view` line under the prompt. The droids view opens with Alt+S, but only
when the `droids_view` feature flag is on, and it is off on our account. Both draw rows with the
same renderer, and neither shows a model.

The roster lists the session's direct children, which since Droid 1.9.0 are the only subagents there
are. `session-roster-patches.ts` adds each child's model and effort to its row.
`droids-view-patches.ts` adds a `model (effort)` chip to the shared row and fills it from the loaded
store, or from the session's saved settings file when it is not loaded. `probe roster-view` checks
two sibling droids both show with their chips, with the flag off.

## Shipped: Herdr sees a busy pane in every view

Herdr marks a pane working by matching screen text, and 0.242's `(N) sub-agents running` line is
gone. Screen text cannot cover the ↓ roster, Ctrl+O or the droids view anyway. Stock's own OSC 9;4
progress writer is dead in 0.244: the agent runs in an in-process scope whose stdout is a no-op.

`busy-signal-patches.ts` writes `ESC ]9;4;3` from the UI while the current session's turn runs or
any of its sub-agents runs, under Herdr or Ghostty, and `ESC ]9;4;0` 1.5s after both go idle. The
delay hides the 0.5s idle gap when a sub-agent finishes and the parent wakes, which would otherwise
play Herdr's done sound. The dotfiles' Herdr `droid.toml` matches `^4;3` on `osc_progress` below the
blocker rules. `probe busy-signal` records the payload timeline.

## Shipped: running agents follow a rewind

Measured on 0.240.0 with `probe rewind`, which holds two background agents in a stub model while it
rewinds past the second one's turn.

A rewind forks the chat into a new session. Stock left every running background agent with the old
session. The new chat's footer showed no working droid, `TaskOutput` (part of `WaitFor` since Droid
1.40.0) said `No task found`, and the completion notice and token count went to the old session,
which nobody had open any more. Droid runs the TUI, its sessions and their subagents in one process,
so no part of it held a stale id: the task store (`~/.factory/state/task-invocations.json`) still
named the old session as the parent.

`rewind-patches.ts` hands the agents over in `handleExecuteRewind`, the one place every rewind runs:

1. It moves the store records whose agent still runs in the background and whose Task call the new
   transcript kept. A call the rewind cut away stays with the old session.
2. It tracks the child again under the new session, so the completion notice goes there.
3. It points the child's `subagent` tag at the new session through `updateSessionSettings`. The
   child's `session_start` line keeps the old id. Droid reads the parent from the store first, and
   the store keeps a record for 48 hours after the task ends.

The TUI drops the child's session state when it switches to the new chat. So when `WaitFor` finds
nothing for an id, it now loads a running background child of its own session and looks again. That
covers `wait`, `status` and `kill`. Stock had the same gap after any resume while a child ran.

Patched, the probe saw: footer ` 1 droid working` (0.244.0 dropped the `N background agents running`
counter), `TaskOutput` answered `Status: running`, the notice and the token count landed in the new
chat, and the cut agent stayed with the old chat. Stock failed the first three. On stock 0.245.0 the
kept agent's completion notice and tokens reached neither chat within the probe's wait, and not the
old chat either.

On 1.40.0 (2026-12-23) the patched probe passed, with `WaitFor` finding the moved agent. The same
build without `wait-for-attaches-moved-running-task` answered that the session has no such job. With
the `WaitFor` call taken out of the probe's steps, the moved agent's notice and tokens reached
neither chat (2 of 2 runs, and 2 of 2 on patched 1.39.0 without its `TaskOutput` call), so today
they arrive only once the new chat has asked about the agent.

## Shipped: a read-only launch keeps a working shell

Measured on 1.6.1 with `probe readonly-shell`, a stub-model session at high autonomy.

The `readonly` field on the Task tool (`task-schema-readonly-field` and its companions) launches any
droid under stock's read-only policy: no Edit, Create or Apply Patch, the `read-only` session tag,
and no skipped permissions. Stock's policy also caps the child's autonomy at low, so the child could
not run a test, a build or a scratch program. A reviewer that has to run tests was launched writable
instead, and nothing but its prompt kept it out of the repo.

Stock caps in three places. The launch calls `resolveSubagentAutonomyLevel(context, readOnly)`.
Loading a child session, which every resume does, caps again when the child's tags hold `read-only`,
and writes the result to the child's settings. Since 1.39.0 the level in force is also capped at low
on every check while the running session has the `read-only` tag, whatever its settings say. The tag
also makes permission prompts reject themselves.

`task-readonly-applies-read-only-policy` now caps at low only when the droid's own tools are
read-only, and at medium when the launch flag asked for it.
`task-readonly-child-keeps-medium-autonomy` changes the cap on load to medium, and
`read-only-session-ceiling-is-medium` the one on each check. Only Task sets the tag. A droid with
`tools: read-only` still gets low, because its launch and resume configs already carry low. The
session's own level still applies: a parent at low gives a child at low.

| Child, parent at high                 | Before                       | After                        |
| :------------------------------------ | :--------------------------- | :--------------------------- |
| `readonly: true`, launch and resume   | autonomy low, medium refused | autonomy medium, medium runs |
| droid with `tools: read-only`, both   | autonomy low, medium refused | the same                     |
| high-risk command, `Create`, all four | refused                      | refused                      |

So the flag no longer promises an unchanged repo. The child has no edit tools, but a shell command
it rates medium can write files. The field's description tells the caller to say "write only in a
temp folder" in the prompt.

A resume may repeat `readonly: true` when the child's saved session tags hold `read-only`: it then
runs as a plain resume, since the child keeps its tools. A child launched writable refuses it, with
an error that says so and points to a new read-only launch, so the flag is never silently dropped.

Not handled: a `tools: read-only` droid's child resumed after its task-store record is gone (48
hours after the task ends) under a different `subagent_type`, or after its droid file lost
`tools: read-only`, comes back at medium. Its tools stay read-only.

## Null: the memory left after subagents

After 6 subagents ended, the parent's footprint stayed ~80 to 170MB higher. A heap snapshot (which
forces GC) showed live JS heap went from 130.0MB to 131.4MB. The rest is the allocator's high-water
mark and JIT code, which the OS gets back slowly. The only new live strings are prompt copies,
~250KB in total.

## The probes

All live in `src/probe/`:

- `probe build --heap` adds `OD_HEAP` rows and a heap snapshot on `SIGUSR1` (`SIGUSR2` belongs to
  `signal-exit`).
- `probe build --lag` adds `OD_LAG`, a 50ms timer that logs stalls, at ~0.12% of a core.
- `probe sample <pid>` samples CPU and footprint of a running process.
- `probe subagents <binary> --count --work sleep|read --heap --lag` runs N subagents and records the
  cost. `probe subagents-read <dir>` turns the output into the tables above.
- `probe heapdiff <a> <b>` compares two heap snapshots.
- `probe census` lists every process by footprint and finds orphans.
- `probe rewind <binary>` rewinds while background agents run and says which chat each one belongs
  to afterwards. It runs in its own scratch folder under `/tmp`, with its droid file there.
- `probe readonly-shell <binary>` launches a `readonly: true` child, a `tools: read-only` droid and
  a writable child, resumes each with `readonly: true`, and says which of a medium-risk command, a
  high-risk one and `Create` each could run, and that the writable child's resume was refused. Stub
  model, no real calls.

## What fills the machine

One `probe census` on the 64GB Mac found 83.4GB of footprint:

| Group                                | Count | Footprint |
| :----------------------------------- | ----: | --------: |
| `droid` processes (0.52 cores total) |    34 |    11.6GB |
| `node` processes                     |   151 |    16.5GB |
| Orphaned dev processes, parent gone  |   112 |    10.2GB |
| OrbStack                             |     - |      14GB |
| VS Code plugin hosts                 |     - |     8.5GB |

The orphans were Convex local backends, Next.js dev servers alive 1.5 days, and a 16-day-old
trigger.dev server. They outlive the session that started them, because Convex and Next start
detached grandchildren that the Execute tool's process-group kill does not reach. `kill-leftovers`
in the dotfiles repo now kills them every 15 minutes. On 2026-10-11 `probe census` found 71MB of
orphans left, none of them dev servers.

## Open items

- A fix in how Droid tracks background processes would stop orphans at the source.
- Each spawn builds 44 services from disk on the parent's thread. Sharing read-only catalogs across
  subagents could cut the spawn burst. Not tried.
