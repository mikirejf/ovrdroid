# AGENTS.md

Guidance for coding agents working in this repo.

## What this is

A patch harness for the Droid CLI binary (`~/.local/bin/droid`). Droid ships as a Bun standalone
executable with its application source and precompiled bytecode embedded in a module graph. This
project extracts all of it, patches the source, rebuilds the whole binary, and re-signs it.

The goal is startup performance first. On Droid 0.245.0 (measured 2026-10-21, `probe ab -r 12`, both
binaries in `~/.local/bin`) stock draws its real app frame at ~0.36s and the patched build at
~0.33s, 25ms faster (CI 12 to 39ms). From `/tmp`, stock takes ~0.73s, because each `fs.watch` gets
slower the more entries the binary's directory has, and stock runs its watcher crawl before paint.
So measure from a small directory or from `~/.local/bin`, never straight from `/tmp`. The older
1.17s stock figure (of which ~0.5s was three serial blocking API calls and ~0.15s a hardcoded
terminal probe timeout) was not reproduced and not re-attributed. Droid also draws an early input
shell at ~0.1s that is not the app ([docs/startup.md](docs/startup.md)).

## The one rule that shapes everything

**Every embedded file must come back out the other side.** Since 0.220.0 the binary holds the app as
an entry module plus hundreds of split JS chunks that import each other by `/$bunfs/root/` path,
alongside the 65 sidecars (ripgrep, agent-browser, keytar, the Rust PTY libraries, skill assets,
sounds). The harness extracts all of them, writes an import preamble that re-embeds the sidecars,
and rebuilds the whole binary with `--splitting`. Chunk names are free to change on rebuild because
imports are rewritten, but every sidecar must survive byte for byte: `assertSameEmbeds` fails the
build if one goes missing, appears from nowhere, or changes a byte.

The one exception is `REMOVED_EMBEDS` (`src/binary/removed-embeds.ts`): the bundled agent-browser
and its skill files, which the patched Droid no longer uses (it runs the agent-browser on PATH).
Those records, matched by name without the content hash and counted, are left out of the rebuild,
and the build fails if the stock binary carries a different count of any of them, if one is still in
the rebuilt binary, or if anything else goes missing.

Not every chunk is reached by an import. A few are loaded on demand with
`import.meta.require("/$bunfs/root/chunk-X.js")` (highlight.js is one), and Bun does not follow that
call: it rewrites the string and drops the chunk, so the build passes and the first code block in a
session crashes with `Cannot find module`. `rewriteImports` turns those calls into plain `require`
so Bun bundles them, and `assertRefsResolve` fails the build if any path the app names by string
does not resolve to a record in the rebuilt binary.

The names matter as much as the bytes. The app addresses its sidecars through hardcoded literals
like `var BUn="/$bunfs/root/rg-kc7jt1ak.";`, one per sidecar, and those literals are never patched,
bar the agent-browser ones removed with their records. `--asset-naming=[name].[ext]` makes Bun
reproduce each name byte for byte, so the untouched literals keep resolving. Drop that flag and Bun
appends a content hash, every path breaks, and the app fails at runtime rather than at build time.

Patches are ordinary text edits on the extracted source, any length. Nothing has to fit a fixed slot
any more.

**Patches are name-proof.** They are written against one build and re-found by identifier shape on
the target at apply time (`src/patch/rebase.ts`, tokenizer `src/patch/tokens.ts`), so one set fits
macOS arm64 and Linux x64, whose minified names differ. The contract for a `replace`: every name of
3 characters or fewer is captured by `find`, `until` or `lookups` (snippets in `find`'s module, each
matching once); payload-owned names start with `$OD`. The full rules are in the `patching-droid-cli`
skill.

After the rebuild a macOS binary must be signed with `codesign --force --sign -`, otherwise macOS
sends SIGKILL on launch. Linux builds skip the signing.

**Never `Bun.mmap` a signed binary.** Bun maps the file writable even with `{ shared: false }`, and
on macOS a writable mapping invalidates the signature permanently: from then on the file is killed
on launch with `SIGKILL (Code Signature Invalid)`, and only re-signing brings it back. Mapping the
stock backup this way corrupts the one copy the harness restores from. Read binaries with
`readFileSync`; the whole file is a few hundred MB and reading it is fast enough.

## Two languages, on purpose

- **The harness** is TypeScript on Bun. Normal code, normal tooling.
- **Patch payloads** are hand-written minified JavaScript. They match against already-bundled,
  already-minified code, so no compiler can reach them. Do not try to author them in TypeScript. A
  patch may carry `until` to replace a whole span rather than one string;
  `wordmark-compact-ovrdroid` in `src/patch/logo.ts` uses that to swap an entire array literal.

## Rebuild the whole binary, on a pinned newer Bun

Editing the embedded source in place invalidates JSC's bytecode cache. Bun keys the cache on a hash
of the source, so one changed byte makes Droid parse 20MB of JavaScript at every launch and eats the
whole gain. So the source is rebuilt properly:
`bun build --compile --bytecode --format=esm --minify --target=bun --asset-naming=[name].[ext]`.

**The harness builds on a pinned Bun release, not the one Droid ships.** The version is
`BUILD_BUN_VERSION` in `src/binary/bun.ts`; bump it on purpose, then re-benchmark. The build
downloads that release once and caches it under `~/.cache/ovrdroid/`, so apply works offline after
the first run. Building on a Bun newer than the one Droid ships was worth 173ms of paint the last
time the pin moved (measured, n=30 paired, CI 163-183ms), mostly because the newer Bun packed the
bytecode format and cut the blob by two thirds. Read both versions out of the binary and out of
`src/bun.ts` rather than trusting a number written here.

That means the **whole binary is replaced**, not patched in place. Transplanting new regions into
the stock binary does not work and fails silently: the older runtime rejects the newer bytecode,
falls back to parsing source, and costs 326ms. It still runs, so only a benchmark catches it. If you
ever go back to transplanting, the host and the builder must be the same Bun version.

## Verify before committing

```bash
bun run verify   # every gate the devkit features own
bun test
```

Patch changes additionally need an end-to-end check on a **copy** of the binary, never the installed
one:

```bash
cp ~/.local/bin/droid /tmp/droid-test
bun run ovrdroid apply --target /tmp/droid-test
bun run ovrdroid status --target /tmp/droid-test
```

`--version` passing proves nothing about the sidecars: a binary with every asset missing still
prints its version. Launch it and watch for the input box, which is what `src/probe/launch.ts` does.
Painting proves nothing about chunks loaded later: run `bun run probe highlight /tmp/droid-test`,
which asks for a code block in a real session and fails on a `Cannot find module` crash.

Once a new patch is finalized (`bun run verify`, `bun test`, `bun run probe builds` and the copy
check all pass), you may apply it to the installed Droid without asking. Run
`bun run ovrdroid apply`; it backs up the stock binary first. Do not apply a patch that is still
being tested. Tell the user afterwards that running Droid sessions need a restart.

## Conventions

- Errors to stderr, data to stdout.
- Never write to `~/.local/bin/droid` without an explicit backup first.
- The applied marker's digest covers the patch set and `BUILD_FLAGS` (`src/binary/build-flags.ts`),
  so changing either makes `apply`, `sync` and `update` rebuild an already-patched binary. The Bun
  version is checked separately, against the version embedded in the binary.
- The patched build has Droid's auto-update switched off (`auto-update-off`), so nothing replaces it
  silently. It finds new releases itself (`release-check-after-paint`) and shows them in the header.
- Offsets into the binary change with every Droid release. Always derive them by scanning for
  markers; never hardcode a byte offset.

## Every tool you build lands in this repo

The probe commands are a toolbox for reading, measuring and driving Droid. Before you write a script
to do any of that, run `bun run probe --help`: it lists every command with the question it answers.
Use whichever fit the job, or none.

If you write something that measures, probes, scans, or reproduces a bug, **it belongs in `src/` as
a `probe` subcommand, not in `/tmp`**. A throwaway script answers one question once and is gone by
the next session; the next agent then rebuilds it from nothing and gets a slightly different answer.

So when a scratch script earns its keep, generalise it before you stop:

- Take the hardcoded paths, binaries and magic strings out and make them arguments with defaults.
- Split the part that **drives** Droid from the part that **reads** the result. The reading half is
  pure: give it text or numbers in and assertions out, and cover it in a sibling `__tests__/`
  folder. `src/probe/watch.ts` parses a log its patches produced; a test caught a real bug in that
  parser with no binary involved.
- Give it a command in `src/probe/probe.ts` and a description that says what question it answers.
- Say the finding in words the output itself explains, not a raw field dump.
  `touched but byte-identical` beats `ctime changed`.

The existing commands are the shape to copy: `probe ab`, `keys`, `trace`, `modules`, `cpu`, `menu`,
`watch`, `touches`, `extract`, `anchors`, `builds`, `grep`, `names`, `hub`.

Delete a probe once nothing needs it. A probe is needed while the gate runs it
(`src/gate/checks.ts`), a doc or skill tells someone to run it, or it is the only end-to-end check
of a shipped patch. When none of those holds and its finding is written in `docs/`, delete it with
its tests; git history keeps it.

## After a Droid update

`ovrdroid update [version]` installs Factory's newest release (or the exact version you pass) and
applies the patch set. It replaces the installed Droid only once the patched build passes. When it
prints `markers not found (Droid version drift)`, load the `patching-droid-cli` skill and follow its
`UPDATING.md`. That guide also covers deleting patches upstream made obsolete, and syncing the Linux
hosts.

Whether a newer Droid exists is answered by `bun run ovrdroid status` alone: it reads Factory's
release file directly and prints the installed, pinned and newest versions. Never answer it with a
web fetch or web search tool. Those serve cached copies, and one reported 1.3.0 an hour after 1.4.1
shipped. Plain `ovrdroid update` installs the newest release on its own, so it needs no check first.

**The Mac is the master.** Edit and commit ovrdroid on the Mac. The dotfiles' `ovrdroid-push` pushes
`main` every hour while the checkout is a clean `main`, so finish with a commit, not a dirty tree.
`update` on the installed Droid pins its version in `droid-version`; commit it. The Linux hosts run
`ovrdroid sync` on a timer, which installs that pinned version with the pushed patch set. Run
`bun run probe builds` before pushing a patch change: a patch that fits only one platform breaks
that host's sync.

## Update gate

Gate checks use Luna for OpenAI checks and Haiku for Anthropic checks. Running the update gate,
including its live model calls, is pre-authorized without asking the user. Ask for explicit approval
before using any other model for a gate check. Local stubs need no model approval.

After every update to a new Droid version the gate must pass on the build. It runs the after-update
checks listed in `src/gate/checks.ts`: the build basics (`verify`, `probe builds`, `bun test`) and
the probes for what costs time or tokens: speed against stock, prompt cache, compaction, MCP
servers, sub-agents, and what the model is sent. Every other probe is optional; run it when a change
touches its area. Only a check in one of those areas joins the gate.

`ovrdroid gate --target <patched> --stock <stock>` (defaults: the installed Droid and its `.orig`)
writes each check's output to `~/.cache/ovrdroid/gate/<version>-<patch digest>/<check>.log`. A check
is a command whose exit code is the verdict. Timing checks run one at a time and fail only when the
build is slower than stock with confidence and by more than the measure's floor (`docs/method.md`).
Checks that run side by side must not share state.

When every check passes the gate writes `gate-pass.json` (Droid version, patch digest, Bun version,
platform, time, check names); commit it with `droid-version`. The stamp covers a Droid version and a
Bun version; the patch digest is recorded but not compared. `update` to a new Droid version runs the
gate before it replaces anything and skips it when the stamp already covers the same Droid version
and Bun version. `apply` never runs it, and a patch change needs no gate run before you push. `sync`
refuses a pin the stamp does not cover. There is no pre-push stamp check.

## Findings and measuring

Measured findings live in `docs/`, one file per question: startup, typing, idle, prompt cache and
token spend, subagents, and more. Before you measure, profile, or change a patch in an area, read
`docs/README.md` and then only that area's file. Read `docs/method.md` before any A/B or profile.
Record a new measurement in the file for its area.

<!-- devkit:core:start -->

## Verify

The `verify` script is the "am I done?" gate: the checks the installed features own, run together,
all failures reported. Before you say a task is finished, run `bun run verify --changed`. It first
applies the fixes lint makes on its own to the files you changed, then runs lint, comment and
structure checks on them, the tests related to them, and every other check whole, except the
`devkit` setup check. It names what it leaves to the full run. The pre-push hook runs every check on
every file, so a push can still fail on a file you did not change. Fix what it reports in the code,
not in the config.

Read its output whole; do not pipe it through `tail`, `head` or `grep`. When a check's output is
cut, read its log instead of running the check again.
<!-- devkit:core:end -->

<!-- devkit:comments:start -->

## Comments

Default to none. The `no-comments` lint fails on any comment. Say it in the code instead: clearer
structure, a name, a type, or a test.

Three shapes pass:

- A tool directive.
- A `TODO`, which points at unfinished work rather than explaining the code.
- A block citing a URL outside this repo that proves a constraint we do not control. Links to this
  repo or to localhost fail.

The URL comment is one or two lines, plain words, and states the fact itself; the link backs it.
<!-- devkit:comments:end -->
