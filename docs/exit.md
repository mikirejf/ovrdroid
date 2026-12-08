# Exit: the shutdown flush deadline

Measured on Droid 1.29.0, darwin-arm64, Bun 1.4.3, 2026-12-08, load average about 8.5 on 10 CPUs.
Droid's shutdown runs its steps under one deadline. Stock sets it to 1000ms; the
`shutdown-flush-deadline` patch (`src/patch/patches.ts`) sets it to 10ms.

## Which exits wait for it

The TUI's normal quits do not. `/quit`, Ctrl+C twice, and Ctrl+C once startup has finished end in a
handoff stage of about 48ms and never read the deadline: 42 to 53ms from shutdown start to exit on
both builds.

Two exits still wait the full deadline on stock:

| Exit                                    | n   |       Stock | Patched | Shipped set without the patch |
| :-------------------------------------- | --- | ----------: | ------: | ----------------------------: |
| `droid exec` after one turn, stub model | 7   |      1537ms |   635ms |                        1567ms |
| `droid exec --help`                     | 7   |        37ms |    33ms |                          33ms |
| Ctrl+C 150 to 300ms into TUI startup    | 1-5 | 1004-1034ms | 76-78ms |                       not run |

Times run from shutdown start to the final `process.exit`, medians, the binaries interleaved. `exec`
never hands off, so after a turn stock spends the whole 1000ms on four telemetry exports to Factory
(customer telemetry, product metrics, OTel traces, CLI telemetry), the last of them cut off.
`exec --help` has nothing to flush. Ctrl+C early in startup lands after the signal handlers exist
and before the handoff loads; stock hit that window in 3 of 10 runs, the patched build in 6.

The patch gives every step a zero wait, so telemetry still pending at exit is dropped, not sent.

## How it was measured

A throwaway `probe build --extra` patch set logged each read of the deadline with the branch taken,
and each shutdown step's name and duration, to a JSONL file. A scratch driver ran each exit against
a local stub model. The scripts were not kept; the deadline's value itself is covered by
`src/patch/__tests__/core-patch-drift.test.ts`.
