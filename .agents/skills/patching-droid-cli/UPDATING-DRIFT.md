# Fixing a drifted patch

Lessons from past updates, keyed by what you see. Find your drift reason's heading, then the bullet
whose symptom matches. Keep this file to the rules in [UPDATING.md](UPDATING.md#8-fold-in-what-you-learned).

## Read the whole list first

- **Many patches in unrelated areas drift at once.** Upstream reworded a module's log prefix
  (`[Foo] …` to `[Bar] …`), breaking every `find` and lookup that quotes one of its messages.
  `probe grep` the message without its prefix; fix the string in `find`, `replace` and lookups
  alike, so payload log lines keep stock's format.
- **Several patches in one file drift together.** They share one stale module-scope constant: a
  `find` reused as another patch's lookup, or a lookup one file exports and others import. Read the
  shared constants first and fix the one in the file that owns it.
- **Every patch is `missing`.** The module layout changed under the harness. Compare `status`'s
  `source N bytes across M modules` with the last good run; fix `src/binary/` before any patch.

## Is the patch still needed?

Ask this for every `missing` patch before hunting for its new site. Read what the old site did,
then the stock code where it was, both extractions side by side. Often upstream fixed it. When the
drift sits in one UI area, run that area's behaviour probe on the new stock first: it names the
patches still needed before you port any.

- **The code is gone, or nothing reaches it.** A literal can outlive its code in an enum or
  registry, and an earlier branch can take over the case a patch was for while its site still
  stands. Check for a caller, then drive the feature on a build that logs the site.
- **Stock now does the payload's job:** a cheap call replaced the slow one (read it before calling
  it cheap), a guard now tests what the payload tests, or stock persists what the payload caches.
  Delete the patch.
- **Stock adopted part of the idea** (a field the payload added, its own optimistic or undo
  machinery, a prop the payload threaded through by hand). Use stock's version and keep only what
  stock still lacks; hook into upstream's handle rather than re-porting private flags, and delete
  companion patches that became dead.
- **The release notes say Droid does it now.** Notes describe server flags and often skip custom
  models. Find the flag or model list in the bundle, then launch stock on your model and watch.
- **A big release.** A patch can keep matching while stock already does its job, while the code it
  hooks sits behind a flag that is off, or while a new stock check elsewhere undoes it (a second
  permission cap on what the patch allows). Diff stock around every matching site between releases
  with minified names masked, and read the sites that changed. Search new prompt text for tools
  this build turns off: each mention sends the model to a tool it does not have.

When you delete a patch:

- Delete its tests and its import in the same change; a dangling import breaks every probe.
- Check its companions in the same file. A clean `rebased` says nothing about whether anything
  still reaches a payload (it may style rows of a list that is gone).
- When upstream drops a prop or callback, search the whole patch set for its name: a payload can
  list prop names as data that no `find` quotes.
- When upstream drops a whole feature, the companions spread to UI, roster, frontmatter and probes.
  Have a read-only agent classify every patch, probe and test that mentions it as dead, partly dead
  or live, with evidence from the new extraction. Names mislead across files.

## missing

- **The code is still there, nearly unchanged.** The `find` reaches past what its `replace`
  changes, and that extra code moved: a call split into its own statement, a parameter list that
  gained a parameter or turned `t:n` into `t`, a `};` now followed by `,x=…`, a loop statement
  folded into an `if` condition (`if(x.forEach(…),y){`), a hook dependency
  array with a new entry, declarations inserted mid-chain, a field added to every entry of a table,
  a declaration wrapped in a helper (`t({…})` to `i(()=>({…}))`, so only its closing differs),
  a new prop in front of a component's first one (so quote a prop next to the edit, not `({`).
  `probe grep` a literal from the body on both releases, then cut the `find` to the span the
  `replace` edits. Insert before a neighbour's opening (`vim:{name:"vim",`), not after its closing
  `}`. When upstream deleted a call or argument the `find` quoted (often in a constant shared by
  `find` and `replace`), drop it from `replace` too, or the patch reverts upstream. When one patch edits two spots that now have new code between them, split it
  into a `<name>-<part>` companion.
- **The literal you walk out from lands in code of a different form.** Upstream rewrote the site;
  port the payload's intent (see [Porting rewritten code](#porting-rewritten-code)).

## ambiguous

- **The `find` is mostly names.** It matches by shape in many places. Anchor it on a neighbouring
  keyword or literal, extend it into the literal value it assigns, or into the statement after it.
- **A new module copies your constants** (a timeout list declared twice). Widen into the whole
  declaration, then `probe grep` the result to confirm it is the module you meant.
- **Upstream added a second reader of the flag or value you patch** (a value read in two branches, a
  prompt string copied for a new mode or split into named constants, so search sibling wordings). Patch where it is built rather than where one reader reads
  it, so every reader, and the next, is covered; a copied literal gets a sibling patch.

## no-tail

- Re-anchor the `until` on the literal that now follows the span (a string, a keyword), not on
  names. The tail is searched only in the `find`'s module.

## no-lookup

Find which lookup broke by calling `rebasePatch` (`src/patch/rebase.ts`) on the extracted modules
with `lookups.slice(0, i)` for each `i`: the first `i` that reports `no-lookup` names it.

- **It matches several times.** A lookup made of short names and punctuation is unique as text but
  not by shape, and `probe grep` counts text. Widen it within its declaration until a literal or a
  dotted name pins it. It can break with its own site untouched when upstream adds a same-shaped
  function elsewhere in the module; then extend it into the next function's header, with letters of
  its own.
- **It matches nowhere, but the binding is still there.** Its surroundings moved (a call it quoted
  now sits in `try{…}catch`). Trim it to the names the `replace` uses plus just enough text to
  match once, ending at the call's `)` rather than at what follows. Or it reuses one of `find`'s
  letters for a different binding, which held only while the minifier gave both the same name; give
  it a letter of its own.
- **Upstream stopped calling a helper where the lookup quoted it.** Capture the helper from its
  definition (`X=(a)=>…`), not from another call the next rewrite can drop.
- **The snippet is in the bundle, but in another chunk.** Capture the same binding from a use that
  stayed in the `find`'s module and check it with `probe names`; when none is left, move the `find`,
  add a `$OD` static method in the binding's chunk to a class both chunks use, or inline a small
  pure helper (an escaper) as a `$OD` copy and test it against stock's text.
- **It quotes a function header or a destructuring.** Upstream added a parameter or field, and every
  patch quoting `name(t,o){` or `{a:t,b:o}=` drifts at once. Quote up to the last name the
  `replace` uses, ending at a comma (`name(t,o,`, `{a:t,b:o,`), and start a `find` at the first
  body statement. Then search the set for the method: a payload that calls or proxies it with a
  fixed argument list throws at runtime while every check stays clean. Forward `...args`, and when
  the method starts returning a status, return what its callers now test on every payload path.
- **Only a lookup broke.** The rewritten code is usually unchanged; still read it for upstream now
  doing the payload's job, and for a binding that changed kind (a `let` the payload reassigns
  becoming a `const`).

Write lookups from a structural use (a call shape, a property chain) rather than a log message,
which is reworded more often. `probe grep` counts across all modules, but a lookup is matched only
in the `find`'s module, so check the chunk names it prints.

## unresolved

- Add a lookup from the same module that binds the name, widen `find` or `until` to reach it, or,
  when the payload owns it (a parameter, a `let`, a `globalThis` name), rename it `$OD…`.

## collides

- A lookup or `find` captures the wrong binding for one of the two names. Settle both by role
  ([below](#settle-every-name-by-role)).

## Finding the new site

Start from a literal the minifier cannot rename (a log message, an event name, an action type, a
glyph) and walk outward to the code the patch touches. Use `probe grep`, `probe names` and
`probe hooks`: a chunk is one line, often over a megabyte, so shell `grep -c` counts lines, long
`-E` context patterns fail, and a recursive grep times out. A `find` is written in whichever build's
names its author had open, so search the other platform by shape, or read the rebased text with
`probe anchors --json`.

## Settle every name by role

- **`probe names` says a name resolves.** That proves it exists, not that it is the right binding:
  a chunk reuses short names many times. Read the name's role at the old site (which destructured
  key, prop, import or hook), find what plays that role at the new site, and capture it with a
  lookup shaped like that role. Two letters can swap roles in one release.
- **`probe names` calls a parameter free or unrelated.** It misreads a function's own parameters
  and destructured names. Settle those from the `find` itself, and feed `names` the rebased `find`
  from `probe anchors --json`, not the source `find`.
- **A hook letter.** Hooks arrive through the import header under names that change per release;
  `probe hooks <binary> '<find>'` names them. Capture a hook with a lookup that uses it.
- **It rebased cleanly and reads garbage at runtime.** A lookup captured a neighbouring function's
  local, which the splice point cannot see. Capture a module-scope binding (an import, a getter),
  call it inside the payload, and test the payload spliced into real stock text.
- **A flag hung on a function (`X.$done`) is never seen.** Writer and reader sit in different
  chunks. Hang it on an exported name the reader imports; `probe names` on the reader's anchor says
  which.

## Porting rewritten code

- Port the payload's intent into the new form instead of forcing the old form back. When inline
  styles replace a style registry, the patches that registered styles merge into those that paint.
- **Upstream split one method in two** (a thin wrapper around a new method holding the old body, or
  one function per surface such as project and personal). Move the patch onto the method holding
  the old body, or split the payload the same way and hook each one.
- **Upstream merged several tools into one.** Patch the one lookup they now share, then grep `src`
  for the old names and input fields: probe stubs call tools by name, and hook matchers and miss texts
  go stale without any drift report.
- **The payload replaces a whole method, or runs ahead of a stock branch** (it waits before stock
  would). Diff the old and new stock text of every method it replaces or skips, not just the
  `find`, and port each new guard (a `shuttingDown` check, a destination check). When stock now
  clears state on the way (a cache dropped when a record is replaced), read it before calling stock.
- **A value the payload reads changed shape** (a list became one verdict, a boolean a mode string, an
  argument the record that holds it, flat props a nested state that defeats a one-level compare),
  or gained a member the payload's test sorts wrong (`type==="http"||type==="sse"` missing a new
  remote type). `.length>0` keeps compiling and silently switches the payload off. Read every value
  it consumes in the new extraction, search stock for each new member, and test each shape and mode.
- **A setting's API changed** (boolean to enum, a flagged resolver, a legacy mapping). Follow the
  value through validation, mapping, flag-dependent resolution and persistence, and test setter and
  resolver together under each flag and after a reload from stored preferences.
- **The payload leaves a dormant placeholder in a stock object.** Audit new readers of that object:
  one may need to wake it before reading live state, another must read cached state without waking
  it. Audit new fields stock writes on it too: a reader comparing a field the placeholder lacks
  evicts it (a reload dropping every dormant record). Test each reader as well as execution.
- **Upstream moved a step into a helper** (an inline `.map` arrow became `.map(fn)`). Call the
  helper instead of redoing the step, or read its
  result at the call site instead of the local it replaced: one borrowed binding instead of several,
  and upstream's validation comes free. When another feature calls the
  helper too, patch your feature's call to it; when the payload has to act inside, pass its choice
  in as one `$OD` parameter from your call, so other callers stay stock. A payload hooked around the old
  inline call re-anchors on the helper call; check the events it listens for still fire inside it.
- **Upstream added a filter or mapper to a list the payload extends** (a trust check, a size limit,
  a `.map(toDisplay)`). Join the payload's entries before stock's steps run, so every step covers
  them; where stock maps on one path, map the payload's entries on every sibling path that joins
  them, which still applies and prints `undefined`. When stock passes its loader a new argument (a
  sandbox read policy), apply it to the payload's own reads too.
- **Upstream added a per-command table** beside one a patch extends (busy mode, then session
  scope). A command a patch adds falls back to the table's default, here being sent as chat text.
  Give every command the patch set adds an entry in each table.
- **The payload copies a stock call** (a builder, a resolver). Upstream's new arguments land at its
  other call sites, not in your `find`. Mirror them in every payload copy, `await` included, add
  them to the key of a memo around the call (or it returns another argument's result), and
  make each caller await a payload that became async. Pass the value stock used when it built what
  the payload reuses (a local captured at turn start), not a fresh read that can differ.

Borrow as few bindings as possible: each lookup is one more to keep working and one more chance to
bind a stranger. `require("fs")` and `require("os").homedir()` work in any chunk and need no lookup.

A `replace` that starts inside a template literal hides the code after its closing backtick from
the tokenizer: short names there are never renamed while `anchors` says `unchanged`. Start every
`replace` in code. A `replace` built from module-scope constants is renamed as a whole, so the contract covers the
expanded string. A stale name in it that collides with an import fails `bun build` with
`Cannot assign to import`; one that collides with nothing compiles and crashes at runtime. A helper
one patch declares and another calls must land in the same module, or the build fails in
`assertPayloadNamesBound`; declare it inside the calling payload, or publish it with
`globalThis.$ODx=`.
