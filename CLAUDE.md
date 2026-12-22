# Claude Code Guide for Bamboo CSS

This guide helps AI assistants understand the Bamboo CSS codebase structure, conventions, and best practices.

## Project Overview

Bamboo CSS is a CSS-in-JS framework with static extraction capabilities. The project is a monorepo managed by **pnpm**
with workspace support.

## Key Architecture

### Monorepo Structure

```
/packages/          # Core packages published to npm
  /core/           # CSS processing, rule generation, optimization
  /shared/         # Runtime helpers shipped into styled-system (css, cva, splitProps, memo),
                   # and the ones compiled code calls, which the Vite plugin serves (src/compiled.ts)
  /node/           # Node.js APIs, config resolution, file watching
  /cli/            # CLI tool (@bamboocss/dev package)
  /generator/      # Code generation for styled-system
  /config/         # Config loading and resolution
  /types/          # Type definitions (config options live here)
  /native-extractor/ # Rust/Oxc extraction, static evaluation and the Vite fold analysis — the only engine
  /vite/           # Vite plugin, including the build-time fold
  /plugin-*/       # vue and svelte are auto-injected; lightningcss is opt-in. Astro's hook is built into node
  /preset-*/       # Design system presets (base, bamboo, atlaskit, open-props)
  /eslint-plugin/  # Lint rules
  /fixture/        # Shared test fixtures and utilities
  /logger/, /reporter/, /mcp/, /is-valid-prop/, /token-dictionary/

/sandbox/          # Integration tests and examples
  /codegen/        # Generated code validation tests (the scenario suites)
  /runtime-perf/   # Bundle-size and real-build assertions, on Vite 7 and Vite 8/Rolldown
 /vite-ts/, /astro/, /nuxt/, /svelte/,
 /preact-ts/, /qwik-ts/,
  /storybook/, /component-lib/    # per-framework integration apps
  /solid-ts/       # Solid 2's; its test builds a page through Solid's compiler with components written
                   # out and kept, and compares what each renders on the server and in the browser
  /rsc/            # React Server Components through @vitejs/plugin-rsc; its test asserts that a
                   # sheet emitted by the server build is pruned against every environment

/website/          # Documentation site

/skills/           # Official agent skills, one <name>/SKILL.md each; installed with npx skills add gajus/bamboocss,
                   # and copied into @bamboocss/dev when it is packed, where pnpm 12.11+ links them from
```

Keep this list honest when packages come and go. A stale entry here is not cosmetic — it sends agents looking for files
that moved, and a removed suite documented as still running reads as coverage that does not exist.

### Key Concepts

1. **Static Extraction**: Bamboo analyzes source files to extract styles at build time
2. **Design Tokens**: Type-safe design tokens defined in config
3. **Recipes**: Reusable component style patterns (like variants)
4. **Conditions**: Responsive and state-based styling (e.g., `_hover`, `md:`, `_dark`)
5. **CSS Optimization**: Uses PostCSS (default) or LightningCSS (optional) for CSS processing

## Critical Rules

### 🚨 CSS Output is Sacred

**NEVER** accept changes that modify CSS output snapshots without explicit user approval:

- Run tests BEFORE and AFTER any dependency updates
- If snapshots change, investigate why and get user confirmation
- The test `packages/core/__tests__/atomic-rule.test.ts` is the primary CSS output validator
- CSS output consistency is more important than using latest package versions

### 🚨 Verify Before Reporting

**A pipeline's exit code is the last command's.** `pnpm check 2>&1 | tail -20` exits 0 whether the check passed or
failed, and `… | grep FAIL` exits 1 when it merely found nothing. Both were reported as results in one session — once as
a green check that was actually failing. Capture the real one:

```bash
pnpm check > /tmp/check.log 2>&1; echo "EXIT=$?"
```

**`tsc` colours its diagnostics, so `error` and `TS2345` are separated by escape codes.** Grepping a `pnpm typecheck`
run for `error TS` prints nothing whether or not it failed; one commit reached CI that way with a type error a plain
`pnpm typecheck; echo "EXIT=$?"` would have shown. Read the exit code, and the lines above it.

**`git checkout HEAD -- <file>` discards uncommitted work, with no reflog entry to recover it.** So does a `git stash`
whose flag is malformed — `--keep-index=false` is not a valid form, and the stash silently does not happen, which leaves
a "before" measurement that is really the "after" tree. Commit or copy to a scratch directory first, then confirm the
state actually changed (`grep` for something the change added) before trusting anything measured against it.

**The Vite compiler holds no AST of its own.** Each transform is one `ctx.compileModules` call
(`packages/node/src/create-context.ts`) into the Rust fold analysis (`packages/native-extractor/src/fold/`), which
returns plain facts — calls, their evaluated data and exactness, imports, references, imported recipes, dependencies —
with UTF-16 offsets. `packages/vite/src/fold.ts` keeps what is policy: class allocation, recipe decision tables
(`recipe-table.ts`), `cx` composition and the MagicString edits. Rules deciding whether an evaluated value may _replace_
source live in `fold/exact.rs`; extraction is deliberately optimistic and the fold is not, so a change to the evaluator
has to be read against both. A module that reaches nothing bamboo is skipped before analysis: one naming no entrypoint
and importing nothing the project holds, whether `include` holds it as it is, a framework rewrote it first or it lies
outside `include`/`exclude` (`importsSourceModule` in `packages/vite/src/plugin.ts`). An import is followed the ways the
native evaluator's `resolve` follows one — a relative path, tsconfig `paths` and `baseUrl`, a `#` import, and a package
the inventory holds files of, as it holds a workspace design system imported as `@acme/ds`; skipping that caller leaves
a call to a recipe the compiler removed. Never ask the bundler there: the specifiers are read out of text, which cannot
tell a type from a value, and Vite fails the build resolving `import type … from 'type-fest'`, a package with no
JavaScript. Text hides a specifier three ways: a comment in front of it, which `specifierAfterComments`
(`packages/shared/src/module-specifier.ts`) reads past; an escape, which both scans treat as reaching bamboo; and a
string or quoted word ending in `from`, `import` or `require` in front of it, whose closing quote reads as a specifier
opening, which is why both patterns look ahead at a specifier rather than consume it. Extraction's scan
(`selectExtractable`) reads specifiers as this one does, so a change to one belongs in both, and
`packages/vite/__tests__/specifier-scan-oracle.test.ts` judges both against TypeScript's parser. A single-file
component's compiled script is held as a project overlay under `X.__bamboo__.ts[x]` so an importer resolves the same
text; nothing is written to disk.

**Compiled code imports its helpers from the plugin, never from a `styled-system`.** The calls the compiler writes,
`cvaMap` for a recipe lookup (`cvaJoin` for one compiled in segments) and `splitProps` for a lowered
`splitVariantProps`, import from `virtual:bamboo/compiled` (`packages/vite/src/compiled-runtime.ts`), which serves
`@bamboocss/shared`'s `src/compiled.ts` as last built. They used to come from a `styled-system/css` the module or its
recipe's module imported, which for a workspace design system was its own, generated by whatever release last ran there,
and the `cvaMap` of 1.64.7 read a table 1.64.8 writes as selecting nothing, with no error. A new helper the compiler
calls goes in `compiled.ts`, not in the generated runtime. The same module serves `cx`, as the generator writes it for
the project's `prefix` (`generateCxRuntime`): `cx` merges by reading class names past that prefix, so one from another
release's or another config's `styled-system` keeps the class an override was to replace. The fold rebinds a compiled
module's `cx` import to it, renaming the original specifier to `__bambooCx0` (which a second fold leaves alone), and
retargets `export { cx } from`, so every read follows, whether the compiler wrote the call or not. It reads only
`imports` and `reexports`, which every analysis returns, since a dev server compares a fold run without references
against one run with them. `packages/vite/__tests__/compiled-runtime.test.ts` builds and serves a design system whose
own `styled-system` answers wrong.

**A build writes every compiled class string as one compound class.** The fold names it by a hash of its atoms
(`compound-class.ts`) and reports it in `FoldResult.compounds`; `pruneStaticCss` adds it beside every selector of its
atoms before pruning, so it matches the same rules in the same sublayers and order. An atom whose rule styles another
element — `& > *`, `_icon`, `_hover` with `& ~ p` — is left out and written beside the compound as it is: the selector a
compound would get for it, `._cmp > *`, names no class of the element it matches, so Chrome checks it against every
element at each restyle, once for every compound of the atom (2.1 ms of a production page's 14.6 ms). Whether one does
is read off its conditions' selectors as `runtime-css.ts` names it (`conditionStylesAnotherElement`), keyed by the merge
code its name holds, and an atom it did not name counts as styling its own. A selector naming an atom only on one
element — `&&`, `_dark` with `&&` — gets a sibling naming the compound at each place. One naming it on two, `& + &`, is
written once for each alternative at the element it matches and lists them all at the other, `:is(.atom,.compound…)`,
joining a list an earlier pass wrote rather than nesting one; past `MAX_SPREAD` alternatives, whose square that grows
with, it lists them at both. Under `:not()` or `:nth-child(of)` a sibling would match an element for the compound it
lacks, so the atom is listed there unless the selector also requires it. Where no element carries the atom, it is left
out of every list, and a selector naming it in several places is dropped, since the prune keeps a selector naming
several classes whole. No `:is()` of several classes stands at the element a selector matches, short of that bound:
Chrome checks a selector it cannot file under a class of that element against every element on each style recalculation,
which made a production page's restyle 4x slower. Last, in each run of rules of a layer inside the utilities, a
compound's rules are merged into one at the first of them (`mergeCompoundRules`), so an element matches a rule per layer
and condition rather than per declaration. A rule naming an atom keeps the atom, and compounds leave it only where that
writes fewer bytes than it frees, their selectors there against its declarations copied into their own rule: always
leaving grew a documentation site's sheet 3.5% gzipped, and leaving by bytes took a production app's 2.3 MB sheet down
15% gzipped and 7% under brotli. A rule holding `!important` stays. A merged rule goes where the first rule it merges
was, so a rule merges only where none of the rules it would pass sets a value it sets as specifically, under another
condition, through another property or through another merge key (`lastCompeting`, reading overlap off
`propertyFootprint`): an element carrying `border-color` and `border-top` takes the later, and so does one carrying
`srOnly` and `position`, two keys setting `position` that `cx` keeps both of. Core gives such pairs layers of their own
now (`tieBlocks`), so a layer holds one only where two conditions share it. Checking one property under two conditions
alone, as the pass did, changed the winner of 3,055 pairs of a production app's declarations an element could carry
together, `border-top` moved past `border-color`, `gap` past `grid-gap`; keeping every rule such a rule shared a run
with cost that sheet 2,101 selectors for the same winners; and reading two keys as one changed 189 more, `_before` and
`&::before` both styling `::before`. The key behind a declaration is read off the atom a rule names, and in a rule
naming compounds alone off what their atoms set, read before the prune takes any out and kept for the session
(`mergeKeysOf`, `atomSettings`). A rule kept for one it would pass may merge once either changes, as when that one
leaves, so a run that kept one is merged again while that changes it. Conditions are read per class off the selectors
with each atom or compound written `&`: `.dark &` and `[data-theme=dark] &` written by one atom are one condition,
`.light &` another. The prune keeps `.dark ._atom` whole, so a rule with a class beside its atom names an atom. A rule
that stays is untouched, and a second pass writes no selector for a compound the sheet names already (`given`), which
may have left its atoms' rules, so a sheet pruned twice in one build comes out as once; another process, which never
read the atoms, keeps more apart. The cascade oracle in `compound-classes.test.ts` checks a tied sublayer, and elements
carrying the atoms too. A rule then holding more than 4,096 simple selectors is written as several in a row, each naming
the atoms the one did (`splitLongRule`, in `mergeCompoundRules`): Chromium skips every selector of a rule from its
8,192nd simple selector on, without a word, and WebKit splits only a rule at a sheet's top level, where no utility is. A
sheet holding more than the 262,144 selectors Chromium files is warned of. The runtime `cx` merges by reading atoms, so
a compound it may meet is registered with it: the module writing it calls `cxCompound` (served from
`virtual:bamboo/compiled`, written by `generateCxRuntime`) before anything else runs, `cx` merges it as its atoms and
writes it back whole where none was overridden, and its atoms keep rules of their own (`FoldResult.mergeable`). The
native analysis tracks styles read only by intrinsic elements and unread local constants (`FoldAnalysis.sinks`,
`packages/native-extractor/src/fold/sink.rs`). It also identifies local component bodies whose callers would all
disappear (`FoldAnalysis.inlinedRoots`). The fold ignores those bodies' joins only after applying every proposed inline.
A surviving join elsewhere can still require the same compound. A table's strings, one per combination — a recipe's
lookup, a `cx()` or `css()` written out — are written as the compounds the combinations share (`compoundLeaves`): the
atoms the same combinations hold are one compound, and a group whose combinations take in smaller groups' goes into
theirs, the largest first and none overlapping, keeping only the combinations none of them is held in, so a string holds
about a compound per variant. A compound per combination named a value's atoms once for every combination holding it, 5%
of a production app's sheet. The dev server, and a build with `pruneCss: false`, write atoms.
`packages/vite/__tests__/compound-classes.test.ts` checks each compounded string against its atoms with the cascade
oracle, and the runtime merge against merging the atoms.

**A class string one element of a page carries at most is written as its atoms, in a build.** Before its first compile,
a build with compounds reads every module of the inventory into a render graph
(`packages/native-extractor/src/render.rs`, `renderGraph`): how many times a page runs each function. An element or call
runs what it names once for each run of its code, a list's callback many times, and sites a condition chooses between as
often as the most of them. A function handed over as a value, a namespace used whole, every export of a module a bare
`import()` or an `eager` `import.meta.glob` loads (the one its `import` names, where it names one), a library's exports
and what a file the graph cannot read (Vue, Svelte, Astro, MDX) imports run an unknown number of times. A page is what
nothing in the inventory runs: a module's top level, a function a framework renders, what `lazy()`, `loadable()`,
`dynamic()` or a glob that is not `eager` loads. The root's other files count too, those whose text names the inventory,
or another such file, by a relative path, an alias, a `#` import or a glob (`reaching`, listed by `filesBeyond` in
`plugin.ts`): css-in-js-bench's harness, outside `include`, globs its cases and renders each a thousand times, and read
as pages, they were written as atoms on every button, 50% more HTML. A package's name is not followed there: a server's
bundle names a workspace package it leaves external, and each build of an app reads the others' bundles, leaving out
only the folders its config writes to, so following it would have the client and the server count apart. Listing and
reading the 4,052 files of a production app's root outside its inventory took 0.18 s. A loader's function is read for
the export it hands over (`returned`, `stands_for`): through `await`, `.then()`, `{ default: … }`, the names its body
binds before its `return` and loadable's `resolveComponent`; one choosing between returns or importing through a helper
leaves its `import()` bare. A page writing more than 3% of the project's element classes (`WIDE_PAGE_SHARE`) is taken to
be one most visits render, a layout or one of a site's few pages, and counts as rendering many: its classes are in every
view's HTML, where atoms cost more than the compound costs the sheet. Without that bound a documentation site's pages
gained 6% under brotli to save 1% of its sheet. The fold follows each written string (`class_count`) through conditions,
joins and local `const`s to the `className` it reaches, and writes it as its atoms where that is at most once a page
(`FoldCall.once`, `FoldImportedStyle.once`, an element written out); a string reaching anything else (another prop, a
`return`, an export) keeps the compound. A module whose text is not what the graph read keeps its compounds, as do the
dev server and `pruneCss: false`. Only bytes ride on a count: the atoms and the compound have rules in the same
sublayers. `packages/vite/__tests__/fold-renders.test.ts` checks both sides of each rule, and
`fold-renders-beyond.test.ts` builds a harness outside `include`.

**A build puts a rule in the sheet of each chunk using it, not in the one every page loads** (`splitCss`). `planSplit`
(`packages/vite/src/split-plan.ts`) says which chunks' sheets hold the rules of each class, and `splitStaticCss`
(`split-static-css.ts`) moves them out of the finished sheet, pruned, layered, minified or not. How far that goes hangs
on what renders the pages (`session.renderedBy`, read off the environments the run announces). Where only a browser
does, each chunk writing a class holds its rules, as a chunk's sheet is loaded before the chunk runs. Where a server
does too, its markup can hold what only `import()` loads before anything links that chunk's sheet, so a class several
chunks write goes to the sheets a page rendering any of them links (`homesOf`): the chunk's own for the pages importing
it, and those of the chunks leading to its `import()` for the rest. A client's router loads each page's entry with
`import()` too, which puts no page inside another (`lazilyFrom`): counted, it sent most rules back to the entry sheet. A
class one lazy chunk writes alone goes with that chunk, as it always has, so what a server renders of a `lazy()`
component is without those rules until the chunk loads. A run that says nothing, as two `build()` calls sharing the
plugin do, one writing an SSR manifest and a server's own output copy no rule, and keep there what a `cx()` joins with a
class passed in. A class most loads would hold a copy of stays in the entry sheet, which a visit loads once (`listOf`).
A server can also put on a page what none of its chunks hold, a shell around it or a component of its own. Those classes
keep their rules in the entry sheet (`writtenBeyond`): what the files only the server's output holds write, and what
those files reach in the render graph (`RenderGraph::reached`). The client's sheets are written before the server
compiles, so the classes are read ahead by the pass naming compounds (`session.projectStyles`), and the entry sheet
takes a rule back as it is finalized (`stillMoved`), since a chunk's sheet cannot change once written.

Two rules of one layer, as specific as each other, setting one value to different things are ranked by order alone, and
a page's sheets have none a build can count on. So `uniteTies` groups the rules that can both apply to one element, and
a group goes to every sheet any of it goes to, or stays. Reached from the element carrying them, two can only where a
string the compiler wrote holds both or a `cx()` joins one with a class passed in, and never two of one merge key;
reached another way, as `& svg` is, each class can be on an element of its own, so they always can.
`split-cascade-safety.test.ts` builds random modules and checks every page they make, in every order its sheets can
load, against the unsplit sheet. A server that writes its assets writes a copy of the stylesheet, and Vike links the
sheets of a page's server code beside the client's, but one with the same hash in its name, so the copy left whole had
each page load every rule twice. It takes the name and bytes of the sheet the client's was split into
(`browserSheetFor`), only where both were extracted alike and that sheet was placed for pages a server renders. The
entry sheet of a production app went from 105.8 to 70.7 KB under brotli and its 724 chunk sheets to 859, a route's CSS
from 107.7 to 73.7 KB at the median, in 6 files for 5, and from 125.7 to 94.4 KB at the 90th percentile. At 1.6 Mbps and
150 ms a round trip Chrome first paints the median route in 930 ms where it took 1,110, over HTTP/2: over HTTP/1.1 the
home page, of 49 sheets for 40, paints later than it did, but a typical page gains one sheet, so none is folded back for
that. `sandbox/runtime-perf/__tests__/split-pages.test.ts` builds pages under both bundlers and each of those policies.

**An Astro site has one sheet, whole and final as each server writes it** (`session.linksServerSheets`, set where a Vite
plugin's name starts with `astro:`). Astro notes the sheets each page links from its own `generateBundle` while a server
environment is bundled, by the names they have then and only those of chunks holding a CSS module, and builds its client
last. So in 1.68.3 a sheet split off for a page's own chunk was linked by nothing, one pruned again once the client had
compiled was linked by a name no file had, and what only the client compiles had no rules, each in a green build.
`session.classesToCome` reads that ahead, as each server writes its sheet: every module its pages import that no server
compiled (`RenderGraph::imported`, which follows modules rather than what runs, as a bundler compiles all of an index),
the scripts of each `.astro` file, and each Vue or Svelte component, whose compiler leaves event handlers out of a
server's code. A framework's compiler can part a join, as Vue's reads `cx(base, css({ … }))` as `cx(unref(base), …)`, so
each `cx()` is read as its parts, whose atoms hold those of whatever it comes to. The client then writes a compound only
where the first sheet linked by a page importing the file has it, and its atoms elsewhere (`classesHeldFor`, the fold's
`holdsCompound`): a button one page's server renders can be part of an app only the browser runs on another page, whose
sheet was written before any server had compiled the button. Its `buildEnd` fails over a class that sheet lacks, which
is how a script an integration injects is found. Astro declares environments it never builds, so `remainingEnvironments`
counts none once the client completes; until it did, no check at the end of a run ever ran there. With `cssCodeSplit`
off Vite emits the sheet from `vite:css-post`'s own hook and Astro notes it in the next, so `bamboocssCssSettled` is
spliced between the two. `sandbox/runtime-perf/__tests__/linked-server-sheets.test.ts` builds a stand-in for Astro under
both bundlers, and CI's Astro job a real site, whose `check-styled.mjs` asks each page's own sheets for its rules.

**An application's build names each compound as briefly as the project allows.** At its first compile, a build with
compounds folds every script of the inventory as it is on disk, 500 to a native call (`nameCompounds` in `plugin.ts`),
and names each compound `_` and the fewest characters of its hash no other's starts with (`shortCompoundNames`), three
for most of a production app's 13,173. A library build keeps hashes, since its classes meet other builds' on a page, and
a name is shorter than a hash, so it meets neither a library's nor that of a compound the pass did not see, which keeps
its own. Nothing else keeps a name from another build's: two applications built apart and loaded into one document need
distinct `prefix`es, as they do already unless their configs agree, since tokens are variables on `:root`. Two
characters of the project's name in front of every name, to keep such apps apart without one, cost a production app's
sheet 2% under brotli and failed for two apps of one name. The names hang on the whole set, so they are kept for the
run, rebuilds included, and the pass reads only what every process building the app reads alike — the files, fixed
options — so a server built apart by `vite build --ssr` names each compound as the client does. The merge pass weighs a
compound by the bytes it frees going by its hash, at each place a selector names it (`hashedLength` in `mergeRun`):
weighed by its name, it left more selectors in a production app's sheet to save nothing compressed. The output scan
judges a short name only where the session holds it (`writtenClasses`' `shortNames`), and only where it stands whole, as
the run of name characters from an underscore: names this short start other classes and words. Each module's first
compile takes the analysis the pass made of the same text (`takePrepared`): a batch reads what its modules import once,
5.3 s for a production app's 10,028 modules against 12.3 s one at a time, and the pass and the compiles together took
10.2 s where the compiles alone took 15.7 s. The analyses are dropped at the first `buildEnd` and once an overlay moves:
a rebuild compiles a module whose text stood still while an import of it changed, which the watch test in
`sandbox/runtime-perf`'s `vite-plugin.test.ts` fails on.

**A local style object can be read one property at a time.** For `const styles = { card: css(…), row: stack(…) }`, the
native fold follows `styles.card` and `styles['row']` like separate bindings in a production build, naming a numeric key
as JavaScript does (`1e21` is `'1e+21'`). Each property keeps its own registration if a runtime join or component can
read it. An export, alias, write, dynamic lookup other than a direct `cx()` argument or possible receiver call
invalidates the proof for the whole object.

**Small dynamic joins can select a precompiled class.** For a direct `cx(base, styles[key])` argument, every property
must be a style call. The original property read selects a style, with an empty choice for a missing key. Two recipe
calls can also select a combined class, each walking its own decision table in argument order. In production with
compound classes, `packages/vite/src/compose-lookups.ts` precomputes at most `MAX_CX_COMBINATIONS` results, respecting
`maxRecipeStates`. A lookup no product covers — beside an opaque or conditional argument, past the budget, or in the
class of an element written out beside a second selector, whose product would coerce the component's selectors first —
is an argument the fold cannot read, and `compileCx` composes the others around it as it did before lookups composed.
Larger joins of recipes keep runtime composition. An entry only composed lookups read reaches no element, and its class
is reported nowhere, so the sheet gives it no rule (`FoldSink`, kind 2). `cx.bind`, `cx.call` and `cx.apply` are no
joins: their first argument is `this`, and they run as written.

**A style bound at module scope carries its registration in its initializer.** The native analysis reports every
module-scope `const` bound to a style call, in a module with no direct `eval` (`FoldAnalysis.styleBindings`). Where no
other expression in the module writes the same compound, `fold.ts` registers it there,
`(/* @__PURE__ */ cxCompound([entry]) || name)`, instead of where the module starts: nothing can join the class before
the initializer runs, and the bundler drops the two together. So an unused export goes with its registration, and so
does a component's own style once every caller wrote the component out, which as a statement outlived the component it
was for. A style written inline, `cx(css({…}), className)` in a component, still registers where the module starts.
Registering it in its literal, `(v || (v = (cxCompound([entry]), "…")))` under a hoisted `var`, dropped it with the
component too, but cost about 6 B gzipped for every such literal in a component the build keeps (955 B across 160 in a
Vite 7 library build), which is most of them. A named import read directly by an intrinsic JSX element can become its
exact class literal, with the same dependencies a composed `cx()` records. Intrinsic is a tag every JSX runtime writes
as an element: Vue's resolves a lowercase one it does not know, `<ds-button>`, to a component, so only the HTML and SVG
tags it knows count (`ELEMENT_TAGS` in `sink.rs`), for a local style's registration too. Such a read compiles nothing in
the module making it (`FoldedCall.imported`), which may lie outside `include`. It is not made where a module the style
was read through has no side effects to the bundler (`sideEffects` in its package, `packages/vite/src/side-effects.ts`,
which takes a glob in a list to name nothing rather than load Vite's matcher on the transform path): all that is left of
the import is a bare one, which the bundler drops with everything that module imports, a stylesheet among them. Each
import an edit took the last value read of — a composed style, an element's read, a component written out — is given
that bare import, since a TS transform elides the import otherwise. Other consumers still read the binding. In a
single-output build the stylesheet also drops what the bundler removed. A direct export nothing else references
(`FoldAnalysis.styleExports`) loses its module's contribution when the bundler confirms removal. Any other class counts
only where the emitted chunks still write it (`packages/vite/src/written-classes.ts`), so a component written out
everywhere, a registration gone with its initializer and a dropped branch take their rules along. The scan judges only
compiler-shaped classes (`_` and six more characters past the prefix, nothing a string or attribute would escape), takes
any occurrence as written, and reads chunks' `code` alone, not maps or HTML. A surviving registration keeps its atoms:
the registry is global, and another build's `cx` on the page may read it. All of it happens only in a run that announced
one environment through `buildApp`, as `vite build` does, and writes no SSR manifest: two `build()` calls sharing a
plugin, as a framework building a client and then a server makes, and a server built apart can render what the first
removed. Watches, shared sheets and cached transforms keep it. `sandbox/runtime-perf/__tests__/exported-styles.test.ts`
exercises both bundlers.

**A build writes out a component that only styles an element where it is used** (`inlineComponents`). The native
analysis reads each JSX element's component, in the module or across imports, re-exports and default exports
(`packages/native-extractor/src/fold/inline.rs`), and returns `FoldAnalysis.inlines`: the tag and attributes to write,
the spans to remove, and the element's class as a synthetic `cx()` call. Where the component writes more than its
children — `<li><button>{children}</button></li>` — `FoldInline.template` holds what goes around them, text and the
class of each element it writes, which `fold.ts` composes as it does the element's own. JSX trims each text on its own,
so a template keeps its texts apart from the element's children and from each other with an empty `{/**/}`, and writes
`{null}` for what renders nothing; `sandbox/runtime-perf`'s test compares the markup React renders with components
written out and kept. Its styles are `importedStyles` entries named `#inline{n}` and its spans lie past the module's
end, so nothing reads them as source; `fold.ts` composes it with `compileCx` as it does any `cx()`, and leaves the
element as written where that fails. A recipe its class calls is an `importedRecipes` entry named `#recipe{n}`
(`configRecipe` naming one of the config), called by a synthetic `recipe` call in `FoldInline.recipes` whose selection
copies what the element passes; `fold.ts` lowers it with `lowerRecipe` into `byRange` for that composition only. A
component splitting its props with `recipe.splitVariantProps(props)` before its `return` is read as one destructuring
the recipe's variants and spreading the rest (`Shape::Split`). A recipe of the config splits by the keys
`recipeVariants` converts once per context, and their hash is part of the component cache's key, since a config can
change while a module's bytes do not. What an element passes is copied only where reading it runs nothing (the `Effects`
visitor), and its class goes unregistered only where the tag written is intrinsic (`FoldInline.sink`), the one way a
compound reaches an element other than through `sink.rs`. An element is written out only where it reaches the page
itself (`Inliner::unexamined`): a child of an intrinsic element or of one written out to one, or what a component
returns, through conditions, arrays, fragments and the callbacks of `.map()` and `Array.from()`. Anything else — a child
or prop of another component, a variable, a helper's return — hands it to code that can read `child.type` or clone it.
Solid's elements are DOM, which nothing reads that of: where its plugin compiles every module's JSX
(`NativeFoldOptions.solid`, `Jsx::Solid`, which `plugin.ts` sets from the names of the build's plugins), an element is
written out wherever it is, unless one written out before it removed the span holding it. A prop that calls anything is
a getter there, run at each read, so it is copied wherever the component reads it (`Site::getter`), but for a Bamboo
call, which the fold compiles where it is written and not in a copy. A component destructuring its props reads each
once, untracked, so one the element passes anything Solid reads reactively is kept (`reactive`, in `expand`); that holds
under `Jsx::Mixed` too, where Solid's plugin shares the build with React's and React's rules hold otherwise.
`sandbox/solid-ts/__tests__/inline-components.test.ts` builds a page through Solid's compiler with components written
out and kept, and compares what it renders on the server and how it updates in the browser as a signal changes. A
component reached through a `node_modules` link is read where the link leads (`own_module`), so a workspace design
system is the project's own and one installed there keeps its components. The module rendering one depends on every
module it was read from (`FoldInline.dependencies`). A function of the component's module that it hands an element,
`onKeyDown={handleKeyDown}`, is named as it is where the element is in that module. In another module it is named only
in an app's production build (`exportBindings`, off for `build.lib`, whose exports are an API). There the element's
module imports it straight from the declaring file (`FoldInline.imports`), which exports it as `__bambooFn_<name>`
(`FoldAnalysis.bindingExports`). An import the declaring module does not export fails the build, so what it exports is
read off its own text alone (`attribute_functions`): every such function an attribute names in a top-level statement its
exports reach through the names each statement reads. That is more than any importer names, whatever it makes of the
components' styles, so a watch rebuilding one of the two modules and not the other cannot part them, and React's
compiler memoizing a component ahead of this plugin changes none of it. The function must be a function declaration with
a body that nothing reassigns, in a script naming an entrypoint, with no `'use client'` or `'use server'`, and not a
story or fixture, whose exports Storybook and Cosmos enumerate. Both sides decide this with `exports_functions`, which
spells `node_modules` as the plugin's skip does, and a build whose fold of the declaring module throws still writes the
export (`owe`, in `compileWith`). The dev server keeps every component, so a mistake here reaches builds only:
`packages/vite/__tests__/fold-inline.test.ts` checks the classes written against what the runtime `cx` composes from the
components' styles.

**Cross-file answers are cached across native calls.** Each transform builds a fresh `ProjectEvaluator`, so without it a
module importing from a large barrel re-parsed the barrel's members every time. `evaluate_export`, the imported-recipe
walk, `module_recipes` and the component walk of `fold/inline.rs` keep process-wide entries holding the result, the
reads to replay into the caller's dependency ledgers, and a content hash of every file the evaluation looked at —
including candidates that did not exist. An entry is used only while every one of those still hashes the same
(`witness`, memoized by mtime and size). A hit inside an evaluation that is itself being cached notes its witnesses as
read there (`replay`, `rewitness`), or the outer entry outlives a change to a file only the hit read. Anything new an
evaluation depends on has to go through `source()` or `record_read`, or the cache will not see it change.
`packages/native-extractor/clippy.toml` makes reaching the file system anywhere else a clippy error, and each function
that may reach it says how its reads are recorded, in an `#[expect(clippy::disallowed_methods)]`.
`packages/native-extractor/__tests__/cross-call-cache.test.ts` fails if validation or replay is removed, and
`packages/vite/__tests__/fold-inline.test.ts` if `rewitness` is.

**A panic in Rust is an error in JavaScript, and the process lives on.** Every `#[napi]` export takes `catch_unwind`;
one without it ends the dev server on a panic, and `packages/native-extractor/__tests__/panic.test.ts` fails. A panic
while a call holds a process-wide cache's lock poisons it, so each of those caches is a `SharedCache`
(`packages/native-extractor/src/cache.rs`), which empties itself and goes on instead of switching off for good. A stack
overflow is not a panic: brackets nested a few thousand deep (6,000 on macOS) still end the process.

**Killing a test run can leave half-built packages behind.** `packages/vite/__tests__/built-package-consumer.test.ts`
runs `pnpm build` for any package whose `dist` lacks declarations, and a run stopped in the middle of that leaves a
`dist` holding `index.cjs` and nothing else. Every later test that imports the package's ESM entry then fails with
`ERR_MODULE_NOT_FOUND`, and some of them hang instead of failing, which read as a stuck suite for over an hour. After
stopping a run, `ls packages/*/dist/index.mjs` and run `pnpm build` before trusting anything.

That build is a hazard even when nothing is stopped. tsdown deletes a package's `dist` entry for much of its build, and
the eslint plugin's synckit worker loads `@bamboocss/config` and `@bamboocss/generator` from `dist` when it starts, so a
test starting a worker inside that window hangs until the CI job's 20-minute limit — `Unit Tests 2/3` did, three times.
The root `vitest.config.ts` runs the file as its own project in a later `sequence.groupOrder`, after every other file in
the run or shard, and sets `SYNCKIT_TIMEOUT` so a worker that never starts fails within a minute. Keep it out of the
main project.

**Generated artifacts under `packages/generator/src/artifacts/generated` are built from `dist`, not from the working
tree,** and so is `packages/vite/src/generated/compiled.mjs.json`, the helpers the plugin serves to compiled code: the
shared package's postbuild copies both out of its `dist`. Committing source that has not been rebuilt leaves those
artifacts generated from a different revision, and CI fails on the "Check generated output is committed" step. Run
`pnpm build` before committing anything that changes what the generator emits, or `cva-map.ts` and `split-props.ts`.

**A green local run can still miss what CI sees, three ways.** Each one reached a push in one session:

- CI type-checks straight after `pnpm install`, whose `prepare` is `build-fast`: no `dist` holds declarations. A test
  importing a built entry (`await import('../dist/index.mjs')`) fails there with TS7016 and passes locally after a full
  `pnpm build`. Type-check after `build-fast` to see what CI sees.
- `pnpm install` runs every workspace project's `prepare` and `postinstall`: the config samples under
  `packages/config/__tests__/samples/` run `bamboo codegen`, the sandboxes theirs, the Nuxt apps `nuxt prepare`. A
  config option made an error fails the install, and every CI job with it, while any sample still sets it. A local
  install that is "Already up to date" runs none of them; `pnpm -r --no-bail run prepare` does.
- pnpm checks dependencies before running a script. After anything changes a `package.json` — pulling a Version Packages
  commit is enough — the next `pnpm` command silently runs an install, whose `prepare` replaces the release native
  binary with a debug build (15 MB against 2 MB) and rebuilds every `dist` without declarations. Run
  `pnpm install --frozen-lockfile --ignore-scripts` after pulling, and check the binary before a bench.

**"Everything is committed" needs more than `git status`.** Another session's worktree can hold uncommitted work —
`git worktree list`, then `git status` in each — and `.gitignore` ignores `.*`, so a plan file such as `.PLAN_FIXES.md`
never shows up at all. After a publish, the registry can take minutes to show a package's new version: poll
`https://registry.npmjs.org/<name>` before calling a release partial.

### Testing Workflow

🚨 **The codegen and sandbox suites run against generated artifacts on disk, and their test commands do not regenerate
them.** A stale `styled-system/` fails tests the current source passes; it can equally pass tests the current source
fails. Twice in one session this read as a regression that did not exist. Regenerate before believing a result there:

```bash
pnpm --filter=./sandbox/codegen exec tsx ./cli.ts codegen     # all scenarios
pnpm --filter=./sandbox/<name> exec bamboo codegen --clean    # one sandbox
```

🚨 **`pnpm check` does not run `pnpm fmt`, and CI does.** `check` is
`build && typecheck && lint && test run && test:codegen` — formatting is a separate CI job
(`.github/workflows/quality.yml`, "Format"). A green `pnpm check` therefore says nothing about whether the branch
formats, and an unformatted changeset is enough to fail the build. Run `pnpm fmt` before committing, or
`pnpm exec oxfmt <paths>` to fix in place.

Nor does it run the native extractor's Rust checks, which are CI's "Rust" job. Before committing a change under
`packages/native-extractor/src`, run them there:
`cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked`.

**`pnpm lint` is type-aware.** oxlint reads types through `oxlint-tsgolint` (`options.typeAware` in `.oxlintrc.json`),
and `no-floating-promises` and `no-misused-promises` are errors: a merged hook typed to maybe return a promise, called
without waiting, ran a second plugin's `tokens:created` only after the tokens were built. A promise left unwaited on
purpose is written `void`; a hook the caller does not wait on is typed to return `void`. TypeScript 7 refuses tsconfig
`baseUrl`, and so does the linter, so a fixture testing bamboo's support for it goes in `ignorePatterns`, as two do.

🚨 **Nothing drives a real browser any more, and no check reads a computed style.** The browser-parity suite built the
sandbox twice — folded and unfolded — and compared what Chromium computed. Mandatory compilation (`13ce729fc`) left no
unfolded build to compare against, so it went along with its fixtures, the `playwright` dependency and its CI job.

What carries the guarantee it existed for — that a class the transform emits actually has a rule behind it — is now
static: `sandbox/runtime-perf/__tests__/vite-plugin.test.ts` proves the CSS and Vite source graphs agree, and
`packages/vite/__tests__/strict-compiler.test.ts` covers the calls the compiler must reject. Both run in `pnpm test`, so
there is no separate command to remember. Neither observes rendering. What is emitted is checked against the CSS grammar
— `invalidDeclaration`, collected by `Stylesheet.toCss` and graded in `Generator.getCss` — so a declaration the browser
would drop is reported. A rule that is valid CSS and still not what was meant passes everything, and so does any value
reading a variable, which the grammar cannot judge.

**Where the framework-runtime guarantees actually live.** Per-framework _test suites_ no longer exist — they were
removed with the JSX factory in `f2d5df251`, and the `sandbox/*` framework apps that remain are integration examples,
not assertions about the shared runtime. What protects that runtime now is
`packages/shared/__tests__/split-props.test.ts`, which models the framework semantics directly: Solid-style accessor
props, `mergeProps` proxies with trap counting, and key order within each bucket.

That file exists because of a real regression: assigning props instead of copying their descriptors passed everything
else and broke Solid's `createStyleContext`, because Solid compiles props to accessors and reading one eagerly builds a
component's children before its provider exists. Copying an accessor unbound broke Solid 2 too, another way: its
compiled props read their scope off `this`, so a getter called on the bucket threw, and each is now bound to the props
it came from. A change to `packages/shared/src` that touches how props are read belongs in that test, since nothing
downstream will catch it.

**Generated test projects must live outside the checkout.** The native resolver reads the real filesystem, so a test
that writes a `styled-system` package under `packages/**` can be resolved by unrelated tests running in parallel. Use
`mkdtempSync(tmpdir())`, and remove the whole directory in teardown — or, for a module that only needs bytes, an overlay
(`ctx.project.addSourceFile`), which writes nothing.

**The suite runs on Windows too** (`Unit Tests (Windows)` in `quality.yml`). A test written on macOS failed there in a
few ways, each of which took out dozens of tests at once:

- A path the product or Vite hands back — a module id, a watch file, a source map source, a glob result, a resolution
  read — is spelled with `/` on every platform, and `join` spells one with `\` on Windows. Spell both sides with `/`
  before comparing them.
- The runner's temporary folder is `C:\Users\RUNNER~1\…`. Only `realpathSync.native` expands that short name, and the
  product canonicalizes with it, so canonicalize a temporary root with `realpathSync.native`, not `realpathSync`.
- A `node_modules/.bin` tool is a `.cmd` there, which `spawn` and `execFileSync` cannot start without a shell. Run the
  tool's script with `process.execPath`; pnpm names its own in `npm_execpath`.
- A drive-less fixture root such as `/app` gets a drive only where something resolves it. Root one through
  `resolve('/app')`.
- `writeFileSync` can reach a watcher as two changes, a truncation and a write, so a watch test has to allow for a
  second build. `writeWatchTrigger` in the sandbox test writes a trigger file as one change.

**Extraction semantics are pinned in `packages/node/__tests__/extraction/`.** Those tests drive `ctx.parseFile` against
overlaid sources and assert the result items and the CSS they encode. They were ported from the retired TypeScript
engine's suite; where the two engines disagreed the test says which way and why (a bare `css` nobody imported is not
bamboo's, for instance).

**Always run tests from the project root:**

```bash
# ✅ Correct
pnpm test packages/core
pnpm test packages/node/__tests__/extraction

# ❌ Incorrect
cd packages/core && pnpm test
```

**Key test commands:**

```bash
pnpm test <path>              # Run tests for specific package/file
pnpm test packages/core       # Test all core package tests
pnpm build                    # Build all packages
pnpm build-fast               # Fast build without type definitions
```

### Benchmarks

Perf-sensitive code has Vitest benchmarks in `{packages,sandbox}/*/__tests__/**/*.bench.ts`:

| bench                                           | covers                                                          |
| ----------------------------------------------- | --------------------------------------------------------------- |
| `core/static-css-perf`, `static-css-real-world` | static css generation, up to `getCssRuleObjects`                |
| `core/optimize-css`                             | the postcss pipeline after the sheet is built                   |
| `core/encode-atomic`                            | encoding extracted `css()` calls, mixins written out included   |
| `core/prune`                                    | keyframe and token pruning                                      |
| `core/sort-style-rules`                         | rule ordering                                                   |
| `core/utility-layers`                           | ordering and layering the utilities' sublayers, ties included   |
| `generator/css-fn`                              | the generated runtime, cached path                              |
| `generator/css-fn-miss`                         | the uncached path; kept in its own file so ordering can't lie   |
| `generator/unresolved-tokens`                   | the unresolved-token check, per transform and per emitted sheet |
| `generator/cx`                                  | the runtime `cx` against a plain join, cached and missing       |
| `native-extractor/analyze`                      | batched Rust parsing, analysis and transfer; a 1,000-call file  |
| `native-extractor/render-graph`                 | the render graph a build reads once, cold and warm              |
| `node/source-glob`                              | the source glob every inventory scan runs                       |
| `node/extractable-files`                        | which files a cold extraction pass parses (`selectExtractable`) |
| `node/parse-file`                               | decoding one file's native analysis (`parseNativeFile`)         |
| `shared/split-props`, `shared/leaf-class`       | runtime helpers on the per-render path                          |
| `vite/compile-scope`                            | the transform's per-module skip test (`importsSourceModule`)    |
| `vite/fold`                                     | native analysis per module, and the JS fold on top of it        |
| `vite/recipe-lookup`                            | a compiled recipe lookup per call: `cvaMap`, `cvaJoin`, tables  |
| `vite/output-pass`                              | the early output pass: pruning, naming and splitting a sheet    |
| `vite/output-projection`                        | the same pass dropping the rules of exports the bundler removed |

Nothing measures what the compiled output costs to _render_. `sandbox/runtime-perf/render.bench.ts` did, and went with
`13ce729fc` — it drove the old `foldSource` signature over fixtures that commit deleted. Compilation now runs on every
dev-server transform, not just production builds, so that gap is wider than it was when the bench existed.

A bench that measures a shape nothing calls is worse than no bench, because it reads as coverage. `split-props.bench.ts`
spent a while measuring only the four-group shape that went away with the JSX factory, which left the one-array-group
shape every recipe actually uses with nothing at all. When a caller is removed, check what its benchmarks were for.
`generator/cva` and `generator/recipe` went this way: they measured `resolve`/`raw` and `createRecipe`, which the
runtime recipe no longer has — it is a callable that throws plus `splitVariantProps`, and `shared/split-props` covers
that.

**Profile the current extraction pipeline.** Stylesheet extraction runs in Rust/Oxc through `packages/native-extractor`,
with hooks and result encoding at the JavaScript boundary in `packages/node/src/create-context.ts`. The Vite source
compiler runs on the same engine (`compileModules`). A V8 CPU profile can show time crossing the native boundary but
cannot attribute Rust internals; pair it with a native profiler when investigating the evaluator. Use
`packages/native-extractor/__tests__/analyze.bench.ts` for the native batch boundary and an end-to-end build for total
cost. There is no TypeScript engine any more; a profile showing ts-morph or `@typescript/api` is from a retired tree.

🚨 **Nothing in CI catches a performance regression.** The Quality workflow runs format, tests, lint, knip and typecheck
— benchmarks are excluded on purpose, for the reason below. That makes measuring a _manual obligation before
committing_, not an optional follow-up:

- Touching a path with a benchmark, or any hot path — extraction, the generated runtime, the fold, css emission — means
  taking a before and after reading and reporting the diff in the commit.
- If the change is meant to be perf-neutral, say so and show the numbers. "Should be fine" is how regressions land.
- If a benchmark does not cover the path you changed, that is a reason to add one, not a reason to skip measuring.

This is not hypothetical. A per-call-site import scan added to the vite fold cost **+74%** on the largest sandbox file
and was caught only because the change happened to be re-measured. Nothing else would have found it.

```bash
pnpm bench                    # Run the Vitest benchmark suites
pnpm bench <path>             # Run one suite, e.g. pnpm bench extract-speed
pnpm bench:baseline           # Record a baseline to bench/baseline.json
pnpm bench:compare            # Re-run and diff against that baseline
pnpm bench:vite-import        # Cold-import the built Vite package in fresh processes
```

**Emitted CSS size is asserted, not benchmarked.** `sandbox/runtime-perf/__tests__/bundle-size.test.ts` builds a fixture
that authors the same declarations through `css()`, a recipe base, a recipe variant and a second recipe, then asserts
each reaches the stylesheet once and that the sheet stays under a byte ceiling. Bytes are deterministic, so this belongs
in CI where a wall-clock measurement would only be flaky. The duplication counts are the stable half — they hold
regardless of formatting or token values, and they fail the moment global atom sharing breaks. The ceiling is loose on
purpose and prints the real figure, so raising it is a one-line decision.

**Benchmarks are reported, not asserted.** Wall-clock numbers depend on the machine and its load, so they are
deliberately excluded from `pnpm check` and CI — a threshold would fail on a busy runner rather than on a real
regression. Where behaviour must not regress, lock it down by counting the work instead of timing it — e.g.
`packages/shared/__tests__/memo.test.ts` counts serialization calls rather than measuring them, and that _does_ run in
CI. If a change you cannot benchmark deterministically still matters, that is the shape to reach for.

To measure a change, take both readings on the same idle machine:

```bash
git stash && pnpm bench:baseline    # unchanged tree
git stash pop && pnpm bench:compare # changed tree
```

🚨 **`git stash` only reverts source, so a bench that runs through a build measures the same code twice.** Three paths
do:

- The `sandbox/*/styled-system` artifacts bundle `@bamboocss/shared` from its **dist**. Editing `packages/shared/src`
  and re-running a sandbox bench changes nothing until
  `pnpm --filter=@bamboocss/shared build && pnpm --filter=./sandbox/<name> exec bamboo codegen`.
- `bamboo codegen` uses the **built** generator, so stashing `packages/generator/src` does not change what it emits.
- `pnpm bench:vite-import` imports `packages/vite/dist/index.mjs`, so Vite source changes are invisible until that
  package is rebuilt. For a reproducible A/B, retain separately named before/after entries as documented in
  `bench/README.md`.

All three fail silently — identical numbers read as "no regression" rather than as a broken measurement. When the A/B
lands inside ~1%, assume the harness before believing the result, and confirm the artifact actually differs (`grep` for
something the change added) before trusting either reading. Patching the generated file directly is the reliable A/B.

Read the `rme` and `samples` columns before believing a diff: a bench reporting ±15% cannot show you a 10% regression,
and one reporting a handful of samples cannot show you anything.

**Read the control in every run.** Each bench file pairs the path under test with a control that the change cannot touch
— `parse only` against `parse + fold`. If the control moved between the two readings, the machine did, and the
comparison is void however clean the numbers look. One A/B here ran at load average 12 and moved its control 3.6x.

**Measure the unit you changed, not the thing containing it.** `parse + fold` is dominated by parsing, so a 178x
improvement in the fold showed up there as noise; subtracting the control exposed it. If the thing you changed is a
small fraction of what you are timing, you are measuring the fraction you did not change.

Back-to-back runs of an unchanged tree currently agree to within ~5%, so **treat anything under ~10% as noise.** The one
exception is `rule set 3 only (base styles)`, which is sub-0.1ms and swings further. Three things keep it there, and are
worth preserving when editing benches:

- The scripts pass `--no-file-parallelism`. Vitest otherwise runs bench files concurrently, and the CPU contention
  inflates rme past the effect sizes these exist to catch. It is also no slower overall.
- `warmupIterations` has to cover lazy init, not just JIT. Whichever expensive bench runs first pays for module init of
  the path under test; at one warmup iteration the same bench read 750ms in one run and 198ms in the next.
- `iterations` is a floor on sample count, _not_ a cap, and `time` (default 500ms) is the sampling budget. Raise `time`
  for fast cases and `iterations` for cases slow enough that 500ms only buys a few samples.

### Package Management

**Use `--ignore-scripts` for dependency updates:**

```bash
pnpm install --ignore-scripts
pnpm update <package> --ignore-scripts
```

**When updating PostCSS or browserslist-related packages:**

1. Update package.json versions
2. Run `pnpm install --ignore-scripts`
3. Run `pnpm test packages/core` to verify CSS output unchanged
4. Check for browserslist warnings in sandbox projects
5. Create changeset if changes affect users

### Dependency Strategy

- **PostCSS ecosystem**: Coordinate updates across all PostCSS plugins to avoid CSS output changes
- **browserslist**: Only reaches LightningCSS now. `merge-rules` was inlined
  (`packages/core/src/plugins/merge-rules.ts`) specifically to shed the browserslist and caniuse-api dependencies, and
  the PostCSS path pins a hardcoded `BASELINE` so a consuming project's browserslist cannot shift CSS output
- **lightningcss**: Opt-in only. The user installs `@bamboocss/plugin-lightningcss` and lists `pluginLightningcss()` in
  `plugins` (that package owns the `lightningcss` dependency, not core); depends on browserslist for targets. The
  `config.lightningcss` flag is removed and now throws — it forced a static import, so every project carried the native
  binary whether or not it was on
- **Node.js packages**: Core packages (`@bamboocss/core`, `@bamboocss/node`, etc.) must stay in sync

## Common Workflows

### Making Code Changes

1. Read relevant source files in `/packages/<name>/src/`
2. Understand the change impact (does it affect CSS output?)
3. Make changes
4. Run tests: `pnpm test packages/<name>`
5. If tests fail, investigate and fix (don't just update snapshots)
6. Create changeset for user-facing changes

### Updating Dependencies

1. Check current versions in package.json
2. Research latest compatible versions
3. Update package.json files
4. Run `pnpm install --ignore-scripts`
5. **Run CSS output tests first**: `pnpm test packages/core/__tests__/atomic-rule.test.ts`
6. If snapshots change, investigate the root cause
7. Run broader test suite: `pnpm test packages/core`
8. Create changeset documenting the update

### Creating Changesets

```bash
# Changesets are in .changeset/ directory
# Create a new file: .changeset/<descriptive-name>.md
```

**Format:**

```markdown
---
'@bamboocss/package-name': patch|minor|major
---

Brief description of the change and its impact.

- Detail 1
- Detail 2
```

**Changeset types:**

- `patch`: Bug fixes, dependency updates, non-breaking changes
- `minor`: New features, backwards-compatible changes
- `major`: Breaking changes

## Important Files & Patterns

### Configuration Flow

1. User config → `packages/config/` → Config resolution
2. Config hooks → `packages/types/src/hooks.ts` (registered through `plugins`; the top-level `hooks` key is removed)
3. Context creation → `packages/node/src/` → `BambooContext`
4. Code generation → `packages/generator/`

### CSS Processing Flow

1. Style objects → `packages/core/src/rule-processor.ts`
2. CSS generation → `packages/core/src/stylesheet.ts`. Utilities are written into cascade sublayers keyed by
   specificity, condition and property priority (`packages/core/src/layers.ts`), so precedence between sublayers does
   not depend on rule arrival order. Two properties of one priority can still set one value, as `border-top` and
   `border-color` do, and the later in the sheet used to win, which was whichever of them some file wrote later. Their
   ranks decide it (`packages/core/src/utility-rank.ts`), read off the two declarations and nothing else, in turn: the
   one setting fewer longhands; one side's border for what its value names, and `border-width`, `-style` and `-color`
   for what that leaves out; a property over its legacy name; a physical one over a logical one; the alphabet. A
   sublayer whose rules tie is written as several blocks (`tieBlocks` in `utility-ties.ts`), layered as sublayers are,
   since an order within one layer would hang on which of a page's sheets loads first. Important declarations have
   sublayers ordered by the same code, which all go into one layer, and a merged sublayer's rules are put in that order
   within it. It took a production app from 540 layers to 554 and its CSS up 0.1% a page at the median under brotli, and
   of its 21,982 class strings two render differently, now as they are written.
   `packages/core/__tests__/competing-properties.test.ts` compares projects writing the same declarations in opposite
   orders. Sublayers share a cascade layer, named `u0`, `u1`, … by position, unless their order decides something
   (`layerSublayers`): two of one specificity set one value of one element or of one pseudo-element of it, through one
   property, a shorthand and its longhand, a logical property and a physical one it can resolve to, or an alias
   (`propertyFootprint` in `packages/core/src/property-overlap.ts`, generated from Chromium's property data and checked
   against what Chrome sets in `property-overlap.test.ts`). A production app's 2,337 sublayers are 540 layers. Chrome
   finds a layer by name among its siblings one at a time (`FindDirectSubLayer`), when it reads a sheet's rules and
   again when it orders every sheet's layers, which it redoes whenever a sheet is added: applying that app's sheet to
   its home page took 2.3 ms (7%) less, and adding a tenth chunk sheet, each declaring every layer, 1.0 ms where it took
   11.5. Its full style recalculation did not move. Chrome walks a sheet's layers for each list of rules it matches an
   element against, but only to the layer of the last rule that matched, and an element's rules sit mostly in the first
   few hundred. So an application's build writes the layers as a tree (`packages/vite/src/layer-tree.ts`,
   `session.nestsLayers`): the first nine as core has them and the rest inside `u9`, nine to a layer, so `u92` is
   `u9.b.a.c`. A path hangs on the position alone, and each level of a sheet lists its names as far as the last layer
   the sheet uses, so a document can read a page's sheets in any order; a path hanging on which layers one sheet holds
   would break that with no build failing. The prune and the split work on core's form: each reads a sheet through
   `readUtilityLayers`, whichever form it has, and nests it last. The dev server, `pruneCss: false` and a library's
   build stay flat, the last because an application importing it may build with a release that reads no tree. A
   production app's 724 chunk sheets, which each listed every layer for the five or so they use, are 1.48 MB where they
   were 3.24 MB, a page's CSS is 2.7% smaller at the median and 11% at the 90th percentile under brotli, and Chrome
   parses and applies its home page's 34 sheets and styles it first in 12.5 ms where it took 18.6. A layer holds rules
   only specificity keeps apart, so the prune's merge and the chunk split read the same overlap (`lastCompeting`,
   `uniteTies`) before moving one past another. Conditions the sorter ranks alike (`_dark`, `&[data-active]`) are
   ordered by the order each style object wrote them in, per property: the encoder notes it per owner
   (`written_orders`), and sublayers that objects order both ways are merged into one whose rules are placed to suit
   every object (`orderTiedSublayers`). A new path into `processAtomic` writes such orders unless it runs under
   `withoutWrittenOrder`, as `staticCss` does. `packages/core/__tests__/cascade-oracle.test.ts` models the browser's
   cascade and pins the winner of every competing pair in a corpus; a change to where rules are written has to leave
   that snapshot untouched. Rules enter the postcss tree as strings, which strips their positions, so the dev server's
   source map for the stylesheet is read off the served text (`cssSourceMap` in
   `packages/vite/src/css-output-module.ts`) against call sites the encoder recorded under `recordOrigins` — on only
   when Vite's `css.devSourcemap` is.
3. Optimization → `packages/core/src/optimize.ts` dispatches; the PostCSS plugin order lives in
   `packages/core/src/plugins/optimize-postcss.ts`
   - LightningCSS path: `packages/plugin-lightningcss/src/optimize-lightningcss.ts`, reached through the `css:optimize`
     hook when the user lists `pluginLightningcss()` in `plugins`

### Test Fixtures

- `packages/fixture/` contains shared test utilities
- `createContext()` and `createRuleProcessor()` are used throughout tests
- Fixtures provide a base config with design tokens and recipes

## Debugging Tips

### Understanding Test Failures

**Snapshot mismatches:**

- Compare expected vs received CSS output carefully
- Look for media query ordering, selector merging, or whitespace changes
- Identify which dependency update caused the change
- Common culprits: the inlined `merge-rules`, `postcss-nested`, `postcss-minify-selectors`

**Build failures:**

- Check TypeScript errors in `packages/*/src/`
- Run `pnpm build-fast` for faster iteration without type checking
- Use `pnpm typecheck` for type-only validation

### Finding Code

**Use search tools strategically:**

- Grep for function names, class names, or specific strings
- Check both `/src/` and `/__tests__/` directories
- Look in `/packages/types/src/` for type definitions
- Config options are defined in `packages/types/src/config.ts`

## Watch Out For

1. **Circular dependencies**: Be careful when adding imports between core packages
2. **Browser compatibility**: Changes to browserslist affect CSS transformation
3. **PostCSS plugin order**: Order matters in `optimize-postcss.ts`
4. **Workspace protocol**: Internal packages use `workspace:*` in dependencies
5. **Multiple package.json**: Each package has its own, plus root package.json
6. **Sandbox warnings**: Even if main packages are fine, check sandbox projects for warnings
7. **Extraction engine**: Stylesheet extraction and the Vite compiler both run on Rust/Oxc
   (`packages/native-extractor`). When updating Oxc, run the extraction suite (`packages/node/__tests__/extraction`),
   the fold suites (`packages/vite/__tests__/fold-*`) and `sandbox/codegen`. The ordinary TypeScript type checker is a
   separate dependency.

## Package Relationships

```
@bamboocss/dev (CLI)
  ├─ @bamboocss/node (core runtime)
  │   ├─ @bamboocss/core (CSS processing)
  │   ├─ @bamboocss/native-extractor (private Rust/Oxc extraction and fold analysis, shipped in node's dist/native)
  │   ├─ @bamboocss/generator (codegen)
  │   └─ @bamboocss/config (config resolution)

@bamboocss/core
  ├─ postcss (CSS processing)
  └─ postcss-* plugins (optimization)

@bamboocss/plugin-lightningcss     # not a core dependency — installed and
  ├─ lightningcss                  # listed in `plugins` by the user
  └─ browserslist
```

## Useful References

- **Main documentation**: `/website/` (documentation source)
- **Type definitions**: `packages/types/src/` (comprehensive types)
- **Integration examples**: `/sandbox/` (real-world usage)
- **Test patterns**: `packages/fixture/` and `packages/core/__tests__/`

## Best Practices for AI Assistants

1. **Always read before writing**: Understand existing patterns before making changes
2. **Test incrementally**: Run tests after small changes, not just at the end
3. **Preserve CSS output**: When in doubt, prioritize CSS output stability
4. **Use workspace knowledge**: Remember this is a monorepo - changes may affect multiple packages
5. **Document breaking changes**: If CSS output must change, explain why clearly
6. **Check sandboxes**: Don't just test main packages - verify sandbox projects too

## Emergency Rollback

If a dependency update breaks things:

```bash
git restore --source=HEAD -- ':(glob)packages/*/package.json'   # only the 25 manifests
pnpm install --ignore-scripts                                   # restore dependencies
pnpm test packages/core                                         # verify tests pass
```

The `:(glob)` magic is load-bearing: in a plain git pathspec `*` crosses `/`, so `packages/*/package.json` also matches
the fixture manifests under `packages/config/__tests__/samples/`. With it, `*` stops at one level.

🚨 Scope the path. This used to say `git checkout packages/`, which reverts **every** uncommitted source change under
`packages/` — not just the manifests — with no reflog entry to recover them. See the warning under "Verify Before
Reporting": copy anything uncommitted to a scratch directory first.

---

**Last Updated**: 2026-08-11 **Published version**: see `packages/core/package.json` (the root `package.json` is private
and its `0.0.1` is not the project version)
