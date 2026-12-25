# @bamboocss/node

## 2.0.3

### Patch Changes

- Updated dependencies [44e69f3]
- Updated dependencies [44e69f3]
  - @bamboocss/generator@2.0.3
  - @bamboocss/core@2.0.3
  - @bamboocss/types@2.0.3
  - @bamboocss/reporter@2.0.3
  - @bamboocss/config@2.0.3
  - @bamboocss/logger@2.0.3
  - @bamboocss/plugin-svelte@2.0.3
  - @bamboocss/plugin-vue@2.0.3
  - @bamboocss/shared@2.0.3

## 2.0.2

### Patch Changes

- 8c4e975: Prune design tokens in projects where one unrelated value kept them all. In one production application, the
  page's stylesheet went from 647 token declarations to 424.
  - Bamboo no longer reads its own `outdir` as source when `include` covers it. The generated tokens module names the
    variable of every token.
  - A value that is only called `token`, such as a credential or `session.token`, no longer counts as a token reference.
    It still does where it is called or comes from an import.
  - An `import()` or `require()` of a path the build cannot read no longer keeps every token.

- Updated dependencies [8c4e975]
- Updated dependencies [8c4e975]
  - @bamboocss/types@2.0.2
  - @bamboocss/core@2.0.2
  - @bamboocss/generator@2.0.2
  - @bamboocss/config@2.0.2
  - @bamboocss/logger@2.0.2
  - @bamboocss/plugin-svelte@2.0.2
  - @bamboocss/plugin-vue@2.0.2
  - @bamboocss/reporter@2.0.2
  - @bamboocss/shared@2.0.2

## 2.0.1

### Patch Changes

- d76b5b2: Bamboo can discard unreachable variants and compounds for literal ternaries and boolean comparisons. Recipes
  with a base and a single dynamic choice can reuse prepared class strings across renders. Route stylesheets can now
  load mutually exclusive variants independently, even when they set the same property.
- Updated dependencies [d76b5b2]
  - @bamboocss/shared@2.0.1
  - @bamboocss/config@2.0.1
  - @bamboocss/core@2.0.1
  - @bamboocss/generator@2.0.1
  - @bamboocss/reporter@2.0.1
  - @bamboocss/logger@2.0.1
  - @bamboocss/plugin-svelte@2.0.1
  - @bamboocss/plugin-vue@2.0.1
  - @bamboocss/types@2.0.1

## 2.0.0

### Major Changes

- cc374c1: Recipes now emit component classes in the recipes layer. Each nonempty base, selected variant and matching
  compound contributes one class per affected slot. Dynamic calls select fragments independently. Atomic utilities
  remain in the utilities layer.

  Remove recipe and slot results from `cx()`. Apply them directly or explicitly join an external class with the recipe
  string, for example `[button(props), className].filter(Boolean).join(' ')`. Normal utility declarations override
  normal recipe declarations regardless of class-string order. Prefer variants for overrides controlled by the
  component. Regenerate the styled system and rebuild client, server and libraries together.

### Patch Changes

- Updated dependencies [cc374c1]
  - @bamboocss/core@2.0.0
  - @bamboocss/generator@2.0.0
  - @bamboocss/types@2.0.0
  - @bamboocss/reporter@2.0.0
  - @bamboocss/config@2.0.0
  - @bamboocss/logger@2.0.0
  - @bamboocss/plugin-svelte@2.0.0
  - @bamboocss/plugin-vue@2.0.0
  - @bamboocss/shared@2.0.0

## 1.69.0

### Patch Changes

- acef3be: Production builds now write atomic utility classes directly. This removes duplicate selectors and the runtime
  class registry. HTML and JavaScript class strings can grow. Recipe `compoundVariants` continue to work.

  Remove `compoundClasses` from Vite and compiler options. Regenerate the styled system and rebuild libraries, client
  assets and server bundles together so that rendered classes match the stylesheet and `cx()` runtime. Native analysis
  no longer returns `styleBindings` or `styleExports`.

- Updated dependencies [acef3be]
  - @bamboocss/generator@1.69.0
  - @bamboocss/reporter@1.69.0
  - @bamboocss/config@1.69.0
  - @bamboocss/core@1.69.0
  - @bamboocss/logger@1.69.0
  - @bamboocss/plugin-svelte@1.69.0
  - @bamboocss/plugin-vue@1.69.0
  - @bamboocss/shared@1.69.0
  - @bamboocss/types@1.69.0

## 1.68.4

### Patch Changes

- d0cb757: Every page of an Astro site gets the styles it uses again.
  - In Astro 6 and 7, a production build left out the styles only one page used. Bamboo put them in a stylesheet of that
    page's own, which Astro does not link.
  - Styles only the browser's code uses, in a `client:only` component, a page's `<script>` or an event handler of a Vue
    component, had no rules in Astro 6 and 7. In Astro 5, one such style left every page linking a stylesheet that did
    not exist.
  - An Astro site has one stylesheet now, with all of these in it, whether `splitCss` is on or off.
  - An Astro 6 or 7 build now stops over a style it has no rule for, as other builds do, and says what to do: for a file
    outside `include`, a site that never imports `virtual:bamboo.css`, or a script an integration injects.

- 2adadc1: A production build puts a utility in the stylesheet of every chunk using it, so a page no longer downloads
  the utilities of pages it has nothing to do with.
  - A utility two chunks used stayed in the one sheet every page loads. It is copied into each chunk's own sheet now.
    One that every page uses, or that most pages would download a copy of, stays where it was.
  - A production app's entry sheet is 70.7 KB under brotli where it was 105.8 KB. The CSS of a page is 73.7 KB at the
    median where it was 107.7 KB, and 94.4 KB at the 90th percentile where it was 125.7 KB. The median page links 6
    sheets where it linked 5.
  - Over HTTP/2, Chrome first paints that median page in 930 ms where it took 1,110 ms, at 1.6 Mbps and 150 ms a round
    trip, and in 406 ms where it took 436 ms, at 9 Mbps and 70 ms. Over HTTP/1.1, where a browser loads about six files
    at a time, a page of dozens of chunks can paint later than before.
  - Where a server renders the pages, a utility several chunks use goes only into sheets a page links with its markup,
    so no element loses a rule it had. An app only browsers render copies more, and loads less.
  - Which rule wins stays the same. The few rules that source order ranks go together into every sheet that holds one of
    them, whichever sheet loads first.
  - A script calling Vite's `build()` itself, or a client build writing an SSR manifest, copies nothing and builds as
    before.
  - A Vike page loads the entry sheet once again. Since 1.67.10 it also linked the server's copy of the whole
    stylesheet, which held every rule the client's sheets had.
  - @bamboocss/config@1.68.4
  - @bamboocss/core@1.68.4
  - @bamboocss/generator@1.68.4
  - @bamboocss/logger@1.68.4
  - @bamboocss/plugin-svelte@1.68.4
  - @bamboocss/plugin-vue@1.68.4
  - @bamboocss/reporter@1.68.4
  - @bamboocss/shared@1.68.4
  - @bamboocss/types@1.68.4

## 1.68.3

### Patch Changes

- Updated dependencies [4ae9b8b]
  - @bamboocss/core@1.68.3
  - @bamboocss/generator@1.68.3
  - @bamboocss/reporter@1.68.3
  - @bamboocss/config@1.68.3
  - @bamboocss/logger@1.68.3
  - @bamboocss/plugin-svelte@1.68.3
  - @bamboocss/plugin-vue@1.68.3
  - @bamboocss/shared@1.68.3
  - @bamboocss/types@1.68.3

## 1.68.2

### Patch Changes

- eb47d3d: A production build again reads each module a lazy `import.meta.glob` loads as a page of its own, as 1.68.0
  did, so a class string one element of that page carries is written as its atoms rather than as a compound class.
  - 1.68.1 took what any glob reads of a module to run an unknown number of times a page, which holds for an `eager` one
    alone. Everything a router's pages or an app's modals render kept a compound where they are loaded through a glob.
  - What two of those pages render once each renders once, as each loader is called for the one page it loads. What an
    `eager` glob reads keeps its compounds.
  - A production app opening its modals this way writes 13,173 compounds where 1.68.1 wrote 14,131, and 724 chunk sheets
    where it wrote 791, 281 KB smaller together. Each of its 10,028 modules compiles to what it did under 1.68.0.
  - @bamboocss/config@1.68.2
  - @bamboocss/core@1.68.2
  - @bamboocss/generator@1.68.2
  - @bamboocss/logger@1.68.2
  - @bamboocss/plugin-svelte@1.68.2
  - @bamboocss/plugin-vue@1.68.2
  - @bamboocss/reporter@1.68.2
  - @bamboocss/shared@1.68.2
  - @bamboocss/types@1.68.2

## 1.68.1

### Patch Changes

- e337042: A production build no longer writes a component's class string as its atoms where a file outside `include`
  renders the component many times, as a benchmark's harness globbing its cases with `import.meta.glob` and rendering
  each a thousand times does.
  - The render graph read the inventory alone and took a component nothing there renders to be a page, rendered once, so
    each of its elements got the atoms rather than one compound class. css-in-js-bench's lanes include their cases
    alone, and 1.68.0 grew the markup of its button case 50%.
  - The graph now also reads the root's other files whose text reaches into the inventory, by a relative path, an alias,
    a `#` import or a glob, directly or through one another, for what they render of it. Every build of an app reads the
    same: a package's name is not followed, since a server's bundle names a workspace package it leaves external, and
    the folders the config writes to are left out only to spare reading bundles.
  - What an `eager` `import.meta.glob` reads of each module it matches now runs an unknown number of times, as what a
    bare `import()` loads does, and each module a lazy glob loads is a page of its own, as one `lazy()` loads is.
  - A production app's build reads the 4,052 files of its root outside the inventory, 0.18 s once per build with listing
    them, and writes no class differently.
  - @bamboocss/config@1.68.1
  - @bamboocss/core@1.68.1
  - @bamboocss/generator@1.68.1
  - @bamboocss/logger@1.68.1
  - @bamboocss/plugin-svelte@1.68.1
  - @bamboocss/plugin-vue@1.68.1
  - @bamboocss/reporter@1.68.1
  - @bamboocss/shared@1.68.1
  - @bamboocss/types@1.68.1

## 1.68.0

### Patch Changes

- dfc6f80: Write a class string that only one element of a page carries as its atoms rather than as a compound class, in
  a production build with compound classes.

  A compound adds a selector beside each of its atoms to a stylesheet that every page loads, and saves only the element
  carrying it a few bytes. Before compiling, the build reads which components each module renders and how often: once
  for each element naming one, many times inside a list's callback, and as often as the most of any branch for elements
  a condition chooses between. A string reaching only elements rendered at most once a page is then written as its
  atoms.
  - A component handed to a prop or render callback, or a string handed to a prop other than `className`, keeps the
    compound.
  - A component `lazy()`, `loadable()` or `dynamic()` loads is counted where it is rendered, however the loader's
    function picks the export: `() => import('./Card')`, `.then((m) => ({ default: m.Card }))`,
    `async () => ({ default: (await import('./Card')).Card })`, a body awaiting the module into a name before its
    `return`, or loadable's `resolveComponent`. A loader choosing between modules, or importing through a helper, keeps
    the compounds of every export of what it loads.
  - A page writing more than 3% of the project's element classes, such as a layout or one of a site's few pages, keeps
    its compounds, since its classes are written into every view's HTML.
  - On a production app with 884 pages, the sheet is 11.7% smaller under brotli and 14% smaller gzipped. Its pages' HTML
    is 0.68% larger under brotli. A documentation site's output is unchanged.
  - Reading the graph takes about 0.4 s for 10,000 modules, once per build. The dev server, and a build with
    `pruneCss: false`, are unchanged.

- Updated dependencies [f1dce44]
- Updated dependencies [c1757f3]
- Updated dependencies [1ee4b34]
- Updated dependencies [3b36bff]
  - @bamboocss/config@1.68.0
  - @bamboocss/core@1.68.0
  - @bamboocss/shared@1.68.0
  - @bamboocss/generator@1.68.0
  - @bamboocss/reporter@1.68.0
  - @bamboocss/logger@1.68.0
  - @bamboocss/plugin-svelte@1.68.0
  - @bamboocss/plugin-vue@1.68.0
  - @bamboocss/types@1.68.0

## 1.67.13

### Patch Changes

- @bamboocss/config@1.67.13
- @bamboocss/core@1.67.13
- @bamboocss/generator@1.67.13
- @bamboocss/logger@1.67.13
- @bamboocss/plugin-svelte@1.67.13
- @bamboocss/plugin-vue@1.67.13
- @bamboocss/reporter@1.67.13
- @bamboocss/shared@1.67.13
- @bamboocss/types@1.67.13

## 1.67.12

### Patch Changes

- dbf7a65: A pattern's `.raw()` read from another module fails the build instead of compiling to the wrong styles. The
  compiler read `flex.raw({ direction: 'column' })` as its props rather than what the pattern makes of them, so
  `css(layout, { color: 'red' })` with `layout` exported from another module shipped `direction: column` and no
  `display: flex`, without an error: the module holding the call was never loaded, so its own `raw-call` never ran. The
  call is now refused where it is read, and the error names it and says what to write instead: call the pattern for its
  class and compose that with `cx()`.
- 2758744: Recipes kept together in an object of their module,
  `const styles = { button: cva({ … }), card: sva({ … }) }`, compile: `styles.button({ size })`,
  `styles['button']({ size })` and `styles.button.splitVariantProps(props)` become what the same recipe bound by itself
  compiles to, and each recipe in the object is erased. The build used to fail with `runtime-binding` on every such
  call.

  This holds where nothing else can read a recipe once it is erased: the object is a module-scope `const` that is not
  exported, aliased, spread, written to, passed along or read by a key known only at runtime, holds no spread, method or
  accessor, and has no other property called as a method. Anything else leaves the object as written and fails as
  before.

- Updated dependencies [66b04d3]
  - @bamboocss/core@1.67.12
  - @bamboocss/generator@1.67.12
  - @bamboocss/reporter@1.67.12
  - @bamboocss/config@1.67.12
  - @bamboocss/logger@1.67.12
  - @bamboocss/plugin-svelte@1.67.12
  - @bamboocss/plugin-vue@1.67.12
  - @bamboocss/shared@1.67.12
  - @bamboocss/types@1.67.12

## 1.67.11

### Patch Changes

- Updated dependencies [1f98492]
- Updated dependencies [ec77631]
- Updated dependencies [526ed09]
  - @bamboocss/core@1.67.11
  - @bamboocss/shared@1.67.11
  - @bamboocss/generator@1.67.11
  - @bamboocss/reporter@1.67.11
  - @bamboocss/config@1.67.11
  - @bamboocss/logger@1.67.11
  - @bamboocss/plugin-svelte@1.67.11
  - @bamboocss/plugin-vue@1.67.11
  - @bamboocss/types@1.67.11

## 1.67.10

### Patch Changes

- @bamboocss/config@1.67.10
- @bamboocss/core@1.67.10
- @bamboocss/generator@1.67.10
- @bamboocss/logger@1.67.10
- @bamboocss/plugin-svelte@1.67.10
- @bamboocss/plugin-vue@1.67.10
- @bamboocss/reporter@1.67.10
- @bamboocss/shared@1.67.10
- @bamboocss/types@1.67.10

## 1.67.9

### Patch Changes

- @bamboocss/config@1.67.9
- @bamboocss/core@1.67.9
- @bamboocss/generator@1.67.9
- @bamboocss/logger@1.67.9
- @bamboocss/plugin-svelte@1.67.9
- @bamboocss/plugin-vue@1.67.9
- @bamboocss/reporter@1.67.9
- @bamboocss/shared@1.67.9
- @bamboocss/types@1.67.9

## 1.67.8

### Patch Changes

- @bamboocss/config@1.67.8
- @bamboocss/core@1.67.8
- @bamboocss/generator@1.67.8
- @bamboocss/logger@1.67.8
- @bamboocss/plugin-svelte@1.67.8
- @bamboocss/plugin-vue@1.67.8
- @bamboocss/reporter@1.67.8
- @bamboocss/shared@1.67.8
- @bamboocss/types@1.67.8

## 1.67.7

### Patch Changes

- ccd577d: Editing the config under the Vite dev server or `bamboo codegen --watch` now rewrites every `styled-system`
  file the edit changes. The rebuild after an edit writes only the files the changed config paths reach, and that map
  had fallen behind what the files read: an edit to tokens, semantic tokens, breakpoints, container names or sizes,
  keyframes, mixins, `theme.colorPalette`, theme variants, utilities, `global.vars`, `global.fontface`,
  `global.positionTry` or `strictPropertyValues` left `styled-system/types` as it was until a restart wrote it whole,
  and one to `prefix` or `hash` left the token module and theme files naming the old variables. So did writing a
  config's first recipe, slot recipe or theme variant where it had no `theme` yet, since that change names only `theme`.
  A save that added the first recipe beside a pattern edit wrote no recipe, and one adding the first slot recipe beside
  a recipe edit wrote only the recipe edited. `packages/node/__tests__/config-edit-rebuild.test.ts` checks each kind of
  edit against a full codegen.

  The deprecated `no-overridden-by-mixin` ESLint rule, which reported nothing, is removed, as are the errors naming what
  replaced `pruneUnusedTokens`, `pruneUnusedKeyframes`, `prunePreflight`, `prune.preflight`, `prune.unresolved` and a
  strategy for `prune.tokens`. `@bamboocss/node` no longer installs `lodash.merge`, `pluralize`, `ts-pattern` or
  `@bamboocss/token-dictionary`, nor `@bamboocss/core` `browserslist`, none of which they imported.
  - @bamboocss/config@1.67.7
  - @bamboocss/core@1.67.7
  - @bamboocss/generator@1.67.7
  - @bamboocss/logger@1.67.7
  - @bamboocss/plugin-svelte@1.67.7
  - @bamboocss/plugin-vue@1.67.7
  - @bamboocss/reporter@1.67.7
  - @bamboocss/shared@1.67.7
  - @bamboocss/types@1.67.7

## 1.67.6

### Patch Changes

- @bamboocss/config@1.67.6
- @bamboocss/core@1.67.6
- @bamboocss/generator@1.67.6
- @bamboocss/logger@1.67.6
- @bamboocss/plugin-svelte@1.67.6
- @bamboocss/plugin-vue@1.67.6
- @bamboocss/reporter@1.67.6
- @bamboocss/shared@1.67.6
- @bamboocss/token-dictionary@1.67.6
- @bamboocss/types@1.67.6

## 1.67.5

### Patch Changes

- @bamboocss/config@1.67.5
- @bamboocss/core@1.67.5
- @bamboocss/generator@1.67.5
- @bamboocss/logger@1.67.5
- @bamboocss/plugin-svelte@1.67.5
- @bamboocss/plugin-vue@1.67.5
- @bamboocss/reporter@1.67.5
- @bamboocss/shared@1.67.5
- @bamboocss/token-dictionary@1.67.5
- @bamboocss/types@1.67.5

## 1.67.4

### Patch Changes

- ef32f20: A production build of an app writes out a component imported from another module even when it hands one of
  its module's functions to the element it renders, `<div onKeyDown={handleKeyDown}>`. Such a component used to be kept
  wherever another module used it, so its runtime `cx()` stayed in the bundle. Now the module declaring the function
  exports it under a reserved name, `__bambooFn_handleKeyDown`, and the module writing the component out imports it from
  that module directly. Library builds keep these components, since a library's exports are its API, and so do the dev
  server and builds with `inlineComponents: false`.

  The function has to be a function declaration with a body that nothing reassigns, in a script that imports from the
  `styled-system` and has no `'use client'` or `'use server'` directive. Story and fixture files never export one:
  Storybook and Cosmos render each of their exports. A module exports every such function that a component its exports
  reach hands an element, read off its own source, whether or not another module writes that component out, so code
  listing a module's exports at runtime can see these names; the bundle drops the ones nothing imports.
  - @bamboocss/config@1.67.4
  - @bamboocss/core@1.67.4
  - @bamboocss/generator@1.67.4
  - @bamboocss/logger@1.67.4
  - @bamboocss/plugin-svelte@1.67.4
  - @bamboocss/plugin-vue@1.67.4
  - @bamboocss/reporter@1.67.4
  - @bamboocss/shared@1.67.4
  - @bamboocss/token-dictionary@1.67.4
  - @bamboocss/types@1.67.4

## 1.67.3

### Patch Changes

- cab0fde: Production builds drop the runtime registration of a module-scope style along with the last code reading it.
  A `const base = css(…)` that a runtime `cx()` reads was registered in a statement at the top of its module, which the
  bundler kept after removing every function that read the style, as it does for a component the compiler wrote out at
  every call site. The registration now rides in the style's initializer, as an exported style's already did, so it goes
  with the binding. The stylesheet keeps such a style's rules, since the bundler reports the removal of an export only.
  A style written inline in a component, `cx(css({…}), className)`, still registers where its module starts.
  - @bamboocss/config@1.67.3
  - @bamboocss/core@1.67.3
  - @bamboocss/generator@1.67.3
  - @bamboocss/logger@1.67.3
  - @bamboocss/plugin-svelte@1.67.3
  - @bamboocss/plugin-vue@1.67.3
  - @bamboocss/reporter@1.67.3
  - @bamboocss/shared@1.67.3
  - @bamboocss/token-dictionary@1.67.3
  - @bamboocss/types@1.67.3

## 1.67.2

### Patch Changes

- 8740a1e: Fix four ways a production build could compile a module wrongly.
  - `cx.bind(…)`, `cx.call(…)` and `cx.apply(…)` are left as written. Their arguments were composed as a `cx()` join's,
    though the first is `this` and `bind` returns a function.
  - The import of the compiler's runtime ends its statement, so a module with code after its last import on the same
    line, minified or written as one line, still parses.
  - An import whose last value read was composed into a class, or whose component was written out where it is used,
    keeps a bare import beside it. A TypeScript transform elided the whole import, and with it its module's side
    effects, such as a stylesheet it imports.
  - Under Vue's JSX, a style a custom element such as `<ds-button>` reads keeps its runtime registration: Vue resolves a
    tag it does not know as HTML or SVG to a component, which may merge the class with `cx`.

- c1505b7: Production builds can precompute small `cx()` joins of multiple dynamic recipes and local style lookups such
  as `cx(base, styles[variant])`. The generated code selects an already merged class for each combination. Larger
  combinations and objects that might be mutated keep the runtime join.
- 8f2c7c6: Production builds skip runtime class registrations for unread local styles and for local components whose
  uses the compiler has fully inlined. Styles and components that can still reach a runtime `cx()` keep their
  registrations.

  Stylesheet pruning now checks required classes using the selectors it already parsed, saving a second pass.

- 9c48cea: Bamboo can now compose static properties of local style objects in production builds. For example,
  `cx(styles.card, active && styles.active)` can become a choice between precompiled classes. Properties read only by
  elements or fully compiled joins no longer need runtime registrations.
- 5d0fa4f: Production builds can drop an exported style's runtime registration when the bundler removes the export.
  Bamboo writes the compiled class directly where an intrinsic JSX element reads an exact imported style, unless the
  style is read through a package whose `sideEffects` lets the bundler drop it. Styles passed to components or merged at
  runtime keep their registrations and the CSS rules they need. A `vite build` of one environment that writes no SSR
  manifest also drops the rules only a removed export needed; a run of several `build()` calls sharing the plugin keeps
  them, since a later build can render what an earlier one removed.
  - @bamboocss/config@1.67.2
  - @bamboocss/core@1.67.2
  - @bamboocss/generator@1.67.2
  - @bamboocss/logger@1.67.2
  - @bamboocss/plugin-svelte@1.67.2
  - @bamboocss/plugin-vue@1.67.2
  - @bamboocss/reporter@1.67.2
  - @bamboocss/shared@1.67.2
  - @bamboocss/token-dictionary@1.67.2
  - @bamboocss/types@1.67.2

## 1.67.1

### Patch Changes

- @bamboocss/config@1.67.1
- @bamboocss/core@1.67.1
- @bamboocss/generator@1.67.1
- @bamboocss/logger@1.67.1
- @bamboocss/plugin-svelte@1.67.1
- @bamboocss/plugin-vue@1.67.1
- @bamboocss/reporter@1.67.1
- @bamboocss/shared@1.67.1
- @bamboocss/token-dictionary@1.67.1
- @bamboocss/types@1.67.1

## 1.67.0

### Minor Changes

- 02cfcba: Write a component that only styles an element out where it is used, in production builds.
  `<GhostButton>{i}</GhostButton>`, whose component renders `<Button className={cx(ghost, className)}>`, whose component
  renders `<button className={cx(base, className)}>`, compiles to `<button className="…">{i}</button>`: one element, one
  compound class composed from every level, and no component left to call when it renders.

  A component is written out when it is a function of its props returning one element whose attributes are literals,
  props, conditions over props such as `tabIndex={isActive ? 0 : -1}`, and functions its module declares such as
  `onKeyDown={handleKeyDown}`; whose class is composed as `cx()` composes one — styles the build knows exactly, literal
  classes, props, conditions over them and recipes; and which holds text, props, conditions over them, the `children`
  prop once, and intrinsic elements of the same kind. `<Tab>Specs</Tab>`, whose component renders
  `<li><button>{children}</button></li>`, compiles to that `<li>` with `Specs` in its `<button>`, each element given its
  own class. A function of the module is named only where the element is in that module, nothing shadows it, and it has
  its value by the time the element is made. A recipe is a `cva()` of the component's module or one it imports, or a
  recipe of the config, called with nothing or an object of literals and props: a variant the element passes a literal
  for, or nothing, is decided, and one it passes an expression for is looked up, the lookup a `cvaMap` table as a recipe
  call compiles to anywhere. A recipe component written as the documentation shows one is written out too:
  `const [variantProps, rest] = button.splitVariantProps(props)` before it returns
  `<button {...rest} className={cx(button(variantProps), props.className)} />`, where `button` is a `cva()` or a recipe
  of the config, its variants selecting the class and every other prop the element passes an attribute, as the split
  gives them. One reading `variantProps` or `rest` any other way keeps its component. That holds in the module and
  across modules, through re-exports and default exports, for React's `className` and for Solid's `class` and `props.x`,
  and for React's `memo()` and `forwardRef()` of a component, a `ref` going to the element `forwardRef()` gives it. A
  condition over a prop is decided where the element passes a literal and asked where it passes an expression, and a
  class the build cannot read is joined by `cx` at runtime. Anything else keeps the component: another component among
  what it writes around its children, a hook or any other call, any other statement before the `return`, a `ref` a
  component does not give on that way, a `memo()` with a comparison of its own, a spread of the element's props, or a
  component of a package installed in `node_modules`. A workspace package linked there, as a design system imported as
  `@acme/ds` is, is read where the link leads, and the module rendering its components depends on them there. An element
  is written out only where it reaches the page itself: a child of an intrinsic element, or of one written out to one,
  or what a component returns, through conditions, arrays, fragments and the callbacks of `.map()` and `Array.from()`.
  One handed to another component, as a child, a prop, a variable or what a helper returns, keeps its component, which
  that component can tell apart by `child.type` or clone with props of its own. The module rendering one depends on
  every module it was read from, so editing a component rebuilds what wrote it out.

  With Solid, where its plugin compiles every module's JSX, an element is written out wherever it is, as a child of
  `<Show>` or in the callback of `<For>` too, since what it makes is DOM that no component can tell apart from the
  element written out in its place; and a prop that calls anything, such as a signal, which Solid compiles to a getter
  calling it at each read, is written out wherever the component reads it, and runs as often as it did. A component
  destructuring its props reads each once, as it is made, so an element passing it one that Solid would read again as it
  changes keeps its component. Where Solid's plugin shares the build with React's, React's rules hold, and that one too.

  On the css-in-js benchmark's React lane, server rendering of `compose-6` went from 1.46 to 3.73 million renders a
  second, of `compose-3` up 79% and of `button-variants-nested` up 68%, of `compose-1`, `button-variants` and
  `btn-variant` up 16% to 22%, and of `tabs`, whose tab writes a `<li>` around a `<button>`, up 11%; the HTML of
  `button-variants-nested` went from 55 KB to 37 KB and of `compose-3` and `compose-6` from 46 KB to 37 KB. On its Solid
  lane, `compose-6` went from 1.16 to 10.56 million renders a second, `compose-3` from 2.19 to 10.47 million,
  `button-variants-nested` from 2.46 to 10.12 million and `btn-variant`, whose variant is a signal read, from 2.76 to
  7.14 million; `button-variants` and `compose-1` rose 54% and 56%, `tabs`, whose tabs read signals, 68%, and
  `multifile-composition` 54%. Every case's screenshot, on either lane, is pixel-identical with it and without it, and
  to the plain-CSS lane's, and its SSR, hydration, update and mount pass the benchmark's browser checks. A module whose
  components are all written out where they are used is left out of the bundle, on Vite 7 and on Vite 8. A build pays
  about 13 µs per element written out, between the native analysis and the fold, as much where its component writes
  elements around its children, and about 20 µs for one whose class calls a recipe.

  The dev server keeps every component, and so does a build with Vue's JSX plugin, whose components pass the attributes
  they do not declare on to their root element. A build warns where Solid's plugin is listed before `bamboocss()`, since
  Solid's compiler then replaces the JSX first and leaves none to write out. Set `inlineComponents: false` in the Vite
  plugin options to keep them in builds too.

### Patch Changes

- Updated dependencies [9a04cc0]
  - @bamboocss/shared@1.67.0
  - @bamboocss/generator@1.67.0
  - @bamboocss/config@1.67.0
  - @bamboocss/core@1.67.0
  - @bamboocss/reporter@1.67.0
  - @bamboocss/token-dictionary@1.67.0
  - @bamboocss/logger@1.67.0
  - @bamboocss/plugin-svelte@1.67.0
  - @bamboocss/plugin-vue@1.67.0
  - @bamboocss/types@1.67.0

## 1.66.0

### Minor Changes

- 7f23c20: Write every compiled class string as a compound class in production builds, not only one an element alone
  reads, and let the runtime `cx` merge them. A compound `cx` may meet — handed to a component, exported, joined with a
  class passed in — is registered with it by the module writing it, and `cx` merges it as its atoms, writing it back
  whole where nothing overrode one and as the atoms that are left where something did; those atoms keep rules of their
  own. A wrapper chain, each level `cx(own, className)`, now puts one compound per contributing level on its element
  where it put every atom, and `cx(styles, className)` is written as such rather than as
  `className ? cx(atoms, className) : compound`.

  On the css-in-js benchmark's lane, the server-rendered HTML of `button-variants-nested` went from 308 KB to 55 KB, of
  `compose-3` and `compose-6` from 140 KB to 46 KB and of `multifile-shop` from 490 KB to 251 KB, with server-rendered
  requests per second 17% to 46% above atoms on those cases. The documentation site's prerendered pages went from 1,363
  KB to 1,277 KB gzipped (1,518 KB with atoms), and its stylesheet from 14,524 to 16,024 gzipped bytes. A cached `cx`
  costs what it did, and one merging a pair for the first time about 9% more. Rendered in Chromium, every element had
  the same computed style as with atoms.

  A build with `pruneCss: false` writes atoms now: compounds are given their rules by the pass it turns off.

### Patch Changes

- Updated dependencies [7f23c20]
  - @bamboocss/generator@1.66.0
  - @bamboocss/reporter@1.66.0
  - @bamboocss/config@1.66.0
  - @bamboocss/core@1.66.0
  - @bamboocss/logger@1.66.0
  - @bamboocss/plugin-svelte@1.66.0
  - @bamboocss/plugin-vue@1.66.0
  - @bamboocss/shared@1.66.0
  - @bamboocss/token-dictionary@1.66.0
  - @bamboocss/types@1.66.0

## 1.65.0

### Minor Changes

- 02da1e9: Write one class for a class string only an element reads, in production builds.
  `<div className={css({ … })}>` used to carry one atom per declaration; the markup now carries one class, and the
  stylesheet adds it to every rule its atoms have, so the element matches the same rules in the same cascade sublayers
  and order and renders the same.

  A string is compounded where it reaches nothing but the `className` or `class` of an element: written there, chosen by
  a condition, joined by a template, or bound to a module-scope `const` nothing exports whose every read is one of those
  or an argument of a `cx()` the compiler composes; from `css()`, patterns, `cx()` and recipe calls alike. A string
  handed to a component, exported, or joined by a `cx()` left to the runtime keeps its atoms, which `cx()` merges by. A
  component's `cx(styles, className)` on an element, with `className` a plain name, compiles to
  `className ? cx(atoms, className) : compound`. A `cx()` written out per combination, and a recipe's lookup table,
  write what every combination shares as one compound and the rest of each as another.

  On the css-in-js benchmark's lane, the server-rendered HTML of `product-grid` at 400 cards went from 795 KB to 251 KB,
  of `realistic-button` at 1,000 from 690 KB to 159 KB, of `tabs` from 621 KB to 152 KB, and the stylesheet each page
  needs got smaller too (1,871 to 1,311 gzipped bytes for `product-grid`). The documentation site's 87 prerendered pages
  went from 1,518 KB to 1,363 KB gzipped, its stylesheet from 14,842 to 14,524 gzipped bytes. Rendered in Chromium,
  every element had the same computed style as with atoms: each benchmark case at three widths with `:hover`, `:focus`
  and `:active` forced, and eight of the site's pages at two widths, before and after hydration.

  The dev server writes atoms. Set `compoundClasses: false` in the Vite plugin options to write atoms in builds too.

### Patch Changes

- 6e32b07: Compile a `cx()` call past 32 combinations of its conditions' answers when its conditions set properties
  apart. A call is written out whole, one class string per combination, which doubles with every independent condition,
  so
  `cx(base, active && raised, size === 'sm' && small, size === 'lg' && large, wide && full, dense && tight, muted && soft)`
  was left to the runtime `cx`, which merged its arguments again on every render.

  Such a call is now split into the classes no condition changes and, per group of conditions setting a property in
  common, the classes each answer of the group gives, written once into a table the module declares. The groups'
  ternaries choose a number, and `cxJoin`, which the plugin serves with the other helpers compiled code calls, joins the
  table's strings for it once and keeps the string in the table. A call of six conditions in four such groups takes 9ns
  where the runtime join took 280ns, and 28ns beside a class passed in where it took 306ns.

  Only a call whose conditions run nothing but reads is split, since each group asks its own: one with a condition that
  could run something, or passing a class through as written, stays the runtime join, as does one with a single group of
  more than 32 combinations. A call within 32 is written out whole as before, so nothing that compiled before changes.

- Updated dependencies [6e32b07]
  - @bamboocss/shared@1.65.0
  - @bamboocss/config@1.65.0
  - @bamboocss/core@1.65.0
  - @bamboocss/generator@1.65.0
  - @bamboocss/reporter@1.65.0
  - @bamboocss/token-dictionary@1.65.0
  - @bamboocss/logger@1.65.0
  - @bamboocss/plugin-svelte@1.65.0
  - @bamboocss/plugin-vue@1.65.0
  - @bamboocss/types@1.65.0

## 1.64.12

### Patch Changes

- 41dcb79: Compile only the combinations of a `cx()` call's conditions that a value can reach. Conditions comparing one
  value with different literals were treated as independent, so
  `cx(base, variant === 'secondary' && secondary, variant === 'ghost' && ghost)` wrote out a class string for `variant`
  being both, and a component comparing one prop with each of its values doubled what it compiled to at every
  comparison. Six such comparisons were sixty-four combinations, past the thirty-two a call compiles to, and the call
  was left to the runtime `cx`.

  A condition the answers before it have decided is no longer asked: where `size === 'sm'` answered yes, `size === 'lg'`
  is not asked, and neither is `!active` where `active` was. This holds for a value read as it is (`size`,
  `props.size`), tested or negated, or compared with a literal by `===` or `!==`, and stops at a condition that could
  run something, such as a call, which may change what a later one answers. A `css()` call holding choices is decided
  the same way, within the call and by the conditions of a `cx()` composing it.

- 7474779: Load the native extractor once per process instead of on every native call. In a published install, each call
  first failed to find `@bamboocss/native-extractor`, a package only the workspace has, before falling back to the
  prebuilt binary: about 45 µs a call, paid once for every module the Vite plugin compiles and for every extraction pass
  and token accounting.
- 61f3ff0: Return the same class string again for a selection a recipe compiled in segments has made before. Joining the
  segments built a new string on every call, and a `cx()` the call was passed to, as in `cx(button(props), className)`,
  could only find a string it had not seen in its cache by hashing it whole. On the docs site's button that call takes
  87 ns where it took 472 ns.
  - Segments are read by `cvaJoin`, a helper of their own beside `cvaMap`. Memoized in a branch of `cvaMap`, the join
    was inlined wherever `cvaMap` was, and a table's lookup ran about 25% slower once segments had run. An app with no
    recipe compiled in segments ships about 9 B more gzipped; one with them, about 181 B.
  - A lookup table in a module where a statement comes before the first import is a hoisted `var` that the first call to
    read it assigns, where it was built in the call on every one: such a call on the docs site's button takes 53 ns
    where it took 277 ns.

- Updated dependencies [a1d6bb3]
- Updated dependencies [61f3ff0]
- Updated dependencies [cc699d7]
  - @bamboocss/core@1.64.12
  - @bamboocss/shared@1.64.12
  - @bamboocss/config@1.64.12
  - @bamboocss/generator@1.64.12
  - @bamboocss/reporter@1.64.12
  - @bamboocss/token-dictionary@1.64.12
  - @bamboocss/logger@1.64.12
  - @bamboocss/plugin-svelte@1.64.12
  - @bamboocss/plugin-vue@1.64.12
  - @bamboocss/types@1.64.12

## 1.64.11

### Patch Changes

- 03dee0d: Join the classes compiled code merges at runtime with the plugin's `cx`, written for the project's `prefix`,
  instead of the `cx` the module imported. For a workspace design system that was its own `styled-system`'s `cx`,
  generated by another release or for that package's config. `cx` merges by reading class names past the prefix it was
  generated for, so one generated for another prefix read none of the app's classes as atoms:
  `cx(button({ size }), className)` kept the recipe's padding beside the one `className` passed to replace it, and the
  stylesheet's order chose between them, with no error.

  In a compiled module, `cx` imported from a `styled-system` is now bound to the one `virtual:bamboo/compiled` serves,
  so a call the compiler writes, one it leaves as written and any other read of `cx` all reach it, and
  `export { cx } from` a `styled-system` re-exports it.

- db3c13a: Compile a module whose import follows a string or quoted word ending in `from`, `import` or `require`, such
  as a comment reading `keep the "import" below first` or an object key `"import"`. Before parsing, the compiler decides
  from a module's text whether it can reach Bamboo, and it took that word's closing quote for the start of an import
  path and read on to the next quote, the real import's. A module whose only route to Bamboo was that import, a recipe
  defined in another file or a workspace design system, was skipped: its recipe calls shipped uncompiled and threw when
  it loaded.

  Extraction's file scan read such text the same way within a line, which could leave a file unread and the classes it
  asks for without rules.

- Updated dependencies [03dee0d]
- Updated dependencies [166401c]
- Updated dependencies [7bf6545]
- Updated dependencies [67b63c3]
  - @bamboocss/generator@1.64.11
  - @bamboocss/shared@1.64.11
  - @bamboocss/config@1.64.11
  - @bamboocss/core@1.64.11
  - @bamboocss/types@1.64.11
  - @bamboocss/reporter@1.64.11
  - @bamboocss/token-dictionary@1.64.11
  - @bamboocss/logger@1.64.11
  - @bamboocss/plugin-svelte@1.64.11
  - @bamboocss/plugin-vue@1.64.11

## 1.64.10

### Patch Changes

- f25f83e: Stop `@bamboocss/types` importing packages it does not depend on. Its declarations imported `TSConfig` from
  `pkg-types` and `Difference` from `microdiff`, both only its devDependencies. A project type-checking them with
  `skipLibCheck` off failed with "Cannot find module" unless its package manager happened to hoist both packages, and
  with `skipLibCheck` on both types were `any`.
  - Both types are now written out in the package. `DiffConfigResult['diffs']`, which the `config:change` hook receives,
    keeps `microdiff`'s shape.
  - `TSConfig` types the two compiler options Bamboo reads, `baseUrl` and `paths`, and gives every other option the type
    `unknown`.
  - `@bamboocss/node` no longer depends on `pkg-types`, which it listed only so that this import resolved.

- Updated dependencies [f25f83e]
  - @bamboocss/types@1.64.10
  - @bamboocss/config@1.64.10
  - @bamboocss/core@1.64.10
  - @bamboocss/generator@1.64.10
  - @bamboocss/logger@1.64.10
  - @bamboocss/plugin-svelte@1.64.10
  - @bamboocss/plugin-vue@1.64.10
  - @bamboocss/reporter@1.64.10
  - @bamboocss/token-dictionary@1.64.10
  - @bamboocss/shared@1.64.10

## 1.64.9

### Patch Changes

- 8273a7d: Say why a call is `dynamic`. A `css()`, pattern, `token()` or `keyframes()` call the compiler could not
  compile printed `css() — dynamic` and nothing else unless the evaluator had refused code, and then advised
  `staticCss`, which does not make a call compile. The line now names what the build cannot know and where:

  ```text
  9: css() — dynamic: `pads[size]` at src/bar.tsx:9:46 reads a property by a key known only at runtime
  12: css() — dynamic: its 6 choices give more combinations of answers than one call compiles to
  16: css() — dynamic: `h` at src/bar.tsx:16:39 is a parameter, so only the caller knows its value
  ```

  - The reasons are a parameter or a value read off one, a lookup by a key known only at runtime, a spread or computed
    key the build cannot enumerate, a choice inside a spread, inside another value, in a pattern or written with `&&`, a
    choice whose test reads a Bamboo import or a recipe, and more than 32 combinations of choices. Where a read leads to
    a declaration elsewhere in the module, the line points there.
  - After the list, the error says once for each reason what to write instead, and no longer mentions `staticCss`.
  - A `css()` or pattern argument the build cannot read as a whole, `css(pads[size])` or `css(styles)`, now warns as one
    under a key did; it warned of nothing.
  - The warning no longer says the runtime names a class for what the build could not see: there is no such runtime, and
    the call fails to compile. It gives each reason its own fix rather than `staticCss`, and names a property once. A
    recipe's warning says its calls compile without the declaration, where it said the element loses every style and to
    set `className`; the `no-unresolved-styles` lint rule reports the same words.

- ab8804e: Say when nothing imports `virtual:bamboo.css` before the build fails on it, and make `bamboo init` write a
  config and a `.gitignore` that fit the project.
  - A dev server whose modules compiled to Bamboo classes, with nothing importing the stylesheet, says so once it has
    served the page and gone quiet:
    `src/app.tsx was compiled to Bamboo class values, but nothing has imported "virtual:bamboo.css", so it renders unstyled`.
    It said nothing, the page rendered unstyled, and only `vite build` failed.
  - `bamboo doctor` reports a project that registers `@bamboocss/vite` and whose files never import
    `virtual:bamboo.css`. The import is found wherever it is: an entry module outside `include`,
    `.storybook/preview.ts`, `nuxt.config.ts`.
  - The build's error no longer says class values were compiled when none were. It fails the same: the stylesheet also
    holds the tokens a compiled `token()` reads, preflight and global styles.
  - `bamboo init` writes the `include` the project's installation guide gives, read off `package.json`. It wrote
    `./src/**` and `./pages/**` for JS and TS files whatever the project was, which missed React Router's `app/`, a Nuxt
    project's folders, and every `.vue`, `.svelte` and `.astro` file, so the build failed on the first module it
    compiled there. The next steps it prints link the framework's guide.
  - `bamboo init --cwd <dir>` updates the `.gitignore` of the project it names. It looked from the folder the command
    ran in, and created one there when it found none. The file is now the nearest one inside the project's repository,
    or a new one beside the config, never one beyond the repository; and its line is relative to it, so a nested app's
    `src/styled-system` is written `apps/web/src/styled-system` in the repository's `.gitignore`.

- Updated dependencies [caf408c]
- Updated dependencies [ab8804e]
  - @bamboocss/config@1.64.9
  - @bamboocss/core@1.64.9
  - @bamboocss/generator@1.64.9
  - @bamboocss/reporter@1.64.9
  - @bamboocss/logger@1.64.9
  - @bamboocss/plugin-svelte@1.64.9
  - @bamboocss/plugin-vue@1.64.9
  - @bamboocss/shared@1.64.9
  - @bamboocss/token-dictionary@1.64.9
  - @bamboocss/types@1.64.9

## 1.64.8

### Patch Changes

- c371311: Compile a `css()` call holding several choices between known styles, where only one compiled and a second
  failed the build as `dynamic`: `css({ color: active ? 'white' : 'gray.700', bg: loud ? 'red.500' : 'transparent' })`
  compiles to its tests choosing one class string per combination of answers.
  - A choice inside another's answer is asked only where that answer is taken, as the call asked it, and every test runs
    as often as the call ran it. A plain read such as `props.active` written twice is asked once, where every test in
    the call is a plain read.
  - Choices compile beside a spread of known styles and after another argument, merged where they are written. A choice
    inside a spread is still `dynamic`: extraction cannot tell which properties either answer sets.
  - Past 32 combinations a call is `dynamic`, as a `cx()` is past 32.

- 3e6ecbf: Read an import whose specifier has a comment in front of it, `from /* the recipe */ './recipes'`, in both
  scans that decide without parsing whether a module can reach bamboo, and count one spelled with an escape,
  `'./recipes'`.
  - The Vite compiler skipped such a module: the build passed, and a recipe call in it shipped uncompiled, to throw when
    it was loaded, in the client and in SSR.
  - Extraction dropped such a file whenever it imported anything else as well, so the classes its call asked for had no
    rule.
  - A comment that only wraps after the word "from", or `Array.from(` with a comment before its argument, is still not
    an import, so a module that reaches nothing bamboo is still skipped.

- Updated dependencies [3e6ecbf]
- Updated dependencies [63749e5]
- Updated dependencies [9a12241]
- Updated dependencies [a6e7819]
  - @bamboocss/shared@1.64.8
  - @bamboocss/generator@1.64.8
  - @bamboocss/config@1.64.8
  - @bamboocss/core@1.64.8
  - @bamboocss/reporter@1.64.8
  - @bamboocss/token-dictionary@1.64.8
  - @bamboocss/logger@1.64.8
  - @bamboocss/plugin-svelte@1.64.8
  - @bamboocss/plugin-vue@1.64.8
  - @bamboocss/types@1.64.8

## 1.64.7

### Patch Changes

- 11680bb: Compile a ternary inside `css()` whatever its test reads when both styles are known:
  `css({ padding: compact ? '2' : '4' })` with `compact` a prop compiles to `compact` choosing between two class
  strings, asked where the call was, once. The test used to have to read a local `const` initialized by a ternary of
  literals, and anything else failed the build as `dynamic`.
  - The test may read anything but a Bamboo import or a recipe, which the compiler removes, and may not hold a call it
    compiles on its own.
  - A call holds one choice. Give a second its own `css()` call: `cx()` composes them into every combination, asking
    each test only where the call would have.
  - @bamboocss/config@1.64.7
  - @bamboocss/core@1.64.7
  - @bamboocss/generator@1.64.7
  - @bamboocss/logger@1.64.7
  - @bamboocss/plugin-svelte@1.64.7
  - @bamboocss/plugin-vue@1.64.7
  - @bamboocss/reporter@1.64.7
  - @bamboocss/shared@1.64.7
  - @bamboocss/token-dictionary@1.64.7
  - @bamboocss/types@1.64.7

## 1.64.6

### Patch Changes

- 9c15d95: Compile recipe calls imported through JavaScript specifiers such as `./styles.js` when they resolve to
  TypeScript source. The Vite skip check now uses the same extension substitutions as the extraction scan, so client and
  SSR bundles keep the recipe's class strings and CSS.
- Updated dependencies [9c15d95]
  - @bamboocss/shared@1.64.6
  - @bamboocss/config@1.64.6
  - @bamboocss/core@1.64.6
  - @bamboocss/generator@1.64.6
  - @bamboocss/reporter@1.64.6
  - @bamboocss/token-dictionary@1.64.6
  - @bamboocss/logger@1.64.6
  - @bamboocss/plugin-svelte@1.64.6
  - @bamboocss/plugin-vue@1.64.6
  - @bamboocss/types@1.64.6

## 1.64.5

### Patch Changes

- 2c3be23: Compile a finite ternary inside `css()` when its test reads a local `const` initialized by a ternary of
  literals and both style branches are known. The compiled call selects between precomputed class strings, including
  when it composes with other styles in `cx()`.
- f1eafd4: Extraction no longer runs what bamboo generates for `css()`, `cx()`, `cva()`, `sva()`, a recipe or a pattern
  when it evaluates a value holding a call to one. None of them can give the build a value, yet every call parsed its
  module afresh. Once a project has a recipe, extraction evaluates every JSX attribute, `className={css(…)}` among them,
  and that was most of its time: a 1,000-module app whose components make those calls in JSX builds in 392 ms where it
  took 1,306, and the docs site extracts in 12–18 ms where it took 104.
  - A call the compiler cannot compile because a style reads such a call's result, as `css(flex({ gap: '2' }))` does,
    now says so at that call: "`flex({ gap: '2' })` at src/card.ts:7:22 is a call the compiler replaces, so what it
    returns is not known at build time". It pointed at the `throw` in the generated helpers for `css()` and a pattern,
    and gave no reason for a recipe.
  - Output is unchanged: the docs site's client and server builds, 676 files, are byte-identical.

- 2f924ea: The token table crosses into the native engine once per config load, instead of with every module the
  compiler transforms. Each call converted every token again, about 0.44 µs a token: 0.2 ms a module with the default
  preset and 0.8 ms with `preset-atlaskit`'s 1,655 tokens, more than compiling most modules takes, in every build and on
  every dev-server transform. A call now costs the same whatever the design system holds: a 1,000-module app builds in
  289 ms where it took 422 with the default preset, and in 318 ms where it took 763 with 1,651 tokens.
  - Output is unchanged: the docs site's client and server builds, 676 files, are byte-identical.

- Updated dependencies [2dbbbc3]
  - @bamboocss/generator@1.64.5
  - @bamboocss/types@1.64.5
  - @bamboocss/reporter@1.64.5
  - @bamboocss/config@1.64.5
  - @bamboocss/core@1.64.5
  - @bamboocss/logger@1.64.5
  - @bamboocss/plugin-svelte@1.64.5
  - @bamboocss/plugin-vue@1.64.5
  - @bamboocss/token-dictionary@1.64.5
  - @bamboocss/shared@1.64.5

## 1.64.4

### Patch Changes

- @bamboocss/config@1.64.4
- @bamboocss/core@1.64.4
- @bamboocss/generator@1.64.4
- @bamboocss/logger@1.64.4
- @bamboocss/plugin-svelte@1.64.4
- @bamboocss/plugin-vue@1.64.4
- @bamboocss/reporter@1.64.4
- @bamboocss/shared@1.64.4
- @bamboocss/token-dictionary@1.64.4
- @bamboocss/types@1.64.4

## 1.64.3

### Patch Changes

- f777cff: Drop `fs-extra`: `node:fs` does every file operation the runtime used it for, so a build no longer loads it
  and the packages it depends on, and loading the engine in a fresh process takes about 80 ms where it took 85.
  `bamboo debug` writes its files twenty at a time, as codegen does, because `node:fs` fails a write that runs out of
  file handles where `fs-extra` queued it and tried again.
  - @bamboocss/config@1.64.3
  - @bamboocss/core@1.64.3
  - @bamboocss/generator@1.64.3
  - @bamboocss/logger@1.64.3
  - @bamboocss/plugin-svelte@1.64.3
  - @bamboocss/plugin-vue@1.64.3
  - @bamboocss/reporter@1.64.3
  - @bamboocss/shared@1.64.3
  - @bamboocss/token-dictionary@1.64.3
  - @bamboocss/types@1.64.3

## 1.64.2

### Patch Changes

- Updated dependencies [33bec68]
  - @bamboocss/core@1.64.2
  - @bamboocss/generator@1.64.2
  - @bamboocss/reporter@1.64.2
  - @bamboocss/config@1.64.2
  - @bamboocss/logger@1.64.2
  - @bamboocss/plugin-svelte@1.64.2
  - @bamboocss/plugin-vue@1.64.2
  - @bamboocss/shared@1.64.2
  - @bamboocss/token-dictionary@1.64.2
  - @bamboocss/types@1.64.2

## 1.64.1

### Patch Changes

- @bamboocss/config@1.64.1
- @bamboocss/core@1.64.1
- @bamboocss/generator@1.64.1
- @bamboocss/logger@1.64.1
- @bamboocss/plugin-svelte@1.64.1
- @bamboocss/plugin-vue@1.64.1
- @bamboocss/reporter@1.64.1
- @bamboocss/shared@1.64.1
- @bamboocss/token-dictionary@1.64.1
- @bamboocss/types@1.64.1

## 1.64.0

### Patch Changes

- Updated dependencies [f002504]
  - @bamboocss/core@1.64.0
  - @bamboocss/generator@1.64.0
  - @bamboocss/types@1.64.0
  - @bamboocss/shared@1.64.0
  - @bamboocss/config@1.64.0
  - @bamboocss/reporter@1.64.0
  - @bamboocss/logger@1.64.0
  - @bamboocss/plugin-svelte@1.64.0
  - @bamboocss/plugin-vue@1.64.0
  - @bamboocss/token-dictionary@1.64.0

## 1.63.0

### Patch Changes

- Updated dependencies [a5eb1bb]
  - @bamboocss/generator@1.63.0
  - @bamboocss/reporter@1.63.0
  - @bamboocss/config@1.63.0
  - @bamboocss/core@1.63.0
  - @bamboocss/logger@1.63.0
  - @bamboocss/plugin-svelte@1.63.0
  - @bamboocss/plugin-vue@1.63.0
  - @bamboocss/shared@1.63.0
  - @bamboocss/token-dictionary@1.63.0
  - @bamboocss/types@1.63.0

## 1.62.1

### Patch Changes

- @bamboocss/config@1.62.1
- @bamboocss/core@1.62.1
- @bamboocss/generator@1.62.1
- @bamboocss/logger@1.62.1
- @bamboocss/plugin-svelte@1.62.1
- @bamboocss/plugin-vue@1.62.1
- @bamboocss/reporter@1.62.1
- @bamboocss/shared@1.62.1
- @bamboocss/token-dictionary@1.62.1
- @bamboocss/types@1.62.1

## 1.62.0

### Patch Changes

- Updated dependencies [65c8c4a]
  - @bamboocss/core@1.62.0
  - @bamboocss/generator@1.62.0
  - @bamboocss/reporter@1.62.0
  - @bamboocss/config@1.62.0
  - @bamboocss/logger@1.62.0
  - @bamboocss/plugin-svelte@1.62.0
  - @bamboocss/plugin-vue@1.62.0
  - @bamboocss/shared@1.62.0
  - @bamboocss/token-dictionary@1.62.0
  - @bamboocss/types@1.62.0

## 1.61.0

### Patch Changes

- Updated dependencies [857d4e6]
- Updated dependencies [d1bd873]
  - @bamboocss/core@1.61.0
  - @bamboocss/generator@1.61.0
  - @bamboocss/reporter@1.61.0
  - @bamboocss/config@1.61.0
  - @bamboocss/logger@1.61.0
  - @bamboocss/plugin-svelte@1.61.0
  - @bamboocss/plugin-vue@1.61.0
  - @bamboocss/shared@1.61.0
  - @bamboocss/token-dictionary@1.61.0
  - @bamboocss/types@1.61.0

## 1.60.3

### Patch Changes

- e8317ed: A value imported through a package is evaluated again when a `package.json` appears closer to the importer
  than the one it resolved through: one that takes over a `#` import, or the package installed into a nearer
  `node_modules`. Only the manifest found was recorded, so the answer cached across transforms went on resolving through
  the farther one, and the dev server kept serving the old class until it restarted.
  - Each manifest looked for and not found is now recorded with the configuration files an extraction reads, so its
    arrival invalidates what depended on its absence.
  - A cached answer checks each file it depends on once per call rather than once per answer: a module four directories
    deep importing 21 values from a package compiles in 1.6ms, where it took 1.9ms before and 2.4ms with the new
    manifests and no such check.

- c2eb8ba: A Vue or Svelte component whose `<script lang="ts">` holds TypeScript that TSX cannot read, such as a generic
  arrow `<T>(list: T[]) => list[0]` or an assertion `<boolean>value`, no longer fails the build. The component is read
  as TSX, for the JSX a `lang="tsx"` script can hold, and the whole file failed to parse. A component that fails as TSX
  is now read as TypeScript.
- 1d001cb: The source glob enters each real folder once, however many symbolic links lead to it. In a pnpm workspace,
  where each package's `node_modules` links its siblings, an include such as `../**/src/*.ts` went down every sequence
  of links: 8 packages took a minute and returned their 8 files 109,600 times. It now takes a few milliseconds and
  returns each once.
  - Folders reached directly are read first, so a file is found where it really is rather than through a link to it.
  - A link to a folder read already is read as empty, as a loop's is. A link leading anywhere else is followed as
    before.
  - Two links in one pattern to one folder outside the walk find its files through the first. Two patterns, such as
    `src/**` and `vendor/**`, still find them through each.

- deb3073: The spaces inside a quoted string reach the stylesheet as written, and the compiler names the class the way
  the stylesheet does.
  - `content: '"a  b"'` shipped as `"a b"`. Extraction collapsed every run of whitespace in a string, quotes included; a
    run outside a quoted string is still one space.
  - A value whose spaces survived extraction failed the build. That covers a config recipe's `content: '"x  y"'`, and a
    string built in source. The stylesheet named the class with the spaces, the compiler without them, and the element
    got a class with no rule.
  - A tab or a line break inside a quoted string is now written as a space, since a class name can hold neither.

- 739ed83: A value imported from a file whose name has a dot before its extension, such as `./card.styles` for
  `card.styles.ts`, resolves as TypeScript and Vite resolve it, and so does one imported through a `.jsx` specifier for
  a `.tsx` source. Each import was read as unknown, so a call using the value was refused as dynamic and the build
  failed.
- 786db84: `bamboo --watch` and `cssgen -o` no longer rewrite a stylesheet that comes out the same. Both wrote it on
  every rebuild, so an edit that moved no style touched a file a dev server or a bundler watches, and each did its work
  over for it. The stylesheet `bamboo` and `cssgen` write without `-o` was already left alone.
- Updated dependencies [4637bce]
- Updated dependencies [7174c56]
- Updated dependencies [4df5660]
- Updated dependencies [cf5beff]
- Updated dependencies [8301701]
- Updated dependencies [b33d255]
- Updated dependencies [6298a91]
- Updated dependencies [4e5db20]
- Updated dependencies [140172e]
- Updated dependencies [deb3073]
- Updated dependencies [7a280a9]
- Updated dependencies [b01fdaa]
- Updated dependencies [492e761]
- Updated dependencies [6f5a5c0]
- Updated dependencies [dc52431]
- Updated dependencies [752bf79]
- Updated dependencies [d3d84ac]
- Updated dependencies [c9ae475]
- Updated dependencies [7641d32]
- Updated dependencies [bec901b]
  - @bamboocss/config@1.60.3
  - @bamboocss/core@1.60.3
  - @bamboocss/types@1.60.3
  - @bamboocss/shared@1.60.3
  - @bamboocss/token-dictionary@1.60.3
  - @bamboocss/generator@1.60.3
  - @bamboocss/reporter@1.60.3
  - @bamboocss/logger@1.60.3
  - @bamboocss/plugin-svelte@1.60.3
  - @bamboocss/plugin-vue@1.60.3

## 1.60.2

### Patch Changes

- 75cb89f: The bundled native binary loads on every Linux that Node 22 runs on, and on Alpine and Windows on Arm, which
  had none.
  - The glibc binaries needed glibc 2.34, the release on the machines that built them, so Debian 11, Ubuntu 20.04 and
    RHEL 8 failed with `GLIBC_2.33 not found` although Node 22 itself needs only 2.28. They now need no glibc newer than
    2.17, and the release loads each one on RHEL 8 before publishing it.
  - Alpine got the glibc binary, which failed on x64 for want of glibc's dynamic loader and loaded on arm64 only because
    musl's loader does not check the glibc versions it is asked for. `@bamboocss/node` now ships musl binaries for arm64
    and x64, and loads one where Node runs on musl.
  - Windows on Arm had no binary. Both Windows binaries now link the C runtime in, so neither needs the Visual C++
    Redistributable installed.

- a624969: A panic in the native extractor fails the call that hit it with an error, instead of ending the process. The
  dev server stays up and reports it on the module it was transforming, and a build reports it as it does any other
  extraction failure. The message is the panic's, and the terminal shows where in the Rust code it happened.

  The caches native calls share across transforms empty themselves and go on when a panic poisons one of their locks.
  They used to switch themselves off for the rest of the process instead, without saying so.

- 5739004: Extraction finds where a call is in its file with one pass over the file, rather than one per call. A call's
  line, column and UTF-16 offsets each walked the file from its start, so extracting a module took as long as its calls
  times its length: a module of 1,000 calls took 120 ms, and takes 2.2 ms. The 500 small modules the extraction
  benchmark parses take 4.5 ms rather than 5.0 ms. Token accounting placed each token reference it declines the same
  way, and the evaluator each helper it refuses.
- Updated dependencies [6bc9293]
- Updated dependencies [ee37e92]
  - @bamboocss/generator@1.60.2
  - @bamboocss/shared@1.60.2
  - @bamboocss/reporter@1.60.2
  - @bamboocss/config@1.60.2
  - @bamboocss/core@1.60.2
  - @bamboocss/token-dictionary@1.60.2
  - @bamboocss/logger@1.60.2
  - @bamboocss/plugin-svelte@1.60.2
  - @bamboocss/plugin-vue@1.60.2
  - @bamboocss/types@1.60.2

## 1.60.1

### Patch Changes

- 9a032f9: The Vite plugin writes `styled-system/` again when a build finds it gone. Having generated it once, a set of
  plugin instances wrote it only after a config change, so a process running several builds with the same plugins and
  cleaning the output between them — a script timing cold builds, a test runner — failed every build after the first on
  `Could not load styled-system/css`.
  - @bamboocss/config@1.60.1
  - @bamboocss/core@1.60.1
  - @bamboocss/generator@1.60.1
  - @bamboocss/logger@1.60.1
  - @bamboocss/plugin-svelte@1.60.1
  - @bamboocss/plugin-vue@1.60.1
  - @bamboocss/reporter@1.60.1
  - @bamboocss/shared@1.60.1
  - @bamboocss/token-dictionary@1.60.1
  - @bamboocss/types@1.60.1

## 1.60.0

### Patch Changes

- Updated dependencies [653bdd2]
- Updated dependencies [f57c834]
  - @bamboocss/core@1.60.0
  - @bamboocss/shared@1.60.0
  - @bamboocss/config@1.60.0
  - @bamboocss/generator@1.60.0
  - @bamboocss/reporter@1.60.0
  - @bamboocss/token-dictionary@1.60.0
  - @bamboocss/logger@1.60.0
  - @bamboocss/plugin-svelte@1.60.0
  - @bamboocss/plugin-vue@1.60.0
  - @bamboocss/types@1.60.0

## 1.59.0

### Patch Changes

- Updated dependencies [5306951]
  - @bamboocss/generator@1.59.0
  - @bamboocss/reporter@1.59.0
  - @bamboocss/config@1.59.0
  - @bamboocss/core@1.59.0
  - @bamboocss/logger@1.59.0
  - @bamboocss/plugin-svelte@1.59.0
  - @bamboocss/plugin-vue@1.59.0
  - @bamboocss/shared@1.59.0
  - @bamboocss/token-dictionary@1.59.0
  - @bamboocss/types@1.59.0

## 1.58.4

### Patch Changes

- 50b8fed: `token(path) ?? '#fff'` compiles under Vite. It is how the docs say to write a path that may name no token,
  now the fallback argument is retired, and the Vite compiler refused it: in a style whatever the token, as a `dynamic`
  call, since it did not accept a choice decided by a call, and standing alone where the path named none, as
  `unresolved-token`. A `token()` or `token.value()` call is a lookup in the table the build holds, so a choice is now
  decided by what it returns, as `bamboo cssgen` already did: `css({ color: token('colors.brand') ?? '#fff' })` compiles
  to `color: #fff` where `colors.brand` names no token, and to its variable where it does.
  - A call naming no token whose result is tested or defaulted — the left of `??`, `||` or `&&`, a condition, the
    operand of `!` or `typeof`, a side of an equality — compiles to the `undefined` it returns, standing alone as well.
    One whose result is used as it is still fails, with the path it was probably meant to be.
  - A `token.value()` of a number inside a style failed the compile as `unresolved-token` though the style compiled
    around it, `css({ zIndex: token.value('zIndex.modal') })`. It goes with the style now.
  - @bamboocss/config@1.58.4
  - @bamboocss/core@1.58.4
  - @bamboocss/generator@1.58.4
  - @bamboocss/logger@1.58.4
  - @bamboocss/plugin-svelte@1.58.4
  - @bamboocss/plugin-vue@1.58.4
  - @bamboocss/reporter@1.58.4
  - @bamboocss/shared@1.58.4
  - @bamboocss/token-dictionary@1.58.4
  - @bamboocss/types@1.58.4

## 1.58.3

### Patch Changes

- e15935b: A `token()` or `token.value()` call naming no token fails `bamboo cssgen` and every other build that writes
  the stylesheet, as a `token()` reference in a value naming none does. `css({ color: token('colors.nope') })` returns
  `undefined`, and the build read it the same way: `color` was dropped with no rule and no message. It is graded by the
  token half of `unresolvedToken`, so `warn` reports it without failing, and is listed in the same error as the values,
  with where each call is and the path it was probably meant to be, `token('colors.red.300')` for `token('red.300')`.
  - A path the build reads through a constant or enumerates from a ternary is judged. One known only at runtime, one the
    build only guessed, and a call whose result is tested or defaulted — `token('colors.brand') ?? '#fff'` — are not.
  - The retired fallback argument, `token('colors.red.300', '#fff')`, is no longer recorded as a second token path.
  - `no-invalid-token-paths` reports these calls in the editor, from the build's own extraction and in its words. It
    shares that extraction with `no-unresolved-styles`, so a file is read once for both.
  - Under Vite such a call already failed to compile, as `token() — unresolved-token` with nothing more. That failure
    now says which path names no token and what it was probably meant to be.

- Updated dependencies [e15935b]
  - @bamboocss/core@1.58.3
  - @bamboocss/generator@1.58.3
  - @bamboocss/types@1.58.3
  - @bamboocss/reporter@1.58.3
  - @bamboocss/config@1.58.3
  - @bamboocss/logger@1.58.3
  - @bamboocss/plugin-svelte@1.58.3
  - @bamboocss/plugin-vue@1.58.3
  - @bamboocss/token-dictionary@1.58.3
  - @bamboocss/shared@1.58.3

## 1.58.2

### Patch Changes

- fb1f988: `bamboo analyze` and the MCP server's `get_usage_report` agree with `analyze --unused`. Counted from source
  alone, a token read only through a semantic token, another token's value, a mixin or `global.css` was reported unused,
  and one written only in a config recipe nothing calls was reported used. Keyframes reached through a semantic
  animation token or a mixin showed `usedCount: 0`, so an agent reading the report could delete keyframes the build
  still needed.
  - The token table counts a token as used exactly when the build keeps it, and lists a category nothing names directly.
  - Each pattern and keyframe entry says whether it is `unused`, and the MCP report lists the build's verdict under
    `unused`, for the kinds asked.
  - `--outfile` writes the same verdict beside the report.

- 0338a3f: `--watch` follows what the config is built from as it changes. `codegen`, `cssgen` and `ship` watched the
  files the config imported when the watch started, so after an edit that swapped in a preset or imported one more
  module, editing that file did nothing until the process restarted. The watch now re-arms on what each reloaded config
  imports, also when the reload resolves to the same config, as moving tokens into an imported module does, and when it
  fails to load, so fixing the module that broke it reloads. The Vite dev server was not affected: it restarts when the
  config changes.
  - A reload whose build then fails is followed by what it reloaded, so fixing the preset it added rebuilds.
  - A load that fails is followed by what it read, a preset named by path included, and by the config's imports through
    tsconfig `paths`.
  - A `dependencies` pattern is watched as a pattern, so a file that starts to match it is seen.

- Updated dependencies [a046afc]
- Updated dependencies [9f1b8c6]
- Updated dependencies [354a80f]
- Updated dependencies [5a44371]
- Updated dependencies [fb1f988]
- Updated dependencies [0338a3f]
  - @bamboocss/core@1.58.2
  - @bamboocss/config@1.58.2
  - @bamboocss/generator@1.58.2
  - @bamboocss/token-dictionary@1.58.2
  - @bamboocss/types@1.58.2
  - @bamboocss/reporter@1.58.2
  - @bamboocss/logger@1.58.2
  - @bamboocss/plugin-svelte@1.58.2
  - @bamboocss/plugin-vue@1.58.2
  - @bamboocss/shared@1.58.2

## 1.58.1

### Patch Changes

- f6480a6: `bamboo init` prints the Vite setup as its next steps: add `bamboocss()` to the Vite config, import
  `virtual:bamboo.css` once, and add `"prepare": "bamboo codegen"`. It printed Panda's instead, a stylesheet of your own
  holding `@layer reset, base, tokens, recipes, utilities;`, which the virtual stylesheet declares itself, without
  `recipes`.
  - On a project that already has a config, it says the config was left as it is and how to replace it,
    `npx bamboo init --force`, where it suggested `npm run bamboo --watch`.

- Updated dependencies [f6480a6]
  - @bamboocss/core@1.58.1
  - @bamboocss/generator@1.58.1
  - @bamboocss/reporter@1.58.1
  - @bamboocss/config@1.58.1
  - @bamboocss/logger@1.58.1
  - @bamboocss/plugin-svelte@1.58.1
  - @bamboocss/plugin-vue@1.58.1
  - @bamboocss/shared@1.58.1
  - @bamboocss/token-dictionary@1.58.1
  - @bamboocss/types@1.58.1

## 1.58.0

### Minor Changes

- cd1fdd2: Add `keyframes()`, which Panda 2 added: write a `@keyframes` block where it is used and get its name back to
  animate with. Imported from `styled-system/css`. See the new Keyframes page.

  ```ts
  const fadeIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })

  css({ animation: `${fadeIn} 0.2s ease-out` })
  ```

  - The name is a hash of the stops, `kf_feVUdh`, so the same stops anywhere in the project are one block. It hashes
    them in the order they were written, as a stop written twice, `from` and `0%`, is resolved by which comes later. The
    class `prefix` goes first, `app-kf_feVUdh`.
  - The compiler replaces the call with the name, which is computed once and written on the block, so a style object
    reading the call, in the same module or through an import, animates the block the stylesheet holds. Stops it cannot
    read whole fail the build, and are reported in the editor by `no-unresolved-styles`.
  - A stop's declarations resolve as in `css()`, tokens included, and the block lands in the `tokens` layer beside the
    theme keyframes. It is written while the call exists, whether or not the stylesheet names it, since an inline
    `style` can.

### Patch Changes

- Updated dependencies [cd1fdd2]
- Updated dependencies [4224373]
- Updated dependencies [98f89b1]
- Updated dependencies [43123c5]
  - @bamboocss/core@1.58.0
  - @bamboocss/generator@1.58.0
  - @bamboocss/reporter@1.58.0
  - @bamboocss/types@1.58.0
  - @bamboocss/config@1.58.0
  - @bamboocss/logger@1.58.0
  - @bamboocss/plugin-svelte@1.58.0
  - @bamboocss/plugin-vue@1.58.0
  - @bamboocss/token-dictionary@1.58.0
  - @bamboocss/shared@1.58.0

## 1.57.6

### Patch Changes

- Updated dependencies [a55dffb]
- Updated dependencies [4f49c5f]
  - @bamboocss/generator@1.57.6
  - @bamboocss/token-dictionary@1.57.6
  - @bamboocss/types@1.57.6
  - @bamboocss/reporter@1.57.6
  - @bamboocss/core@1.57.6
  - @bamboocss/config@1.57.6
  - @bamboocss/logger@1.57.6
  - @bamboocss/plugin-svelte@1.57.6
  - @bamboocss/plugin-vue@1.57.6
  - @bamboocss/shared@1.57.6

## 1.57.5

### Patch Changes

- 9c45fc6: Name files in messages the same way on Windows as everywhere else, with `/`.
  - A refused call, and a class the stylesheet pass never saw, name their file as `src/theme.ts` rather than
    `src\theme.ts`, as Vite's own errors do.
  - A file that could not be extracted, and a call to a binding that does not exist, are named relative to the project.
    On Windows the glob spells a file `C:/app/src/a.tsx` and the project is `C:\app`, so these printed absolute.
  - `bamboo doctor` lists the files it reports with `/`. Its `--json` report is unchanged.
  - A config that throws says where in its source on Windows too. The stack named the bundle with `/`, or under the long
    name of a folder Windows spells short (`RUNNER~1`), so no frame matched it and the location was left out.

- Updated dependencies [9c45fc6]
  - @bamboocss/config@1.57.5
  - @bamboocss/core@1.57.5
  - @bamboocss/generator@1.57.5
  - @bamboocss/logger@1.57.5
  - @bamboocss/plugin-svelte@1.57.5
  - @bamboocss/plugin-vue@1.57.5
  - @bamboocss/reporter@1.57.5
  - @bamboocss/shared@1.57.5
  - @bamboocss/token-dictionary@1.57.5
  - @bamboocss/types@1.57.5

## 1.57.4

### Patch Changes

- @bamboocss/config@1.57.4
- @bamboocss/core@1.57.4
- @bamboocss/generator@1.57.4
- @bamboocss/logger@1.57.4
- @bamboocss/plugin-svelte@1.57.4
- @bamboocss/plugin-vue@1.57.4
- @bamboocss/reporter@1.57.4
- @bamboocss/shared@1.57.4
- @bamboocss/token-dictionary@1.57.4
- @bamboocss/types@1.57.4

## 1.57.3

### Patch Changes

- b96f112: Read an element off an array with the choices it carries, and none of its siblings'. This changes the
  stylesheet: rules only a sibling's choices gave are no longer written.
  - An array held the values its elements could not decide between with no index, so a read of any one carried them all.
    `tones[0]` from `['red.300', c ? 'blue.300' : 'green.300']` wrote rules for `blue.300` and `green.300` as well, and
    `sizes[1]` beside an undecided `sizes[0]` wrote that one's rules too. A read of an undecided element writes its own
    values' rules, as before.
  - A decided element read off such an array is known where it was refused: wrapped in an object and given to a rest
    parameter, placed in an array literal, or beside a sibling holding a key that is its index.
  - The compiler follows a read at a literal index, `sizes[1]`, to the element the array literal places there, with no
    spread at or before it to move it, so a choice in a sibling no longer refuses it.
  - An array handed on under another name — passed to a function, aliased, or with a method called on it, directly or
    through the object holding it — is read as before: every element carries all of the array's choices, and the
    compiler leaves its reads to the runtime. A `reverse()` or a write through the other name is not seen, so an index
    is no promise of which element it reads.

- 280c7e0: On Windows, extract a file that reaches bamboo only through a local module. The pass that decides which files
  can hold a call resolved each local import with `path.resolve`, which spells a path with `\` there, and held it up
  against the project root and the inventory, both spelled with `/`: no local import matched, so a recipe defined in one
  file and called in another, or `css` re-exported through a barrel or a path alias, was never extracted. A build then
  failed on a compiled class with no rule, and in dev the elements went unstyled until the file was edited. Local
  modules outside `include` that need transformed bytes were read raw from disk for the same reason.
  - @bamboocss/config@1.57.3
  - @bamboocss/core@1.57.3
  - @bamboocss/generator@1.57.3
  - @bamboocss/logger@1.57.3
  - @bamboocss/plugin-svelte@1.57.3
  - @bamboocss/plugin-vue@1.57.3
  - @bamboocss/reporter@1.57.3
  - @bamboocss/shared@1.57.3
  - @bamboocss/token-dictionary@1.57.3
  - @bamboocss/types@1.57.3

## 1.57.2

### Patch Changes

- 8174af9: Compile what 1.57.0 and 1.57.1 refused where the build knows the answer, and refuse what they compiled from a
  declaration that had not run.
  - A `var` declared in a block, read in that block after it, compiles again: 1.57.1 failed the build on
    `if (props.primary) { var tone = 'red.300'; return css({ color: tone }) }`, giving no reason, and on the same in a
    `switch` case, a `catch`, a callback in the block or a class `static` block. One a block of its own or a `for` head
    declares is read after it too. Read anywhere its block may not have run, it is still unknown.
  - Called where its block may not have run, such a `var` is no longer called as if it had: `extra?.()` past an `if`
    that did not run compiled the function's classes, and so did a method walked from one, a key read from one, and one
    exported by name and called from another module. In a helper the build runs, one whose block ran is called. At a
    module's or a component's top level the build does not run the block, so a function an `if` — even `if (true)` — a
    `try`, a `switch` case or a labelled block declares, called after it, fails the compile as `dynamic` now, where
    1.57.1 compiled it as if the block always ran.
  - An exported function declaration the module assigns to after, `tone = …`, fails the compile as a write, as within
    the module, where 1.57.1 compiled the function declared, from another module or through an `export *`.
  - A choice spread before a method of the name, decided — `...(variant === 'ghost' ? { color } : {})` with `variant`
    passed or defaulted, `&&` on `false`, `??` on an object — is the branch it takes, as 1.56.7 compiled it, where
    1.57.0 and 1.57.1 failed the call. The branch not taken is not evaluated: `big ? heavy() : {}` failed for a
    recursion in `heavy`.
  - An export read while a refused recursion unwinds, walked for a method, is no longer cached as unknown: every module
    reading it failed after, in a dev server until the export's own module changed.
  - A declaration file comes after a directory's index as well: `lib.d.ts` beside `lib/index.ts` was read in its place,
    giving nothing.

- Updated dependencies [8b44d2b]
  - @bamboocss/config@1.57.2
  - @bamboocss/core@1.57.2
  - @bamboocss/generator@1.57.2
  - @bamboocss/logger@1.57.2
  - @bamboocss/plugin-svelte@1.57.2
  - @bamboocss/plugin-vue@1.57.2
  - @bamboocss/reporter@1.57.2
  - @bamboocss/shared@1.57.2
  - @bamboocss/token-dictionary@1.57.2
  - @bamboocss/types@1.57.2

## 1.57.1

### Patch Changes

- 7c4cce6: Read declarations as JavaScript runs them where 1.57.0 read another, and compiled to the wrong classes,
  dropped a property or refused a call that runs.
  - A barrel exporting a name itself is not given a star member's recipe of that name: with `export * from './recipes'`
    beside its own `export const button = …`, a call of its `button()` compiled to the recipe's classes.
  - A module's `.js` is read over the declaration file beside it, which holds no value: `export const tone: string` in
    `tokens.d.ts` was read as `undefined`, and the property dropped, and a helper the `.js` exports, which its
    declaration file declares, was not called. A declaration file alone gives nothing.
  - A function declared twice is the last of its declarations with a body, as JavaScript calls it, where the build
    called the first, and an overload's signature, which has none, gives way to the function it describes, exported or
    not.
  - A `var` declared again with a value is written there, as an assignment is, in a component as in a module, and so is
    one a `for…in` or `for…of` head declares, which the loop assigns, and an exported helper declared again or assigned,
    called from another module: each was read as first declared, and the call fails the compile as `dynamic` now, naming
    the write. One declared only in a block, read outside it, may never have been assigned, and is not known.
  - Past the number of calls, a refused recursion is named for the one branching furthest — the most calls a call — not
    a deeper one it was reached from, a small one each of its calls makes, or a helper that recurs not at all.
  - @bamboocss/config@1.57.1
  - @bamboocss/core@1.57.1
  - @bamboocss/generator@1.57.1
  - @bamboocss/logger@1.57.1
  - @bamboocss/plugin-svelte@1.57.1
  - @bamboocss/plugin-vue@1.57.1
  - @bamboocss/reporter@1.57.1
  - @bamboocss/shared@1.57.1
  - @bamboocss/token-dictionary@1.57.1
  - @bamboocss/types@1.57.1

## 1.57.0

### Minor Changes

- f55d8e7: `bamboo analyze --unused`, `bamboo doctor` and `bamboo debug --zip`.
  - `bamboo analyze --unused` lists the configured names no source uses — tokens, recipes, patterns and keyframes — one
    to a line on stdout, or bare under `--scope`, which now takes `pattern` and `keyframe` too. A token or a keyframe is
    listed when the build's own prune removes it, with every prune on whatever the config says: a name listed is one the
    stylesheet already ships without, and one the prune keeps for a reader it cannot follow — a `token()` path built at
    runtime, a theme, a `keepTokens` pattern — is not. A recipe or a pattern is listed when no source calls it and
    `staticCss` does not emit it regardless.
  - `bamboo doctor` checks a project as the build reads it, without writing anything: its config, the sources `include`
    selects, and the generated `styled-system` against what `bamboo codegen` would write now. It exits 1, saying what to
    fix, for a generated file missing, out of date or no longer generated, a source that cannot be extracted, or a call
    to a pattern or recipe that does not exist. `--json` prints the report as JSON.
  - `bamboo debug --zip` writes the debug files as one `<outdir>.zip`, to attach to a bug report.
  - `--silent` quiets every command for a project whose config names a `logLevel`, which creating the context set again
    over it. Under `bamboo analyze` it quiets the reporter too, which logs through the logger's ES module: another
    instance than the CommonJS one the CLI holds.
  - Where stdout is the output — `analyze --unused`, `doctor --json` — the log goes to stderr, and a reader that stops
    reading, `| head -1`, ends the command rather than failing it.

- 5730bb3: The MCP server's `get_usage_report` covers patterns, utilities and keyframes as well as tokens and recipes,
  and the server keeps stdout to the protocol.
  - `scope` takes `'pattern'`, `'utility'` and `'keyframe'`. Every pattern and keyframe the config defines is listed —
    at a count of nothing when nothing uses it — with how often each is called or named, and in how many files; the
    utilities are every style property written, a shorthand counted as the property it stands for. A keyframe counts as
    named through an `animations` token too, by name or through `token()`. `analyze()` returns `getPatternReport`,
    `getUtilityReport` and `getKeyframeReport` for the same.
  - `bamboo analyze` and the token report count a value keyed by a condition — `{ base: 'red.300', md: 'blue.300' }`, or
    by a selector such as `'&:hover'` — as a value of the property above it, so the tokens it names are used. One keyed
    `base` was counted as a property named `base`, and one keyed by a condition was not counted as a token use at all. A
    `cva()` or `sva()` config is read for its styles, as a config recipe is — compound variants included, and
    `defaultVariants` no longer read as properties — and `sva()` is read at all; it was not.
  - With a `logLevel` that logs, the first usage report printed `Analyzing N file(s)` onto stdout, which carries the
    protocol, and corrupted the stream. Everything the server logs goes to stderr, where a client shows it.
  - A server whose client had gone kept running: a write into a pipe without a reader failed, and the failure was logged
    into the same pipe. It exits instead.
  - The server reports the version installed rather than `1.0.0`.

### Patch Changes

- 96d1679: A `.astro` file is read with the compiler Astro 7 depends on, and two shapes of template that failed the
  whole file under Astro 6's are read.
  - Astro 7 depends on `@astrojs/compiler-rs` rather than `@astrojs/compiler`. With no `@astrojs/compiler` installed,
    every `.astro` file was read as empty, without a word, and none of its classes had a rule. `@astrojs/compiler-rs`
    reads the component now, as Astro's own build does, and `@astrojs/compiler` reads what it cannot, since Astro 6
    takes some templates Astro 7 does not. With neither, Bamboo says so, and says why one that is installed failed to
    load.
  - With `@astrojs/compiler`, a regex holding a `}`, a `{`, a backtick or a quote in a template expression,
    `{x.replace(/}/g, '')}`, ended the expression there. Several nodes side by side in an expression,
    `{cond && ( <a /> <b /> )}`, which Astro allows, were each put in a fragment of their own. Either way the file did
    not parse, and none of it was extracted. Such a component is converted again, with the regex's characters written as
    escapes that match the same ones and the nodes in one fragment. One that converts today is converted as it was:
    across 1,615 components, the 4 that change are the 4 that failed.

- fce5d3a: A config edited while a build watches it — `bamboo --watch`, or a dev server — is read again as it was read
  first, and the rebuild after it writes what it has to.
  - The reload read the file alone, so the context it built had none of what the integration had added to it. The Vue,
    Svelte and Astro parsers went, and every `.vue`, `.svelte` and `.astro` file's styles left the stylesheet at the
    first edit to the config. So did the mark of a dev server's build, which `hash: 'auto'` reads, so every class name
    the browser held changed. So did a `cwd` the integration was handed and a `config` it laid over the file's — the
    flags `bamboo --watch` was run with among them: at the first edit, `--outdir`, `--hash`, `--minify` and the globs it
    was handed went back to what the file says.
  - A config is now read again the way it was prepared, every time it is read again: from where it was read first,
    wherever the process has moved since, and with what was laid over it then. Under a dev server, a plugin's
    `config:change` is handed the config as it reads after the edit, not the one the edit replaced.
  - `clean` empties the output directory before a run that writes every artifact, and no longer before a rebuild that
    writes only what an edit changed: with `clean` set, the first edit under a watch took most of `styled-system/` with
    it.
  - An edit to what every artifact is written from — `outExtension`, `outdir`, `emitTokensOnly`, `plugins` — rebuilds
    every artifact, as a run from cold does: the output directory is emptied first under `clean`, and `codegen:prepare`
    and `codegen:done` are told every artifact changed. The ones no option names, `helpers`, `cva` and `css/index` among
    them, were left under the old extension or in the old directory, where the rest no longer found them. Without
    `clean`, what the old extension or directory still holds stays where it is.
  - `bamboo ship --watch --minify` keeps minifying after an edit to the config, and `bamboo codegen` without `--clean`
    no longer sets aside a `clean: true` in the config.

- 4c0c5af: A file added under an `include` outside the dev server's root reaches the stylesheet.
  - Vite watches its root, and a file outside it only once something has loaded it, so an edit to a file the stylesheet
    was built from was always seen. A file added there — a new component in a workspace package that `include` names as
    `../ui/src/**` — had nothing watching its folder, and the stylesheet went on without it until the server restarted.
  - The folders `include` and `dependencies` are globbed from are now handed to the dev server's watcher where they lie
    outside its root, however the two are spelled: as each pass begins, so a config reload that moves them is followed,
    and as a restarted server is configured. A folder not there yet is watched for, and one deleted and built again — a
    package's `dist` — is watched again.
  - `include: ['**/*.tsx']` beside a pattern with a folder of its own — `['**/*.tsx', '../shared/**']` — left `cwd` out
    of the folders `bamboo --watch` watches, so a file added or edited under it went unseen. It is watched now.

- 4ea912c: Every published package declares the Node.js it runs on, `engines: { node: ">=22.12.0" }`, so a package
  manager and tooling can see it.
  - No package said, and the floor was its dependencies': the PostCSS plugins the stylesheet is optimized with take no
    release before 22, and Vite none before 22.12. Node 20 reached its end of life in April 2026.
  - tsdown builds for the version `engines` names. Every package's `dist` is the same, byte for byte.

- f184b7b: Add `no-unresolved-styles`, in `recommended`: the build's warnings about styles it could not read, reported
  where they are written.

  ```ts
  // `color` will not reach the stylesheet because its value could not be evaluated at build time.
  export const tone = (color: string) => css({ color })
  ```

  - The build's own extraction and the build's own words — what is lost and what to do — so it reports the styles the
    build drops and none it reads, not a guess at what is dynamic, as `no-dynamic-styling` makes. Each loss names its
    path, so several in one call can be told apart, and a recipe's says to set `className`, since a recipe the build
    cannot fully read loses every style rather than the one.
  - No report for a file `include` does not reach, for one under `outdir`, for a processor's code block, or for a file
    the build reads rewritten — `.vue`, `.svelte`, `.astro`, or by a plugin's `parser:before` — whose positions are not
    the file's. A file with no bamboo import is not sent to the extractor at all.
  - The editor's unsaved text is read for the file being linted only: another file importing it reads what is on disk.
  - Every rule reads one context per config, prepared as the build prepares it, where the generator rules read their
    own: `include` is matched from the config's directory, so linting from a monorepo's root no longer reports
    `file-not-included` on every file of a project in it, and imports through the tsconfig's aliases count as bamboo's.
    A config the build cannot prepare — a tsconfig it cannot read — still answers the rules that read only the config,
    and one that fails to load, mid-edit, is loaded again once it changes rather than remembered as broken.
  - Nothing the plugin's worker logs reaches ESLint's output, where a line corrupted `--format json`.
  - `@bamboocss/node` exports `explainUnresolvedStyle`, the parts the build's warning is made of — the warning is
    unchanged — and makes `BambooContext.isGenerated` public.

- faf921e: The source glob ends where a symbolic link leads back into a folder it is reading.
  - `include` follows links, as it did — a workspace package, a folder linked into `src` — and a link to a folder the
    walk was inside took it round that folder again, lap after lap until the system would resolve no deeper a chain of
    links, some thirty: each file in it was returned, and extracted, once per lap. Two such links on the way doubled the
    laps each time round, and the build hung at the glob with nothing to say why. A folder such a link leads into is now
    read as empty, as `find -L` reads it, since it is being read already by the path that reached it first.
  - A link that closes no loop is followed, and every path through it returned, as before. One to a folder above where
    the walk began is followed too, for what else is in that folder, and so goes round once before the loop closes at
    its next showing. A pattern that only a path round a loop could meet — `src/*/loop/**` through `src/a/loop` linked
    to `src` — now matches nothing, where it met a lap's worth of copies of files the walk reaches anyway.
  - Each pattern is walked from the folder it starts at, so where a loop closes, and so what a pattern matches, does not
    depend on the others in `include`.
  - Over 5,000 files the glob takes 7.1 ms, as `fast-glob` alone does in the same runs (7.0 ms), and 14.3–14.5 ms with a
    hundred folders linked in a second time, against 14.3–14.5 ms: a link is told by the stat the walk makes of it
    anyway, and only the folders above it are stat'd.

- 61b3394: Read values in style expressions as JavaScript does, where the build used Rust's rules or guessed.
  - A number written into a string uses an exponent where `String(number)` does: `` `${1e21}px` `` is `1e+21px` rather
    than twenty-two digits, `0.000001` stays `0.000001` rather than `1e-6`, `2 ** 60` is `1152921504606847000`, and `-0`
    is `0`.
  - Bitwise operators wrap to 32 bits and take a shift count modulo 32: `(2 ** 32) | 0` is `0` rather than `2147483647`,
    and `-1 >>> 0` is `4294967295` rather than `-1`. A shift by 32 or more panicked in a debug build of the native
    extractor and took the process down with it.
  - An array hole or `undefined` element read by index is no longer taken for `null`. The build holds all three as
    `null`, and they convert differently, so `[, 2][0] - 1` compiled to `z-index: -1` where the runtime has `NaN`; it
    now fails the compile as `dynamic`, as a template literal, a computed key or a destructuring or parameter default on
    one does, wherever it was kept: in an object, another array, `Object.assign`, a rest parameter. Where the two agree,
    a read of one still decides: `z[0] ?? 1`, `z[0] || 1` and `z[0] ? 1 : 2`. A `null` element is `null`, and an element
    the build cannot evaluate decides nothing.
  - A choice decided by an element read with a number, `sizes[0] ?? 'md'`, now compiles, as `sizes['0']` did.
  - A property written as `undefined` replaces what was there, as at runtime: `{ ...defaults, size: undefined }` kept
    the default, as did `Object.assign`, a spread of such an object and a JSX attribute `size={undefined}` after a
    spread, and `'size' in` it was false. Any later write of a key drops the values an earlier one could not decide
    between, which extraction used to write rules for, and keys removed leave the rest in the order they were written.
    `Object.assign` also keeps a source's undecided values, as a spread does, rather than reading them as missing, and
    `in` is known for an object whose keys are known though a value is not.
  - A key a spread writes with a value it could not decide between, or could not evaluate, keeps nothing of what was
    there: `{ a: 'p', ...{ a: c ? '' : 'y' } }` was read as `'p'`, so a choice on it wrote one arm's rules. The same
    holds for a JSX attribute after a spread, and a key written after a spread the build could not choose a branch of
    replaces it in every branch. `__proto__: base` in an object literal sets the prototype, so the object is no longer
    read as holding only its own keys — `css()` walks inherited ones too — though a key it holds is still read as
    written, and `__proto__: null`, or another value surely not an object, sets none. A rest pattern that takes a key
    the build cannot name leaves the rest unknown rather than holding every key.
  - `'a' in` an object decides a choice wherever `a` is surely there: held with a value the build could evaluate, or
    written with one of several values after any spread the build could not read, as in `{ ...props, a: c ? 1 : 2 }`.
    Where `a` may not be there it is unknown: a branch of a spread the build could not choose may hold it or not, and an
    object read where a spread it could not read may have written over it may be another object.
  - A value after a comma whose left side the build cannot evaluate, `(track(), styles)`, may have been changed by it,
    so nothing is read from the value either. `'z' in { ...(track(), s) }` was answered from `s` as declared, and a
    property read from such a value, or a rest pattern's object taken from it, compiled.
  - `Object.assign` onto `null` or `undefined` throws, and is no longer read as an object: a rule was written for what
    the call never returns. Nor is one onto one of several values, which may be either, `p.x ? null : undefined`
    included.
  - A call is given the elements of an array it spreads where the build knows how many there are, each as it knows it. A
    spread of an unknown length was read as one argument, so a parameter after it was given what was written one place
    on, or `undefined`, and a default stood in for it: now a parameter after such a spread is not known, however far
    after it. `Object.assign` still writes the sources after one.
  - An element of a rest parameter holding a value the call could not decide between is not known as a whole, where it
    was read without what it could be: `(...xs) => xs[0]` given `{ color: c ? 'a' : 'b' }` compiled with no color. What
    is known of it still is — its other keys, and that it holds `color` — and so are the rest's other elements and how
    many there are. An `undefined` it is given is held as one, as an array literal holds it: `(...ys) => ys.join('-')`
    given `undefined` and `'4'` compiles to `-4`, where the call failed the compile.
  - `css.raw` of more than one style object was read as the first of them, so `css()` of it compiled without the others.
    Extraction now writes the rules of each, and such a `css()` fails the compile as `dynamic`. What `css.raw` leaves
    out at runtime — `undefined`, `null`, `false`, an object with nothing defined in it — is left out, so
    `css.raw(style, undefined)` is still read as `style`; and `css.raw` of an array, which throws, is not known, where
    the compile itself failed on it.
  - An enum with a member the build cannot evaluate is still known by its other members: `E.A` beside `B = compute()`
    compiles, and so does `'A' in` it. An enum exported from another module is read as one in the module itself is. A
    numeric enum is known member by member and not as a whole: the reverse mapping from a value to its member's name is
    not held, so a read through it, `Area[Area.main]`, is not known, where it dropped the property. Which keys it has is
    known, the mapping's among them, which `in` took for absent: `'1' in E` is true, and `'B' in E` false. An enum
    declared again with members of its own, another enum, is not known, where it was read as its first declaration, so a
    member the other added was dropped. Merged with a namespace holding values it is known by its own members, and not
    by the names the namespace exports, as it is merged with a `declare`d one; a namespace of types alone changes
    nothing, declared before the enum or after it.
  - A parameter's or a destructuring default no longer stands in for an argument that is one of several values:
    `(x = 'green.300') => x` given `c ? 'red.300' : 'blue.300'` compiled to green, which the call never gives. As one of
    them may be `undefined`, which a choice keeps no branch for, extraction writes the default's rules beside them where
    the default is a literal, or an array or object of literals: one that reads a binding or calls anything is not run
    for this, as what it runs could cut the whole call short.
  - An array element holding values the build could not decide between is not known as a whole read by index, where it
    was read as what it holds without them: `(sizes) => sizes[0]` given `[{ color: c ? 'a' : 'b' }]` compiled with no
    color. What is known of it still is, as of a rest parameter's element. One read where any element, that one
    included, holds a value the build could not decide between under a key that is its index is not known at all, as
    what the array holds under that key may be another element's.
  - An element read past the end of an array, or a key an object read off one surely lacks, is `undefined` whatever its
    siblings could be: `(xs) => xs[2] ?? '7'` given `[c ? '1' : '2', '4']` failed the compile as `dynamic`.
  - Converting an array holding an element the build could not decide between — `join`, `+`, a template literal — is not
    known, where 1.56.7 wrote that element as `null`: `[c ? 'a' : 'b', 'x'].join('-')` compiled to `null-x`.
  - `==` converts its operands as JavaScript does — `'0' == 0` is true — and `===` of two objects or arrays is not
    known, as they are the same only as one object: both compared what the values hold, so `n == 0` given `'0'` was
    false and `[1] === [1]` true. Two numbers are compared as numbers, where how each was held was compared too: a
    length or a bitwise result never equalled a literal, so `xs.length === 2 ? a : b` compiled to `b`. Two strings are
    known to be the same only where they hold no whitespace, which the build collapses as it reads a literal, and to
    differ wherever they still do once each run of it is one space: `'a  b' === 'a b'` was true, and
    `'a ' + ' b' === 'a  b'` false.
  - A computed key and the left of `in` are converted as any value is, so one the build could not wholly read is not
    known, where it read what that value converted to: `sizes[[c ? 'lg' : 'sm', 'x'].join('-')]` was `sizes['null-x']`,
    a known `undefined`.
  - `fallback()` of a value the build cannot evaluate is not known: it was read as `undefined`, so
    `css({ height: fallback(p.h, '100vh') })` compiled with no height. It writes `null` and `undefined` as nothing, as
    the runtime's `join` does, where `undefined` dropped the property and `null` was written as `null`.
  - A choice is no longer made on a value the build only guessed: a property a spread it could not evaluate may have
    written over, as in `const options = { dense: false, ...props }`, or anything worked out from one.
    `options.dense ? '2' : '4'` compiled to `p_4` whatever the caller passed; the call fails the compile as `dynamic`
    now. The same holds for `||`, `??`, `&&`, `!`, `?.` and an `if`, and unary `+`, `-`, `~` and `typeof` of such a
    value are guesses too. A spread the build evaluated that writes nothing — `undefined`, `null`, `false` — or one of
    several objects whose keys it can read off the source, `...(c ? { size } : {})`, leaves every other key as known as
    it was. The object holding such a spread is known as a whole once each key a branch of it writes is written again,
    `{ ...(c ? { color: 'blue.300' } : null), color: 'red.300' }`, which 1.56.7 failed as `dynamic`. An object or array
    is truthy however much of it is known, and not `null`, but not one read where a spread may have written over it,
    which may be `null` there.
  - `token()` of a path the build only guessed, or could not wholly read, is not known: built from a default a spread
    may write over, ``token(`colors.${o.tone}.300`)`` compiled to the default's variable whatever the caller passed, and
    a path joined from a part not decided, `token(['colors', c, '500'].join('.'))`, to none.
  - A method of an object is not taken from a property a later spread may write over: `options.color()` of
    `{ color: () => 'red.300', ...props }` compiled to red whatever `props` held. The last property of its name is the
    one called, one a key computed to the name writes included, where 1.56.7 called the first of
    `{ color: …, [KEYS.color]: … }`. One before a spread is called where the build knows the spread writes no such name
    — a literal, an import or what a call returns holding none, a choice of them, `c && { … }`, `null`, a binding
    declared without a value — known as any value it reads is, so a write it cannot see, from another module, through an
    alias or by a function given the object, is not seen there either; and one before a key the build computes to
    another name, `[KEYS.size]`, ``[`size`]``, `[1]`, unless the key holds whitespace, each run of which the build
    collapses. Past a spread or a key it cannot read, the call fails the compile as `dynamic`, where 1.56.7 called the
    method before it.
  - A module's `var` declared again with a value is written there, as an assignment is: `var tone = a; var tone = b` was
    read as `a`, whether as a value, called or holding a method, and the call fails the compile as `dynamic` now —
    naming the write where `tone` is read or called. A function's body still reads such a `var` in the order it runs,
    but a helper or a method one holds is not called there, where the one declared first was.
  - `join` writes a `null` element as nothing, as it does a hole: `[1, null, 2].join('-')` is `1--2`, not `1-null-2`.
  - A property the prototype has is no longer read as `undefined`: `o.toString` and `[].map` are not known, and neither
    is `'toString' in o`. A string read by index gives its character, unless a space comes at or before it, which may
    have been any run of whitespace as the literal was written; for the same reason the length of a string holding a
    space is not known.
  - An array index is read only in its canonical form, so `z['01']` and `z['+1']` are `undefined`, as they are at
    runtime, rather than `z[1]`; and `'length' in z` is true.
  - Two strings compare as strings, so `'10' < '9'` is true, unless either holds whitespace, which the build collapses
    as it reads a literal. A string converts to a number only where JavaScript agrees: trimmed of its whitespace
    (U+FEFF, not U+0085) and never to `Infinity` from `'inf'`.

- 611d1bc: A source file two links in `include` reach — a package linked twice, `src/shared` and `vendor/shared` — is
  extracted once rather than once for each. The inventory still holds it under both, as the watcher and a bundler find
  it, and the first of them is the one read: an atom sits at the rank of the earliest file that wrote it, so the
  stylesheet is as it was.
- 04f8720: A source `include` reaches through a symbolic link — a workspace package linked into `node_modules`, a folder
  or file linked into `src`, or a project folder that is itself reached through one, as everything under `/tmp` is on
  macOS — and Vite builds it.
  - Vite names a module by where it really is, which is not the path the source glob found it at through the link. So a
    module compiled under that name looked like no source at all: `vite build` refused its classes as "outside the CSS
    extraction graph", though `include` named it, and in dev its edits never reached the stylesheet, nor did a file
    added beside it.
  - The glob now reports where it began and every folder and file it reached through a link, and each source is known by
    where it really is too: a module Vite compiles, edits or adds under that name is the source it is, each way the
    inventory spells it. A workspace package's folder is watched where it really lies — through a wildcard such as
    `node_modules/@acme/*/src/**` as well — since Vite's watcher passes over `node_modules`.
  - A file the glob reaches by two paths is still read by both, as before.
  - A project with no such link pays nothing. One with a link pays about 0.17 µs for each module the compiler asks
    about, and under a millisecond each time the glob runs.

- a055085: An `.mdx` file in `include` reaches the stylesheet, and its `css()` calls are compiled.
  - A document reached the parser as it was, and Markdown is not TSX: the first apostrophe in its prose failed the file,
    and every style in it left the stylesheet. One that parsed anyway — JSX and nothing else — had the `css()` in a code
    example read as a call, when to MDX it is a string.
  - What MDX runs is now read, where it stands: imports and exports, each JSX tag and `{expression}`. Prose, code
    blocks, inline code, link definitions and frontmatter are not, and nor is math that holds LaTeX, as `remark-math`
    reads it. An import among an element's children, which MDX hoists, binds as it does there, and a tag or an
    expression running across a blockquote's lines is read without the blockquote's `>`. Over 852 real documents it
    keeps exactly the characters MDX's own tokenizer reads as code.
  - The Vite compiler took no `.mdx` module, so a page kept its `css()` calls, which throw when they run. It now
    compiles the module MDX's plugin produces, as it compiles a Vue or Svelte component's.
  - A project that converts its MDX in a `parser:before` hook of its own keeps it: the built-in conversion runs after,
    and only on a file nothing before it rewrote.
  - Reading a file that is not MDX costs ~27 ns more for the extra hook (95–97 → 122–126 ns per file); a document is
    converted at ~62 MB/s.

- 49c7a7c: The published ES modules import Node's built-ins with the `node:` prefix, the only spelling Deno resolves.
  - Seventeen source files imported `fs`, `path`, `child_process` or `worker_threads` bare, and the built `dist` kept
    the specifier as written. So did the update notifier the CLI bundles.
  - A lint rule keeps a bare built-in out of each package's source.

- 63336e0: Evaluate `+` in style values the way the source does at runtime. Two numbers now add, so
  `const base = 10; css({ zIndex: base + 1 })` compiles to `z-index: 11` instead of `101`, and `` `${2 + 3}px` `` to
  `5px` instead of `23px`. A string operand still concatenates, as it does in JavaScript, so `'10' + 1` is still `101`,
  and `null + 1` is `1` rather than `null1`.

  The class and its rule always agreed with each other, so nothing reported it; both disagreed with the source.

  An array converted to a string also writes a `null` or `undefined` element, and a hole, as nothing, as `join` does:
  `` `${[1, null, 2]}` `` is `1,,2`, where it was `1,null,2`.

- f46e9f6: Refuse a style helper's recursion the build cannot see the end of, instead of crashing. A recursive helper
  called on a value the build cannot read — `css(nest(props.depth))` — never reached its base case, and following it
  overflowed the native stack: the process exited with a segfault, taking the dev server with it, and printed nothing.

  A helper called again while it runs, with arguments the build cannot tell apart from those it is already running with
  — `d - 1` is as unknown as `d` — is now refused at once, and the error names the helper and where it is: the first to
  run of those that repeat, not one that recursed to reach them. A recursion whose arguments change is still followed,
  so `nest(3)` compiles, up to 64 nested calls and 10,000 calls in all; past either, the whole call is refused, and the
  error names the recursion: past the depth, the helper most of the calls running are of, not a small one each level
  calls, and past the number of calls the one making the most of them, not a deeper one it was reached from or a small
  one each of its calls makes. A refused recursion gives nothing: none of the levels it went through reaches the
  stylesheet.

  A helper called again through another module while it runs was already not followed; the error now says so, and names
  it as it is declared, instead of reporting the call as dynamic with no reason, and as within a module none of the
  levels it went through reaches the stylesheet. That holds through a barrel the helpers are imported from, re-exporting
  them by name, with `export *`, or importing them and exporting them again, and any reason a call was refused is no
  longer lost through an `export *` barrel.

  A helper a barrel exports by name is the one called, over one an `export *` there would give, as in JavaScript: the
  build took the first in the barrel's order, so `export * from './base'` before `export { tone } from './custom'`
  compiled `base`'s `tone`. An `export *` gives what JavaScript's does, for a helper or a value: nothing as `default`,
  nothing through `export type *`, and only its name through `export * as legacy from './base'`, which the build read as
  `export * from './base'`, compiling `base`'s `tone` over the one `custom` exports; written anywhere in the barrel, it
  answers for its name before any `export *` does. A name a barrel declares itself — destructured, a class, a namespace
  or an `export import` — is its own, where the build took a star member's, but not one TypeScript erases, `declare`d or
  a function's overload signature: an exported function's overloads call the function they describe, where the build
  refused them.

- 00076f6: Resolve tsconfig `paths` from referenced projects, for a solution-style `tsconfig.json` — `"files": []` and
  `references`, as `create vite` lays a project out. The root declares no `paths`; they are in `tsconfig.app.json`.
  - A config importing through an alias bundles. Each file esbuild reads under the root resolves its imports through the
    aliases of the project including it — references of references included. The config beside the root, in none,
    resolves through the `paths` of whichever project's patterns match and reach a file, or through the root's own
    aliases when it declares any. Only aliases: no other option of those projects applies, nor a `baseUrl` alone, which
    would put a directory ahead of every package. A package the config imports keeps resolving through its own tsconfig,
    and any other root is left to esbuild, as before.
  - A source importing through one resolves, so the value it imports reaches the stylesheet and the compiler. Sources
    resolve through the first project including files where `include` points and declaring aliases, rather than through
    the config file's project, which declares none when it sits beside the root or in `tsconfig.node.json`. With no such
    project they resolve as before, and a root that compiles the sources itself is left as it was.
  - `baseUrl`, and `paths` written without one, resolve against the directory of the tsconfig declaring them, as
    TypeScript resolves them, rather than against the project root.
  - A referenced tsconfig that does not parse — an `extends` naming a package that is not installed — is passed over
    rather than failing the build. One that does not exist yet is a dependency of the config, and `--watch` now reloads
    the config when a file it depends on appears, not only when one changes.

- 77a276d: Whether a file is a source is answered as the source glob reads `include` and `exclude`.
  - A negated pattern in `include` — `['src/**/*.tsx', '!src/legacy/**']` — made every path a source wherever that was
    asked without the glob. The Vite compiler took each module it was handed for one, `node_modules` included, a file
    added anywhere in a dev session set off a scan of every source, and `bamboo --watch` rebuilt on any change. It now
    passes over what it names and nothing else, as the glob does; so does a negated pattern in `exclude`, which the glob
    reads without its `!`.
  - A folder named in `exclude` — `src/legacy`, `**/legacy` — is passed over whole below where the glob begins, as the
    glob passes over it; one named with a glob of its own, `src/legacy/*`, still passes over only what it matches. Its
    files were still taken for sources, so the compiler built classes from them that the stylesheet was never built
    from.
  - What `exclude` names is passed over inside a hidden folder `include` reaches, and each pattern is matched as its own
    walk spells a path — from `cwd`, or from the root for one written as an absolute path — so `**/*.tsx` no longer
    makes a file outside the project a source. A `.d.ts` added under a `dependencies` glob no longer reloads the config,
    since the glob that expands `dependencies` never reads it.
  - The ESLint plugin reads `include` the same way. `bamboo/file-not-included` now reports a file in a hidden folder —
    `.storybook/preview.tsx` — which the build's glob never enters, and the rules that check only what the build reads
    (`no-unresolved-styles`, `require-recipe-class-name`, `no-unlayered-override`, `no-config-function-in-source`) pass
    over it, as the build does.
  - Asked of a module, the answer costs much what it did, measured side by side: 0.41–0.46 µs for a source against
    0.37–0.41 µs, the same for a dependency, and 0.87–0.98 µs against 0.60–0.87 µs where `exclude` names a folder, which
    is now looked for.

- cab6edf: Refuse to build from an argument that names nothing, instead of emptying the stylesheet. `bamboo` reads its
  argument as an `include` glob, so a mistyped or never-defined command — `bamboo codgen`, `bamboo doctor` — and any
  glob or path matching nothing built a stylesheet from no files over the real one, and exited 0. It now fails and
  leaves the stylesheet as it was. A word is answered as the command it most likely meant; a glob or path is reported as
  matching nothing, and a directory, `bamboo src`, with the glob to write instead. While watching, only a word one slip
  from a command is refused, since the files may be about to appear.

  `bamboo <glob> --watch` now rebuilds when a file changes. The argument reached the watcher as a string where a list
  was expected, so it watched a directory for each character of the glob.

  `generate()` takes `{ requireFiles: true }` for the same refusal.

- f9dbab9: `vite build --watch` reads the config again only when a file it was read from has changed, as the dev server
  does.
  - It used to bundle and evaluate the config on every rebuild. An ES module config is imported fresh each time, and
    Node never releases a module it has imported, so each rebuild left one more copy of the config, and every preset
    inlined into it, in memory until the build stopped.
  - The files checked are the config, everything it imports, its `dependencies` and the tsconfig files it resolves
    through. The `dependencies` globs are matched again on each rebuild, so a file added to one is read with the next
    rebuild something else starts — a build watches the files its config read, not the folders a glob would find a new
    one in — at the cost of matching them: a pattern over the whole project walks it, `node_modules` and all, each time.
  - A file the config reads without listing it in `dependencies`, and a preset named by its package, are read again only
    when the config is, as on the dev server.

- Updated dependencies [f55d8e7]
- Updated dependencies [382e9d1]
- Updated dependencies [fce5d3a]
- Updated dependencies [4ea912c]
- Updated dependencies [14569ac]
- Updated dependencies [fc73dfd]
- Updated dependencies [dd6c070]
- Updated dependencies [0cb809f]
- Updated dependencies [960ca70]
- Updated dependencies [04f8720]
- Updated dependencies [5730bb3]
- Updated dependencies [49c7a7c]
- Updated dependencies [697185e]
- Updated dependencies [e8cca66]
- Updated dependencies [67fae4d]
- Updated dependencies [00076f6]
- Updated dependencies [c58eea4]
- Updated dependencies [b38a97a]
- Updated dependencies [34c29c4]
- Updated dependencies [cab6edf]
  - @bamboocss/shared@1.57.0
  - @bamboocss/config@1.57.0
  - @bamboocss/types@1.57.0
  - @bamboocss/core@1.57.0
  - @bamboocss/generator@1.57.0
  - @bamboocss/logger@1.57.0
  - @bamboocss/plugin-svelte@1.57.0
  - @bamboocss/plugin-vue@1.57.0
  - @bamboocss/reporter@1.57.0
  - @bamboocss/token-dictionary@1.57.0

## 1.56.7

### Patch Changes

- aa1571e: Fail the build when the compiler emits a class whose call the stylesheet pass never saw, instead of shipping
  the class with no rule.
  - The compiler reads a module as Vite hands it over; the stylesheet pass reads the source, and a single-file component
    through a conversion of it. A call the conversion missed compiled to a class nothing styled, with no error. The
    build now names the class and the file whose call produced it. Classes passed through `cx()` as written are not
    Bamboo's and are not checked.
  - Fixed the two conversions that missed calls: a Svelte `{@const cls = css({ … })}`, and an Astro client `<script>`,
    which Astro bundles as a module of its own.

- 7c4bfbc: Compile style values the build knows, instead of failing them as `dynamic` with nothing to say why.
  - A default for an option or argument nobody passed: `o.display ?? 'block'`, `o.display || 'block'`,
    `o.dense ? '2' : '4'`, or an `if (o.dense)` in a helper called as `box()`. `undefined` decides a choice as surely as
    a value does.
  - A property read off an object whose other properties the build cannot evaluate: `theme.radius` beside
    `shadow: computeShadow()`, whether the object is local or imported, the property nested, destructured
    (`const { radius } = theme`) or read with a literal key. A property a later spread or computed key may replace stays
    unknown.
  - A property read no longer carries its siblings' undecided values, which also wrote their rules into the stylesheet.

- 3f084fb: Compile style calls in `<script setup>` templates, the shape the Vue guide shows.
  - A production build compiles a template's `css({ … })` to `unref(css)({ … })`, which failed the build as a read of
    the binding. The dev server compiles it to `$setup.css({ … })`, which was left uncompiled and threw when rendered.
    Both now compile, for `css`, patterns and config recipes alike.
  - In dev, `setup()` returns every import of a JavaScript `<script setup>` to its template as
    `get css() { return css }`, which failed the build even when the template never called it. Once every `$setup.css`
    the template reads is compiled, the getter returns `undefined` instead.
  - An event handler of statements, `@click="open = false; emit('close')"`, no longer fails extraction of the whole
    component.

- Updated dependencies [aa1571e]
- Updated dependencies [3f084fb]
  - @bamboocss/plugin-svelte@1.56.7
  - @bamboocss/plugin-vue@1.56.7
  - @bamboocss/config@1.56.7
  - @bamboocss/core@1.56.7
  - @bamboocss/generator@1.56.7
  - @bamboocss/logger@1.56.7
  - @bamboocss/reporter@1.56.7
  - @bamboocss/shared@1.56.7
  - @bamboocss/token-dictionary@1.56.7
  - @bamboocss/types@1.56.7

## 1.56.6

### Patch Changes

- @bamboocss/config@1.56.6
- @bamboocss/core@1.56.6
- @bamboocss/generator@1.56.6
- @bamboocss/logger@1.56.6
- @bamboocss/plugin-svelte@1.56.6
- @bamboocss/plugin-vue@1.56.6
- @bamboocss/reporter@1.56.6
- @bamboocss/shared@1.56.6
- @bamboocss/token-dictionary@1.56.6
- @bamboocss/types@1.56.6

## 1.56.5

### Patch Changes

- 8bd9524: Fail the compile on code the evaluator cannot run, instead of compiling a style call to the wrong classes.
  - A style helper whose body uses a `switch`, a loop, `try`, a `throw` that is reached, or a statement run for its
    effect, such as `styles.color = …` or `Object.assign(out, …)`, now makes the call a compile error. These statements
    used to be skipped, so `css(tone('danger'))` compiled to a fall-through value, to an empty class, or to the object
    as it was before a loop or assignment changed it.
  - A binding that is reassigned, or written into anywhere in its module (`base.color = …`, `delete base.color`,
    `Object.assign(base, …)`, `fonts.push(…)`), is no longer read as its initializer, so a call that uses it is a
    compile error rather than a class for a value the element never has.
  - A bare `return` inside a branch now returns `undefined` instead of continuing to the next statement, and every
    expression of a comma sequence is evaluated, not only the last.

  Builds that compiled such calls now fail at the call, naming the file and line. Code that only declares values,
  branches with `if` and returns is unaffected.

- 79d72d0: Make a mixin combined with other styles mean what writing its declarations in its place means.
  - The compiler kept an applied mixin as its one class in the `compositions` layer, below every other utility, so any
    other utility on the element won: a recipe variant's mixin lost to the base, a compound variant's lost to a plain
    variant, a mixin written after a property lost to it, and a mixin's own `_hover` never applied over a `color` set
    beside it. Merging styles also treated `mixin` as one key, so `cx(css({ mixin: 'a' }), css({ mixin: 'b' }))` dropped
    everything `a` set that `b` does not.
  - A mixin combined with anything else now compiles to the atoms of the declarations it applies, merged in place: a
    property after it wins, one before it loses, and its conditions rank as conditions. A mixin that is the whole style
    still compiles to its one `mixin_*` class.
  - The stylesheet interns a mixin's declarations wherever one is applied, so every class the compiler emits has a rule,
    and pruning drops whichever form no output uses.

- 1fef999: Say why the compiler refused a call: what the code does that it will not run, and where.
  - A call that fails to compile because a helper's body uses a statement the compiler does not run now names the
    helper, the statement and its location, which may be in another file:
    ``css() — dynamic: `tone` uses a `switch` statement at src/theme.ts:4:3, which the compiler does not run``.
  - A call that reads a binding written after its declaration names the binding and the write:
    ``css() — dynamic: `base` is written after its declaration, by `base.color = 'blue.300'` at src/a.ts:3:1, so it no longer holds the value it was declared with``.
  - A helper statement run only for its effect is quoted:
    ``css() — dynamic: `tone` runs `styles.color = 'red.300'` for its effect at src/theme.ts:4:3, which the compiler does not run``.
  - `reportSkipped` lists the same reasons.

- Updated dependencies [79d72d0]
  - @bamboocss/core@1.56.5
  - @bamboocss/generator@1.56.5
  - @bamboocss/reporter@1.56.5
  - @bamboocss/config@1.56.5
  - @bamboocss/logger@1.56.5
  - @bamboocss/plugin-svelte@1.56.5
  - @bamboocss/plugin-vue@1.56.5
  - @bamboocss/shared@1.56.5
  - @bamboocss/token-dictionary@1.56.5
  - @bamboocss/types@1.56.5

## 1.56.4

### Patch Changes

- @bamboocss/config@1.56.4
- @bamboocss/core@1.56.4
- @bamboocss/generator@1.56.4
- @bamboocss/logger@1.56.4
- @bamboocss/plugin-svelte@1.56.4
- @bamboocss/plugin-vue@1.56.4
- @bamboocss/reporter@1.56.4
- @bamboocss/shared@1.56.4
- @bamboocss/token-dictionary@1.56.4
- @bamboocss/types@1.56.4

## 1.56.3

### Patch Changes

- @bamboocss/config@1.56.3
- @bamboocss/core@1.56.3
- @bamboocss/generator@1.56.3
- @bamboocss/logger@1.56.3
- @bamboocss/plugin-svelte@1.56.3
- @bamboocss/plugin-vue@1.56.3
- @bamboocss/reporter@1.56.3
- @bamboocss/shared@1.56.3
- @bamboocss/token-dictionary@1.56.3
- @bamboocss/types@1.56.3

## 1.56.2

### Patch Changes

- dfea0e6: Stop the Vite compiler from redoing project-wide work for every module it compiles.

  A production build of a 7,500-file app timed out at 30 minutes in 1.56.x, and 99% of that was the compiler. Two costs
  scaled with the size of the project instead of the module:
  - **Auxiliary files re-read on every transform.** Every project carries a `parser:before` hook, because the framework
    converters are built in. So each compiled module read and hooked every local import target outside `include`: 3,615
    files per module on that app. These are now prepared once per inventory and reused until the file changes.
  - **The imported-recipe lookup walked the whole import graph.** To learn whether an import is a recipe, the compiler
    searched the imported module's re-exports, and in doing so followed every import that module made, recursively. For
    a component file that is most of the app. It now follows only imports the module actually re-exports. One component
    file went from 3 s to 75 ms.

  On that app the compiler's share of `vite build` drops from over 25 minutes to about 14 s.
  - @bamboocss/config@1.56.2
  - @bamboocss/core@1.56.2
  - @bamboocss/generator@1.56.2
  - @bamboocss/logger@1.56.2
  - @bamboocss/plugin-svelte@1.56.2
  - @bamboocss/plugin-vue@1.56.2
  - @bamboocss/reporter@1.56.2
  - @bamboocss/shared@1.56.2
  - @bamboocss/token-dictionary@1.56.2
  - @bamboocss/types@1.56.2

## 1.56.1

### Patch Changes

- Updated dependencies [2a070c4]
  - @bamboocss/core@1.56.1
  - @bamboocss/generator@1.56.1
  - @bamboocss/reporter@1.56.1
  - @bamboocss/config@1.56.1
  - @bamboocss/logger@1.56.1
  - @bamboocss/plugin-svelte@1.56.1
  - @bamboocss/plugin-vue@1.56.1
  - @bamboocss/shared@1.56.1
  - @bamboocss/token-dictionary@1.56.1
  - @bamboocss/types@1.56.1

## 1.56.0

### Minor Changes

- dc21744: Fix Astro and Qwik builds.
  - **Astro:** `.astro` components failed extraction with `Unexpected token`, which failed every Astro build. They are
    now converted to TSX with Astro's own compiler before extraction. This is built into `@bamboocss/node`, so there is
    no plugin to install. `@astrojs/compiler` is an optional peer dependency, and `astro` already installs it.
  - **Astro:** the prerender build keeps the stylesheet module in a chunk and inlines it into each page, so it emits no
    CSS asset. This no longer fails as a missing stylesheet. A client bundle must still emit the stylesheet as an asset.
  - **Qwik:** the client build failed with "an output plugin changed or removed the generated stylesheet" because Qwik
    writes a `q-manifest.json` that quotes each stylesheet's text. Only CSS assets are compared now, so a new asset
    quoting the sheet is not mistaken for a rewrite of it.

- 298b0ea: The TypeScript extraction engine is removed. Extraction and the Vite compiler both run on the Rust engine, so
  nothing in a build starts the TypeScript compiler.

  `@bamboocss/parser`, `@bamboocss/extractor` and `@bamboocss/ts-ast` are no longer published or depended on. The
  stylesheet is byte-identical on every sandbox that extracted before.
  - `BambooContext.project` is now a `SourceProject`: disk with caller-supplied bytes layered over it (`addSourceFile`,
    `overlaySource`, `removeSourceFile`, `reloadSourceFile`, `getSourceText`). It holds no AST.
  - `ParserResult` moves into `@bamboocss/node` and is exported from it. Result items no longer carry a `box`, and the
    unused `cvaCall` bucket, `merge` and export-read digests are removed. `ResultItem.data` is typed as plain objects.
  - Watch rebuilds select dependents from the Rust evaluator's read graph, which also covers a module appearing where an
    import was waiting for it.
  - A relative `cwd` passed straight to a `BambooContext` is resolved to an absolute path. It used to make every
    `parseFile` return nothing, with no error.

  The Rust engine also covers shapes only the TypeScript engine handled:
  - A member-expression JSX tag, such as `<Tabs.Root>`, is matched against a recipe's `jsx` patterns.
  - A `.js` or `.jsx` file may contain JSX.
  - A config recipe called with a variant it cannot read (`button({ size })`) emits every value that variant can take.
  - `css(recipe.raw(), …)` on an inline `cva` recipe reports `unresolved-raw`.
  - A nullish declaration is dropped from style data whether it is written `null` or `undefined`, so the two spellings
    name the same inline recipe.
  - A name declared twice, which TypeScript reports and a bundler still compiles (two Svelte `<script>` blocks declaring
    one type, say), no longer fails the whole file.

  Two behaviours differ from the TypeScript engine:
  - A bare `css(…)` that nothing imported from a bamboo entrypoint is not extracted, including one imported from a
    module that does not export it (`import { css } from 'styled-system/jsx'`). The TypeScript engine matched the name
    alone, which emitted rules the Vite compiler never used.
  - `.raw` spreads of different patterns are recorded in source order. Where two of their atoms land in the same
    sublayer, their relative order within it can change.

### Patch Changes

- 48ae5d6: `bamboo analyze` and the MCP usage report now read the build's own extraction.

  The report used to extract every file a second time through the TypeScript engine. That engine could disagree with the
  Rust extraction the build uses, so the report could describe styles the build never emitted, and running it started
  the TypeScript compiler. `Reporter` now takes the build's `parseFile` and `parserOptions` instead of a `project`, and
  classification moves from `@bamboocss/parser` into `@bamboocss/reporter`. `Project.classify` is removed.
  - Every property of a call now reports its call's source location. Extraction reports one location per call, not per
    property.
  - Values nested under conditions in config recipes and global CSS are now counted: `_hover: { color: 'brand' }` in a
    recipe was skipped before. On the fixture preset this raises the reported "hardcoded" counts for `fontSizes` (5 → 7)
    and `colors` (6 → 9).
  - Both branches of a statically enumerable ternary at a call site are counted.

  The TypeScript-only dependent verification in `Builder` is also removed (the recipe-surface and export-read digests).
  Native extraction never produced the records it consulted, so it could not run.

- 4884586: Cache cross-file values between Vite transforms.

  Each transform used to re-read and re-parse every module a value or recipe was resolved through. A module importing
  from a 50-module barrel took 11.7 ms per transform, and it paid that again on every re-transform after an edit.
  Resolved exports and imported recipes are now remembered across transforms. An entry is used only while every file it
  read still has the same content, including files that did not exist yet. On that barrel a transform now takes 0.5 ms.

- 5cd72d9: Stop shipping class names with no rule behind them, and stop failing Vue and Svelte builds on template
  syntax.

  The stylesheet is extracted in Rust, while the class names written into compiled JavaScript came from the TypeScript
  evaluator behind the Vite compiler. Wherever the two disagreed about a value, the JavaScript named a class the
  stylesheet never emitted, and the build passed with the element rendering unstyled. The Rust evaluator now resolves
  the shapes it was missing:
  - Enum members, including `const enum`, auto-increment and members that reference earlier members. `declare enum` has
    no runtime object and stays unknown.
  - Optional chaining. A nullish receiver short-circuits the rest of the chain to `undefined`, and `(o?.a).b` does not.
  - `declare const`, which is now treated as an unknown ambient value rather than a known `undefined`. It was dropped
    from the style object while the call reported as complete.

  A written property whose value cannot be read — `css({ color: tone })` — is now reported as `missing-property` for
  `css()` and patterns, as it already was for recipes. It used to disappear with no warning.

  `plugin-vue` and `plugin-svelte` now build their output from Vue's and Svelte's own parse trees instead of wrapping
  the raw template as JSX. Oxc rejected that JSX on the first `{#if}`, `{#each}` or `{{ items[0] }}` and failed the
  build with `EXTRACT_FAILED`. `plugin-svelte` now takes `svelte` as an optional peer dependency, and neither plugin
  depends on `magic-string` any more.

  A method of a local object literal is now called during evaluation — `helpers.size('sm')` where
  `const helpers = { size(v) { … } }` — where it used to be unknown to Rust and resolved by TypeScript.

- 88e5481: Run token accounting in Rust, so a stylesheet build no longer starts the TypeScript compiler.

  Token pruning is on by default, and deciding what to keep walked each file's TypeScript tree. Asking for that tree
  started the Go compiler over the whole inventory on every build, even though extraction had already happened in Rust
  and needed nothing from it. Accounting now runs in the native extractor, and `readSnapshot` reads the text extraction
  saw — the `parser:before` output — instead of a TypeScript source file.

  The rules are unchanged and every case in the existing accounting suite passes against the new implementation. Scope
  is now decided by Oxc's symbol resolution rather than by range containment over scopes that bind the name, so `token`
  is the artifact exactly when it resolves to an import of it.

  On `sandbox/vite-ts`, `cssgen` goes from 29.3 ms to 17.6 ms (median of five warm runs, same machine), and the compiler
  is never materialized.

  Deleting a file under `cssgen --watch` also releases its styles when the compiler never loaded the file. That release
  used to happen only because accounting had loaded every file.

- e2b4a27: The Vite compiler now runs on the Rust extraction engine, so a transform never starts the TypeScript
  compiler.

  Each module is analyzed in one native call that returns its calls, their values, and what may safely replace them.
  JavaScript still decides class names, recipe tables, `cx` composition and the rewrite. On the benchmark modules a
  transform takes 0.3–0.7 ms instead of 5–14 ms, and the stylesheet and the compiler now read cross-file values through
  the same evaluator, so they cannot disagree.
  - Some shapes now compile that the TypeScript engine declined: a destructured value with no default
    (`const { tone } = source`), an imported `css.raw` object spread inside a nested selector, and an argument computed
    by a function written and called in place (`css((() => ({ … }))())`).
  - A recipe imported through a barrel now records only the modules on its re-export route as dependencies, rather than
    every module the lookup opened. Editing an unrelated component in the same barrel no longer re-transforms its
    consumers.
  - `token(path, fallback)` now judges only the path by its value. The fallback is still required to be inert, and a
    path naming no token is reported as `unresolved-token` rather than `dynamic`.
  - A recipe whose config cannot be compiled, such as one using a retired `{token}` reference, now fails the module
    rather than being erased silently.
  - Export-read verification is removed. Deciding whether an edit changed a dependent's output now always re-folds it,
    which native analysis makes cheap.

- Updated dependencies [48ae5d6]
- Updated dependencies [c359c59]
- Updated dependencies [534ef89]
- Updated dependencies [3040ccf]
- Updated dependencies [9a2a35e]
- Updated dependencies [5624173]
- Updated dependencies [5cd72d9]
- Updated dependencies [c1b2e5b]
- Updated dependencies [603d580]
- Updated dependencies [6f122c5]
- Updated dependencies [298b0ea]
  - @bamboocss/reporter@1.56.0
  - @bamboocss/core@1.56.0
  - @bamboocss/generator@1.56.0
  - @bamboocss/config@1.56.0
  - @bamboocss/plugin-vue@1.56.0
  - @bamboocss/plugin-svelte@1.56.0
  - @bamboocss/token-dictionary@1.56.0
  - @bamboocss/shared@1.56.0
  - @bamboocss/types@1.56.0
  - @bamboocss/logger@1.56.0

## 1.55.8

### Patch Changes

- Updated dependencies [8097840]
  - @bamboocss/core@1.55.8
  - @bamboocss/generator@1.55.8
  - @bamboocss/reporter@1.55.8
  - @bamboocss/parser@1.55.8
  - @bamboocss/config@1.55.8
  - @bamboocss/logger@1.55.8
  - @bamboocss/plugin-svelte@1.55.8
  - @bamboocss/plugin-vue@1.55.8
  - @bamboocss/shared@1.55.8
  - @bamboocss/token-dictionary@1.55.8
  - @bamboocss/ts-ast@1.55.8
  - @bamboocss/types@1.55.8

## 1.55.7

### Patch Changes

- Updated dependencies [7e366cb]
  - @bamboocss/core@1.55.7
  - @bamboocss/generator@1.55.7
  - @bamboocss/reporter@1.55.7
  - @bamboocss/parser@1.55.7
  - @bamboocss/config@1.55.7
  - @bamboocss/logger@1.55.7
  - @bamboocss/plugin-svelte@1.55.7
  - @bamboocss/plugin-vue@1.55.7
  - @bamboocss/shared@1.55.7
  - @bamboocss/token-dictionary@1.55.7
  - @bamboocss/ts-ast@1.55.7
  - @bamboocss/types@1.55.7

## 1.55.6

### Patch Changes

- Updated dependencies [235afe9]
  - @bamboocss/core@1.55.6
  - @bamboocss/generator@1.55.6
  - @bamboocss/reporter@1.55.6
  - @bamboocss/parser@1.55.6
  - @bamboocss/config@1.55.6
  - @bamboocss/logger@1.55.6
  - @bamboocss/plugin-svelte@1.55.6
  - @bamboocss/plugin-vue@1.55.6
  - @bamboocss/shared@1.55.6
  - @bamboocss/token-dictionary@1.55.6
  - @bamboocss/ts-ast@1.55.6
  - @bamboocss/types@1.55.6

## 1.55.5

### Patch Changes

- Updated dependencies [8284292]
- Updated dependencies [8284292]
- Updated dependencies [8f636b5]
- Updated dependencies [8f636b5]
  - @bamboocss/shared@1.55.5
  - @bamboocss/token-dictionary@1.55.5
  - @bamboocss/config@1.55.5
  - @bamboocss/core@1.55.5
  - @bamboocss/generator@1.55.5
  - @bamboocss/parser@1.55.5
  - @bamboocss/reporter@1.55.5
  - @bamboocss/types@1.55.5
  - @bamboocss/logger@1.55.5
  - @bamboocss/plugin-svelte@1.55.5
  - @bamboocss/plugin-vue@1.55.5
  - @bamboocss/ts-ast@1.55.5

## 1.55.4

### Patch Changes

- Updated dependencies [100becd]
  - @bamboocss/types@1.55.4
  - @bamboocss/config@1.55.4
  - @bamboocss/core@1.55.4
  - @bamboocss/generator@1.55.4
  - @bamboocss/logger@1.55.4
  - @bamboocss/parser@1.55.4
  - @bamboocss/plugin-svelte@1.55.4
  - @bamboocss/plugin-vue@1.55.4
  - @bamboocss/reporter@1.55.4
  - @bamboocss/token-dictionary@1.55.4
  - @bamboocss/shared@1.55.4
  - @bamboocss/ts-ast@1.55.4

## 1.55.3

### Patch Changes

- @bamboocss/config@1.55.3
- @bamboocss/core@1.55.3
- @bamboocss/generator@1.55.3
- @bamboocss/logger@1.55.3
- @bamboocss/parser@1.55.3
- @bamboocss/plugin-svelte@1.55.3
- @bamboocss/plugin-vue@1.55.3
- @bamboocss/reporter@1.55.3
- @bamboocss/shared@1.55.3
- @bamboocss/token-dictionary@1.55.3
- @bamboocss/ts-ast@1.55.3
- @bamboocss/types@1.55.3

## 1.55.2

### Patch Changes

- @bamboocss/config@1.55.2
- @bamboocss/core@1.55.2
- @bamboocss/generator@1.55.2
- @bamboocss/logger@1.55.2
- @bamboocss/parser@1.55.2
- @bamboocss/plugin-svelte@1.55.2
- @bamboocss/plugin-vue@1.55.2
- @bamboocss/reporter@1.55.2
- @bamboocss/shared@1.55.2
- @bamboocss/token-dictionary@1.55.2
- @bamboocss/ts-ast@1.55.2
- @bamboocss/types@1.55.2

## 1.55.1

### Patch Changes

- @bamboocss/config@1.55.1
- @bamboocss/core@1.55.1
- @bamboocss/generator@1.55.1
- @bamboocss/logger@1.55.1
- @bamboocss/parser@1.55.1
- @bamboocss/plugin-svelte@1.55.1
- @bamboocss/plugin-vue@1.55.1
- @bamboocss/reporter@1.55.1
- @bamboocss/shared@1.55.1
- @bamboocss/token-dictionary@1.55.1
- @bamboocss/ts-ast@1.55.1
- @bamboocss/types@1.55.1

## 1.55.0

### Minor Changes

- cdfe42c: Migrate stylesheet extraction to a native Rust/Oxc evaluator.

  Extraction now handles local and cross-file values, helpers, re-exports, path and package aliases, recipes, patterns,
  tokens, JSX recipe props, parser hooks, diagnostics, source origins, and incremental dependency invalidation without a
  TypeScript extraction fallback. Prebuilt binaries ship inside `@bamboocss/node` for macOS arm64/x64, glibc Linux
  arm64/x64, and Windows x64.

### Patch Changes

- @bamboocss/config@1.55.0
- @bamboocss/core@1.55.0
- @bamboocss/generator@1.55.0
- @bamboocss/logger@1.55.0
- @bamboocss/parser@1.55.0
- @bamboocss/plugin-svelte@1.55.0
- @bamboocss/plugin-vue@1.55.0
- @bamboocss/reporter@1.55.0
- @bamboocss/shared@1.55.0
- @bamboocss/token-dictionary@1.55.0
- @bamboocss/ts-ast@1.55.0
- @bamboocss/types@1.55.0

## 1.54.2

### Patch Changes

- 1f4ec2e: Skip files that cannot reach a Bamboo entrypoint during a cold `Builder` extraction.

  The CLI already used this source scan, but the Builder path used by Vite bypassed it. On a 7,016-file application,
  Vite therefore parsed every file through the TypeScript 7 backend while the CLI parsed the 4,377 files that could
  author styles. Applying the same selection to both paths reduced a cold Vite extraction from 121,541 ms to 21,832 ms
  on the same machine. CSS output is unchanged because the omitted files have no import path to a Bamboo authoring API.
  - @bamboocss/config@1.54.2
  - @bamboocss/core@1.54.2
  - @bamboocss/generator@1.54.2
  - @bamboocss/logger@1.54.2
  - @bamboocss/parser@1.54.2
  - @bamboocss/plugin-svelte@1.54.2
  - @bamboocss/plugin-vue@1.54.2
  - @bamboocss/reporter@1.54.2
  - @bamboocss/shared@1.54.2
  - @bamboocss/token-dictionary@1.54.2
  - @bamboocss/ts-ast@1.54.2
  - @bamboocss/types@1.54.2

## 1.54.1

### Patch Changes

- Updated dependencies [b541413]
  - @bamboocss/types@1.54.1
  - @bamboocss/generator@1.54.1
  - @bamboocss/config@1.54.1
  - @bamboocss/core@1.54.1
  - @bamboocss/logger@1.54.1
  - @bamboocss/parser@1.54.1
  - @bamboocss/plugin-svelte@1.54.1
  - @bamboocss/plugin-vue@1.54.1
  - @bamboocss/reporter@1.54.1
  - @bamboocss/token-dictionary@1.54.1
  - @bamboocss/shared@1.54.1
  - @bamboocss/ts-ast@1.54.1

## 1.54.0

### Minor Changes

- 353392c: Serve the development stylesheet with a source map to each rule's first call site.
  - With Vite's `css.devSourcemap` on, the dev server's `virtual:bamboo.css` carries a map from every rule to the
    `css()`, pattern, `cva()` or `sva()` call that first wrote its atom, so DevTools names the file and line beside a
    rule instead of the virtual module. Vite reads the sources in and inlines the map, as it does for any stylesheet's.
  - The extraction pass records each atom's first call site only when asked — `StyleEncoder.recordOrigins`, set through
    `Builder.setup({ atomOrigins: true })` — and reads them back with `getAtomOrigins()`, by class name. Nothing is
    recorded otherwise, and builds are unaffected.
  - Config recipes, `staticCss` and `globalCss` have no call site and stay unattributed, as does a file a
    `parser:before` hook rewrote.
  - `getLineAndColumnAtPos` in `@bamboocss/ts-ast` now computes a file's line starts once and searches them, instead of
    slicing and splitting the text up to every offset.

### Patch Changes

- 195f150: Compile only the modules that can reach bamboo, and stop a bundler transform from invalidating every import
  resolution.
  - A module `include` does not reach, or `exclude` drops, yields no stylesheet rule whatever it calls, so the compiler
    now leaves it alone — as it does a rewrite of an included module that a framework plugin hands over, such as the
    export-name stubs a router derives from its page modules. A module still compiles when it names a bamboo entrypoint,
    so the build-end check for classes without rules keeps reporting a misconfigured project, or when it imports a
    module the project holds, by relative path or through a package an included file already resolved.
  - With the TypeScript 7 backend, each such module was parked in the shared project under an auxiliary path, and every
    file joining the project reloads the whole program in the Go compiler. A 7,000-file app whose config excludes 3,000
    generated GraphQL artifacts paid that reload 3,000 times per build environment, about a second each, and its
    production build stopped finishing inside a 30-minute CI timeout.
  - An auxiliary source no longer counts as a change to the file tree: nothing imports `X.__bamboo__.tsx`, so no
    resolution can move. Every importer's cached import resolutions now survive it, where each one used to make every
    module parsed afterwards re-resolve its imports with filesystem probes.

- Updated dependencies [195f150]
- Updated dependencies [353392c]
- Updated dependencies [8ae0339]
- Updated dependencies [de93fc6]
  - @bamboocss/parser@1.54.0
  - @bamboocss/core@1.54.0
  - @bamboocss/generator@1.54.0
  - @bamboocss/ts-ast@1.54.0
  - @bamboocss/types@1.54.0
  - @bamboocss/shared@1.54.0
  - @bamboocss/reporter@1.54.0
  - @bamboocss/config@1.54.0
  - @bamboocss/logger@1.54.0
  - @bamboocss/plugin-svelte@1.54.0
  - @bamboocss/plugin-vue@1.54.0
  - @bamboocss/token-dictionary@1.54.0

## 1.53.1

### Patch Changes

- Updated dependencies [bf68418]
  - @bamboocss/generator@1.53.1
  - @bamboocss/parser@1.53.1
  - @bamboocss/reporter@1.53.1
  - @bamboocss/config@1.53.1
  - @bamboocss/core@1.53.1
  - @bamboocss/logger@1.53.1
  - @bamboocss/plugin-svelte@1.53.1
  - @bamboocss/plugin-vue@1.53.1
  - @bamboocss/shared@1.53.1
  - @bamboocss/token-dictionary@1.53.1
  - @bamboocss/ts-ast@1.53.1
  - @bamboocss/types@1.53.1

## 1.53.0

### Minor Changes

- 1352cba: Install the modules the resolution walk is going to demand, together rather than one at a time.

  Telling the compiler about a file that was not already a member is not a small event: the synthesized config's `files`
  list is rewritten and the compiler re-derives its whole program. Timed on a real application, one such update costs
  **409ms** — and a build made six hundred of them, one per importer that resolved to a module `include` never matched.

  A generated tree is where those come from. An `exclude` that keeps Relay artifacts and generated icons out of
  extraction does not stop the application importing them, so the walk reached each one separately and paid for it.

  The scan that decides which files to parse already resolves every local import, so it already knows those paths. They
  are now installed alongside the inventory in a single update — 3,345 of them on the application measured, with
  byte-identical CSS out. Installing is not parsing: nothing here is added to the extraction list, because nothing in it
  can originate a call.

  `Project#addSourceFiles` is the bulk entry point this uses, and it skips a file the project already holds rather than
  overwriting it, so it cannot displace text a bundler installed or a hook rewrote.

### Patch Changes

- 5ea4969: Ask the cheap question before the expensive one in token accounting.

  Token accounting asked the compiler for a file's syntactic diagnostics — a round trip — before testing whether the
  file mentions `token` at all. Both branches under that check return without recording anything for a file that cannot
  name the artifact, so the request could not change the outcome for any of them.

  On one real application 195 of 6,868 files spell `token`; the other 6,673 were each paying for a request whose answer
  was discarded. Reordering the two drops the requests by 95% with identical CSS out.

- Updated dependencies [1352cba]
  - @bamboocss/parser@1.53.0
  - @bamboocss/config@1.53.0
  - @bamboocss/core@1.53.0
  - @bamboocss/generator@1.53.0
  - @bamboocss/logger@1.53.0
  - @bamboocss/plugin-svelte@1.53.0
  - @bamboocss/plugin-vue@1.53.0
  - @bamboocss/reporter@1.53.0
  - @bamboocss/shared@1.53.0
  - @bamboocss/token-dictionary@1.53.0
  - @bamboocss/ts-ast@1.53.0
  - @bamboocss/types@1.53.0

## 1.52.0

### Minor Changes

- a019d80: Only parse the files that could hold a bamboo call.

  A file contributes to the stylesheet by _calling_ something bamboo owns — `css`, a recipe, a pattern, `token`. Each of
  those arrives as a binding, and a binding arrives through an import: either straight from an entrypoint, or from a
  local module that got it from one. A file with no such chain cannot hold a call, whatever else is in it — and every
  file `include` matched was being handed to the compiler and parsed regardless.

  An extraction pass now begins with a text-level scan of the inventory: mark every file naming an entrypoint, record
  where each file's other imports point, then walk those edges backwards. A file outside the result is still _reachable_
  — cross-file composition installs whatever a qualifying file imports — so this narrows what is parsed, not what the
  project can see.

  Measured on a real application of 6,425 files: 4,091 can reach an entrypoint and 2,334 provably cannot. Not parsing
  the latter took the pass from **88.9s to 30.2s**, with byte-identical CSS. The scan costs 335ms, because it reads text
  and never parses.

  Every uncertainty keeps the file, because the failure this must not have is silent: a file that cannot be read, a
  source whose imports could not be scanned, an aliased specifier that resolves to nothing. `BAMBOO_DEBUG=file:extract`
  reports how many files were selected and how many were not.

### Patch Changes

- Updated dependencies [a019d80]
  - @bamboocss/parser@1.52.0
  - @bamboocss/config@1.52.0
  - @bamboocss/core@1.52.0
  - @bamboocss/generator@1.52.0
  - @bamboocss/logger@1.52.0
  - @bamboocss/plugin-svelte@1.52.0
  - @bamboocss/plugin-vue@1.52.0
  - @bamboocss/reporter@1.52.0
  - @bamboocss/shared@1.52.0
  - @bamboocss/token-dictionary@1.52.0
  - @bamboocss/ts-ast@1.52.0
  - @bamboocss/types@1.52.0

## 1.51.6

### Patch Changes

- Updated dependencies [f6c9f14]
  - @bamboocss/ts-ast@1.51.6
  - @bamboocss/parser@1.51.6
  - @bamboocss/types@1.51.6
  - @bamboocss/config@1.51.6
  - @bamboocss/core@1.51.6
  - @bamboocss/generator@1.51.6
  - @bamboocss/logger@1.51.6
  - @bamboocss/plugin-svelte@1.51.6
  - @bamboocss/plugin-vue@1.51.6
  - @bamboocss/reporter@1.51.6
  - @bamboocss/shared@1.51.6
  - @bamboocss/token-dictionary@1.51.6

## 1.51.5

### Patch Changes

- Updated dependencies [c34c5c6]
  - @bamboocss/ts-ast@1.51.5
  - @bamboocss/parser@1.51.5
  - @bamboocss/types@1.51.5
  - @bamboocss/config@1.51.5
  - @bamboocss/core@1.51.5
  - @bamboocss/generator@1.51.5
  - @bamboocss/logger@1.51.5
  - @bamboocss/plugin-svelte@1.51.5
  - @bamboocss/plugin-vue@1.51.5
  - @bamboocss/reporter@1.51.5
  - @bamboocss/shared@1.51.5
  - @bamboocss/token-dictionary@1.51.5

## 1.51.4

### Patch Changes

- Updated dependencies [8dd279f]
  - @bamboocss/ts-ast@1.51.4
  - @bamboocss/parser@1.51.4
  - @bamboocss/types@1.51.4
  - @bamboocss/config@1.51.4
  - @bamboocss/core@1.51.4
  - @bamboocss/generator@1.51.4
  - @bamboocss/logger@1.51.4
  - @bamboocss/plugin-svelte@1.51.4
  - @bamboocss/plugin-vue@1.51.4
  - @bamboocss/reporter@1.51.4
  - @bamboocss/shared@1.51.4
  - @bamboocss/token-dictionary@1.51.4

## 1.51.3

### Patch Changes

- Updated dependencies [35c9b85]
  - @bamboocss/parser@1.51.3
  - @bamboocss/config@1.51.3
  - @bamboocss/core@1.51.3
  - @bamboocss/generator@1.51.3
  - @bamboocss/logger@1.51.3
  - @bamboocss/plugin-svelte@1.51.3
  - @bamboocss/plugin-vue@1.51.3
  - @bamboocss/reporter@1.51.3
  - @bamboocss/shared@1.51.3
  - @bamboocss/token-dictionary@1.51.3
  - @bamboocss/ts-ast@1.51.3
  - @bamboocss/types@1.51.3

## 1.51.2

### Patch Changes

- b8236e1: Report a dead compiler process once, instead of once per file.

  Every file is parsed through a single TypeScript 7 process, so a process that ends mid-build — killed by the kernel on
  a machine that ran out of memory, or ended by its own panic — makes every remaining file fail with the same
  `EPIPE: broken pipe, write`. Extraction caught that per file and carried on, so one event became thousands of
  `Failed to parse` lines naming thousands of files that were fine, with the line that explained them buried somewhere
  above.
  - A channel error is now translated into a `CompilerGoneError` that says the compiler is gone, reports its exit status
    when Node has collected one, and points at the two things that end it: a panic trace on the inherited stderr, or the
    OOM killer when there is no trace.
  - The failure is latched, so a project that loses its compiler on file 40 does not go on writing to a closed pipe for
    the remaining 4,000.
  - `parseFile` no longer records it in `parseFailures`. That map is a list of files to fix and is cleared only by a
    file parsing successfully, so a compiler death recorded there named the whole inventory and went on naming it after
    the compiler had been replaced.

- Updated dependencies [b8236e1]
  - @bamboocss/ts-ast@1.51.2
  - @bamboocss/parser@1.51.2
  - @bamboocss/types@1.51.2
  - @bamboocss/config@1.51.2
  - @bamboocss/core@1.51.2
  - @bamboocss/generator@1.51.2
  - @bamboocss/logger@1.51.2
  - @bamboocss/plugin-svelte@1.51.2
  - @bamboocss/plugin-vue@1.51.2
  - @bamboocss/reporter@1.51.2
  - @bamboocss/shared@1.51.2
  - @bamboocss/token-dictionary@1.51.2

## 1.51.1

### Patch Changes

- Updated dependencies [52e0a17]
  - @bamboocss/ts-ast@1.51.1
  - @bamboocss/parser@1.51.1
  - @bamboocss/types@1.51.1
  - @bamboocss/config@1.51.1
  - @bamboocss/core@1.51.1
  - @bamboocss/generator@1.51.1
  - @bamboocss/logger@1.51.1
  - @bamboocss/plugin-svelte@1.51.1
  - @bamboocss/plugin-vue@1.51.1
  - @bamboocss/reporter@1.51.1
  - @bamboocss/shared@1.51.1
  - @bamboocss/token-dictionary@1.51.1

## 1.51.0

### Patch Changes

- @bamboocss/parser@1.51.0
- @bamboocss/types@1.51.0
- @bamboocss/config@1.51.0
- @bamboocss/core@1.51.0
- @bamboocss/generator@1.51.0
- @bamboocss/logger@1.51.0
- @bamboocss/plugin-svelte@1.51.0
- @bamboocss/plugin-vue@1.51.0
- @bamboocss/reporter@1.51.0
- @bamboocss/shared@1.51.0
- @bamboocss/token-dictionary@1.51.0
- @bamboocss/ts-ast@1.51.0

## 1.50.1

### Patch Changes

- Updated dependencies [01a6da7]
  - @bamboocss/core@1.50.1
  - @bamboocss/generator@1.50.1
  - @bamboocss/reporter@1.50.1
  - @bamboocss/parser@1.50.1
  - @bamboocss/config@1.50.1
  - @bamboocss/logger@1.50.1
  - @bamboocss/plugin-svelte@1.50.1
  - @bamboocss/plugin-vue@1.50.1
  - @bamboocss/shared@1.50.1
  - @bamboocss/token-dictionary@1.50.1
  - @bamboocss/ts-ast@1.50.1
  - @bamboocss/types@1.50.1

## 1.50.0

### Minor Changes

- f0a9265: Sort the source glob, so extraction order does not depend on the filesystem.

  `fast-glob` returns `readdir` order, which is not the same on every machine. That order is not cosmetic: it is the
  order atoms enter the stylesheet, and stylesheet order is what settles a conflict between two classes that land on one
  element — `cx` concatenates them and the browser picks by position, not by the order they were passed.

  Unsorted, two checkouts of the same commit could build sheets that disagree about whether `px_4` or `px_2` wins, with
  nothing raised to say so. It also left the emitted bytes irreproducible, which is what content-hashed asset names are
  derived from.

  Sorted by code unit rather than `localeCompare`, whose answer depends on the host's locale — the same class of
  machine-dependence.

  A project whose filesystem already returned an ordered glob sees no change. One whose did not may see rules move
  within the sheet; the set of rules and the class names are unaffected.

- c1870de: Extract through the TypeScript 7 backend, and stop shipping ts-morph.

  Every AST call site in the extractor, parser, node runtime and Vite plugin now reads through `@bamboocss/ts-ast`.
  `ts-morph` is no longer a dependency of any of them, so it is no longer installed into a consumer's tree — it survives
  only as a dev dependency of the two benchmarks that compare the backends.

  Emitted CSS is unchanged. The codegen scenarios regenerate to a byte-identical tree — 248 files, same hash — which is
  the property that mattered most: this is a change of how bamboo reads source, not of what it decides.

  The swap is mostly mechanical, and the parts that are not are where ts-morph's API meant something the compiler's does
  not. Each of these was a silent wrong answer rather than a crash:
  - **`getLiteralText()` returned the cooked value, not the source span.** Read as source, a quoted key keeps its quotes
    and `` `1px ${token(…)}` `` reaches the stylesheet with its backticks intact.
  - **`getNameNode()` on an import specifier is the _imported_ name**, where TypeScript puts that under `propertyName`
    and the local binding under `name`. Reading `name` resolves an aliased import against its alias, finds no such
    export, and drops the styles it named.
  - **`getProperty()` covered type literals too**, whose members live under `members` rather than `properties`. Without
    it a `declare const tokens: { readonly shadows: … }` resolves to nothing, and a lookup miss poisons the whole
    literal — every property after the first quoted key disappeared with it.
  - **`isNamespaceExport()` meant both `export *` and `export * as ns`.** Seeing only the first lets a module that
    re-exports the runtime be compiled away.
  - **`parseDiagnostics` was a property on the source file.** TypeScript 7's nodes are views over a buffer another
    process owns and carry no such property, so the guard the token accounting uses to decline a file it cannot parse
    read as "parsed cleanly" — and pruned tokens that were live.
  - **A hole in an array binding pattern** was its own node in TypeScript 6 and is a nameless `BindingElement` now, so
    `([, value]) => …` stopped evaluating and a `clsx`-style helper silently contributed no classes.

  Two things the compiler does not do at all, and now bamboo does:
  - **Module resolution reads through the project.** A file the bundler handed over as text exists only in the overlay,
    and a resolver that reads past it to the disk cannot place a relative import at all.
  - **`.vue`, `.svelte` and `.astro` are parsed under an alias.** TypeScript 7 decides script kind from the extension
    and refuses what it does not recognise, whatever text is supplied — so a single-file component, whose script block a
    `parser:before` hook has already turned into TSX, is held under a name the compiler accepts and reported under its
    own.

### Patch Changes

- 0f13170: Stop rewriting generated artifacts whose contents have not changed.

  Codegen wrote every file in the output directory on every build, whether or not a byte had moved. The write itself is
  cheap — 54 artifacts and 1.4 MB measure ~6ms, against ~1.3ms to read them back and compare — but the mtime is not.
  Everything downstream watches that directory: the dev server's module graph, `tsc --incremental`, any bundler with it
  in scope. Each of them was re-doing work for files identical to the ones it had already read, on every build.

  Most builds move nothing. `csstype.d.ts` alone is 895 kB copied verbatim from a constant.

  An unchanged rebuild now touches **0 of 54** artifacts rather than all of them. Adding one colour token rewrites
  exactly the four files that contain it — `styles.css`, `tokens/index.mjs`, `tokens/tokens.d.ts` and
  `types/prop-type.d.ts` — and leaves the other fifty alone.

  `package.json` keeps its own path: it is merged with what the consumer already declared rather than overwritten, so
  its generated contents never equal the file on disk.

- Updated dependencies [f0a9265]
- Updated dependencies [98b77a1]
- Updated dependencies [950df68]
- Updated dependencies [cc61685]
- Updated dependencies [c1870de]
- Updated dependencies [c1870de]
- Updated dependencies [0c1a53a]
- Updated dependencies [64a9b2f]
  - @bamboocss/core@1.50.0
  - @bamboocss/token-dictionary@1.50.0
  - @bamboocss/shared@1.50.0
  - @bamboocss/ts-ast@1.50.0
  - @bamboocss/parser@1.50.0
  - @bamboocss/generator@1.50.0
  - @bamboocss/reporter@1.50.0
  - @bamboocss/config@1.50.0
  - @bamboocss/types@1.50.0
  - @bamboocss/logger@1.50.0
  - @bamboocss/plugin-svelte@1.50.0
  - @bamboocss/plugin-vue@1.50.0

## 1.49.0

### Minor Changes

- 0030767: Stop loading, on every command, the modules only one command uses.

  A full build spent about half its time importing modules, before reading a single source file. Three of those imports
  were reachable from an entry that bundles, so they were parsed by every invocation — including the ones a build makes
  from a Vite `buildStart`. Deferring them takes a cold build from ~480ms to ~395ms, and `bin/cli-default` from 339 kB
  to 26 kB.
  - `update-notifier` is dynamic now, and only runs where a TTY could show the notice. It costs nothing to _run_ — the
    registry check is a detached child — but it carries semver, configstore and boxen, and a build has no reader: the
    CLI runs with `stdio: 'ignore'`, or in CI where the box lands in a log nobody opens.
  - `@clack/prompts` loads inside `init -i`, the one path that prompts.
  - `@bamboocss/reporter` loads inside `analyze`. It is one command, but the module sits behind `@bamboocss/node`'s
    index, so the CLI on any command and the Vite plugin on every build were loading the report formatters to run
    neither.

  **`analyze()` is now async.** Deferring the import is what makes it so; `await` it. This is a breaking change to
  `@bamboocss/node`'s API, released as a minor deliberately — it is one function, on the CLI's `analyze` command and the
  MCP server's analysis tool, both updated here.

  What remains is the wall: TypeScript and ts-morph are ~104ms of the ~215ms still spent importing, and extraction needs
  them. Trimming around that is close to done.

### Patch Changes

- @bamboocss/config@1.49.0
- @bamboocss/core@1.49.0
- @bamboocss/generator@1.49.0
- @bamboocss/logger@1.49.0
- @bamboocss/parser@1.49.0
- @bamboocss/plugin-svelte@1.49.0
- @bamboocss/plugin-vue@1.49.0
- @bamboocss/reporter@1.49.0
- @bamboocss/shared@1.49.0
- @bamboocss/token-dictionary@1.49.0
- @bamboocss/types@1.49.0

## 1.48.5

### Patch Changes

- @bamboocss/config@1.48.5
- @bamboocss/core@1.48.5
- @bamboocss/generator@1.48.5
- @bamboocss/logger@1.48.5
- @bamboocss/parser@1.48.5
- @bamboocss/plugin-svelte@1.48.5
- @bamboocss/plugin-vue@1.48.5
- @bamboocss/reporter@1.48.5
- @bamboocss/shared@1.48.5
- @bamboocss/token-dictionary@1.48.5
- @bamboocss/types@1.48.5

## 1.48.4

### Patch Changes

- @bamboocss/config@1.48.4
- @bamboocss/core@1.48.4
- @bamboocss/generator@1.48.4
- @bamboocss/logger@1.48.4
- @bamboocss/parser@1.48.4
- @bamboocss/plugin-svelte@1.48.4
- @bamboocss/plugin-vue@1.48.4
- @bamboocss/reporter@1.48.4
- @bamboocss/shared@1.48.4
- @bamboocss/token-dictionary@1.48.4
- @bamboocss/types@1.48.4

## 1.48.3

### Patch Changes

- @bamboocss/config@1.48.3
- @bamboocss/core@1.48.3
- @bamboocss/generator@1.48.3
- @bamboocss/logger@1.48.3
- @bamboocss/parser@1.48.3
- @bamboocss/plugin-svelte@1.48.3
- @bamboocss/plugin-vue@1.48.3
- @bamboocss/reporter@1.48.3
- @bamboocss/shared@1.48.3
- @bamboocss/token-dictionary@1.48.3
- @bamboocss/types@1.48.3

## 1.48.2

### Patch Changes

- 02c50be: Replace quadratic dependency queues and affected-file ordering with cursor walks, constant-time membership,
  and a stable priority heap.
- Updated dependencies [02c50be]
  - @bamboocss/parser@1.48.2
  - @bamboocss/config@1.48.2
  - @bamboocss/core@1.48.2
  - @bamboocss/generator@1.48.2
  - @bamboocss/logger@1.48.2
  - @bamboocss/plugin-svelte@1.48.2
  - @bamboocss/plugin-vue@1.48.2
  - @bamboocss/reporter@1.48.2
  - @bamboocss/shared@1.48.2
  - @bamboocss/token-dictionary@1.48.2
  - @bamboocss/types@1.48.2

## 1.48.1

### Patch Changes

- ae0a3f0: Make Vite development stylesheet rebuilds consume known dirty paths instead of globbing and statting every
  source on each edit. Additions and deletions still reconcile the complete inventory, while cached metadata and watcher
  coverage keep ordinary edits incremental.
  - @bamboocss/config@1.48.1
  - @bamboocss/core@1.48.1
  - @bamboocss/generator@1.48.1
  - @bamboocss/logger@1.48.1
  - @bamboocss/parser@1.48.1
  - @bamboocss/plugin-svelte@1.48.1
  - @bamboocss/plugin-vue@1.48.1
  - @bamboocss/reporter@1.48.1
  - @bamboocss/shared@1.48.1
  - @bamboocss/token-dictionary@1.48.1
  - @bamboocss/types@1.48.1

## 1.48.0

### Minor Changes

- b961974: The Vite compiler and the stylesheet now compile against one context.

  A project used to resolve its config twice per run: the CSS plugin through its `Builder`, the compiler through a
  `loadConfigAndCreateContext` of its own. That meant two `BambooContext` objects and two complete ts-morph projects
  over the same files, neither able to see what the other established — and a config edit reloaded only one of them,
  which is why it had to restart the dev server rather than rebuild.
  - `bamboocss()` creates one internal compilation host holding one lazy `Builder`. Both plugins take their context from
    it, `Builder.setup` runs once for the compiler's `enforce: 'pre'` `buildStart` and the CSS plugin's that follows,
    and the compiler re-derives its runtime `css` and style-set compiler whenever the Builder replaces its context.
  - The compiler parses through a clone of the context's encoder, so folding a module adds no rule to the stylesheet.
    `Project.parseJson` now restores a dumped encoder into the encoder it was given rather than always into the
    context's.
  - A transform's text is parsed under the file's own path only when ts-morph already holds exactly those bytes.
    Otherwise it goes to a sibling path, so a `pre` plugin's rewrite cannot become the source the next extraction pass
    reads. Those sibling parses resolve normally but are excluded from the ledger, the dependent walk and the
    unresolved-importer set.
  - `Builder.reloadSource` and `Builder.removeSource` are how an integration sharing the context refreshes an edited
    source. They snapshot the resolution ledger before mutating, which is the graph the next pass needs to find the
    file's dependents.

  One project instead of two: website builds measured 1.77–2.02 GB peak RSS against 2.11 GB before.

- 49839f1: Remove obsolete PostCSS injection APIs and generated runtime modules. Compiled stylesheet assembly now emits
  recipe declarations directly as shared utility atoms instead of creating named recipe layers and deleting them
  afterward.
- 235397c: Remove the incompatible cascade-layer `polyfill` configuration and CLI flags from the Vite-only styling
  integration.

### Patch Changes

- Updated dependencies [b961974]
- Updated dependencies [49839f1]
- Updated dependencies [235397c]
  - @bamboocss/parser@1.48.0
  - @bamboocss/generator@1.48.0
  - @bamboocss/core@1.48.0
  - @bamboocss/shared@1.48.0
  - @bamboocss/types@1.48.0
  - @bamboocss/reporter@1.48.0
  - @bamboocss/config@1.48.0
  - @bamboocss/token-dictionary@1.48.0
  - @bamboocss/logger@1.48.0
  - @bamboocss/plugin-svelte@1.48.0
  - @bamboocss/plugin-vue@1.48.0

## 1.47.0

### Minor Changes

- 74f06ce: `bamboo cssgen` (and the CLI `bamboo` command) emit the same compiled stylesheet Vite serves.

  Observed recipes are interned as shared utility atoms and the recipe layer is omitted, so a `cva()` or config-recipe
  selection has the same class names in a cssgen sheet as in a Vite build. The previous split is why a consumer had to
  avoid `cva` when the sheet came from cssgen.

  `cssgen --splitting` still writes per-layer files; it no longer writes per-recipe files, because those rules are not
  in the compiled sheet. A later compiled run deletes `styles/recipes/` and `styles/recipes.css` left by an earlier one.

- df4a653: Require Vite as the styling integration. Vue, Svelte and Astro compile after the framework plugin; the
  PostCSS package and CLI export are removed.

### Patch Changes

- Updated dependencies [74f06ce]
- Updated dependencies [960d098]
  - @bamboocss/generator@1.47.0
  - @bamboocss/parser@1.47.0
  - @bamboocss/reporter@1.47.0
  - @bamboocss/config@1.47.0
  - @bamboocss/core@1.47.0
  - @bamboocss/logger@1.47.0
  - @bamboocss/plugin-svelte@1.47.0
  - @bamboocss/plugin-vue@1.47.0
  - @bamboocss/shared@1.47.0
  - @bamboocss/token-dictionary@1.47.0
  - @bamboocss/types@1.47.0

## 1.46.3

### Patch Changes

- Updated dependencies [31207d3]
  - @bamboocss/core@1.46.3
  - @bamboocss/generator@1.46.3
  - @bamboocss/reporter@1.46.3
  - @bamboocss/parser@1.46.3
  - @bamboocss/config@1.46.3
  - @bamboocss/logger@1.46.3
  - @bamboocss/plugin-svelte@1.46.3
  - @bamboocss/plugin-vue@1.46.3
  - @bamboocss/shared@1.46.3
  - @bamboocss/token-dictionary@1.46.3
  - @bamboocss/types@1.46.3

## 1.46.2

### Patch Changes

- 4700d64: Cut the dev server's per-edit stylesheet and update costs further, with byte-identical output.
  - The stylesheet's source-derived scans — token references, the strict accounting, keyframe references, rendered
    elements — now run as one walk instead of up to three, and each file's contribution is cached against the same mtime
    evidence the extract skip already trusts, so a rebuild re-scans only what changed. A cache-on/off harness pins byte
    equality across edits, and unchanged rebuilds are asserted to read zero source files.
  - The virtual stylesheet's build yields to the event loop between extraction and emission, so module responses are no
    longer serialized behind the whole pass.
  - The edited file's fold is pre-warmed right after the watch event, off the awaited path, so the browser's refetch
    hits a memoized fold instead of paying it on the repaint path.
  - Dependent verification before an update is announced now runs only for client graphs. Server graphs invalidate their
    fold dependents outright: nothing is announced either way, the next render re-transforms lazily off the repaint
    path, and the verification was costing every edit ~15ms of pre-broadcast latency on a react-router app.
  - Watch-file registration for the stylesheet reuses the session's extracted-file set instead of re-globbing the
    include patterns on every load.

  - Content edits now invalidate the extractor's memoized cross-file values by path instead of clearing every cache:
    each entry already records the module paths its computation read — the same record the watch system replays into
    fold dependencies — so a generation stamp turns that read-set into a lazy validity check. File-tree changes keep the
    full clear, since a created or deleted file can move what a specifier resolves to without any recorded path
    changing. A warm-vs-cold equality harness pins parity across value edits, barrel re-routes, tree changes, and the
    bundler's same-path content flips; the biggest effect is on the transform path, where alternating module shapes
    previously wiped every cache on each call.

  - Dependent verification now answers from recorded reads before re-folding. Every fold records the cross-file values
    and recipe configs it consumed together with a digest of what it read; when a shared module is edited, each
    dependent is verified by re-digesting the edited file's read values — one parse for all dependents — instead of
    being re-folded from scratch. A value that keeps its bytes while moving files still updates the dependency edges, a
    removed export reads as changed, and any unverifiable read falls back to the full re-fold. On the arena app this
    takes the pre-broadcast hook cost of a shared-module edit from ~25-35ms to ~2-3ms.

  - The stylesheet builder applies the same read verification to extraction: a dependent whose bytes did not move is
    re-extracted only if a value it read from an edited file re-digests differently or the edited file's recipe surface
    (declared cva/sva configs plus export statements) moved. Resolution-configuration changes, JSX component tracking,
    and anything unverifiable disable the skip. The byte-equality harness pins every edit class — unread values, read
    values, recipe configs, export aliases — against a cold build.

  Measured on the six-page react-router arena app (edit-to-repaint, pooled across reversed-order passes): component-file
  edits ~184ms → ~112ms; shared-module edits improve with the same changes but remain gated by dependent verification
  and sheet emission. `toCss` alone drops from ~17ms to ~8ms on that app, and the scan cache turns the per-rebuild scan
  cost from O(project) to O(changed files) — the larger the project, the larger the win.

- Updated dependencies [4700d64]
  - @bamboocss/parser@1.46.2
  - @bamboocss/types@1.46.2
  - @bamboocss/config@1.46.2
  - @bamboocss/core@1.46.2
  - @bamboocss/generator@1.46.2
  - @bamboocss/logger@1.46.2
  - @bamboocss/plugin-svelte@1.46.2
  - @bamboocss/plugin-vue@1.46.2
  - @bamboocss/reporter@1.46.2
  - @bamboocss/shared@1.46.2
  - @bamboocss/token-dictionary@1.46.2

## 1.46.1

### Patch Changes

- ef618b8: Cut dev-server HMR latency roughly in half by eliminating repeated work per edit.

  One source edit used to pay for the same work several times over: every Vite environment (client and SSR) regenerated
  and re-optimized the complete stylesheet on its own load of `virtual:bamboo.css`; the same file content was parsed and
  folded up to four times (once per environment, plus each update a framework re-drives); `hotUpdate` re-verified every
  dependent per environment; and `Builder.setup` re-bundled and re-evaluated `bamboo.config.ts` on every rebuild even
  though a config edit restarts the dev server anyway.
  - The virtual stylesheet is now built once per change: a watcher-driven generation counter lets concurrent environment
    loads join one pass and serves later loads of the same generation from the validated result.
  - Fold results are memoized per file content within one change event and shared across environments, hooks, and
    framework-re-driven updates, including the provisional re-folds `hotUpdate` uses to decide what to invalidate. The
    resolution-closure walk is memoized the same way.
  - `Builder.setup` skips the config reload in dev when nothing in the config graph (config file, its bundled imports,
    explicit `dependencies`, tsconfig chain) changed on disk, and `Builder.extract` reuses the file inventory the same
    pass already globbed.

  Measured on a six-page react-router app (edit-to-repaint, Playwright): a shared style-module edit went from ~230 ms to
  ~140 ms and a component-file edit from ~250 ms to ~135 ms medians, with per-edit server CPU dropping from ~130–160 ms
  to ~45–60 ms. Emitted CSS is byte-identical; build-mode behavior is unchanged.
  - @bamboocss/config@1.46.1
  - @bamboocss/core@1.46.1
  - @bamboocss/generator@1.46.1
  - @bamboocss/logger@1.46.1
  - @bamboocss/parser@1.46.1
  - @bamboocss/plugin-svelte@1.46.1
  - @bamboocss/plugin-vue@1.46.1
  - @bamboocss/reporter@1.46.1
  - @bamboocss/shared@1.46.1
  - @bamboocss/token-dictionary@1.46.1
  - @bamboocss/types@1.46.1

## 1.46.0

### Patch Changes

- 37ca1e8: Defer a context's initial parser source loading and AST creation until its Project first performs a
  source-graph operation. Source-read, ts-morph Project construction, and AST construction errors now surface on that
  first source operation rather than during context construction. Standalone parser Projects stay eager with their
  native mutable raw-project property; the context-only deferred wrapper exposes its raw ts-morph Project through a
  materializing non-configurable accessor whose setter remains the supported replacement boundary. During its atomic
  preload, every public wrapper entry rejects reentrant access before exposing live state or invoking callbacks.

  Route every Bamboo cross-file value, helper, re-export, and imported-recipe lookup through a Project-owned resolution
  ledger. Local sources outside `include` are loaded on demand, external packages remain outside the source graph, and
  every semantically traversed local source runs `parser:before` once per source revision before extraction or ledger
  publication, so consumer-first and dependency-first parsing agree. Reverse dependencies reflect that exact effective
  AST. Missing local `paths`, `baseUrl`, package-import, and package-self targets remain pending across add/remove
  cycles, and successful local fallbacks retain missing higher-priority candidates so an add event redirects their
  importers, while external packages stay outside the graph. The parser exposes internal, read-only resolution facts and
  resolved-source paths for transactional Node consumers; extractor callers that need cross-file traversal can supply
  the same resolver through `BoxContext`.

  Keep incremental extraction and CSS output aligned with that ledger. Builder, CLI watch, and Vite now invalidate the
  complete semantic dependent closure—including excluded local helpers and resolution-config changes—without treating
  runtime-only imports as style dependencies. Recreated files and higher-priority alias targets are detected, removed
  files regenerate CLI output, client/SSR query variants retain their own cached dependency facts, and file-owner order
  is reconciled against the current inventory so incremental CSS remains byte-identical to a clean build.

- Updated dependencies [37ca1e8]
  - @bamboocss/parser@1.46.0
  - @bamboocss/core@1.46.0
  - @bamboocss/types@1.46.0
  - @bamboocss/generator@1.46.0
  - @bamboocss/reporter@1.46.0
  - @bamboocss/config@1.46.0
  - @bamboocss/logger@1.46.0
  - @bamboocss/plugin-svelte@1.46.0
  - @bamboocss/plugin-vue@1.46.0
  - @bamboocss/shared@1.46.0
  - @bamboocss/token-dictionary@1.46.0

## 1.45.5

### Patch Changes

- Updated dependencies [ba5a94a]
  - @bamboocss/core@1.45.5
  - @bamboocss/generator@1.45.5
  - @bamboocss/reporter@1.45.5
  - @bamboocss/parser@1.45.5
  - @bamboocss/config@1.45.5
  - @bamboocss/logger@1.45.5
  - @bamboocss/plugin-svelte@1.45.5
  - @bamboocss/plugin-vue@1.45.5
  - @bamboocss/shared@1.45.5
  - @bamboocss/token-dictionary@1.45.5
  - @bamboocss/types@1.45.5

## 1.45.4

### Patch Changes

- Updated dependencies [c49c838]
  - @bamboocss/generator@1.45.4
  - @bamboocss/parser@1.45.4
  - @bamboocss/reporter@1.45.4
  - @bamboocss/config@1.45.4
  - @bamboocss/core@1.45.4
  - @bamboocss/logger@1.45.4
  - @bamboocss/plugin-svelte@1.45.4
  - @bamboocss/plugin-vue@1.45.4
  - @bamboocss/shared@1.45.4
  - @bamboocss/token-dictionary@1.45.4
  - @bamboocss/types@1.45.4

## 1.45.3

### Patch Changes

- @bamboocss/config@1.45.3
- @bamboocss/core@1.45.3
- @bamboocss/generator@1.45.3
- @bamboocss/logger@1.45.3
- @bamboocss/parser@1.45.3
- @bamboocss/plugin-svelte@1.45.3
- @bamboocss/plugin-vue@1.45.3
- @bamboocss/reporter@1.45.3
- @bamboocss/shared@1.45.3
- @bamboocss/token-dictionary@1.45.3
- @bamboocss/types@1.45.3

## 1.45.2

### Patch Changes

- 00e7af9: Drop a file's old rules when it is read again, instead of keeping every version it ever had.

  `StyleEncoder` only ever added. It is built once with the context, a context outlives rebuilds, and nothing on it
  could remove a hash — so a long-lived process accumulated: each save of an edited file put its new atoms in and left
  the previous version's behind, for the life of the dev server. The orphans were valid CSS and internally consistent,
  which is why nothing caught them; one session ended with 22 classes no element could ever carry.

  Every parse is now attributed to an owner, and reading the same file again replaces what its last reading encoded
  rather than adding to it. Ownership is refcounted per hash, so a declaration two files share survives one of them
  dropping it; asking the question any other way would mean scanning the project on every keystroke, which is the cost
  the mechanism exists to avoid. The retain of the new reading runs before the release of the old one, so a declaration
  a file keeps across its own edit goes 1 -> 2 -> 1 and never passes through the zero that would delete it. All five
  collections are covered — atomic styles, recipe variants, recipe bases, compound variants and view transitions — as
  are the utility atoms a static build interns for a recipe, which an inline `cva` renames on every edit of its styles.

  Two things are deliberately never released. Anything encoded outside a file — a `staticCss` safelist, a restored
  encoder dump — answers to config rather than to source, so no file may take it away. And the extraction pass and a
  bundler transform hold their readings of the same module separately, because the two can legitimately see different
  source and neither should be able to narrow the other.

  Deletion is covered only where the encoder that emits the stylesheet is the one told about the delete.
  `Project.removeSourceFile` now releases the file, which reaches `bamboo --watch` and the PostCSS-driven watch — both
  call it on the context they go on to build from. The Vite dev server does not: its two plugins hold a `BambooContext`
  each, and `watchChange` releases on the compiler's while the stylesheet comes from the CSS plugin's. A file deleted
  under `vite dev` keeps its rules until the process restarts, exactly as before. That split predates this change and is
  left alone here.

  `bamboo --watch` is improved rather than finished, for a related reason. Its first pass reads every file through
  `parseFiles` and each rebuild re-reads only the changed ones through `parseSourceFile` — different entry points, so
  different owners, and the first reading is never replaced. A watch session is therefore bounded at two readings of a
  file rather than one per keystroke, which is not yet "the last reading replaces the one before it".

  Build output is unchanged. Every file is read once in a build, so nothing is ever released and no ordering or content
  can move: verified byte-identical across the emitted stylesheets of every sandbox, through the CLI and through a Vite
  production build, with the generator artifacts regenerating identically.

  Per-edit cost is unmeasured. The machine available ran at load 12–16 throughout, where run-to-run spread on the
  extraction benchmarks exceeds any effect this could have — a reading taken there would be noise reported as a result.
  A benchmark for the path this adds is included (`extract-modes`, `css() calls, re-read into the same encoder`), so the
  measurement can be taken on a quiet machine.

- Updated dependencies [00e7af9]
  - @bamboocss/core@1.45.2
  - @bamboocss/parser@1.45.2
  - @bamboocss/generator@1.45.2
  - @bamboocss/reporter@1.45.2
  - @bamboocss/config@1.45.2
  - @bamboocss/logger@1.45.2
  - @bamboocss/plugin-svelte@1.45.2
  - @bamboocss/plugin-vue@1.45.2
  - @bamboocss/shared@1.45.2
  - @bamboocss/token-dictionary@1.45.2
  - @bamboocss/types@1.45.2

## 1.45.1

### Patch Changes

- 2d97c50: Stop token accounting from materializing the token tree to find identifiers.

  `SyntaxKind.Identifier` is 80 and sorts below `SyntaxKind.FirstNode` (167), the boundary between tokens and parse-tree
  nodes. ts-morph therefore cannot search the parse tree for it and falls back to building the whole **token** tree —
  and `usedAsValue` asked once per name, so a file was re-scanned in full for every binding the pass enquired about.

  Replaced with a raw `ts.forEachChild` walk that tests the name on the compiler node and builds a ts-morph wrapper only
  for the survivors, which is the expensive half. Measured at 18.8x on the pattern actually changed (177ms to 9.4ms
  across 400 real source files, same 565 nodes found), and 27.7x for the identifier scan alone.

  Behaviour is unchanged, including the part that is easy to get wrong: `ts.forEachChild` does not descend into JSDoc
  while `getDescendantsOfKind` does, and 72 of the 1,116 source files here carry an identifier visible only that way.
  Dropping those would not have declined or accounted anything — the reference would simply not exist, and the artifact
  would prune as though the file never mentioned the token. The JSDoc descent is restored explicitly and pinned by two
  tests that fail without it.
  - @bamboocss/config@1.45.1
  - @bamboocss/core@1.45.1
  - @bamboocss/generator@1.45.1
  - @bamboocss/logger@1.45.1
  - @bamboocss/parser@1.45.1
  - @bamboocss/plugin-svelte@1.45.1
  - @bamboocss/plugin-vue@1.45.1
  - @bamboocss/reporter@1.45.1
  - @bamboocss/shared@1.45.1
  - @bamboocss/token-dictionary@1.45.1
  - @bamboocss/types@1.45.1

## 1.45.0

### Patch Changes

- @bamboocss/config@1.45.0
- @bamboocss/core@1.45.0
- @bamboocss/generator@1.45.0
- @bamboocss/logger@1.45.0
- @bamboocss/parser@1.45.0
- @bamboocss/plugin-svelte@1.45.0
- @bamboocss/plugin-vue@1.45.0
- @bamboocss/reporter@1.45.0
- @bamboocss/shared@1.45.0
- @bamboocss/token-dictionary@1.45.0
- @bamboocss/types@1.45.0

## 1.44.1

### Patch Changes

- @bamboocss/parser@1.44.1
- @bamboocss/types@1.44.1
- @bamboocss/config@1.44.1
- @bamboocss/core@1.44.1
- @bamboocss/generator@1.44.1
- @bamboocss/logger@1.44.1
- @bamboocss/plugin-svelte@1.44.1
- @bamboocss/plugin-vue@1.44.1
- @bamboocss/reporter@1.44.1
- @bamboocss/shared@1.44.1
- @bamboocss/token-dictionary@1.44.1

## 1.44.0

### Minor Changes

- 78b4de5: `prune.tokens` takes a boolean again, and token accounting is the default.

  It was `'off' | 'reachable' | 'accounted'`, which conflated two separate questions: how hard to try to bound the keep
  set, and what to say when that fails. `'reachable'` answered one cheap question — _does any javascript reach for a
  token_ — and threw away everything else it had read, so a single `token()` call anywhere kept all 468 declarations of
  the default preset. `'accounted'` did the work properly but was framed as an assertion, so it reported by default and
  had to be asked for. The combination nobody could ask for was the useful one: do the work, and stay quiet.
  - `prune.tokens: boolean`, default `true`. `false` is the old `'off'`; `true` accounts for each token path
    individually, which is what `'accounted'` did.
  - `prune.unresolvedPath` now defaults to `'off'` rather than `'warn'`. Pruning is an inference the build makes
    unasked, not a claim you told it to check, so it is silent unless you ask. `'warn'` names what is holding the keep
    set open; `'error'` still asserts the fallback never ships.
  - A config still passing a string fails with the edit to make. `'off'` is the dangerous direction — it asked for no
    pruning and would otherwise have silently got the opposite.

  Two things to check when upgrading:
  - **A token read from outside `include` is no longer covered by accident.** The old default kept every declaration the
    moment any javascript reached for a token, so a project with one `token()` call in it protected its scripts, configs
    and sibling workspace packages without meaning to — and a project with none did not. The accounting sees only what
    `include` covers, so name those categories with `prune: { keepTokens: ['colors.*'] }`. This is the trade the change
    makes deliberately: consistent pruning with a declared bound, rather than protection by coincidence.
  - **`prune: { unresolvedPath: 'error' }` written without `tokens` now fails builds it used to ignore.** It was inert
    unless you also asked for `'accounted'`; it is read directly now, which is what the setting always claimed to mean.

  A file that can neither name the artifact nor decline on its own is now skipped before the identifier walk, so the
  accounting costs nothing where there is nothing to account for. It has to be wider than the word `token`: a configured
  `importMap.tokens` need not contain it, an identifier may be written with unicode escapes, and `require()`/`import()`
  decline on a specifier the build cannot read whatever it names. `sandbox/vite-ts` has six files under `include` and
  not one of them mentions a token: `cssgen` there measures 22.0 ms under the old default, 31.5 ms under ungated
  accounting, and 22.9 ms now.

  Measured across the 16 sandboxes: 15 emit a byte-identical stylesheet, none keeps more than it did, and none reports
  anything. `preact-ts` goes from 448 token declarations to 37, and 20,627 B to 6,395 B. This repository's documentation
  site goes from 500 declarations to 146, 86,644 B to 73,773 B raw and 12,829 B to 10,903 B brotli, and its `cssgen`
  from 65.0 ms to 79.1 ms.

### Patch Changes

- f7a6d4c: Token accounting no longer declines on a local binding named `token`.

  The accounting walk keyed on the spelling of an identifier, so `items.map((token) => token.value)` — token _objects_,
  and the obvious name for them — declined once per read as an `unresolved-reference`. One decline anywhere keeps every
  token declaration in the project, so a single such component was the difference between the accounting pruning and the
  accounting emitting the same stylesheet as no pruning at all.

  A binding this file declares itself is now resolved and skipped: parameters (destructuring included), catch variables,
  function and class declarations, named function and class expressions, and a variable destructured off one of those —
  `const { token } = props`. A type or class member named `token` is likewise a declaration name rather than a
  reference, and no longer reaches the resolver that could not read it.

  What still declines is unchanged, and deliberately so: `const token = …` in general, since its initializer can be
  anything, including the artifact reached through a barrel or a `require`; a destructure off a namespace or imported
  object, for the same reason; and a property _name_ on an object this pass never bound, since `theme.token(k)` can
  reach the artifact whatever else the file declares.

  On this repository's own documentation site this was 40 declines across seven components, none of them a token call.
  The token layer goes from 500 declarations to the 146 that are referenced, and the stylesheet from 86,644 B to 73,773
  B raw — 12,829 B to 10,903 B brotli, −15.0%.

  Measured while the accounting was still opt-in, a cold `cssgen` over that site was unchanged at 65.0 ms before and
  66.0 ms after. The same release makes the accounting the default and reports that cost separately.

- Updated dependencies [78b4de5]
  - @bamboocss/types@1.44.0
  - @bamboocss/core@1.44.0
  - @bamboocss/config@1.44.0
  - @bamboocss/generator@1.44.0
  - @bamboocss/logger@1.44.0
  - @bamboocss/parser@1.44.0
  - @bamboocss/plugin-svelte@1.44.0
  - @bamboocss/plugin-vue@1.44.0
  - @bamboocss/reporter@1.44.0
  - @bamboocss/token-dictionary@1.44.0
  - @bamboocss/shared@1.44.0

## 1.43.1

### Patch Changes

- Updated dependencies [698bd49]
  - @bamboocss/core@1.43.1
  - @bamboocss/generator@1.43.1
  - @bamboocss/reporter@1.43.1
  - @bamboocss/parser@1.43.1
  - @bamboocss/config@1.43.1
  - @bamboocss/logger@1.43.1
  - @bamboocss/plugin-svelte@1.43.1
  - @bamboocss/plugin-vue@1.43.1
  - @bamboocss/shared@1.43.1
  - @bamboocss/token-dictionary@1.43.1
  - @bamboocss/types@1.43.1

## 1.43.0

### Patch Changes

- Updated dependencies [1cef86c]
  - @bamboocss/core@1.43.0
  - @bamboocss/generator@1.43.0
  - @bamboocss/types@1.43.0
  - @bamboocss/reporter@1.43.0
  - @bamboocss/parser@1.43.0
  - @bamboocss/config@1.43.0
  - @bamboocss/logger@1.43.0
  - @bamboocss/plugin-svelte@1.43.0
  - @bamboocss/plugin-vue@1.43.0
  - @bamboocss/token-dictionary@1.43.0
  - @bamboocss/shared@1.43.0

## 1.42.0

### Minor Changes

- 4fcae37: A `zIndex` scale in the preset, and `hash: 'auto'`.

  **`zIndex` tokens.** There was no such category, so every project invented one — usually as raw numbers scattered
  across components, occasionally as semantic names copied from another design system. The second is the one that bites:
  `zIndex: 'overlay'` against a theme declaring nothing resolves to nothing and ships `z-index: overlay`, which parses,
  so no build objects, and which the browser discards — leaving the element with no stacking context at all. This repo's
  own documentation site shipped that, in a drawer copied from Chakra.

  `hide` `base` `docked` `dropdown` `sticky` `banner` `overlay` `modal` `popover` `skipNav` `toast` `tooltip`, spaced so
  a project can slot its own layer between two without renumbering. Additive: twelve custom properties, no existing rule
  changed.

  **`hash: 'auto'`** hashes class names in production and leaves them readable in development. The mode comes from the
  integration — the Vite plugin's dev server is development, everything else is production — and is resolved once at
  context creation, so the emitted CSS and the compiled class literals cannot disagree about a name.

  Measured on a five-page react-router app, `hash: { className: 'auto' }` against the default:

  |                    | readable  | hashed            |
  | ------------------ | --------- | ----------------- |
  | stylesheet, raw    | 37,527 B  | 32,429 B (−14%)   |
  | stylesheet, gzip   | 7,610 B   | 7,894 B (**+4%**) |
  | longest class name | 105 chars | 6 chars           |

  **The gzip column is why this is not the default.** Readable names repeat, so they compress almost to nothing; hashes
  are incompressible. The raw sheet shrinks and the compressed sheet grows. Where hashing does pay is the _markup_ — a
  105-character class serialising a whole `linear-gradient()` appears in every document that uses it, and each document
  is compressed on its own — which is where the 20%-of-class-attribute-bytes figure that prompted this came from.
  Whether that trade is worth it depends on how many documents a project ships and how many arbitrary values it writes,
  so it is a decision to make with your own numbers rather than one to inherit.

### Patch Changes

- Updated dependencies [4fcae37]
- Updated dependencies [6fa8d1a]
- Updated dependencies [b078253]
- Updated dependencies [5c33622]
- Updated dependencies [0ca4f32]
  - @bamboocss/core@1.42.0
  - @bamboocss/types@1.42.0
  - @bamboocss/generator@1.42.0
  - @bamboocss/config@1.42.0
  - @bamboocss/shared@1.42.0
  - @bamboocss/reporter@1.42.0
  - @bamboocss/logger@1.42.0
  - @bamboocss/parser@1.42.0
  - @bamboocss/plugin-svelte@1.42.0
  - @bamboocss/plugin-vue@1.42.0
  - @bamboocss/token-dictionary@1.42.0

## 1.41.1

### Patch Changes

- Updated dependencies [3b91dce]
  - @bamboocss/generator@1.41.1
  - @bamboocss/parser@1.41.1
  - @bamboocss/reporter@1.41.1
  - @bamboocss/config@1.41.1
  - @bamboocss/core@1.41.1
  - @bamboocss/logger@1.41.1
  - @bamboocss/plugin-svelte@1.41.1
  - @bamboocss/plugin-vue@1.41.1
  - @bamboocss/shared@1.41.1
  - @bamboocss/token-dictionary@1.41.1
  - @bamboocss/types@1.41.1

## 1.41.0

### Patch Changes

- Updated dependencies [9b15513]
  - @bamboocss/generator@1.41.0
  - @bamboocss/parser@1.41.0
  - @bamboocss/reporter@1.41.0
  - @bamboocss/config@1.41.0
  - @bamboocss/core@1.41.0
  - @bamboocss/logger@1.41.0
  - @bamboocss/plugin-svelte@1.41.0
  - @bamboocss/plugin-vue@1.41.0
  - @bamboocss/shared@1.41.0
  - @bamboocss/token-dictionary@1.41.0
  - @bamboocss/types@1.41.0

## 1.40.1

### Patch Changes

- 8985e58: Generate `styled-system/` from the build, so a clone does not need the CLI first.

  `Builder.emit` is what puts the generated system on disk for an integration, and on the first call it wrote nothing:

  ```ts
  if (this.hasEmitted && this.affecteds?.hasConfigChanged) { … }
  this.hasEmitted = true
  ```

  The flag it reads is set by the same method, one line down, so the first call could only fall through — artifacts
  appeared on a _later_ call that also carried a config change. The Vite plugin's call site has always been commented "a
  fresh clone has to get those files from the first `vite dev`", and it did not: with no `styled-system/` on disk,
  `vite dev` served an error overlay and `vite build` failed with
  `Rolldown failed to resolve import "styled-system/css"`. Nothing caught it because every project runs `bamboo codegen`
  from a `prepare` script, so the directory was always already there.

  Reaching `emit` through `load` would not have been enough either. A module's imports are all resolved before any of
  them is loaded, so a `root.tsx` importing both `styled-system/css` and `virtual:bamboo.css` has the first resolved
  while the directory is still absent. The Vite plugin therefore generates in `buildStart` — the first hook Rollup calls
  — and the first `load` is handed that pass rather than repeating it. The dev watcher drops it when an extracted file
  changes, so a first load that arrives after an edit still regenerates.

  What this buys is a build step deleted rather than made faster. A project that runs `bamboo codegen && vite build` can
  drop the first half: on one react-router app that step is 585 ms, of which ~20 ms is generating the files and the rest
  is a second Node process loading `ts-morph` and the extractor to do it. `prepare` scripts stay useful — `tsc` and the
  editor want the types before anything builds — and nothing about their output changes: the same 55 artifacts,
  byte-identical CSS.

  Later emits stay narrow, which is what the original guard was reaching for: a watch rebuild re-emits only the
  artifacts a config change affected, and one that changed no config writes nothing.
  - @bamboocss/config@1.40.1
  - @bamboocss/core@1.40.1
  - @bamboocss/generator@1.40.1
  - @bamboocss/logger@1.40.1
  - @bamboocss/parser@1.40.1
  - @bamboocss/plugin-svelte@1.40.1
  - @bamboocss/plugin-vue@1.40.1
  - @bamboocss/reporter@1.40.1
  - @bamboocss/shared@1.40.1
  - @bamboocss/token-dictionary@1.40.1
  - @bamboocss/types@1.40.1

## 1.40.0

### Minor Changes

- 3151b14: Make `bamboo init` write the answers it collects, and stop steering Vite projects onto the runtime path.

  `--strict-tokens` did nothing. cac parsed it, the interactive prompt asked for it, and the init action destructured
  every other flag — so a project that asked for strict tokens got a config without the key, with nothing said. The flag
  is in the CLI reference, which made it worse: the only way to find out was to write a misspelled token and wait for a
  report that never came. It now reaches the generated config, and takes the middle mode too:
  `bamboo init --strict-tokens unknown-tokens`, which was otherwise a config-file feature `init` could not produce. As
  before, `init` writes nothing when a config already exists unless `--force` is passed, so the flag applies to the
  config it creates.

  An unrecognised value is refused rather than coerced. Mapping the unknown to `true` would make `--strict-tokens=false`
  turn it _on_, and a typo in the middle mode's name pick the strictest setting there is — every raw CSS value in the
  project becoming a type error with nothing naming the mistake. `false`, `no`, `off` and an empty value are all read as
  off.

  A config that names a setting which does not exist is now reported too. `strictTokens: 'unknown'` reached the
  generated types as a comparison against two known values and emitted a _fourth_ prop shape that no setting asks for,
  from a build that exited 0.

  The interactive prompt's first question — "Would you like to use PostCSS?" — defaulted to yes for every project. That
  is the choice between an integration that compiles your style calls away and one that ships the style engine to the
  client, and both render identically, so pressing Enter picked the heavier one and nothing afterwards said so. It now
  defaults from the project: a Vite config means `@bamboocss/vite` is available and the answer is no, unless the project
  is Svelte, Vue or Astro, whose components the compiler does not transform. The wording says what the question decides
  rather than naming the tool.

  The strict-tokens prompt offers the three modes rather than yes/no, and `InitFlags` declares what `interactive()`
  returns — the missing field behind an `as` cast is what let the answer be dropped in the first place.

### Patch Changes

- Updated dependencies [3151b14]
- Updated dependencies [21fdf4c]
  - @bamboocss/config@1.40.0
  - @bamboocss/core@1.40.0
  - @bamboocss/generator@1.40.0
  - @bamboocss/reporter@1.40.0
  - @bamboocss/parser@1.40.0
  - @bamboocss/logger@1.40.0
  - @bamboocss/plugin-svelte@1.40.0
  - @bamboocss/plugin-vue@1.40.0
  - @bamboocss/shared@1.40.0
  - @bamboocss/token-dictionary@1.40.0
  - @bamboocss/types@1.40.0

## 1.39.1

### Patch Changes

- Updated dependencies [4734709]
  - @bamboocss/shared@1.39.1
  - @bamboocss/config@1.39.1
  - @bamboocss/core@1.39.1
  - @bamboocss/generator@1.39.1
  - @bamboocss/parser@1.39.1
  - @bamboocss/reporter@1.39.1
  - @bamboocss/token-dictionary@1.39.1
  - @bamboocss/types@1.39.1
  - @bamboocss/logger@1.39.1
  - @bamboocss/plugin-svelte@1.39.1
  - @bamboocss/plugin-vue@1.39.1

## 1.39.0

### Minor Changes

- 4c66fdb: Say when a Vite project is emitting the stylesheet through PostCSS, which silently ships the style engine.

  `@bamboocss/postcss` emits CSS and nothing else. Under it, `css()` and `cva()` stay runtime calls and the generated
  style engine goes out in the client bundle — where `@bamboocss/vite` compiles those calls to literal class strings and
  ships no engine at all. Nothing about the result distinguishes the two: the stylesheet is correct, the app renders,
  and the engine is the only difference — 20 kB of client JavaScript in one reported app. Bamboo's own React Router
  guide described the PostCSS setup, so projects reached it by following the docs rather than by choosing it.

  Both entry points now say so. `bamboo init --postcss` warns when the directory already has a Vite config, and the
  PostCSS plugin warns once per project when it runs in one — suppressed when a Bamboo source compiler is loaded in the
  same process, so a project that has both installed is not told off for the setup it already has. Pass
  `{ runtimeStyling: true }` to the plugin where resolving styles at runtime is deliberate.

  A Svelte, Vue or Astro project is the exception and is never warned: `@bamboocss/vite` compiles JavaScript and
  TypeScript, and their components are templates it leaves alone — moving one onto it would prune every rule only those
  components reach. The React Router guide now uses `@bamboocss/vite`, and the other Vite-framework guides say which
  integration they are describing.

### Patch Changes

- Updated dependencies [4d27ba4]
  - @bamboocss/generator@1.39.0
  - @bamboocss/types@1.39.0
  - @bamboocss/core@1.39.0
  - @bamboocss/parser@1.39.0
  - @bamboocss/reporter@1.39.0
  - @bamboocss/config@1.39.0
  - @bamboocss/logger@1.39.0
  - @bamboocss/plugin-svelte@1.39.0
  - @bamboocss/plugin-vue@1.39.0
  - @bamboocss/token-dictionary@1.39.0
  - @bamboocss/shared@1.39.0

## 1.38.0

### Patch Changes

- @bamboocss/config@1.38.0
- @bamboocss/core@1.38.0
- @bamboocss/generator@1.38.0
- @bamboocss/logger@1.38.0
- @bamboocss/parser@1.38.0
- @bamboocss/plugin-svelte@1.38.0
- @bamboocss/plugin-vue@1.38.0
- @bamboocss/reporter@1.38.0
- @bamboocss/shared@1.38.0
- @bamboocss/token-dictionary@1.38.0
- @bamboocss/types@1.38.0

## 1.37.13

### Patch Changes

- @bamboocss/config@1.37.13
- @bamboocss/core@1.37.13
- @bamboocss/generator@1.37.13
- @bamboocss/logger@1.37.13
- @bamboocss/parser@1.37.13
- @bamboocss/plugin-svelte@1.37.13
- @bamboocss/plugin-vue@1.37.13
- @bamboocss/reporter@1.37.13
- @bamboocss/shared@1.37.13
- @bamboocss/token-dictionary@1.37.13
- @bamboocss/types@1.37.13

## 1.37.12

### Patch Changes

- Updated dependencies [2828ee9]
  - @bamboocss/parser@1.37.12
  - @bamboocss/config@1.37.12
  - @bamboocss/core@1.37.12
  - @bamboocss/generator@1.37.12
  - @bamboocss/logger@1.37.12
  - @bamboocss/plugin-svelte@1.37.12
  - @bamboocss/plugin-vue@1.37.12
  - @bamboocss/reporter@1.37.12
  - @bamboocss/shared@1.37.12
  - @bamboocss/token-dictionary@1.37.12
  - @bamboocss/types@1.37.12

## 1.37.11

### Patch Changes

- @bamboocss/config@1.37.11
- @bamboocss/core@1.37.11
- @bamboocss/generator@1.37.11
- @bamboocss/logger@1.37.11
- @bamboocss/parser@1.37.11
- @bamboocss/plugin-svelte@1.37.11
- @bamboocss/plugin-vue@1.37.11
- @bamboocss/reporter@1.37.11
- @bamboocss/shared@1.37.11
- @bamboocss/token-dictionary@1.37.11
- @bamboocss/types@1.37.11

## 1.37.10

### Patch Changes

- @bamboocss/config@1.37.10
- @bamboocss/core@1.37.10
- @bamboocss/generator@1.37.10
- @bamboocss/logger@1.37.10
- @bamboocss/parser@1.37.10
- @bamboocss/plugin-svelte@1.37.10
- @bamboocss/plugin-vue@1.37.10
- @bamboocss/reporter@1.37.10
- @bamboocss/shared@1.37.10
- @bamboocss/token-dictionary@1.37.10
- @bamboocss/types@1.37.10

## 1.37.9

### Patch Changes

- @bamboocss/config@1.37.9
- @bamboocss/core@1.37.9
- @bamboocss/generator@1.37.9
- @bamboocss/logger@1.37.9
- @bamboocss/parser@1.37.9
- @bamboocss/plugin-svelte@1.37.9
- @bamboocss/plugin-vue@1.37.9
- @bamboocss/reporter@1.37.9
- @bamboocss/shared@1.37.9
- @bamboocss/token-dictionary@1.37.9
- @bamboocss/types@1.37.9

## 1.37.8

### Patch Changes

- @bamboocss/config@1.37.8
- @bamboocss/core@1.37.8
- @bamboocss/generator@1.37.8
- @bamboocss/logger@1.37.8
- @bamboocss/parser@1.37.8
- @bamboocss/plugin-svelte@1.37.8
- @bamboocss/plugin-vue@1.37.8
- @bamboocss/reporter@1.37.8
- @bamboocss/shared@1.37.8
- @bamboocss/token-dictionary@1.37.8
- @bamboocss/types@1.37.8

## 1.37.7

### Patch Changes

- @bamboocss/config@1.37.7
- @bamboocss/core@1.37.7
- @bamboocss/generator@1.37.7
- @bamboocss/logger@1.37.7
- @bamboocss/parser@1.37.7
- @bamboocss/plugin-svelte@1.37.7
- @bamboocss/plugin-vue@1.37.7
- @bamboocss/reporter@1.37.7
- @bamboocss/shared@1.37.7
- @bamboocss/token-dictionary@1.37.7
- @bamboocss/types@1.37.7

## 1.37.6

### Patch Changes

- @bamboocss/config@1.37.6
- @bamboocss/core@1.37.6
- @bamboocss/generator@1.37.6
- @bamboocss/logger@1.37.6
- @bamboocss/parser@1.37.6
- @bamboocss/plugin-svelte@1.37.6
- @bamboocss/plugin-vue@1.37.6
- @bamboocss/reporter@1.37.6
- @bamboocss/shared@1.37.6
- @bamboocss/token-dictionary@1.37.6
- @bamboocss/types@1.37.6

## 1.37.5

### Patch Changes

- @bamboocss/config@1.37.5
- @bamboocss/core@1.37.5
- @bamboocss/generator@1.37.5
- @bamboocss/logger@1.37.5
- @bamboocss/parser@1.37.5
- @bamboocss/plugin-svelte@1.37.5
- @bamboocss/plugin-vue@1.37.5
- @bamboocss/reporter@1.37.5
- @bamboocss/shared@1.37.5
- @bamboocss/token-dictionary@1.37.5
- @bamboocss/types@1.37.5

## 1.37.4

### Patch Changes

- @bamboocss/config@1.37.4
- @bamboocss/core@1.37.4
- @bamboocss/generator@1.37.4
- @bamboocss/logger@1.37.4
- @bamboocss/parser@1.37.4
- @bamboocss/plugin-svelte@1.37.4
- @bamboocss/plugin-vue@1.37.4
- @bamboocss/reporter@1.37.4
- @bamboocss/shared@1.37.4
- @bamboocss/token-dictionary@1.37.4
- @bamboocss/types@1.37.4

## 1.37.3

### Patch Changes

- @bamboocss/config@1.37.3
- @bamboocss/core@1.37.3
- @bamboocss/generator@1.37.3
- @bamboocss/logger@1.37.3
- @bamboocss/parser@1.37.3
- @bamboocss/plugin-svelte@1.37.3
- @bamboocss/plugin-vue@1.37.3
- @bamboocss/reporter@1.37.3
- @bamboocss/shared@1.37.3
- @bamboocss/token-dictionary@1.37.3
- @bamboocss/types@1.37.3

## 1.37.2

### Patch Changes

- 35a689c: Fix three things a multi-environment build, a watch rebuild, and a racing delete each broke.

  **An SSR environment no longer fails the build.** `buildStart` fires once per environment, and it reset the whole
  compilation session each time — so a framework building a client and an SSR bundle against one plugin instance had the
  second discard everything the first established. `cssLoaded` went false, and an SSR bundle that legitimately never
  imports the stylesheet (the client build emits it) failed the "not imported" check outright. The reset now happens per
  _run_: seeing the same environment twice is what marks a new one. The lost-stylesheet guard is likewise scoped to the
  environment that actually served the sheet, since only that one can lose it.

  **A watch rebuild sweeps files it no longer generates.** `prune` ran only when the artifact list was unfiltered, and
  every incremental rebuild passes a filter — so a pattern dropped from the config left its generated module behind,
  resolving and returning class names for rules that no longer existed. Pruning now recomputes the complete list rather
  than reading the written subset as the whole truth. A `codegen:prepare` hook that returns a subset still suppresses
  it, because nothing can tell that apart from a hook adding artifacts.

  **A file disappearing mid-build is skipped rather than fatal.** A file can vanish between being globbed and being read
  — a watch rebuild racing a delete, a branch switch. It has no styles left to contribute, so it is not a build to fail.
  Only `ENOENT` is swallowed.

  Note on the second: recomputing the full artifact list costs work on every filtered rebuild that previously skipped
  it. That is deliberate — a stale generated module that still resolves is worse than a slower rebuild.

- Updated dependencies [35a689c]
  - @bamboocss/parser@1.37.2
  - @bamboocss/config@1.37.2
  - @bamboocss/core@1.37.2
  - @bamboocss/generator@1.37.2
  - @bamboocss/logger@1.37.2
  - @bamboocss/plugin-svelte@1.37.2
  - @bamboocss/plugin-vue@1.37.2
  - @bamboocss/reporter@1.37.2
  - @bamboocss/shared@1.37.2
  - @bamboocss/token-dictionary@1.37.2
  - @bamboocss/types@1.37.2

## 1.37.1

### Patch Changes

- @bamboocss/config@1.37.1
- @bamboocss/core@1.37.1
- @bamboocss/generator@1.37.1
- @bamboocss/logger@1.37.1
- @bamboocss/parser@1.37.1
- @bamboocss/plugin-svelte@1.37.1
- @bamboocss/plugin-vue@1.37.1
- @bamboocss/reporter@1.37.1
- @bamboocss/shared@1.37.1
- @bamboocss/token-dictionary@1.37.1
- @bamboocss/types@1.37.1

## 1.37.0

### Patch Changes

- @bamboocss/config@1.37.0
- @bamboocss/core@1.37.0
- @bamboocss/generator@1.37.0
- @bamboocss/logger@1.37.0
- @bamboocss/parser@1.37.0
- @bamboocss/plugin-svelte@1.37.0
- @bamboocss/plugin-vue@1.37.0
- @bamboocss/reporter@1.37.0
- @bamboocss/shared@1.37.0
- @bamboocss/token-dictionary@1.37.0
- @bamboocss/types@1.37.0

## 1.36.5

### Patch Changes

- @bamboocss/config@1.36.5
- @bamboocss/core@1.36.5
- @bamboocss/generator@1.36.5
- @bamboocss/logger@1.36.5
- @bamboocss/parser@1.36.5
- @bamboocss/plugin-svelte@1.36.5
- @bamboocss/plugin-vue@1.36.5
- @bamboocss/reporter@1.36.5
- @bamboocss/shared@1.36.5
- @bamboocss/token-dictionary@1.36.5
- @bamboocss/types@1.36.5

## 1.36.4

### Patch Changes

- @bamboocss/config@1.36.4
- @bamboocss/core@1.36.4
- @bamboocss/generator@1.36.4
- @bamboocss/logger@1.36.4
- @bamboocss/parser@1.36.4
- @bamboocss/plugin-svelte@1.36.4
- @bamboocss/plugin-vue@1.36.4
- @bamboocss/reporter@1.36.4
- @bamboocss/shared@1.36.4
- @bamboocss/token-dictionary@1.36.4
- @bamboocss/types@1.36.4

## 1.36.3

### Patch Changes

- @bamboocss/config@1.36.3
- @bamboocss/core@1.36.3
- @bamboocss/generator@1.36.3
- @bamboocss/logger@1.36.3
- @bamboocss/parser@1.36.3
- @bamboocss/plugin-svelte@1.36.3
- @bamboocss/plugin-vue@1.36.3
- @bamboocss/reporter@1.36.3
- @bamboocss/shared@1.36.3
- @bamboocss/token-dictionary@1.36.3
- @bamboocss/types@1.36.3

## 1.36.2

### Patch Changes

- @bamboocss/config@1.36.2
- @bamboocss/core@1.36.2
- @bamboocss/generator@1.36.2
- @bamboocss/logger@1.36.2
- @bamboocss/parser@1.36.2
- @bamboocss/plugin-svelte@1.36.2
- @bamboocss/plugin-vue@1.36.2
- @bamboocss/reporter@1.36.2
- @bamboocss/shared@1.36.2
- @bamboocss/token-dictionary@1.36.2
- @bamboocss/types@1.36.2

## 1.36.1

### Patch Changes

- @bamboocss/config@1.36.1
- @bamboocss/core@1.36.1
- @bamboocss/generator@1.36.1
- @bamboocss/logger@1.36.1
- @bamboocss/parser@1.36.1
- @bamboocss/plugin-svelte@1.36.1
- @bamboocss/plugin-vue@1.36.1
- @bamboocss/reporter@1.36.1
- @bamboocss/shared@1.36.1
- @bamboocss/token-dictionary@1.36.1
- @bamboocss/types@1.36.1

## 1.36.0

### Patch Changes

- Updated dependencies [8a64ed1]
  - @bamboocss/parser@1.36.0
  - @bamboocss/config@1.36.0
  - @bamboocss/core@1.36.0
  - @bamboocss/generator@1.36.0
  - @bamboocss/logger@1.36.0
  - @bamboocss/plugin-svelte@1.36.0
  - @bamboocss/plugin-vue@1.36.0
  - @bamboocss/reporter@1.36.0
  - @bamboocss/shared@1.36.0
  - @bamboocss/token-dictionary@1.36.0
  - @bamboocss/types@1.36.0

## 1.35.5

### Patch Changes

- @bamboocss/config@1.35.5
- @bamboocss/core@1.35.5
- @bamboocss/generator@1.35.5
- @bamboocss/logger@1.35.5
- @bamboocss/parser@1.35.5
- @bamboocss/plugin-svelte@1.35.5
- @bamboocss/plugin-vue@1.35.5
- @bamboocss/reporter@1.35.5
- @bamboocss/shared@1.35.5
- @bamboocss/token-dictionary@1.35.5
- @bamboocss/types@1.35.5

## 1.35.4

### Patch Changes

- @bamboocss/config@1.35.4
- @bamboocss/core@1.35.4
- @bamboocss/generator@1.35.4
- @bamboocss/logger@1.35.4
- @bamboocss/parser@1.35.4
- @bamboocss/plugin-svelte@1.35.4
- @bamboocss/plugin-vue@1.35.4
- @bamboocss/reporter@1.35.4
- @bamboocss/shared@1.35.4
- @bamboocss/token-dictionary@1.35.4
- @bamboocss/types@1.35.4

## 1.35.3

### Patch Changes

- @bamboocss/config@1.35.3
- @bamboocss/core@1.35.3
- @bamboocss/generator@1.35.3
- @bamboocss/logger@1.35.3
- @bamboocss/parser@1.35.3
- @bamboocss/plugin-svelte@1.35.3
- @bamboocss/plugin-vue@1.35.3
- @bamboocss/reporter@1.35.3
- @bamboocss/shared@1.35.3
- @bamboocss/token-dictionary@1.35.3
- @bamboocss/types@1.35.3

## 1.35.2

### Patch Changes

- Updated dependencies [eb3025a]
  - @bamboocss/shared@1.35.2
  - @bamboocss/config@1.35.2
  - @bamboocss/core@1.35.2
  - @bamboocss/generator@1.35.2
  - @bamboocss/parser@1.35.2
  - @bamboocss/reporter@1.35.2
  - @bamboocss/token-dictionary@1.35.2
  - @bamboocss/types@1.35.2
  - @bamboocss/logger@1.35.2
  - @bamboocss/plugin-svelte@1.35.2
  - @bamboocss/plugin-vue@1.35.2

## 1.35.1

### Patch Changes

- @bamboocss/config@1.35.1
- @bamboocss/core@1.35.1
- @bamboocss/generator@1.35.1
- @bamboocss/logger@1.35.1
- @bamboocss/parser@1.35.1
- @bamboocss/plugin-svelte@1.35.1
- @bamboocss/plugin-vue@1.35.1
- @bamboocss/reporter@1.35.1
- @bamboocss/shared@1.35.1
- @bamboocss/token-dictionary@1.35.1
- @bamboocss/types@1.35.1

## 1.35.0

### Minor Changes

- 9bfcf31: Replace Vite's runtime styling and named-recipe output with mandatory whole-program compilation.

  The compiler resolves `css`, `cva`, `sva`, config recipes, static `viewTransition` bags, and statically analyzable
  `cx` composition before allocating classes. Recipe identity no longer enters declaration identity, so identical
  declarations share one global atom across every API and source file. Production builds omit recipe layers, prune
  unreachable graph atoms and transition rules, compile finite runtime recipe selections into reduced decision tables,
  and use deterministic or build-local compact class names. Compilation now runs in development too, and unresolved
  runtime styling is always an error. The former transform, partial-folding, runtime-fallback, and opt-in compatibility
  options have been removed.

### Patch Changes

- Updated dependencies [9bfcf31]
  - @bamboocss/core@1.35.0
  - @bamboocss/generator@1.35.0
  - @bamboocss/types@1.35.0
  - @bamboocss/reporter@1.35.0
  - @bamboocss/parser@1.35.0
  - @bamboocss/config@1.35.0
  - @bamboocss/logger@1.35.0
  - @bamboocss/plugin-svelte@1.35.0
  - @bamboocss/plugin-vue@1.35.0
  - @bamboocss/token-dictionary@1.35.0
  - @bamboocss/shared@1.35.0

## 1.34.1

### Patch Changes

- Updated dependencies [e2ec2ae]
  - @bamboocss/core@1.34.1
  - @bamboocss/generator@1.34.1
  - @bamboocss/reporter@1.34.1
  - @bamboocss/parser@1.34.1
  - @bamboocss/config@1.34.1
  - @bamboocss/logger@1.34.1
  - @bamboocss/plugin-svelte@1.34.1
  - @bamboocss/plugin-vue@1.34.1
  - @bamboocss/shared@1.34.1
  - @bamboocss/token-dictionary@1.34.1
  - @bamboocss/types@1.34.1

## 1.34.0

### Minor Changes

- c527ea7: Fail the build on a call to a binding the pattern or recipe entrypoint no longer exports.

  ```
  error: 1 call(s) name a binding that does not exist:

  src/modal.tsx
    `stack` is not a pattern — `../styled-system/patterns` does not export it.

  Both entrypoints are generated from your config, so what they export moves when it does — a pattern
  dropped from a preset, a recipe renamed. The call survives that as a binding to nothing: nothing
  extracts it, so every rule it would have contributed is absent from the stylesheet and the classes
  their components ask for have nothing behind them.
  ```

  Both entrypoints are generated from the config, so what they export moves when it does. The import survives that as a
  binding to nothing — `isValidPattern` declines it, so it never reaches `patternAliases`, `matchFn` declines every call
  of it, and the extractor records nothing. The call site is still there and still asks for a class.

  Removing one pattern took eleven selectors out of a release this way, along with every modal's spacing and width.
  Codegen printed four ticks and exited 0; it was found by diffing selector sets before and after. That is the outcome
  `assertExtracted` already fails on, reached from the other direction, so it now reports the same way — every file
  named in one pass, dropped once the file is fixed, deleted, or leaves `include`, and surviving the incremental passes
  that skip an unchanged file.

  **Reported per call, not per import.** Both entrypoints export types beside their functions — `FlexProperties` from
  `patterns`, `ButtonVariantProps` from `recipes` — and neither is a pattern or a recipe, so an import-only test reports
  every file that types a prop. TypeScript lets those be written without the `type` keyword and elides them either way,
  so the keyword is not a filter this can rely on. A type is never called, which is. A binding nobody calls is left
  alone for the same reason: nothing asked it for a class, so no rule is missing.

  Not governed by a severity option, unlike `unresolvedToken`. That one infers a mistake from a value's shape and can be
  wrong about a literal; this is read off the entrypoint's own export list.

### Patch Changes

- c49ab36: Cap the diagnostic lists, and group a dead call by the binding rather than by the file.

  A build error's job is to name the mistake, and every list in one was joined whole. A pattern dropped from a preset
  and called across an app produced **400 identical blocks and 1,221 lines of stderr** carrying one line of information,
  with the paragraph explaining the failure scrolled off the top. The same error is now six lines:

  ```txt
  ERR_BAMBOO_DEAD_IMPORT: 400 call(s) name a binding that does not exist:

  `stack` is not a pattern — `../styled-system/patterns` does not export it.
    400 file(s): src/comp-0.tsx, src/comp-1.tsx, src/comp-10.tsx, src/comp-100.tsx, src/comp-101.tsx, … and 395 more

  Both entrypoints are generated from your config, so what they export moves when it does — …
  ```

  Grouping is by the binding because that is the unit of the mistake; two distinct dead bindings stay two findings.
  Files within a group are deduplicated, since one module can call the same one twice.

  The other three unbounded lists are capped rather than grouped, each carrying a distinct message with nothing to
  collapse: files that could not be extracted, unresolved token values (25, being one line each), and the
  `failOnUnfolded` survivor list. In every case the count is of what was withheld, and a list that fits is joined
  exactly as before.

  `truncateList` and `groupBy` are exported from `@bamboocss/shared`.

- e66c5f8: Delete artifacts codegen no longer generates, instead of leaving them on disk.

  Codegen was write-only. An artifact that stopped being produced stayed where it was: dropping a pattern from the
  config rewrote `patterns/index.mjs` without it and left `patterns/stack.mjs` beside it. Importing through the barrel
  then failed loudly, which is fine — a deep import resolved, ran, returned a class name and emitted no css. A stale
  artifact is worse than a missing one, because it answers.

  `--clean` was the only sweep, and it empties the whole directory rather than reconciling it.

  Bounded twice over, because the cost of being wrong is a deleted file rather than a stale one. Only the directories a
  codegen actually wrote to are read, so a directory bamboo does not generate into is never touched. Within them, only
  files carrying an extension this codegen wrote _there_ are eligible: `patterns/` received `.mjs` and `.d.ts` files, so
  a leftover `stack.mjs` is stale, while a `.gitignore`, a `README.md` or a `styles.css` is not the kind of thing bamboo
  puts there and is none of its business. Subdirectories are left alone.

  Reasoning from what was written, rather than from a list of known exceptions. A denylist has to name every file
  someone might legitimately keep in an output directory, and the failure mode when it misses one is silent deletion —
  it missed the `.gitignore` that ships inside a generated directory.

  Skipped for a partial codegen and for a `codegen:prepare` hook that replaced the artifact list — neither can say what
  a directory should contain, and reading a filtered list as the whole truth would delete every artifact it held back.

- 10bf63d: Keep a `@keyframes` for as long as the token declaration naming it ships.

  ```css
  --animations-drawer-in-right: slide-in-right 400ms ease-out; /* shipped */
  /* @keyframes slide-in-right — deleted */
  ```

  `pruneTokenVars` roots reachability at what the css references _plus_ what reaches a token from outside it: a
  `token()` call, a `prune.keepTokens` pattern, a theme artifact injected at runtime, a `globalCss` export.
  `pruneKeyframes` asked the same question of the same sheet a moment later and re-derived it from the css alone, which
  can see none of those. So a token one pass kept had its keyframe deleted by the other, leaving a declaration pointing
  at a definition that is not there. The stylesheet is valid, the build exits 0, and the animation simply never plays —
  the failure only a diff of the output finds.

  The token pass now hands its answer to the keyframe pass rather than each computing its own. A keyframe is dropped
  only when the declarations naming it were dropped too, so the pass keeps its saving: on the default preset an app that
  uses no animations still ships none of them, and its css is byte-identical to before.

  **It was reported as depending on whether `include` covers `outdir`, which is a second route to it rather than the
  cause.** `collectKeyframeReferences` scans source text for each declared name, and the generated token artifact
  contains `slide-in-right 400ms` verbatim — so a project whose `include` reaches its own output was keeping its
  keyframes by accident, and excluding `outdir` took the accident away. That overlap is no longer load-bearing for
  keyframes.

  Under `prune: { tokens: 'off' }` every keyframe a declaration names is now kept. Nothing is removable there, and `off`
  is the setting chosen precisely because something outside the stylesheet reads those declarations.

- 09d4203: Stop reporting unresolved styles in files bamboo generated.

  ```
  warn [css] styled-system/css/css.mjs:48:36 — an object spread or computed key leaves the
  build unable to tell which properties this call sets.
  ```

  `include` conventionally covers a source tree that `outdir` sits inside — `./src/**` and `src/styled-system` — so the
  build routinely parses its own output. The generated `css.mjs` defines `cssLeaf` as `css({ [prop]: value })`, a
  computed key and so unenumerable by construction, and that warned on every build of every such project. There was no
  edit that would silence it: the file is regenerated from bamboo's own template.

  That is worse than noise. It sits in the same channel as the losses that do matter and have fixes — an unresolvable
  value, a recipe whose hash the browser will not agree with — and a line that is always there teaches everyone reading
  the log to skip the channel.

  Suppressed at the report rather than by dropping the directory from the scan, because that overlap is load-bearing
  elsewhere: the token and keyframe reference scans read whatever `include` covers. Authored source is reported exactly
  as before.

- Updated dependencies [c49ab36]
- Updated dependencies [e66c5f8]
- Updated dependencies [c527ea7]
- Updated dependencies [10bf63d]
- Updated dependencies [c49ab36]
- Updated dependencies [c49ab36]
- Updated dependencies [c527ea7]
  - @bamboocss/shared@1.34.0
  - @bamboocss/generator@1.34.0
  - @bamboocss/types@1.34.0
  - @bamboocss/core@1.34.0
  - @bamboocss/parser@1.34.0
  - @bamboocss/config@1.34.0
  - @bamboocss/reporter@1.34.0
  - @bamboocss/token-dictionary@1.34.0
  - @bamboocss/logger@1.34.0
  - @bamboocss/plugin-svelte@1.34.0
  - @bamboocss/plugin-vue@1.34.0

## 1.33.0

### Minor Changes

- f7bbc14: Move `prune.preflight` onto `preflight`, so one key owns the reset.

  ```ts
  preflight: { scope: '.app', prune: true } // was preflight: { scope: '.app' }, prune: { preflight: true }
  ```

  There were two config keys named `preflight`, one level apart, and a config had to set both to prune a scoped reset —
  asking for the reset in one place and reshaping it in another. They were never independent: pruning reads
  `preflight.scope` to strip the scope before an element can be read out of a selector, and without that the pass
  matches nothing and silently removes nothing.

  `preflight: true` still means on with the defaults, and is _not_ pruned — pruning stays opt-in, since unlike the token
  and keyframe passes there is nothing to prove it against. `scope` is now optional, which it already was at runtime.

  A config still setting `prune.preflight` fails with the edit to make, rather than reverting to the default in silence.
  That matters more here than for most removals: the reset keeps being emitted either way, just unpruned, so nothing
  about the output would have said the setting had stopped being read.

### Patch Changes

- Updated dependencies [f7bbc14]
- Updated dependencies [61561a0]
- Updated dependencies [ac54258]
- Updated dependencies [f640a68]
  - @bamboocss/types@1.33.0
  - @bamboocss/core@1.33.0
  - @bamboocss/config@1.33.0
  - @bamboocss/generator@1.33.0
  - @bamboocss/logger@1.33.0
  - @bamboocss/parser@1.33.0
  - @bamboocss/plugin-svelte@1.33.0
  - @bamboocss/plugin-vue@1.33.0
  - @bamboocss/reporter@1.33.0
  - @bamboocss/token-dictionary@1.33.0
  - @bamboocss/shared@1.33.0

## 1.32.0

### Minor Changes

- c29044f: Fail the build when a file cannot be extracted, instead of logging it and exiting 0.

  ```
  error during build:
  [bamboocss:css] Could not load virtual:bamboo.css: 1 file(s) could not be extracted:

  src/Timeline.tsx
    `{colors.brand.purple/35}` in the value `0 0 0 2px {colors.brand.purple/35}` is the retired
    token reference syntax. Write `token(colors.brand.purple/35)` instead.

  Nothing emits a rule for a file the build could not read, so every style in these is absent from
  the stylesheet and the classes their components ask for have nothing behind them.
  ```

  Extraction caught, logged, and carried on. The file's styles never reach the encoder, so every rule it would have
  contributed is simply gone — one retired token spelling in one component dropped that component's css and left a green
  build behind it. Three error-level lines, exit 0, and `built` printed at the end.

  **The two integrations disagreed about the same source.** `bamboo cssgen` exited 1 on a file it could not extract,
  because it went through the one entry point that let the throw out; every bundler build went through the one that
  caught it. CI running a build passed what CI running `cssgen` rejected. Both now go through the same path, so the
  question is settled once rather than per integration.

  Every broken file is named in one error rather than the first one aborting the pass, and a failure is keyed by file so
  it survives the incremental passes that skip an unchanged one — otherwise a rebuild of identical, still-broken source
  came back green. It is dropped once the file parses, is deleted, or leaves `include`, since a context outlives
  rebuilds and all three of those are fixes. A watch rebuild still reports and keeps watching; only a build fails.

  **`failOnUnfolded` counts a module the fold threw on.** A throw in the vite transform was caught and the module
  returned unchanged, which is safe — its runtime call still works — but it landed in neither the folded column nor the
  declined one. The coverage summary reported 100% over the files that did not throw, and the survivor check saw a file
  that was never there, so the option's whole guarantee held vacuously over it. It now reports as `fold-failed`. Unknown
  counts as survives: the claim is that _nothing_ still calls `css()`, and a module nobody could look at cannot support
  it. Without `failOnUnfolded` it stays a logged error and a declined module, as before.

- b0ed6dc: Remove the top-level `hooks` config option, so a hook has one place to live.

  Hooks were registrable two ways — through `plugins`, or through a bare `hooks` key on the config, which was treated as
  a nameless plugin appended after all the others. Write a plugin:

  ```ts
  export default defineConfig({
    plugins: [
      {
        name: 'my-app',
        hooks: {
          'tokens:created': ({ configure }) => configure({ formatTokenName: (path) => '$' + path.join('-') }),
        },
      },
    ],
  })
  ```

  One mechanism with two spellings also meant an ordering rule you had to know — "plugins in sequence, then the config's
  own last" — and a diagnostic layer that had a name to print for one spelling and nothing for the other. Ordering is
  now just the order of the array, and every hook belongs to something named.

  A config still setting `hooks` fails naming the replacement, like any other removed option, rather than reverting to
  the default in silence.

  Internally the merged hooks no longer travel on the config object. They were written onto it by `mergeConfigs` and
  read back off in `resolveConfig`, which is what made a `hooks` key ambiguous between "what you wrote" and "what
  resolution produced"; `plugins` is the only source, so `resolveConfig` merges them once and keeps them on
  `LoadConfigResult`. `createContext` from `@bamboocss/fixture` reads hooks from `plugins` for the same reason.

- 591a0f1: Remove `cssgen --minimal`, leaving the artifact type as the one way to say what `cssgen` emits.

  `cssgen <type>` names one of `preflight`, `tokens`, `static`, `global` or `keyframes`. `--minimal` answered the same
  question from the other side — everything _except_ those five — so which flag you reached for depended on which side
  of the set you were standing on.

  To ship only the css your source uses, generate everything and import the part you want. `--splitting` writes each
  layer as its own file:

  ```bash
  bamboo cssgen --splitting
  ```

  ```
  styled-system/styles/utilities.css   # what --minimal emitted
  styled-system/styles/recipes.css
  ```

  That costs the generation of the layers you then do not import, which is build time rather than shipped bytes.

- c29044f: Add `prune.keepTokens`, so a token path the build cannot follow costs a category instead of the whole theme.

  ```ts
  prune: { tokens: 'accounted', keepTokens: ['colors.*'] }
  ```

  `accounted`'s fallback was total: **one** reference the accounting could not follow kept every declaration in the
  project, so a codebase with a single `token(key)` in it shipped the same stylesheet as one that never pruned. There
  was no middle ground between that and asserting every path resolves — which put the feature out of reach of the
  codebases that reach for `token()` most.

  `keepTokens` is the bound the build could not infer, written by hand. Under `accounted` it keeps what it matches
  **and** stands in for what could not be followed, in place of the blanket keep. Measured on `sandbox/vite-ts` with one
  unfollowable `token(key)`:

  | setting                                             | declarations | stylesheet |
  | --------------------------------------------------- | -----------: | ---------: |
  | `tokens: 'reachable'`                               |          426 |   23,412 B |
  | `tokens: 'accounted'`                               |          426 |   23,412 B |
  | `tokens: 'accounted', keepTokens: ['colors.*']`     |          270 |   17,867 B |
  | `tokens: 'accounted', keepTokens: ['colors.red.*']` |           51 |   10,649 B |

  Patterns are anchored globs over the dotted token _path_, with `*` for any run of characters and a leading `!` to
  exclude. The path, not the css variable: a token is `fontSizes.3xl` and its declaration is `--font-sizes-3xl`, so
  `font-sizes.*` matches nothing. A pattern matching no token is reported and names the spelling that would have worked,
  because it is nearly always a typo and keeping nothing is otherwise silent; so is a list holding only exclusions,
  which selects everything they do not name.

  Saying `keepTokens: ['colors.*']` is an assertion about your own code — _the reads you cannot follow land in colours_
  — which is why nothing infers it. Nothing verifies it either, so the covered references are still printed under
  `warn`. `unresolvedPath: 'error'` deliberately does **not** combine with it: one asserts every path resolves and the
  other declares where the ones that do not will land, and the build says which to drop rather than silently preferring
  the weaker claim.

  Under `reachable` it is additive only, for a token nothing in the stylesheet references and no javascript here reads —
  a sibling package consuming the output, or css outside `include`.

  This replaces `staticCss` as the way to keep a token category alive. `staticCss` emits utility _classes_: keeping the
  colours meant shipping a rule per colour purely to hold the declarations up, usually a larger stylesheet than the
  pruning saved. `CssRule.properties` also has no documented wildcard, so every value had to be enumerated by hand.

  **Docs.** The `prune` reference had not caught up with the option renames — it documented `prune.unresolved`,
  `tokens: false` and the wrong default for `unresolvedPath`. It also never mentioned that a template literal is
  **bounded rather than declined**: ``token(`colors.${shade}`)`` keeps the `colors` category and prunes everything else,
  which already covers the commonest dynamic read and is worth knowing before concluding `accounted` is unusable.

- b2b4173: Rebuild the themes artifact when a theme variant changes, and carry the original errors on a failed
  extraction.

  **`theme.variants` rebuilt nothing.** The watch rebuild decides which artifacts to regenerate by matching the changed
  config path against a per-artifact list, and the themes artifact still watched `themes` — the option's name before it
  became `theme.variants`. `ConfigPath` ends in `(string & {})`, so the stale path typechecked and simply stopped
  matching.

  Nothing reported it. The diff saw the change, no matcher claimed it, and the affected set came back empty — which is
  not "rebuild everything": `getMatchingArtifacts` filters on `ids.includes(...)`, and an empty list includes nothing.
  So editing or adding a theme variant regenerated no artifact at all and kept serving the previous `theme-*.json`.
  `eject` was stale in the same list, left by the same round of renames.

  A test now checks every watched path against the removed-option table, so an option that is renamed and not updated
  here fails at the commit that renames it rather than silently detaching an artifact from its trigger.

  **`ERR_BAMBOO_EXTRACT_FAILED` carries its causes.** The aggregate named every file it could not extract but kept only
  their messages, so a caller acting on the failure could not tell a retired token spelling from a syntax error. It now
  sets `cause` to an `AggregateError` of the originals — always, one file or six, so reading `cause.errors` never has to
  test how many there were first.

### Patch Changes

- Updated dependencies [c29044f]
- Updated dependencies [b0ed6dc]
- Updated dependencies [8a66bb9]
- Updated dependencies [2b84dfa]
- Updated dependencies [da792cc]
- Updated dependencies [1cc1860]
- Updated dependencies [c29044f]
- Updated dependencies [b2b4173]
- Updated dependencies [f3a8b0d]
- Updated dependencies [c29044f]
  - @bamboocss/shared@1.32.0
  - @bamboocss/config@1.32.0
  - @bamboocss/types@1.32.0
  - @bamboocss/generator@1.32.0
  - @bamboocss/core@1.32.0
  - @bamboocss/parser@1.32.0
  - @bamboocss/reporter@1.32.0
  - @bamboocss/token-dictionary@1.32.0
  - @bamboocss/logger@1.32.0
  - @bamboocss/plugin-svelte@1.32.0
  - @bamboocss/plugin-vue@1.32.0

## 1.31.0

### Minor Changes

- 8fb87ac: **Config options are renamed and removed in this release.** It ships as a minor, so nothing in the version
  signals it — the migration notes below are the warning. Every removed or renamed option is reported by name on the
  next build, with the edit to make.

  Settle the config surface before the API freezes: remove the options that were a second way to say something the
  config already said, and rename the ones whose names disagreed with each other.

  Every removed or renamed option is reported by name on the next build, with the edit to make. An unknown key is
  otherwise ignored in silence, which would mean the build reverting to a default without saying so.

  **`strict` now means exactly one thing.** It was six options across three packages covering three unrelated concerns.
  `strictTokens` and `strictPropertyValues` are unchanged and are the only remaining use of the word — both narrow
  generated TypeScript and neither affects a build.
  - `vite.strict` → `vite.failOnUnfolded`. Named for what it checks.
  - `PatternConfig.strict` + `PatternConfig.blocklist` → `PatternConfig.cssProps: 'all' | 'none' | { except }`. These
    were two answers to one question, and setting both silently dropped the blocklist — it is only applied to the type
    that `strict: true` does not emit.
  - `validation: 'none'` → `validation: 'off'`, matching `prune`.

  **`prune` separates the strategy from the report.**
  - `prune.tokens` takes `'off' | 'reachable' | 'accounted'` instead of a boolean.
  - `prune.unresolved` → `prune.unresolvedPath`, and is now orthogonal: the accounting pass is `tokens: 'accounted'`,
    the severity is `unresolvedPath`. `'off'` used to mean both "do not account" and "do not report", which left
    "account, and stay quiet" unsayable.
  - `prune.propertyRegistrations` is new. Dropping unreachable `@property` registrations was a side effect of
    `prune.tokens`, and happened even when it was off — so an option documented as keeping every token declaration
    quietly removed something else, and nothing could keep them.

  **Four `global*` keys become one.** `globalCss`, `globalFontface`, `globalPositionTry` and `globalVars` are
  `global.css`, `global.fontface`, `global.positionTry` and `global.vars`. `globalVars` was the one of the four
  `PresetCore` never listed, so it kept its `extend` wrapper in the resolved config while its siblings lost theirs.

  **`themes` becomes `theme.variants`.** One character from `theme`, both spellings valid, so the typo resolved to a
  different feature rather than to an error.

  **`presets` is authoritative.** What the config lists is what is loaded; an unset `presets` loads `defaultPresets`,
  exported from `@bamboocss/dev/presets`. `eject` is removed — `presets: []` is what it meant. Previously, listing any
  preset kept `@bamboocss/preset-base` and silently dropped `@bamboocss/preset-bamboo`, so `presets` was neither
  additive nor replacing, and `presets: []` meant "base only" rather than "none". A config that lists presets without
  `preset-base` now warns, because the change is otherwise silent: `preset-base` carries the utility table, so dropping
  it changes every generated class name rather than raising an error.

  ```ts
  import { defaultPresets } from '@bamboocss/dev/presets'

  export default defineConfig({ presets: [...defaultPresets, myPreset] })
  ```

  **`lightningcss` is removed; list the plugin instead.** Its only job was to push `pluginLightningcss()` into
  `plugins`. Naming the plugin from inside `@bamboocss/node` made it a static import, so
  `@bamboocss/plugin-lightningcss` — and the `lightningcss` native binary behind it — installed with every project
  whether or not the flag was set. It is a separate package so that cost can be opt-in.

  ```ts
  import { pluginLightningcss } from '@bamboocss/plugin-lightningcss'

  export default defineConfig({ plugins: [pluginLightningcss()] })
  ```

  **Fixes**
  - `validation` no longer switches off removed-option detection. Setting it to `'none'` returned before that check ran,
    so the one mechanism that tells an upgrader their setting is no longer read was disabled by a severity setting.
  - `forceConsistentTypeExtension` now emits import specifiers as `./x.mjs` rather than `./x.d.mts`, which is only legal
    under `allowImportingTsExtensions`. The flag previously emitted imports that did not resolve.

- 8fb87ac: Declare the generated output's entry points in its `package.json`, so `node16`/`nodenext` resolve them and
  the modules behind them stop being importable.

  `styled-system/tokens` did not resolve under those modes at all. They do no directory-index lookup and the file
  declared no `exports`, so the artifact had to be spelled `styled-system/tokens/index.mjs` — a workaround the token
  scanner still has to recognise because projects have it written down. Both spellings resolve now.

  The map also states the boundary: `./css`, `./tokens`, `./types`, `./patterns`, `./recipes`, `./themes`,
  `./styles.css`, `./styles/*` and `./specs/*` are the output. `css/merge-css`, `css/utilities`, `tokens/tokens` and
  `helpers` exist for the modules beside them and are no longer reachable from outside. A relative import within the
  generated directory is unaffected.

  This enforces where the output is resolved as a package — the component-library layout `emit-pkg` produces. It cannot
  enforce against a `paths` alias like `"styled-system/*": ["./styled-system/*"]`, which resolves straight to the
  filesystem without consulting `exports`; there the map documents intent rather than imposing it.

  `emit-pkg` now derives its map from the same builder instead of restating it. That copy had drifted: it advertised a
  `require` condition pointing at `.mjs`, for output that is ESM under every setting, and listed `./types` as a runtime
  entry for a directory holding only declarations.

- cd5954c: Group the three prune flags under `prune`, and rename the mode that was called `'strict'`.

  ```ts
  // before
  pruneUnusedTokens: 'strict'
  pruneUnusedKeyframes: false
  prunePreflight: true

  // after
  prune: { unresolved: 'error', keyframes: false, preflight: true }
  ```

  Three options for one concept had drifted apart on all three of naming, default and value type: two said "Unused" and
  one did not, two defaulted to `true` and one to `false`, one took a string and two did not. Each key is independent
  and setting one keeps the defaults for the rest.

  **`'strict'` is now `unresolved: 'error'`.** The word already meant something unrelated in the same config —
  `strictTokens` and `strictPropertyValues` narrow generated _typescript_, and neither implies nor is implied by failing
  a build over a token path. The option is now named for what it checks.

  **`unresolved: 'warn'` is new.** It runs the same accounting as `'error'` and reports the same references without
  failing the build, so a project can read what turning `'error'` on would reject before a build depends on the answer.
  The pruning is identical either way — only whether an unreadable path stops the build differs.

  **Upgrading.** A config still setting a removed option is now reported by name, with the replacement:

  ```
  ⚠️ Invalid config:
  - [config] `pruneUnusedTokens: 'strict'` is now `prune: { unresolved: 'error' }`.
  ```

  That check exists because an unknown config key was otherwise ignored in **silence** — there is no schema walk, so a
  stale `pruneUnusedTokens: 'strict'` would have built clean, pruned by the default instead, and quietly stopped
  enforcing the assertion it asked for. Set `validation: 'error'` to make it fail rather than warn.

  Emitted css is unchanged for an equivalent config; verified byte-identical on three example apps.

  Preset merging is per key: a preset setting `prune: { keyframes: false }` and an app setting
  `prune: { preflight: true }` get both. That needed doing deliberately — `mergeConfigs` deep-merges only the options it
  names and shallow-assigns the rest, so nesting three booleans into an object introduced a way for a preset's setting
  to vanish because an app set a _different_ key. Nothing about the output would have shown it, so it is pinned by a
  test.

- 9fdce28: One way to reference a token from a string: `token(colors.red.300)`. The curly form is gone.

  ```ts
  // before — both worked, and meant the same thing
  css({ color: '{colors.red.300}' })
  css({ color: 'token(colors.red.300)' })

  // after
  css({ color: 'token(colors.red.300)' })
  ```

  The same everywhere a reference can appear: theme and semantic token values, conditions, media queries, style values.

  `token()` was kept rather than `{…}` because it is the readable one — it reads as what it is, it can be searched for,
  and it is already the name of the javascript api that does the same job. Keeping braces would have left the concept
  with two names, one of which is punctuation.

  It also had a hole that made the choice easy: in a theme or semantic token value, `token(colors.red.300)` was never
  expanded at all. It landed in the emitted stylesheet as literal text — invalid css, no warning. That is fixed. The
  fallback form in a theme value, `token(colors.red.300, blue)`, is still not expanded; that is unchanged by this
  release and remains a known gap.

  **Upgrading.** A curly reference left behind does not fail loudly. In a style value the declaration is dropped; in a
  theme value the literal text is emitted. Nothing warns, and config validation cannot report it either, since it is no
  longer a reference to check. Search your config and styles for `{` followed by a token path.

  Emitted css does not change. What changes is that a class name derived from a value containing a reference now spells
  it `token(…)`, since class names encode the value as authored. Verified byte-identical on two real projects, one of
  them a theme with 39 references.

  Token pruning had to be taught the difference between the two things now spelled `token(`. The gate that decides
  whether javascript can reach a token is a text scan, and a reference inside a css value —
  `css({ border: '1px solid token(colors.red.300)' })` — is not javascript reaching a token. Reading it as one turned
  pruning off wholesale, which measured 3.2x the stylesheet on a sandbox: 246 colour declarations where 11 were used. A
  `token(` that survives blanking every string literal is a call; one that does not was written inside a string.

  Config validation understands the new spelling too. It carries its own copy of the reference regex, because it is the
  thing that reports a missing or circular reference — a spelling only the dictionary understood would have been silence
  rather than an error.

  The fallback form is otherwise unchanged: `token(spacing.4, 4)` still means "this token, or this literal if there is
  no such token", which is how the `bleed`, `divider` and `container` patterns accept either a token name or a raw css
  value.

### Patch Changes

- Updated dependencies [8fb87ac]
- Updated dependencies [8fb87ac]
- Updated dependencies [232a83a]
- Updated dependencies [8fb87ac]
- Updated dependencies [cd5954c]
- Updated dependencies [9c32b00]
- Updated dependencies [9fdce28]
- Updated dependencies [725223e]
- Updated dependencies [dd9d6dc]
- Updated dependencies [678bdee]
- Updated dependencies [a72eb09]
- Updated dependencies [774048b]
  - @bamboocss/types@1.31.0
  - @bamboocss/config@1.31.0
  - @bamboocss/core@1.31.0
  - @bamboocss/generator@1.31.0
  - @bamboocss/parser@1.31.0
  - @bamboocss/logger@1.31.0
  - @bamboocss/shared@1.31.0
  - @bamboocss/token-dictionary@1.31.0
  - @bamboocss/plugin-svelte@1.31.0
  - @bamboocss/plugin-vue@1.31.0
  - @bamboocss/reporter@1.31.0

## 1.30.1

### Patch Changes

- 2634909: Cover `pruneUnusedTokens: 'strict'` against a real stylesheet, and pin that a failed rebuild reports itself.

  Every existing test of the flag stubbed `pruneTokens` and asserted the arguments it was handed, which proves the
  accounting decided correctly and nothing about what ships. No example app sets the flag either, so the path had never
  run against a real sheet — which is why a throw swallowed by the file watcher survived to a reviewer: nothing executed
  the code, only its inputs.

  The new tests build a real sheet, prune it, and read the css: a resolved path keeps its token and drops the rest, a
  bounded path keeps its category, an unresolvable path fails the build, and no `var()` in the surviving stylesheet is
  left without a declaration behind it. The watch case is driven through `watchFiles` with a fake emitter, because the
  defect lived in the wiring — a test of the extracted catch passes with that wiring deleted.

  Still not covered, since a reader would otherwise assume it is: parser css never runs here, so recipe, slot and
  composition layers are absent, and the non-failing decline branch — the warn-and-defer path that makes `strict` safe
  to offer — has no css-level assertion.
  - @bamboocss/config@1.30.1
  - @bamboocss/core@1.30.1
  - @bamboocss/generator@1.30.1
  - @bamboocss/logger@1.30.1
  - @bamboocss/parser@1.30.1
  - @bamboocss/plugin-lightningcss@1.30.1
  - @bamboocss/plugin-svelte@1.30.1
  - @bamboocss/plugin-vue@1.30.1
  - @bamboocss/reporter@1.30.1
  - @bamboocss/shared@1.30.1
  - @bamboocss/token-dictionary@1.30.1
  - @bamboocss/types@1.30.1

## 1.30.0

### Minor Changes

- Remove `token.var()` and the token `fallback` parameter.

  `token.var` was `token.var = token` — a literal alias, so two spellings for one behaviour, which is the redundancy the
  `token()` change exists to remove. `token()` is the reference.

  The second `fallback` argument is gone too: `token(path) ?? fallback` says the same thing in the language, and the
  parameter had to be proved side-effect-free before a build could fold the call away. A path naming no token resolves
  to nothing, and the property is dropped — at build time and at runtime alike, which they did not previously agree on.

  `token()` and `token.value()` return `string`. Their parameters are the closed sets of paths the theme declares, so a
  call that typechecks always answers.

- 009294f: Bound a dynamic token path by its static prefix instead of keeping every declaration.

  Under `pruneUnusedTokens: 'strict'`, ``token(`colors.${shade}`)`` used to be reported as unresolvable, which keeps the
  whole token layer — 468 declarations on the default preset against 68 for the old, narrower exemption. Bamboo cannot
  tell which token that call wants, but it can tell which it _cannot_: everything the expression produces starts
  `colors.`. It now keeps that category and prunes the rest.

  The static head was already sitting in the source and was thrown away. It is the shape the documentation site itself
  uses, and the only genuinely dynamic token call in this repository.

  A head that bounds nothing — ``token(`${path}`)`` — is still reported, and still keeps everything.

- 242b24c: `pruneUnusedTokens: 'strict'` now fails the build on a reference it cannot resolve, instead of warning.

  `strict` is an assertion — you are stating that every token path in the project resolves at build time. When that
  turned out to be false it printed a warning and quietly kept every token declaration, which leaves you believing the
  layer was pruned when it was not. That is the same silence the flag exists to remove.

  Only that one fails. Everything else is **reported** and keeps the layer exactly as the default would — a `.vue` or
  `.svelte` component stored post-transform, a file it could not parse, a barrel it cannot classify, a dynamic
  `import()`. Those reasons exist because declining used to be free, so the accounting declined anything it could not
  prove; several of them have nothing to do with tokens, and failing a build over a route-splitting `import()` would be
  indefensible.

  A failed _rebuild_ now reports itself too. A throw inside a watch callback was discarded by the file watcher, surfaced
  as an internal `Unhandled rejection`, left the exit code at 0, and was invisible at `logLevel: 'silent'`.

  The error is `TOKEN_REFERENCE_UNRESOLVED`, and names every unresolved reference with its file and line.

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies [242b24c]
  - @bamboocss/generator@1.30.0
  - @bamboocss/core@1.30.0
  - @bamboocss/parser@1.30.0
  - @bamboocss/types@1.30.0
  - @bamboocss/shared@1.30.0
  - @bamboocss/reporter@1.30.0
  - @bamboocss/config@1.30.0
  - @bamboocss/logger@1.30.0
  - @bamboocss/plugin-lightningcss@1.30.0
  - @bamboocss/plugin-svelte@1.30.0
  - @bamboocss/plugin-vue@1.30.0
  - @bamboocss/token-dictionary@1.30.0

## 1.29.0

### Minor Changes

- 0dbe9c4: Add `pruneUnusedTokens: 'strict'`, which prunes the token layer for projects whose token paths all resolve at
  build time.

  Since `token()` returns a css variable reference for every token, a path the build cannot read could name any of them,
  so every declaration has to be kept — and the check for that is all-or-nothing: one token call or `/tokens` import
  anywhere under `include` keeps the lot. On the default preset that is 468 declarations instead of 68.

  `'strict'` is an assertion rather than a cleverer inference. You state that every token path is spelled out at the
  call; Bamboo accounts for each reference, keeps by name only what is asked for, and prints everything it could not
  read:

  ```
  ⚠ tokens:strict  2 token reference(s) could not be resolved, so every token declaration is kept.

    src/chart.tsx
      14: unresolved-reference
    src/theme.ts
      3: unclassified-import
  ```

  A reference it cannot read is never pruned — it falls back to whatever the default would have answered for that
  project. So `strict` is never less safe and never larger than the default, and it says why when it cannot prune.

  Two things keep it inert rather than wrong: any file whose parsed tree carries syntax errors declines, which includes
  every `.ts` file using a generic arrow (`<T>(x: T) => x`) or an old-style assertion, since Bamboo hands every file to
  the parser as TSX; and a `.vue` or `.svelte` file mentioning `token` anywhere declines, because a single-file
  component is stored post-transform and the tree is not the code that ships.

  What resolves: a string literal path, either half (`token`, `token.var`, `token.value`), an aliased import, a
  namespace import. What is reported: a path built at runtime or from a constant, a binding that escapes
  (`const t = token`), a re-export, a `require`, and an import from a module Bamboo cannot classify as the artifact —
  which covers a barrel re-exporting it.

  The one thing it cannot check is a caller **outside** `include`, since that scopes style extraction rather than
  everything that may import. Confirm `include` covers every file reaching for a token before turning this on; the
  default remains unchanged.

- 38393c4: `token()` now returns the css variable reference for every token, and `token.value()` returns the resolved
  literal.

  ```ts
  token('colors.red.300') // "var(--colors-red-300)"  — was "#fca5a5"
  token.value('colors.red.300') // "#fca5a5"
  token.var('colors.red.300') // unchanged; now an alias of token()
  ```

  **Why.** `token()` used to return the literal for a plain token and the variable reference for a virtual or
  conditional one, so the kind of thing you got back was decided by the theme rather than by the call. Adding a `_dark`
  variant to a token silently changed what every caller received — same call, same path, a colour before and a variable
  after, both typed `string`, with nothing to catch it. Always-a-reference is the predictable half and the one that
  keeps responding to the cascade, so it takes the short name; the literal has to be asked for, which is also the honest
  signal, since it is the form that stops tracking the theme.

  `token.value()` keeps the old per-token split rather than always returning a literal: a virtual or conditional token
  has no single literal, so its `var()` is still the only truthful answer.

  **Migrating.** Rename any call whose result goes somewhere a css variable will not resolve — a `<canvas>` fill, a
  charting library, `<meta name="theme-color">`, or arithmetic on the value — to `token.value()`. Everything else can
  stay as it is and gets better behaviour for free. Nothing throws and no type changes, since both forms return
  `string`, so this is worth grepping for rather than waiting on.

  **Extraction and folding.** `token()`, `token.var()` and `token.value()` are all recognised by the parser and folded
  at build time, including paths built from a constant or template literal the extractor can follow. `token()` is now
  the trivially foldable form: no condition to read and no non-string case to decline.

  **Fixed along the way: negative tokens lost their sign.** A negative token has no css variable of its own — its
  `varRef` names the positive counterpart, and the negation survives only in the value — so a token whose positive
  counterpart carried a condition resolved to a _positive_ length. `token.value('spacing.-gutter')` returned
  `var(--spacing-gutter)` where it should return `calc(var(--spacing-gutter) * -1)`. Both halves now read through the
  token view, so the generated runtime, the extractor and the build-time fold cannot disagree.

  **Stylesheet size.** This makes `pruneUnusedTokens` coarser in one case. Because `token()` can hand back a `var()` for
  any token, a project that reaches for a token from javascript at all now keeps every token declaration, where before
  it kept only the virtual, conditional and negative ones. A project that never imports the tokens artifact is
  unaffected, and one whose paths all resolve statically will be too once the reachability gate is narrowed to
  distinguish them — tracked as follow-up work.

### Patch Changes

- 5e6eafe: Read each source file once per build, and always ignore declaration files.

  The keep set, the reachability gate and the `strict` accounting all want the same two copies of the same files, and
  each fetched them itself. A strict build therefore opened every file three times — once to collect references, once to
  account, and once more for the gate whenever the accounting declined. They now share one walk. Pinned by counting
  reads rather than timing them, so it runs in CI.

  `**/*.d.ts` is now always ignored by the source glob. It used to be a _default_ that a project's own `exclude`
  replaced, so whether declaration files were scanned came down to whether the project happened to set an unrelated
  option: `exclude: []` ignored them, `exclude: ['**/*.stories.tsx']` scanned them. A declaration file carries no
  runtime code and can emit no styles; it was only ever read by the deliberately over-inclusive reference scans, where
  it could keep a token named in a doc comment. Half of projects got that and half did not, by accident.

- a137758: Fix a watch rebuild keeping `@property` registrations a full build strips.

  `pruneUnusedTokens: false` still drops the `@property` registrations a preset's utilities declare — those are not
  tokens and the reachability problem the flag exists for does not apply to them. Three of the four build paths did
  that; the watch rebuild skipped `pruneTokens` entirely, so the stylesheet you developed against carried a preset's
  whole filter and gradient set while the one you shipped did not.

  The conditional was written out four times, and two of the copies pointed at the one that had lost its `else` for the
  reasoning. It is now a single `pruneTokensForBuild` that every path calls.

  Also stop `runtime.fs.glob` from mutating `config.exclude` in place. `exclude: []` — the shape the examples in this
  repository all use — had `'**/*.d.ts'` pushed onto the user's own array, so the second glob of a session saw a
  non-empty exclude list and behaved differently from the first.

- 6114f6e: Correct the `pruneUnusedTokens` documentation for `token()` returning a css variable.

  The JSDoc every editor shows on hover still described the old contract, and inverted the advice for exactly the
  failure the new one introduces: it said `token(key)` was "safe for any path, because javascript receives a literal",
  and pointed users at `token.var()` as the form needing `staticCss`. Both halves now return `var(--x)`, and the form
  that returns a literal is `token.value()`, which the text never mentioned.

  It also quantifies the bluntness rather than repeating the old figure: a project reaching for a token from javascript
  keeps 468 declarations on the default preset where the narrower exemption kept 68.

  `bamboo init`'s scaffold comment said `token.var()` with a computed path; it is `token()`. The token spec now offers
  `token.value()` unconditionally, since the `varRef` guard it inherited asked a question only the `token.var()` alias
  cared about.

- Updated dependencies [3dd3fc1]
- Updated dependencies [0dbe9c4]
- Updated dependencies [f2c61d7]
- Updated dependencies [6114f6e]
- Updated dependencies [38393c4]
  - @bamboocss/parser@1.29.0
  - @bamboocss/types@1.29.0
  - @bamboocss/core@1.29.0
  - @bamboocss/generator@1.29.0
  - @bamboocss/token-dictionary@1.29.0
  - @bamboocss/config@1.29.0
  - @bamboocss/logger@1.29.0
  - @bamboocss/plugin-lightningcss@1.29.0
  - @bamboocss/plugin-svelte@1.29.0
  - @bamboocss/plugin-vue@1.29.0
  - @bamboocss/reporter@1.29.0
  - @bamboocss/shared@1.29.0

## 1.28.1

### Patch Changes

- Updated dependencies [31749e1]
- Updated dependencies [be39dac]
  - @bamboocss/types@1.28.1
  - @bamboocss/core@1.28.1
  - @bamboocss/parser@1.28.1
  - @bamboocss/config@1.28.1
  - @bamboocss/generator@1.28.1
  - @bamboocss/logger@1.28.1
  - @bamboocss/plugin-lightningcss@1.28.1
  - @bamboocss/plugin-svelte@1.28.1
  - @bamboocss/plugin-vue@1.28.1
  - @bamboocss/reporter@1.28.1
  - @bamboocss/token-dictionary@1.28.1
  - @bamboocss/shared@1.28.1

## 1.28.0

### Patch Changes

- Updated dependencies [d7fc408]
  - @bamboocss/parser@1.28.0
  - @bamboocss/types@1.28.0
  - @bamboocss/config@1.28.0
  - @bamboocss/core@1.28.0
  - @bamboocss/generator@1.28.0
  - @bamboocss/logger@1.28.0
  - @bamboocss/plugin-lightningcss@1.28.0
  - @bamboocss/plugin-svelte@1.28.0
  - @bamboocss/plugin-vue@1.28.0
  - @bamboocss/reporter@1.28.0
  - @bamboocss/token-dictionary@1.28.0
  - @bamboocss/shared@1.28.0

## 1.27.0

### Patch Changes

- Updated dependencies [b975ba7]
  - @bamboocss/generator@1.27.0
  - @bamboocss/parser@1.27.0
  - @bamboocss/reporter@1.27.0
  - @bamboocss/config@1.27.0
  - @bamboocss/core@1.27.0
  - @bamboocss/logger@1.27.0
  - @bamboocss/plugin-lightningcss@1.27.0
  - @bamboocss/plugin-svelte@1.27.0
  - @bamboocss/plugin-vue@1.27.0
  - @bamboocss/shared@1.27.0
  - @bamboocss/token-dictionary@1.27.0
  - @bamboocss/types@1.27.0

## 1.26.0

### Patch Changes

- 5e8814c: Report `css(recipe.raw(props), …)`, which silently loses the recipe's styles.

  `.raw` on a **recipe or a pattern** takes props and returns styles. The build reads it as the identity that `css.raw`
  means — so it composes the _props_ instead:

  ```ts
  css(textInput.raw(), { fontFamily: 'monospace' })

  // the browser asks for : c_red.300  p_4  ff_monospace
  // the build emits      : —          —    ff_monospace
  ```

  The recipe's own declarations never reach the stylesheet, and for a call with variants the variant names are handed to
  the encoder as though they were properties. The element then renders without those styles, and nothing said so. It
  survives in practice only when some other component happens to emit the same atomic classes, so it breaks when an
  unrelated file stops using them.

  This does not resolve the composition — running the recipe during extraction to get it right is a larger change, and
  emitting the wrong styles would be worse than emitting none. **CSS output is unchanged.** What changes is that the
  build now says:

  ```
  textInput.raw() composes its own props rather than its styles, so textInput's declarations
  will not reach the stylesheet
    Call it instead — cx(textInput(props), css({ … })) — or move the overrides into textInput itself.
  ```

  Reported for inline recipes, config recipes and patterns alike. `css.raw()` composition is unaffected: identity is
  exactly what it means, and it reaches the stylesheet correctly.

- Updated dependencies [5e8814c]
  - @bamboocss/parser@1.26.0
  - @bamboocss/config@1.26.0
  - @bamboocss/core@1.26.0
  - @bamboocss/generator@1.26.0
  - @bamboocss/logger@1.26.0
  - @bamboocss/plugin-lightningcss@1.26.0
  - @bamboocss/plugin-svelte@1.26.0
  - @bamboocss/plugin-vue@1.26.0
  - @bamboocss/reporter@1.26.0
  - @bamboocss/shared@1.26.0
  - @bamboocss/token-dictionary@1.26.0
  - @bamboocss/types@1.26.0

## 1.25.0

### Patch Changes

- Updated dependencies [94991ea]
  - @bamboocss/generator@1.25.0
  - @bamboocss/parser@1.25.0
  - @bamboocss/reporter@1.25.0
  - @bamboocss/config@1.25.0
  - @bamboocss/core@1.25.0
  - @bamboocss/logger@1.25.0
  - @bamboocss/plugin-lightningcss@1.25.0
  - @bamboocss/plugin-svelte@1.25.0
  - @bamboocss/plugin-vue@1.25.0
  - @bamboocss/shared@1.25.0
  - @bamboocss/token-dictionary@1.25.0
  - @bamboocss/types@1.25.0

## 1.24.0

### Patch Changes

- @bamboocss/config@1.24.0
- @bamboocss/core@1.24.0
- @bamboocss/generator@1.24.0
- @bamboocss/logger@1.24.0
- @bamboocss/parser@1.24.0
- @bamboocss/plugin-lightningcss@1.24.0
- @bamboocss/plugin-svelte@1.24.0
- @bamboocss/plugin-vue@1.24.0
- @bamboocss/reporter@1.24.0
- @bamboocss/shared@1.24.0
- @bamboocss/token-dictionary@1.24.0
- @bamboocss/types@1.24.0

## 1.23.0

### Patch Changes

- Updated dependencies [f4a2824]
- Updated dependencies [b041398]
- Updated dependencies [087b884]
- Updated dependencies [3d141e5]
  - @bamboocss/core@1.23.0
  - @bamboocss/parser@1.23.0
  - @bamboocss/types@1.23.0
  - @bamboocss/generator@1.23.0
  - @bamboocss/shared@1.23.0
  - @bamboocss/reporter@1.23.0
  - @bamboocss/config@1.23.0
  - @bamboocss/logger@1.23.0
  - @bamboocss/plugin-lightningcss@1.23.0
  - @bamboocss/plugin-svelte@1.23.0
  - @bamboocss/plugin-vue@1.23.0
  - @bamboocss/token-dictionary@1.23.0

## 1.22.0

### Minor Changes

- 41d9052: Add `prunePreflight`, which drops the parts of the reset that style elements your source never renders.

  Off by default. Measured on the example apps here:

  | app     |    raw |   gzip | brotli |
  | ------- | -----: | -----: | -----: |
  | vite-ts | -13.2% | -14.8% | -14.2% |
  | svelte  | -33.9% | -29.1% | -29.3% |

  Two thirds of the reset is bound to specific elements — 41 of them, covering `table`, `pre`, `kbd`, `optgroup` and the
  rest of the long tail. Being a fixed size, it dominates a small stylesheet rather than amortising the way the
  utilities layer does: a third of `vite-ts`'s css and four fifths of `svelte`'s, of which those projects render a
  fraction.

  This is the one saving of its kind that survives compression. Deduplicating or re-encoding what is already emitted
  loses to gzip, which has flattened the repetition before you get there — measured repeatedly on this codebase, from
  atomising recipes to native nesting. Emitting less does not.

  A selector list loses only the parts naming unrendered elements, so a rule shared between `button` and
  `::file-selector-button` keeps the half that still applies. `html` and `body` are never removed, and a selector naming
  no element — `*`, `::backdrop`, `[hidden]`, a class — is always kept.

  **Why it stays opt-in**

  `pruneUnusedTokens` and `pruneUnusedKeyframes` default to `true` because reachability can be established from the
  stylesheet and the source together. This has a textual scan of your own source and nothing else. An element rendered
  by a dependency's component, by `dangerouslySetInnerHTML`, or by markdown is invisible to it, and what you get wrong
  is an element quietly losing its reset — no error, no warning. It cannot be made safe by default, and should not be.

  The blind spot to check first is nearer than a dependency. The scan reads what `include` covers, and `include`
  conventionally covers components rather than markup — `./src/**/*.tsx` does not match `index.html`, which is where
  `<noscript>`, a static `<table>` and the rest of a page's hand-written markup usually live. Add the template to
  `include` to cover it; the scan reads any file listed, not only ones the parser understands.

  **What the scan reads**

  The file on disk, not the project's parsed copy of it. That distinction only shows up for single-file components, and
  it decides whether they work at all: `parseSourceFile` replaces an SFC's text with the TSX a framework plugin
  transformed it into, and every transform here is lossy in the same direction. `svelteToTsx` and `vueToTsx` both
  swallow a throw and return an empty string, a Vue SFC with a render function and no `<template>` becomes the literal
  `<template>undefined</template>`, and Svelte strips `<script>` before the scan can see it. Each of those silently
  reports no elements for the file and takes every one of its reset rules with it. Markup is what this wants, so it
  reads the markup.

  It also works with a scoped reset. `preflight: { scope: '.app' }` writes the scope onto every selector — `.app table`,
  or `table.app` under `level: 'element'` — and neither shape names an element until the scope is stripped, so the two
  options together used to produce byte-identical output with the flag doing nothing at all.

  `bamboo cssgen preflight` prunes too. It writes one artifact rather than the whole sheet, so the token and keyframe
  passes cannot run there — both read the finished stylesheet to decide reachability, and on a partial one everything
  looks unreachable. This pass reads your source instead, so it is correct either way, and without it the `reset.css`
  from `cssgen preflight` disagreed with the one `cssgen --splitting` wrote for the same project.

- a1062c9: Remove `cssMode: 'grouped'`.

  **This is a breaking change released as a minor.** Bamboo is still pre-1.0 in practice, so the version does not carry
  the signal — read the migration below before upgrading. A config setting `cssMode` will fail to typecheck, and
  `bamboocss()` from `@bamboocss/vite` now returns an array of plugins rather than one.

  Use `cva({ base: { ... } })` where you want one class per element instead of one per property. It already does exactly
  that, and it does it better.

  **Why**

  Measured on a production build of a real app — the same source built both ways:

  |           |   CSS raw | CSS gzip |
  | --------- | --------: | -------: |
  | `atomic`  | 1,411,989 |  209,489 |
  | `grouped` | 2,913,254 |  390,428 |

  **+86% gzipped**, entirely in the `utilities` layer, which goes from 673 kB to 2.17 MB. Grouping pays only where a
  style set lands on many elements; it groups every `css()` call, and most of them are one-offs where a group is one
  rule serving one element with nothing to amortise it against.

  The markup saving cannot repay that. Across eight routes of the same app, grouping saved 1.9 bytes of gzipped markup
  per element rendered — so roughly **95,000 elements** have to render before the stylesheet's extra 181 kB is earned
  back, about 112 page views with a warm cache. The documentation claimed the trade favoured SSR and SSG; the app
  measured here is server-rendered and never comes close.

  **What to use instead**

  A variant-less `cva` emits a single class carrying every declaration:

  ```ts
  const row = cva({
    base: { display: 'flex', alignItems: 'center', gap: '4' },
  })
  // .cva_gphwnw { display: flex; align-items: center; gap: var(--spacing-4) }
  ```

  It lands in the `recipes` layer rather than `utilities`, which is the part `cssMode` got wrong. Because
  `@layer reset, base, tokens, recipes, utilities` puts `utilities` last, a consumer's `css()` override beats it
  deterministically in every build — where a grouped `css()` class sat in `utilities` alongside the atoms it competed
  with, leaving conflicts to source order.

  The rule of thumb is the useful part: **if a style set is worth grouping, it is worth naming.** Grouping pays when a
  set is reused, and a reused set is a component.

  **Also removed**
  - `RuleProcessor.grouped()` and the `GroupedRule` type.
  - `groupClassName` from `@bamboocss/shared`, and the `grouped` / `knownGroups` fields on `CreateCssContext`.
  - The generated `groups` artifact (`styled-system/css/groups.mjs`) — delete it if a stale copy is left in your output
    directory.
  - The `'ambiguous-merge'` and `'too-many-combinations'` unresolved-style reasons, which only ever applied to grouping,
    and the `'grouped'` value of `UnresolvedStyle['kind']`.

  `css()` calls the build cannot fully read are still reported, unchanged: a spread or computed key warns with a file
  and line, because it looks static and is not.

- 43ae8a7: Stop keeping token declarations for `token()` when nothing calls it.

  Some declarations survive pruning purely so JavaScript can ask for them: virtual tokens, conditional ones, and the
  positive counterpart of every negative token. That last case is the expensive one — a negative is never declared
  itself, so it pins its positive and keeps the entire spacing scale alive whether or not anything uses it. The config
  documentation put that at "roughly a third of what survives pruning", and said there was no opt-out.

  There is now, and it needs no flag. The tokens artifact is generated into your project rather than installed, so the
  import is written in your own source and a scan of `include` finds it. When no file reaches for a token from
  JavaScript, the exemption has no caller to serve and is skipped.

  This changes emitted CSS by default, which is why it is a minor rather than the patch it started as.

  **What the scan looks for**

  A call — `token(`, `token.var(`, with whatever whitespace a formatter left around the dot — or a `from` / `import` /
  `require` of any module specifier carrying a `/tokens` path segment. Both tests over-match on purpose: keeping a
  declaration nothing reads costs bytes, and dropping one that is read returns a `var()` nothing declares.

  The import test is loose because the literal `styled-system/tokens` was too tight in three ways at once. `outdir` is
  configurable, so the artifact is only at `styled-system/` by default; a tsconfig path alias spells it something else
  again; and the artifact is a **directory**, so under NodeNext the only legal specifier is
  `styled-system/tokens/index.mjs` — which the literal did not match either. It is still anchored to an import keyword,
  because otherwise a URL or a route (`fetch('/api/tokens')`, an `href` of `/docs/theming/tokens`) reads as an import
  and switches the whole optimisation off without saying so.

  Measured on the sandboxes here:

  | app          |    raw |   gzip | brotli |
  | ------------ | -----: | -----: | -----: |
  | svelte       | -20.2% | -12.9% | -12.2% |
  | gatsby-ts    | -19.0% | -11.8% | -11.3% |
  | next-js-app  | -18.6% | -11.7% | -10.8% |
  | vite-ts      |  -6.9% |  -4.9% |  -4.1% |
  | runtime-perf |  -2.0% |  -1.9% |  -1.9% |
  | preact-ts    |     0% |     0% |     0% |

  `preact-ts` is the control, and it is the shape you want to check yourself against: it calls `token()`, so the
  exemption has a caller, nothing is skipped, and its stylesheet is byte-for-byte what it was. Every other app here
  reaches for no token from JavaScript, and the spread between them is how much of their theme the CSS alone could not
  account for.

  Across all sixteen example apps: 0% wherever a project reaches for a token, and -2.0% to -20.2% raw wherever none
  does, most of them between -11% and -19%.

  A project that calls `token()`, `token.var()`, or imports the tokens artifact anywhere under `include` is unaffected —
  and a hand-written `var(--x)` in source was already covered by the existing reference scan.

  Two shapes the scan does not see, both rare and neither loud. `include` scopes style extraction rather than everything
  that may import, so a build script, a config file, or a sibling workspace package calling `token()` is not covered;
  nor is a binding renamed away from `token`, as in `const t = token`. In both the declaration is pruned and the call
  returns a `var()` nothing declares. `pruneUnusedTokens: false` keeps every declaration if you are in that position.

- 0e6a4ee: `@bamboocss/vite` now emits the stylesheet itself, so a Vite project needs no PostCSS setup.

  Import the virtual module wherever you used to import the file carrying the `@layer` statement:

  ```ts
  // vite.config.ts
  import bamboocss from '@bamboocss/vite'

  export default defineConfig({
    plugins: [bamboocss(), react()],
  })
  ```

  ```ts
  // src/main.tsx
  import 'virtual:bamboo.css'
  ```

  ```ts
  // src/vite-env.d.ts
  /// <reference types="@bamboocss/vite/client" />
  ```

  `bamboocss()` now returns **two** plugins rather than one: the CSS emitter, which runs in dev and build alike, and the
  build-only fold. If you were reaching into the returned object — `bamboocss().transform`, say — it is now an array.

  **Why a virtual module rather than a written file**

  Vite already owns both things a file would have to reimplement. In dev it injects CSS over the websocket and replaces
  it in place, so a style edit repaints without reloading and without losing component state. In build it hashes the
  content into the asset graph and decides where it lands. Writing `styles.css` and asking the project to import it
  means the build reads a file the same process just wrote, which is a race on every watch rebuild.

  The stylesheet carries its own `@layer reset, base, tokens, recipes, utilities;` statement, which the PostCSS path
  takes from the file it injects into. That statement is what fixes layer _order_ — without it, layers are ordered by
  first appearance.

  **PostCSS still works.** This is an addition, not a replacement; nothing about the existing setup changes. Use one or
  the other, though — configuring both puts two copies of the sheet in the bundle.

  Also adds `Builder.toCss()` for anything that wants the finished stylesheet as a string rather than injected into a
  PostCSS root.

### Patch Changes

- edb97e2: Correct what the scaffolded config says pruning is worth: 53–78% of a new project's stylesheet, measured
  across the example apps here, not the 50–60% it claimed.
- Updated dependencies [39c699f]
- Updated dependencies [fe62614]
- Updated dependencies [1036258]
- Updated dependencies [41d9052]
- Updated dependencies [a1062c9]
- Updated dependencies [43ae8a7]
  - @bamboocss/generator@1.22.0
  - @bamboocss/core@1.22.0
  - @bamboocss/types@1.22.0
  - @bamboocss/parser@1.22.0
  - @bamboocss/shared@1.22.0
  - @bamboocss/reporter@1.22.0
  - @bamboocss/config@1.22.0
  - @bamboocss/logger@1.22.0
  - @bamboocss/plugin-lightningcss@1.22.0
  - @bamboocss/plugin-svelte@1.22.0
  - @bamboocss/plugin-vue@1.22.0
  - @bamboocss/token-dictionary@1.22.0

## 1.21.0

### Patch Changes

- Updated dependencies [81f8789]
  - @bamboocss/shared@1.21.0
  - @bamboocss/generator@1.21.0
  - @bamboocss/config@1.21.0
  - @bamboocss/core@1.21.0
  - @bamboocss/parser@1.21.0
  - @bamboocss/reporter@1.21.0
  - @bamboocss/token-dictionary@1.21.0
  - @bamboocss/types@1.21.0
  - @bamboocss/logger@1.21.0
  - @bamboocss/plugin-lightningcss@1.21.0
  - @bamboocss/plugin-svelte@1.21.0
  - @bamboocss/plugin-vue@1.21.0

## 1.20.4

### Patch Changes

- Updated dependencies [1f94d5a]
  - @bamboocss/generator@1.20.4
  - @bamboocss/parser@1.20.4
  - @bamboocss/reporter@1.20.4
  - @bamboocss/config@1.20.4
  - @bamboocss/core@1.20.4
  - @bamboocss/logger@1.20.4
  - @bamboocss/plugin-lightningcss@1.20.4
  - @bamboocss/plugin-svelte@1.20.4
  - @bamboocss/plugin-vue@1.20.4
  - @bamboocss/shared@1.20.4
  - @bamboocss/token-dictionary@1.20.4
  - @bamboocss/types@1.20.4

## 1.20.3

### Patch Changes

- Updated dependencies [fa63a80]
  - @bamboocss/core@1.20.3
  - @bamboocss/generator@1.20.3
  - @bamboocss/reporter@1.20.3
  - @bamboocss/parser@1.20.3
  - @bamboocss/config@1.20.3
  - @bamboocss/logger@1.20.3
  - @bamboocss/plugin-lightningcss@1.20.3
  - @bamboocss/plugin-svelte@1.20.3
  - @bamboocss/plugin-vue@1.20.3
  - @bamboocss/shared@1.20.3
  - @bamboocss/token-dictionary@1.20.3
  - @bamboocss/types@1.20.3

## 1.20.2

### Patch Changes

- 8a73d2a: Stop the PostCSS plugin injecting a second copy of the stylesheet into a file that already imports it.

  `isValidRoot` reads only the `@layer` statement, and that statement is ordinary CSS — listing every layer in order is
  what a project has to write once it has layers of its own beside Bamboo's. So this file satisfies the guard while
  already holding the sheet:

  ```css
  @import '#app/styled-system/styles.css'; /* copy 1 — inlined by postcss-import first */
  @layer reset, base, tokens, recipes, utilities, overrides, syntaxHighlighter; /* triggers copy 2 */
  ```

  Vite puts `postcss-import` at the front of the chain, so the `cssgen` artifact is inlined before any plugin runs.
  `isValidLayerParams` then sees all five Bamboo layers among the seven names, returns true, and `write` appends a
  freshly generated copy. The config is correct; the guard was wrong.

  `write` now checks for the `--made-with-bamboo` declaration that `generateGlobalCss` emits unconditionally, and skips
  with a warning when generated CSS is already present. A declaration rather than a comment, because the copy already in
  the root may have been minified before this runs and comments do not survive that — which also makes it a better
  signal than the markers added in 1.20.1, so those are gone again.

  **Why it went unnoticed**

  The duplication does not look like duplication by the time it ships. A minifier merges the two `@layer X{}` blocks and
  dedupes most of the collision; what survives is what it cannot merge — rules nested inside `@media`, `@supports` or
  `@scope`, where each copy contributes its own sub-block, plus top-level pseudo-element rules split out of selector
  lists. On one production stylesheet that residue was 402 rules and 21 kB: 11% of the file, reading as a rounding error
  rather than as the whole sheet twice.

  If you have both an `@import` of `styles.css` and the `@layer` statement, keep one. The warning now says which.
  - @bamboocss/config@1.20.2
  - @bamboocss/core@1.20.2
  - @bamboocss/generator@1.20.2
  - @bamboocss/logger@1.20.2
  - @bamboocss/parser@1.20.2
  - @bamboocss/plugin-lightningcss@1.20.2
  - @bamboocss/plugin-svelte@1.20.2
  - @bamboocss/plugin-vue@1.20.2
  - @bamboocss/reporter@1.20.2
  - @bamboocss/shared@1.20.2
  - @bamboocss/token-dictionary@1.20.2
  - @bamboocss/types@1.20.2

## 1.20.1

### Patch Changes

- 559924f: Stop the PostCSS plugin appending a second copy of the stylesheet when a root reaches it twice.

  `Builder.write` appended the generated css to the user's root, and what it appended carries the
  `@layer reset, base, tokens, recipes, utilities;` declaration that `isValidRoot` looks for. So the guard deciding
  whether to inject was satisfied by the result of injecting, and nothing removed or replaced a previous injection. A
  root that reached `write` twice — a plugin registered in both `postcss.config.js` and the bundler config, or a chain
  that re-processes emitted css — accumulated a whole copy each time: 101 rules became 201, 22.8 kB became 45.5 kB.

  Nothing downstream took those apart. Each copy is internally consistent and only duplicated against the other, so
  `postcss-discard-duplicates` never sees a duplicate within the sheet it is given. That is how a production stylesheet
  came to carry 402 byte-identical rules in identical contexts — 21 kB, 11% of the file — concentrated entirely in
  Bamboo's own layers while the app's own layers were clean.

  The injection is now bracketed by `/* bamboocss:start */` and `/* bamboocss:end */`, and `write` removes a previous
  block before appending. Comments rather than a flag on the node, because the root can be stringified and re-parsed
  between two plugins in the same chain and nothing on the node survives that round trip.

  Removal is bounded by the end marker rather than running to the end of the root, so anything a later plugin appended
  after the injection stays where it is. A start marker with no end — what an uneven comment strip would leave — removes
  nothing, which is the safe direction: a duplicate costs bytes, dropping a user's css does not fail loudly.

  If you were hitting this, the duplicates are worth looking for: they survive minification, since each copy is valid
  css.
  - @bamboocss/config@1.20.1
  - @bamboocss/core@1.20.1
  - @bamboocss/generator@1.20.1
  - @bamboocss/logger@1.20.1
  - @bamboocss/parser@1.20.1
  - @bamboocss/plugin-lightningcss@1.20.1
  - @bamboocss/plugin-svelte@1.20.1
  - @bamboocss/plugin-vue@1.20.1
  - @bamboocss/reporter@1.20.1
  - @bamboocss/shared@1.20.1
  - @bamboocss/token-dictionary@1.20.1
  - @bamboocss/types@1.20.1

## 1.20.0

### Minor Changes

- 5d2c91c: Prune unreachable tokens, keyframes and `@property` rules by default.

  `pruneUnusedTokens` and `pruneUnusedKeyframes` both default to `true` now. On the example apps in this repository:

  | app          |             raw |          gzip |
  | ------------ | --------------: | ------------: |
  | svelte       |  22,047 → 5,188 | 5,442 → 1,802 |
  | runtime-perf |   9,107 → 3,462 |   1,941 → 989 |
  | vite-ts      | 13,845 → 10,463 | 3,390 → 3,053 |

  That is 10–67% of the gzipped, render-blocking stylesheet, and it scales with the size of the design system rather
  than the size of the app — so the larger the theme, the more of it was being shipped for nothing. `bamboo init`
  already turned both on, so newly scaffolded projects had this and everyone else did not.

  Set either to `false` to restore the previous behaviour.

  **`@property` registrations no longer depend on the flag**

  A preset registers every custom property its utilities compose — filters, gradients, transforms, transitions — from
  the config rather than from what the app draws. That is 42 rules and 3.2 kB, byte-identical in every project here, of
  which **41 to 42 were referenced by nothing at all**.

  Those are now dropped whether or not `pruneUnusedTokens` is set. The flag exists because a token can be reached by a
  name the pass never sees — `token.var()` with a path assembled at runtime, a stylesheet outside `include`, a package
  consuming the output as design tokens. A registration has no such surface: nothing hands one to JavaScript and none
  are part of the `token()` api, verified as zero overlap with declared tokens. Whether the finished stylesheet mentions
  one is the whole question, so opting out of the half that cannot be proven should not mean carrying the half that can.

  Turning `pruneUnusedTokens` off is still exact for token declarations — every one is kept.

  **Upgrading**

  The three cases the reachability pass cannot see are unchanged and are the ones to check if a value goes missing:
  - a token named by a path the source does not spell out as a string literal, such as `token.var(key)`
  - a token referenced only from a stylesheet outside `include`
  - a token consumed by a separate package treating the output as design tokens

  List those under `staticCss`, or set `pruneUnusedTokens: false`. The equivalent for an animation name assembled at
  runtime is already covered — the keyframe pass falls back to a deliberately over-inclusive textual scan of `include`.

### Patch Changes

- 6512d6b: Update the PostCSS toolchain, and fold shared selector prefixes into `:is()` when minifying.

  | package                            |   from |     to |
  | ---------------------------------- | -----: | -----: |
  | `postcss`                          | 8.5.25 | 8.5.26 |
  | `postcss-selector-parser`          |  7.1.1 |  7.1.5 |
  | `postcss-discard-duplicates`       |  7.0.2 |  8.0.2 |
  | `postcss-discard-empty`            |  7.0.1 |  8.0.2 |
  | `postcss-minify-selectors`         |  7.0.5 |  8.0.3 |
  | `postcss-nested`                   |  7.0.2 |  8.0.1 |
  | `postcss-normalize-whitespace`     |  7.0.1 |  8.0.2 |
  | `@csstools/postcss-cascade-layers` |  5.0.2 |  6.0.0 |
  | `browserslist`                     | 4.28.1 | 4.28.7 |

  The cssnano majors raise their engine floor to `^22.11.0 || ^24.11.0 || >=26.0`. Nothing here declares `engines`, so
  it is not enforced at install time, but a build on Node 24.10 or older 24.x runs these plugins outside their supported
  range.

  **Minified `globalCss` changes**

  `postcss-minify-selectors` 8 adds `convertToIs`, which factors a shared prefix or suffix in a selector list into
  `:is(...)` where that shortens it. It is on, and it reaches `globalCss` — a selector list nested under a parent is the
  common case:

  ```diff
    '.card': { '& h1, & h2': { fontWeight: 'bold' } }

  - .card h1,.card h2 { font-weight: … }
  + .card :is(h1,h2) { font-weight: … }
  ```

  Class names and hashes are unchanged, `:is()` takes the highest specificity of its arguments so the folded rule
  matches and ranks exactly as the list did, and unminified output is untouched.

  Atomic and recipe output is unaffected, and not incidentally: each atomic class carries a unique declaration, so
  `merge-rules` never combines two into a list with shared structure, and a scoped slot variant is a plain selector
  inside an `@scope` block rather than a list. Measured over every stylesheet this repo generates — 59 selector lists,
  none foldable, zero bytes moved. The fold is worth having for authored CSS; it is not a size win on generated CSS, and
  nothing here should be read as claiming one.

  **The browser baseline is now fixed, and `@scope` sets it**

  Upstream gates the fold on `caniuse-api`, and resolves the target it asks about from `process.cwd()` — the consuming
  project, not `config.browserslist`. Two things follow, and both break the guarantee that a given input compiles to one
  stylesheet: output would depend on where the build ran, and it would flip on its own as `caniuse-lite` refreshed. So
  the baseline is passed explicitly and no longer consults the ambient config.

  Documenting that baseline turned up errors in it. `@scope` was described as a raised floor that only projects with
  `root`-slot recipes reach, with a lower general baseline beneath it — which made the supported set depend on how a
  project's recipes happen to be written. `@scope` is the documented baseline now, one floor, and `scopeRoots: []` is no
  longer offered as a way under it: it controls scoping, not what Bamboo supports.

  The numbers behind it were wrong in two places. Firefox is **146**, not 128 — caniuse records 128 through 145 as no
  support, not partial — and Opera is **106**, not 104. Anyone on Firefox 128–145 had been told slot recipes would work.
  The retired lower tier had its own version of this: it claimed `:is()` as a baseline feature while listing
  `Opera >= 73`, which predates it by two majors.

  **Coverage**

  The minified branch had no tests, which is how a plugin swapping "sort and dedupe a selector list" for "fold it into
  `:is()`" changed emitted CSS without a snapshot moving. `packages/core/__tests__/optimize-minify.test.ts` now locks
  the minified output, and asserts it is unchanged under a hostile ambient `BROWSERSLIST`.

- 0441724: Update the runtime dependencies that decide how the framework behaves. Emitted CSS is unchanged — Lightning
  CSS 1.33 produces the sandbox stylesheet byte for byte as 1.31 did.

  | package              |   from |     to | reaches                   |
  | -------------------- | -----: | -----: | ------------------------- |
  | `lightningcss`       | 1.31.1 | 1.33.0 | CSS output when enabled   |
  | `ts-evaluator`       |  1.2.0 |  2.0.0 | expression evaluation     |
  | `chokidar`           |  4.0.3 |  5.0.0 | watch mode                |
  | `@vue/compiler-sfc`  | 3.5.25 | 3.5.41 | Vue SFC extraction        |
  | `@vue/compiler-core` | 3.5.25 | 3.5.41 | the types the above emits |
  | `picomatch`          |  4.0.4 |  4.0.5 | file matching             |

  `@vue/compiler-core` is a dev-only type import in `plugin-vue`, and it was pinned a version behind `compiler-sfc`.
  That had been invisible while both were 3.5.25; moving only `compiler-sfc` put two copies of the AST types in the tree
  and `BaseElementNode` stopped matching the nodes `parse` actually returns. Both move together from here.

  **Three were deliberately left alone**

  `magic-string` stays at 0.30.21. 1.x is ESM-only — `"type": "module"`, no `require` export — and `@bamboocss/vite`,
  `plugin-vue` and `plugin-svelte` all ship a CJS build that emits `require("magic-string")`. It resolves today and
  would not on 1.x, breaking every CJS consumer. Nothing in the suite would notice, since the tests run ESM.

  `open-props` stays at 1.7.16. 1.7.23 hardcodes the shadow scale:

  ```diff
  - --shadow-1: 0 1px 2px -1px hsl(var(--shadow-color) / calc(var(--shadow-strength) + 9%))
  + --shadow-1: 0 1px 2px -1px hsl(220 3% 15% / 10%)
  ```

  The `--shadow-color` and `--shadow-strength` indirection is gone, and with it `--shadow-color-@media:dark` and
  `--inner-shadow-highlight`. `preset-open-props` reads these values straight out of `open-props/src`, so taking the
  bump means shadows stop responding to dark mode. Upstream moved that into separate light and dark files; adopting it
  is a port, not a version bump.

  `typescript` stays at 6.0.2, which is what `@ts-morph/common@0.29.0` bundles. ts-morph 28 is current, so TypeScript 7
  would put the compiler the parser runs on out of step with the one the repo type-checks against.

- Updated dependencies [15e2d53]
- Updated dependencies [045ab1e]
- Updated dependencies [6512d6b]
- Updated dependencies [5d2c91c]
- Updated dependencies [10d7c9b]
- Updated dependencies [aa0f641]
- Updated dependencies [0441724]
- Updated dependencies [0e2cb31]
  - @bamboocss/generator@1.20.0
  - @bamboocss/core@1.20.0
  - @bamboocss/plugin-lightningcss@1.20.0
  - @bamboocss/types@1.20.0
  - @bamboocss/shared@1.20.0
  - @bamboocss/plugin-vue@1.20.0
  - @bamboocss/token-dictionary@1.20.0
  - @bamboocss/config@1.20.0
  - @bamboocss/parser@1.20.0
  - @bamboocss/reporter@1.20.0
  - @bamboocss/logger@1.20.0
  - @bamboocss/plugin-svelte@1.20.0

## 1.19.0

### Patch Changes

- Updated dependencies [510cdd3]
  - @bamboocss/core@1.19.0
  - @bamboocss/generator@1.19.0
  - @bamboocss/reporter@1.19.0
  - @bamboocss/parser@1.19.0
  - @bamboocss/config@1.19.0
  - @bamboocss/logger@1.19.0
  - @bamboocss/plugin-lightningcss@1.19.0
  - @bamboocss/plugin-svelte@1.19.0
  - @bamboocss/plugin-vue@1.19.0
  - @bamboocss/shared@1.19.0
  - @bamboocss/token-dictionary@1.19.0
  - @bamboocss/types@1.19.0

## 1.18.0

### Minor Changes

- 070f9da: Keep the token a custom property outside the token layer points at, and scaffold pruning into new projects.

  `pruneUnusedTokens` decided reachability by following references found in the stylesheet. A custom property the token
  system did not declare is never removed — it is not pruning's to remove — but it was only treated as reachable if
  something else in the sheet referenced it. Exporting a value is precisely the case where nothing does:

  ```ts
  globalCss: {
    ':root': { '--brand': '{colors.blue.500}' },
  }
  ```

  `--brand` survived; `--colors-blue-500` did not. The result was a `var()` with no declaration behind it, which
  resolves to the guaranteed-invalid value — so a colour falls back to _inherited_ rather than to nothing. Silently
  wrong rather than visibly missing, and invisible in a css diff unless you were looking for it.

  Any custom property pruning will not remove is now a root of the reachability walk, so what it references is kept with
  it. Costs nothing: measured byte-identical output across the website and every sandbox, none of which declares one.

  `bamboo init` now scaffolds `pruneUnusedTokens` and `pruneUnusedKeyframes` as `true`, with a note on when to turn them
  off. They stay `false` by default, so no existing project changes. A new project gets 50-60% off its stylesheet on day
  one, when it has no styles yet and anything unexpected is immediately visible — measured 5,304 -> 2,213 bytes gzipped
  on a stock Next.js app, 5,566 -> 2,601 on Remix, and 15,619 -> 13,017 on this repo's own docs site.

  The config docs also now say which `token()` form actually needs `staticCss`: `token(key)` is safe for any path,
  because javascript receives a literal for a plain token. It is `token.var(key)` that hands back a reference and needs
  the declaration to survive.

### Patch Changes

- Updated dependencies [21c6daa]
- Updated dependencies [070f9da]
  - @bamboocss/shared@1.18.0
  - @bamboocss/generator@1.18.0
  - @bamboocss/core@1.18.0
  - @bamboocss/config@1.18.0
  - @bamboocss/parser@1.18.0
  - @bamboocss/reporter@1.18.0
  - @bamboocss/token-dictionary@1.18.0
  - @bamboocss/types@1.18.0
  - @bamboocss/logger@1.18.0
  - @bamboocss/plugin-lightningcss@1.18.0
  - @bamboocss/plugin-svelte@1.18.0
  - @bamboocss/plugin-vue@1.18.0

## 1.17.3

### Patch Changes

- @bamboocss/parser@1.17.3
- @bamboocss/types@1.17.3
- @bamboocss/config@1.17.3
- @bamboocss/core@1.17.3
- @bamboocss/generator@1.17.3
- @bamboocss/logger@1.17.3
- @bamboocss/plugin-lightningcss@1.17.3
- @bamboocss/plugin-svelte@1.17.3
- @bamboocss/plugin-vue@1.17.3
- @bamboocss/reporter@1.17.3
- @bamboocss/shared@1.17.3
- @bamboocss/token-dictionary@1.17.3

## 1.17.2

### Patch Changes

- @bamboocss/config@1.17.2
- @bamboocss/core@1.17.2
- @bamboocss/generator@1.17.2
- @bamboocss/logger@1.17.2
- @bamboocss/parser@1.17.2
- @bamboocss/plugin-lightningcss@1.17.2
- @bamboocss/plugin-svelte@1.17.2
- @bamboocss/plugin-vue@1.17.2
- @bamboocss/reporter@1.17.2
- @bamboocss/shared@1.17.2
- @bamboocss/token-dictionary@1.17.2
- @bamboocss/types@1.17.2

## 1.17.1

### Patch Changes

- Updated dependencies [a1c3990]
- Updated dependencies [fc381ca]
  - @bamboocss/core@1.17.1
  - @bamboocss/shared@1.17.1
  - @bamboocss/generator@1.17.1
  - @bamboocss/reporter@1.17.1
  - @bamboocss/config@1.17.1
  - @bamboocss/parser@1.17.1
  - @bamboocss/token-dictionary@1.17.1
  - @bamboocss/types@1.17.1
  - @bamboocss/logger@1.17.1
  - @bamboocss/plugin-lightningcss@1.17.1
  - @bamboocss/plugin-svelte@1.17.1
  - @bamboocss/plugin-vue@1.17.1

## 1.17.0

### Minor Changes

- 049a382: Report a `css()` call the build could not fully read under `cssMode: 'atomic'`, not only under `grouped`.

  ```jsx
  css({ ...getFocusRingStyles(), color: 'red' })
  // `.c_red` is emitted; the focus ring's declarations are not, and nothing said so
  ```

  The detection was gated on `grouped` because that is where a loss is _fatal_ — one class names the whole call, so
  missing part of it costs all of it. Under `atomic` the loss is partial: what the build saw still applies. But it is no
  less silent, and a component quietly missing its focus ring is exactly the shape that gets reported as a mystery
  rather than as a bug.

  Only the surprising half is reported. A spread the build could not read **looks** static and is not, so it interrupts.
  A value it could not evaluate — `css({ color: getColor() })` — is the documented dynamic-styling shape, answered by
  `staticCss` and already covered by the `no-dynamic-styling` lint rule; warning on every one of those would bury the
  first. Grouped mode keeps reporting both, because there either kind costs the whole call.

  The message is written for the mode it fires in rather than reusing grouped's, which ended "to group it".

- 7251bf8: Report a recipe config the build could not fully read, instead of emitting a stylesheet nothing will ask for.

  A `cva`/`sva` config with a spread the extractor cannot resolve loses those declarations — and since 1.16 that is not
  a partial loss. A recipe's classes are named from a hash of its config, so a dropped declaration changes the hash: the
  build emits rules under one name and the browser asks for another, and the element renders with **no styles at all**.

  ```jsx
  cva({ base: { ...getFocusRing(), color: 'red' } })
  // build emits  .cva_iPlRDu, .cva_iPlRDu--size_sm
  // browser asks cva_gLgUZR…      — nothing matches
  ```

  Before 1.16 atomic class names were content-addressed per declaration, so the spread's properties were missing but
  everything the build _did_ resolve still applied. Semantic recipe naming turned that benign limit into total loss.

  The detection already existed — `findUnresolvedStyles`, added for `cssMode: 'grouped'`, where one class names a whole
  `css()` call. That gate was right for what it was written for and was never extended when recipes gained the same
  property, in every mode. Recipes are now checked regardless of `cssMode`, and the message says what to do:

  ```
  🎋 warn [recipe] app/Button.tsx:4:18 — an object spread or computed key leaves the build unable to tell
  which properties this call sets. A recipe's classes are named from a hash of its config, so a declaration
  the build cannot see gives the build and the browser different names and the element renders with no
  styles at all. Set `className` on the recipe, so its name does not depend on what the build could resolve.
  ```

  `className` is the fix as well as the workaround: the identity short-circuits on it and never hashes the styles, so
  extraction fidelity stops deciding the name and the loss degrades to the missing declarations alone. A recipe that
  sets one is not reported.

  Reported per level with its path — `base`, `variants.size.sm`, `compoundVariants.0.css`, `base.root` for a slot. Three
  ways a level can lose something are covered:
  - a **spread or computed key** that contributed no keys beyond those written beside it;
  - a **value the build could not evaluate** (`{ color: getColor() }`), which leaves no trace in the box tree at all
    because the pair is never recorded — this one needs the written source compared against the resolved data;
  - the config **not being an object literal**, as in `cva(someConfig)`, which is the quietest total loss of the lot.

  Every level is unwrapped first, so `as const` and `satisfies` — idiomatic on a recipe config — do not hide the loss. A
  spread of a literal is not reported, since its keys are written right there and nothing can have gone missing.

  **Cost.** The check walks the config, so it roughly doubles the walking a recipe already costs: on a file of eight
  variant-heavy recipes, parse goes from 1.087 ms to 1.390 ms (+28%). It is skipped entirely for a recipe that sets
  `className` — so the state this warning asks for is also the one that does not pay for it. Folding the comparison into
  extraction, rather than walking a second time, is the way to remove the cost outright.

  This does not change what CSS is emitted. `css()` in atomic mode still drops an unresolvable spread silently; that is
  unchanged and pre-existing.

### Patch Changes

- 29f9bbe: Fix conditional token values being silently dropped on postcss `>= 8.5.25`.

  A semantic token declared with a conditional value emitted only its `base` half — no error, no warning — so a themed
  app kept its light values in dark mode:

  ```ts
  semanticTokens: {
    colors: {
      panel: { value: { base: '#ffffff', _osDark: '#131211' } },
    },
  }
  ```

  ```css
  /* before — the `_osDark` half never reached the tokens layer */
  @layer tokens {
    :where(:root, :host) {
      --colors-panel: #ffffff;
    }
  }
  ```

  `getDeepestRule` seeded its nesting chain with an empty-selector rule and relied on postcss-nested erasing `&` against
  it. postcss 8.5.25 ("Fixed 8.5.17 visitor regression") changed that edge case to collapse the whole selector, so every
  conditional token was emitted as a selectorless — and therefore discarded — rule. The chain is now built on a `Root`,
  and the top-level `&` is resolved directly instead of through postcss-nested.

- Updated dependencies [049a382]
- Updated dependencies [3cdd0d1]
- Updated dependencies [29f9bbe]
- Updated dependencies [66cb96c]
- Updated dependencies [28463ce]
- Updated dependencies [6577023]
- Updated dependencies [d5347ab]
- Updated dependencies [c6154dc]
- Updated dependencies [7251bf8]
- Updated dependencies [355e573]
  - @bamboocss/parser@1.17.0
  - @bamboocss/generator@1.17.0
  - @bamboocss/shared@1.17.0
  - @bamboocss/core@1.17.0
  - @bamboocss/types@1.17.0
  - @bamboocss/reporter@1.17.0
  - @bamboocss/config@1.17.0
  - @bamboocss/token-dictionary@1.17.0
  - @bamboocss/logger@1.17.0
  - @bamboocss/plugin-lightningcss@1.17.0
  - @bamboocss/plugin-svelte@1.17.0
  - @bamboocss/plugin-vue@1.17.0

## 1.16.1

### Patch Changes

- @bamboocss/parser@1.16.1
- @bamboocss/types@1.16.1
- @bamboocss/config@1.16.1
- @bamboocss/core@1.16.1
- @bamboocss/generator@1.16.1
- @bamboocss/logger@1.16.1
- @bamboocss/plugin-lightningcss@1.16.1
- @bamboocss/plugin-svelte@1.16.1
- @bamboocss/plugin-vue@1.16.1
- @bamboocss/reporter@1.16.1
- @bamboocss/shared@1.16.1
- @bamboocss/token-dictionary@1.16.1

## 1.16.0

### Minor Changes

- f2d5df2: **Breaking:** remove the JSX factory. Bamboo no longer generates components, and is now framework-agnostic.

  `styled-system/jsx` is not emitted at all. `styled` / `bamboo`, style props, the `css` prop, `as`, `unstyled`,
  `createStyleContext`, `splitCssProps` and `isCssProperty` are gone, along with `jsxFramework`, `jsxFactory` and
  `jsxStyleProps`. There is no React, Vue, Solid, Preact or Qwik codegen left anywhere.

  ```tsx
  // before
  <styled.div color="red.300" padding="4">hi</styled.div>
  const Button = styled('button', buttonRecipe)

  // after
  <div className={css({ color: 'red.300', padding: '4' })}>hi</div>
  const Button = (props: ButtonProps) => {
    const [variantProps, rest] = buttonRecipe.splitVariantProps(props)
    return <button {...rest} className={cx(buttonRecipe(variantProps), props.className)} />
  }
  ```

  For an override to be deterministic the component's styles have to sit in a lower cascade layer, which means declaring
  them as a config recipe — an inline `cva()` is atomic and lands in `utilities` alongside the consumer. A component
  that instead accepts a style object and merges it with `css(base, props.css)` needs no layer at all.

  **Recipe JSX tracking is kept**, and no longer depends on `jsxFramework`. A recipe's `jsx: ['Button']` hint is how the
  build reads `<Button variant="danger">` on a component you wrote and emits `--variant_danger`; without it those
  variants would silently stop being generated. It costs no codegen — it is extraction only.

  **`createStyleContext` has no replacement in the box.** Compound components that need one slot to see the variant
  chosen at the root now write their own context; `docs/concepts/slot-recipes` documents the ~20-line version.

  What this removes beyond the API: the whole per-framework generator tree, `is-valid-prop` (a large module that shipped
  to the browser only to decide whether a prop was a style prop), `normalize-html`, the vite fold's JSX element path —
  which has nothing left to fold — and the per-framework test matrix.

  `@bamboocss/plugin-vue` and `@bamboocss/plugin-svelte` are unaffected: they transform source so the extractor can read
  it, which has nothing to do with the factory.

- 1dbeb84: **Breaking:** remove JSX pattern components.

  `styled-system/jsx` no longer emits a component per pattern — `<Stack>`, `<Box>`, `<HStack>` and the rest are gone,
  and `styled-system/jsx` now exports only the factory, `isCssProperty` and `createStyleContext`.

  Pattern **functions** are unchanged. Every pattern still ships from `styled-system/patterns`, and a pattern function
  passes arbitrary style props through, so the rewrite is mechanical and behaviour-preserving:

  ```tsx
  // before
  <Stack gap="4" mt="8">{children}</Stack>
  <Box p="4">{children}</Box>

  // after
  <div className={stack({ gap: '4', mt: '8' })}>{children}</div>
  <div className={css({ p: '4' })}>{children}</div>
  ```

  The `jsx`, `jsxName` and `jsxElement` fields on a pattern config are removed along with them — they only ever
  described a component bamboo generated. `jsx` on a **recipe** is untouched.

  Everything that existed to serve the component layer goes with it: the five per-framework pattern generators, the
  `jsx-patterns` artifact, the parser's `jsx-pattern` result type and `JsxEngine`'s pattern matcher, and the vite fold's
  pattern-element path. `Patterns.find`/`Patterns.filter` (both keyed by JSX name) are gone, and
  `StyleEncoder.processPattern` takes `(name, props, grouped)`.

  Two consequences worth knowing:
  - A component of your own named `Box` or `Stack` is no longer misread as bamboo's pattern. It extracts as an ordinary
    component, which is what it always was.
  - The `jsx-patterns-index` artifact is now `jsx-index`, since it no longer indexes patterns.

- d7226f0: **Breaking:** remove template literal syntax.

  The `syntax` config option is gone, along with the `--syntax` CLI flag and the syntax question `bamboo init -i` asked.
  Styles are written as objects.

  A project that set `syntax: 'template-literal'` now gets a TypeScript error on the option, and its tagged templates
  are no longer read by the extractor — `` css`color: red;` `` and `` styled.div`color: red;` `` produce no CSS. Convert
  them to object literals:

  ```tsx
  // before
  const One = styled.div`
    display: flex;
    width: 300px;
  `

  // after
  const One = styled('div', {
    base: {
      display: 'flex',
      width: '300px',
    },
  })
  ```

  Everything the option gated goes with it: the string-literal `css`/`conditions` runtimes and the string-literal JSX
  factories and types for all five frameworks, the parser's tagged-template branch, the extractor's `taggedTemplates`
  matcher, the vite fold's tagged-template path, and `astish` from `@bamboocss/shared`. Under the object syntax `cva`,
  `sva`, patterns, `is-valid-prop`, style props and `viewTransition()` were already the only paths taken, so their
  generated output is unchanged — the codegen artifacts are byte-identical.

### Patch Changes

- bb6d999: Stop `cssMode: 'grouped'` rendering elements with no styles at all, in the shapes that were left.

  A grouped class names a whole `css()` call, so the build has to have encoded that exact call to emit its rule. The
  runtime already falls back to atomic class names when it has not — but a fallback only helps if atomic rules for those
  names exist, and the build emitted them for a `css()` call it knew it had lost and nowhere else. Every other way of
  losing a call landed on nothing, and the element rendered unstyled with no warning:
  - A conditional value beside any other prop on a JSX element or in a pattern —
    `<styled.div color={on ? 'red' : 'blue'} padding="2" />`. Only `css()` reconstructs a ternary's branches; a JSX
    element or a pattern encoded each extracted object on its own, and the runtime asked for the merge of them.
  - A value the build could not evaluate beside another prop on either —
    `<styled.div color={props.tone} padding="2" />`.
  - A property lost to a spread — `css({ ...props.styles, color: 'red' })`.
  - Two arguments setting one property, which the build read as a pair of ternary branches rather than as a merge —
    `css({ color: { base: 'red' } }, { color: { _hover: 'blue' } })`.

  Those now emit their atomic rules alongside their group, so the element keeps every declaration the build resolved —
  the same styling `cssMode: 'atomic'` gives for the same source. The `css()` cases warn, with a file, a line, and what
  to change; a conditional style prop is ordinary code and does not.

  Two shapes group properly now instead of degrading:
  - A ternary inside a condition block, beside another property —
    `css({ _hover: { color: on ? 'red' : 'blue' }, padding: '2' })`. Reconstructing the branches combined them with
    `Object.assign`, so the empty `_hover` carried by the entry holding `padding` replaced the branch's condition
    instead of merging into it. They are merged the way `mergeCss` merges now.
  - An array argument — `css([{ color: 'red' }, { padding: '2' }])`.

  A call site that emits atomic rules alongside its group costs some CSS. It is bounded by how many call sites the build
  cannot fully see, and buys back the styles they were dropping.

- 4877a67: Correct the `cssMode: 'grouped'` unresolved-value warning, which described the behaviour it had before the
  atomic fallback landed.

  It said the element "renders with no styles at all". It no longer does — the call falls back to naming each
  declaration separately and keeps the ones the build could resolve. The warning now says that, and says what to do
  about it.

- 645bb09: Stop `cssMode: 'grouped'` rendering an element with no styles when the build could not see the whole `css()`
  call.

  A grouped class names a whole call, so the build has to have seen that exact call to emit its rule. When it had not —
  an unresolvable value, a combination it declined to enumerate — the runtime returned a class with nothing behind it
  and the element rendered blank. Not a degraded version of the styles: none of them.

  Three pieces, and the feature needs all three:
  - The build writes the set of grouped classes it emitted to `styled-system/css/groups.mjs`, refreshed after every
    extraction — including `--watch`, which reaches CSS emission through a path of its own. `codegen` seeds an empty one
    when the file is missing, so the import resolves on a fresh project, and leaves a populated one alone rather than
    blanking it.
  - The generated `css()` consults it. A class in the set is returned alone, as before. A class that is not keeps the
    group class and **adds** atomic names for each declaration.
  - A call the build flagged as unresolvable now contributes atomic rules as well as its group, so those names have
    somewhere to land. Gated on the call actually being at risk, so the duplication is bounded by unresolvable call
    sites rather than by stylesheet size.

  Adding to the group class rather than replacing it is what makes a stale registry harmless: it lags the stylesheet as
  a matter of when files land, and replacing would turn every lag into an element stripped of styles it really had. A
  wrong miss now costs one class that matches nothing. Only a false _hit_ can hurt, which is why the registry is an
  exact set and not a probabilistic one.

  A value the build never saw still has no rule under any mode — the same limit `atomic` has. What changes is that the
  declarations it _did_ resolve now apply.

- 645bb09: Warn, with a file and line, when a `css()` call under `cssMode: 'grouped'` contains a value the build cannot
  resolve.

  Under `grouped` one class names the whole call, so a property the build cannot see does not merely go missing — it
  changes the class, and the element renders with **no** styles at all. Until now that happened silently: the build
  emitted a rule, the runtime returned a different class, and nothing said so.

  Two shapes are detected, because one of them leaves no trace in the extracted styles:
  - a value boxed as unresolvable, or a template literal with an interpolation
  - a property whose value could not be evaluated at all — `css({ color: getColor() })`. The extractor records no pair
    for it, so the key vanishes from the box entirely; it is recovered by reading the call's object literal back and
    comparing.

  Shapes that cannot be read confidently — a spread, a computed key, a multi-argument call — are declined rather than
  guessed at, so the warning does not fire on styles that are fine.

  A warning, not an error: the build is not wrong and the same call is perfectly valid under `cssMode: 'atomic'`, which
  loses one declaration and keeps the rest. Nothing is reported under `atomic` for that reason.

- 645bb09: Fail the build when the stylesheet and the runtime would disagree on class names.

  A class name is derived twice — once by `StyleDecoder` on the way into the stylesheet, and once by `css()` in the
  browser — and the two only ever meet in the DOM. When they disagree there is no error and no warning: the rule is
  emitted, the class is returned, and every element carrying it renders with no styles at all. That is how
  `cssMode: 'grouped'` combined with `hash: true` shipped broken.

  `checkNamingAgreement` now runs once per build, against the config actually being built. It sends a canary style
  object through both paths and compares the class names, raising `ERR_BAMBOO_NAMING_DISAGREEMENT` with both sets when
  they differ.

  Running it against the real config matters because the naming inputs are open-ended: the `utility:created` hook can
  replace `toHash` outright, and `separator`, `prefix` and custom utilities all feed the same derivation. A test can
  only pin the combinations it enumerates.

  The check runs on cloned encoder and decoder, so the canary never reaches the stylesheet being emitted.

- 645bb09: Warn when `staticCss.css` is configured alongside `cssMode: 'grouped'`.

  `staticCss` is documented as the escape hatch for values the build cannot see — pre-generate `color: ['red.300']` and
  a runtime `color` prop holding `red.300` finds a rule waiting. That does not hold under `grouped`, and cannot be made
  to: `staticCss` enumerates atoms, one rule per property, value and condition, while a grouped class names a whole
  `css()` call. Backing an arbitrary call site would mean pre-generating every combination of properties it might
  contain rather than every value it might hold.

  The rules are still emitted and are still valid classes to write by hand, so nothing is removed. But no class a
  grouped runtime returns will match one, and the pairing previously produced CSS that looked like a working escape
  hatch and silently was not.

  Documented in the `cssMode` limitations and in the dynamic styling guide.

- Updated dependencies [bb6d999]
- Updated dependencies [1be9171]
- Updated dependencies [ca558fb]
- Updated dependencies [bb6d999]
- Updated dependencies [645bb09]
- Updated dependencies [645bb09]
- Updated dependencies [645bb09]
- Updated dependencies [41ea189]
- Updated dependencies [d652ed9]
- Updated dependencies [645bb09]
- Updated dependencies [645bb09]
- Updated dependencies [6fb235d]
- Updated dependencies [091f2e1]
- Updated dependencies [f2d5df2]
- Updated dependencies [1dbeb84]
- Updated dependencies [d7226f0]
- Updated dependencies [31d8577]
- Updated dependencies [99ab42f]
- Updated dependencies [2ab7f19]
- Updated dependencies [6fb235d]
- Updated dependencies [ca558fb]
  - @bamboocss/parser@1.16.0
  - @bamboocss/generator@1.16.0
  - @bamboocss/core@1.16.0
  - @bamboocss/shared@1.16.0
  - @bamboocss/types@1.16.0
  - @bamboocss/config@1.16.0
  - @bamboocss/reporter@1.16.0
  - @bamboocss/token-dictionary@1.16.0
  - @bamboocss/logger@1.16.0
  - @bamboocss/plugin-lightningcss@1.16.0
  - @bamboocss/plugin-svelte@1.16.0
  - @bamboocss/plugin-vue@1.16.0

## 1.15.0

### Patch Changes

- Updated dependencies [3014989]
  - @bamboocss/generator@1.15.0
  - @bamboocss/parser@1.15.0
  - @bamboocss/shared@1.15.0
  - @bamboocss/types@1.15.0
  - @bamboocss/core@1.15.0
  - @bamboocss/reporter@1.15.0
  - @bamboocss/config@1.15.0
  - @bamboocss/token-dictionary@1.15.0
  - @bamboocss/logger@1.15.0
  - @bamboocss/plugin-lightningcss@1.15.0
  - @bamboocss/plugin-svelte@1.15.0
  - @bamboocss/plugin-vue@1.15.0

## 1.14.0

### Minor Changes

- b567114: Drop `@bamboocss/studio` and `@bamboocss/astro-plugin-studio`.

  Studio was the visual token browser inherited from Panda — an Astro site that read your config and rendered your
  colors, typography and spacing. It is no longer maintained, and both packages are removed from the repository. The
  versions already on npm stay there and keep working; they will not receive further releases.

  **`bamboo studio` is gone.** Its own flags — `--build`, `--preview`, `--port`, `--host`, `--outdir` and `--base` —
  have no replacement. If you have it in a `package.json` script, remove the script.

  **`config.studio` is gone**, along with the `StudioOptions` type. Leaving `studio: { logo, outdir, inject }` in a
  config is now a TypeScript error rather than a silent no-op, so delete it — a plain-JS config will keep ignoring it.
  `Context.studio` is removed from `@bamboocss/core`, and the `MISSING_STUDIO` error code from `@bamboocss/shared`'s
  `BambooErrorCode` union.

  The studio output directory is no longer written to `.gitignore` by `bamboo init`. Existing `.gitignore` files keep
  their `styled-system-studio` line until you remove it, which is harmless — nothing writes there anymore.

  For documenting a design system, [spec files](/docs/theming/spec) generate a machine-readable description of your
  tokens, recipes and patterns that you can render however you like, and the [MCP server](/docs/ai/mcp-server) exposes
  the same information to AI tooling.

### Patch Changes

- Updated dependencies [7cc6235]
- Updated dependencies [b567114]
- Updated dependencies [3264da1]
- Updated dependencies [d1d05fc]
- Updated dependencies [42fab68]
- Updated dependencies [7f87699]
- Updated dependencies [1f5d4fb]
- Updated dependencies [4a7d40c]
- Updated dependencies [f2d7565]
- Updated dependencies [faffa8e]
- Updated dependencies [745727b]
  - @bamboocss/generator@1.14.0
  - @bamboocss/types@1.14.0
  - @bamboocss/core@1.14.0
  - @bamboocss/shared@1.14.0
  - @bamboocss/parser@1.14.0
  - @bamboocss/reporter@1.14.0
  - @bamboocss/config@1.14.0
  - @bamboocss/logger@1.14.0
  - @bamboocss/plugin-lightningcss@1.14.0
  - @bamboocss/plugin-svelte@1.14.0
  - @bamboocss/plugin-vue@1.14.0
  - @bamboocss/token-dictionary@1.14.0

## 1.13.2

### Patch Changes

- Updated dependencies [79c9872]
- Updated dependencies [61fe88c]
- Updated dependencies [ba60cf5]
- Updated dependencies [be3764d]
- Updated dependencies [7a63215]
- Updated dependencies [2130606]
  - @bamboocss/shared@1.13.2
  - @bamboocss/generator@1.13.2
  - @bamboocss/config@1.13.2
  - @bamboocss/core@1.13.2
  - @bamboocss/parser@1.13.2
  - @bamboocss/reporter@1.13.2
  - @bamboocss/token-dictionary@1.13.2
  - @bamboocss/types@1.13.2
  - @bamboocss/logger@1.13.2
  - @bamboocss/plugin-lightningcss@1.13.2
  - @bamboocss/plugin-svelte@1.13.2
  - @bamboocss/plugin-vue@1.13.2

## 1.13.1

### Patch Changes

- @bamboocss/config@1.13.1
- @bamboocss/core@1.13.1
- @bamboocss/generator@1.13.1
- @bamboocss/logger@1.13.1
- @bamboocss/parser@1.13.1
- @bamboocss/plugin-lightningcss@1.13.1
- @bamboocss/plugin-svelte@1.13.1
- @bamboocss/plugin-vue@1.13.1
- @bamboocss/reporter@1.13.1
- @bamboocss/shared@1.13.1
- @bamboocss/token-dictionary@1.13.1
- @bamboocss/types@1.13.1

## 1.13.0

### Minor Changes

- a07286f: Add `pruneUnusedKeyframes`, dropping `@keyframes` rules nothing can reach.

  A preset declares every animation it offers and an app uses a handful. The rest sit in the one stylesheet that blocks
  first paint. On the fixture preset this drops all four unused keyframes and 436 bytes; it scales with the size of the
  design system rather than the app, the same way `pruneUnusedTokens` does.

  It is **off by default** and changes nothing until switched on.

  Only keyframes the theme declares are ever removed, so one emitted by `globalCss` is left alone. A name is kept when
  an animation property in the generated css names it, when it appears anywhere under `include`, or when it is named in
  a custom property that is itself reachable.

  That last clause is what makes the pass worth having. `preset-bamboo` declares
  `--animations-spin: spin 1s linear infinite` whether or not anything uses that token, so counting every custom
  property as a reference would keep every keyframe the preset ships. References from a custom property are held back
  and only credited once the property is reached through `var()`, following the chain — the same reachability model
  `pruneTokenVars` uses.

  Names are recovered by tokenizing values and testing each token against the declared set, rather than by parsing the
  `animation` shorthand, which interleaves durations, easings and directions in any order. A keyframe named after a
  keyword therefore always looks referenced. That is the intended bias: keeping an unused keyframe costs bytes, dropping
  a used one silently stops an animation.

  The textual scan over `include` covers what the css cannot show — an animation name assembled at runtime, or applied
  through an inline `style` rather than through bamboo.

- a5cb5a8: Add `pruneUnusedTokens`, dropping token css variables nothing can reach.

  The token layer declares every token in the theme. An app uses a fraction of them, so most of what it declares is dead
  weight in the one stylesheet that blocks first paint. On the `vite-ts` sandbox, with the default preset, this takes
  `styles.css` from 24,433 to 12,293 bytes — 6,398 to 3,504 gzipped. It scales with the size of the design system rather
  than the app: `preset-bamboo` declares 432 variables, `preset-atlaskit` 837, `preset-open-props` 898.

  It is **off by default** and changes nothing until switched on.

  A variable is kept when the generated css references it, when a kept variable's own value references it, or when it is
  named by `token()` or `token.var()` or a literal `var(--x)` anywhere under `include`. Tokens that javascript receives
  as a reference rather than a literal are always kept, because `token('colors.text')` hands the caller a `var()`
  whether or not the css mentions it. That covers virtual tokens, any token carrying a condition, and negative tokens —
  `spacing.-4` resolves to `calc(var(--spacing-4) * -1)`, so what has to survive is the _positive_ token's declaration,
  not its own. So is anything a theme refers to: a theme is a separate artifact injected at runtime, so nothing in the
  sheet points at what it needs.

  The negative-token rule is the one with a visible price, and there is no opt-out. A spacing scale generates one
  negative per entry, so the whole scale is pinned whether or not the app uses it: on the default preset an app
  referencing a single colour keeps 37 spacing variables, about a third of everything that survives. Presets with large
  spacing scales therefore see less than the numbers above.

  The walk follows any custom property, not only the removable ones. A colour palette is what forces that:
  `colorPalette: 'red'` emits `--colors-color-palette-300: var(--colors-red-300)`, and those palette properties are
  virtual, so stopping at them would leave the rule pointing at colours that had been removed.

  Two limits are deliberate:
  - Only custom properties the token system declares are eligible. `globalCss` output is never touched. `preset-base`
    declares the filter and gradient composition properties on the universal selector precisely so a parent's value
    cannot inherit into a descendant; they look unreferenced, and removing them would change rendering. The `styles.css`
    post-processing this option replaces does remove them.
  - Reachability cannot be proven for every reference. A token named by a path the source does not spell out as a string
    literal — `token.var(key)` — one used only from a stylesheet outside `include`, or one consumed by a separate
    package treating the output as design tokens, is invisible. Keep those with `staticCss`.

  Pruning runs wherever a complete stylesheet is assembled — `bamboo`, `bamboo cssgen`, watch mode and the PostCSS
  plugin — and never on a partial one such as `cssgen tokens`, where nothing would be left to reference the tokens.
  Collecting the references reads every source file, so that work stays behind the flag.

### Patch Changes

- 5b16a67: Emit a `package.json` into the generated output so bundlers can tree-shake the barrels.

  The output is a plain directory rather than an installed package, so it carried no `sideEffects` hint and bundlers had
  to assume every module mutates something. Nothing a barrel reached could be dropped:
  `import { Box } from 'styled-system/jsx'` retained all twenty pattern modules, and a deep import at
  `styled-system/jsx/box.mjs` — which nobody writes — produced a materially smaller bundle than the documented one.

  Declaring `sideEffects` closes that gap. A barrel import now costs what the deep import costs: 41.2 KB to 34.1 KB
  minified, 12.6 KB to 10.7 KB gzipped, with nineteen unused pattern modules dropped. The patterns barrel improves by
  about 26%; recipes scale with how many are defined. In a real Vite build of `sandbox/vite-ts` — an app that does use
  several patterns, so it sees less than the ceiling — JS goes from 242.22 KB to 236.95 KB with the CSS byte-identical.

  Two details in the emitted file are load-bearing:
  - `sideEffects` lists CSS globs rather than being a bare `false`. A bare `false` permits a bundler to drop
    `import 'styled-system/styles.css'`, which is how the stylesheet reaches CLI-flow apps. Vite happens to retain CSS
    imports regardless, but webpack historically does not. Both `*.css` and `**/*.css` are listed because the stylesheet
    is emitted at the root and, under `splitting`, in `styles/`.
  - `type` is set to `module`. Adding a `package.json` makes the output its own package boundary, so `.js` output would
    stop inheriting the consumer's `type` and be re-read as CommonJS. The emitted code is always ESM. This is a no-op
    under the default `mjs` extension and only matters for `outExtension: 'js'`.
  - `private` is set, and the file stays nameless. That same package boundary lets a workspace glob match the output
    directory — this repo's own `packages/**` now does — so it is marked unpublishable, and left unnamed so that several
    outputs in one workspace cannot collide.

  Unlike the rest of the output, `package.json` is not exclusively ours — `emit-pkg` writes entrypoints to the same path
  and consumers hand-edit it — so it is merged rather than overwritten. Only absent keys are filled in: an existing
  `exports` map survives, and a deliberate `sideEffects` or `type` is left as it stands. A file that cannot be parsed as
  JSON is reported and skipped rather than replaced. The merged file keeps its trailing newline, so a consumer who
  tracks it in source control does not see a diff on every codegen.

  `emit-pkg` had to learn the other half of that arrangement. It used to write a whole package only when the directory
  had none, and codegen now always leaves one there, so it would have contributed an entrypoint map to a nameless
  `private` file and stopped — no `name`, no `version`, no `license`, nothing publishable or resolvable. It now reads a
  file without a `name` as ours: it supplies the identity that file lacks and lifts the `private` flag that kept a
  nameless directory unpublishable, which is the whole point of running it. A file that already carries a `name` belongs
  to the consumer and is still left alone but for `exports`.

  This only affects what bundlers may discard, so no CSS output or class name changes.

- 5b881ee: Re-parse importers when a shared style file changes in watch mode.

  Cross-file extraction folds an imported value into the importing file's output, so editing `styles.ts` had to re-parse
  everyone importing it — watch only re-parsed and rebundled the changed file, leaving consumers emitting the previous
  styles until the process restarted.

  The parser now records a reverse dependency graph while parsing, covering both imports and re-exports, and exposes
  `project.getDependents(filePath)` for the transitive set. Watch rebundles those alongside the changed file. Edges are
  rebuilt on each parse, so removing an import stops forcing a rebuild of the file it no longer depends on.

- 5b881ee: Use absolute paths consistently in the file watchers.

  The watch handlers removed files by absolute path but reloaded and created them by the path the watcher reported,
  which is relative to the working directory. A reload that fails to match the file the project holds does nothing and
  returns quietly, leaving the edit unread — and with cross-file extraction, an unread edit also leaves every importer
  emitting the previous styles.

  A newly added file now also rebuilds the files importing it, since it can satisfy an import that previously resolved
  to nothing.

- 5b881ee: Build the stylesheet once per edit, not once per affected file.

  The stylesheet is built from the whole parser result, so rebuilding it per file meant one edit to a shared style file
  ran the full optimize pipeline and wrote to disk once for every file importing it — 61 builds and 61 writes for a file
  with 60 importers. Affected files are now re-parsed first and the sheet is built and written a single time.

  A file appearing also reaches the files that were importing it before it existed. Those importers have no dependency
  edge to follow, since the specifier resolved to nothing when they were parsed, so they are tracked separately and
  rebuilt when a new file arrives.

- 5b881ee: Serve fresh values to importers after a shared style file is edited or deleted.

  Resolved values are memoized against the AST node that produced them, but a node's value can come from another file —
  `css(button)` folds whatever `./styles` exports. Editing that file replaces only its own nodes, so an importer's nodes
  stayed identical and kept serving the value read before the edit. Re-parsing the importer was not enough to clear it.

  The memo is now dropped whenever a file's contents are replaced or reloaded, which is the point at which another
  file's resolutions can have gone out of date. Deleting a shared file also rebuilds its importers, resolving them
  before the file leaves the project rather than after, when its path can no longer be matched.

- Updated dependencies [9ffb84f]
- Updated dependencies [e482ab3]
- Updated dependencies [5b881ee]
- Updated dependencies [7bf6798]
- Updated dependencies [8a6c23e]
- Updated dependencies [17de3d0]
- Updated dependencies [cd76ba7]
- Updated dependencies [11c9409]
- Updated dependencies [9ffb84f]
- Updated dependencies [fd03a10]
- Updated dependencies [a07286f]
- Updated dependencies [a5cb5a8]
- Updated dependencies [9ffb84f]
- Updated dependencies [172fec0]
- Updated dependencies [a966bae]
- Updated dependencies [5b16a67]
- Updated dependencies [a24d37a]
- Updated dependencies [5b881ee]
- Updated dependencies [5b881ee]
- Updated dependencies [5b881ee]
  - @bamboocss/generator@1.13.0
  - @bamboocss/shared@1.13.0
  - @bamboocss/parser@1.13.0
  - @bamboocss/types@1.13.0
  - @bamboocss/core@1.13.0
  - @bamboocss/reporter@1.13.0
  - @bamboocss/config@1.13.0
  - @bamboocss/token-dictionary@1.13.0
  - @bamboocss/logger@1.13.0
  - @bamboocss/plugin-lightningcss@1.13.0
  - @bamboocss/plugin-svelte@1.13.0
  - @bamboocss/plugin-vue@1.13.0

## 1.12.3

### Patch Changes

- Updated dependencies
  - @bamboocss/core@1.12.3
  - @bamboocss/generator@1.12.3
  - @bamboocss/reporter@1.12.3
  - @bamboocss/parser@1.12.3
  - @bamboocss/config@1.12.3
  - @bamboocss/logger@1.12.3
  - @bamboocss/plugin-lightningcss@1.12.3
  - @bamboocss/plugin-svelte@1.12.3
  - @bamboocss/plugin-vue@1.12.3
  - @bamboocss/shared@1.12.3
  - @bamboocss/token-dictionary@1.12.3
  - @bamboocss/types@1.12.3

## 1.12.2

### Patch Changes

- @bamboocss/config@1.12.2
- @bamboocss/core@1.12.2
- @bamboocss/generator@1.12.2
- @bamboocss/logger@1.12.2
- @bamboocss/parser@1.12.2
- @bamboocss/plugin-lightningcss@1.12.2
- @bamboocss/plugin-svelte@1.12.2
- @bamboocss/plugin-vue@1.12.2
- @bamboocss/reporter@1.12.2
- @bamboocss/shared@1.12.2
- @bamboocss/token-dictionary@1.12.2
- @bamboocss/types@1.12.2

## 1.12.1

### Patch Changes

- @bamboocss/config@1.12.1
- @bamboocss/core@1.12.1
- @bamboocss/generator@1.12.1
- @bamboocss/logger@1.12.1
- @bamboocss/parser@1.12.1
- @bamboocss/plugin-lightningcss@1.12.1
- @bamboocss/plugin-svelte@1.12.1
- @bamboocss/plugin-vue@1.12.1
- @bamboocss/reporter@1.12.1
- @bamboocss/shared@1.12.1
- @bamboocss/token-dictionary@1.12.1
- @bamboocss/types@1.12.1

## 1.12.0

### Patch Changes

- @bamboocss/config@1.12.0
- @bamboocss/core@1.12.0
- @bamboocss/generator@1.12.0
- @bamboocss/logger@1.12.0
- @bamboocss/parser@1.12.0
- @bamboocss/plugin-lightningcss@1.12.0
- @bamboocss/plugin-svelte@1.12.0
- @bamboocss/plugin-vue@1.12.0
- @bamboocss/reporter@1.12.0
- @bamboocss/shared@1.12.0
- @bamboocss/token-dictionary@1.12.0
- @bamboocss/types@1.12.0

## 1.11.5

### Patch Changes

- Updated dependencies [f3591d8]
  - @bamboocss/config@1.11.5
  - @bamboocss/core@1.11.5
  - @bamboocss/generator@1.11.5
  - @bamboocss/reporter@1.11.5
  - @bamboocss/parser@1.11.5
  - @bamboocss/logger@1.11.5
  - @bamboocss/plugin-lightningcss@1.11.5
  - @bamboocss/plugin-svelte@1.11.5
  - @bamboocss/plugin-vue@1.11.5
  - @bamboocss/shared@1.11.5
  - @bamboocss/token-dictionary@1.11.5
  - @bamboocss/types@1.11.5

## 1.11.4

### Patch Changes

- fix pre-commit hook leaving dirty state after commit
- Updated dependencies
  - @bamboocss/config@1.11.4
  - @bamboocss/core@1.11.4
  - @bamboocss/generator@1.11.4
  - @bamboocss/logger@1.11.4
  - @bamboocss/parser@1.11.4
  - @bamboocss/plugin-lightningcss@1.11.4
  - @bamboocss/plugin-svelte@1.11.4
  - @bamboocss/plugin-vue@1.11.4
  - @bamboocss/reporter@1.11.4
  - @bamboocss/shared@1.11.4
  - @bamboocss/token-dictionary@1.11.4
  - @bamboocss/types@1.11.4

## 1.11.3

### Patch Changes

- fix shared package producing chunk files that break codegen output
- Updated dependencies
  - @bamboocss/config@1.11.3
  - @bamboocss/core@1.11.3
  - @bamboocss/generator@1.11.3
  - @bamboocss/logger@1.11.3
  - @bamboocss/parser@1.11.3
  - @bamboocss/plugin-lightningcss@1.11.3
  - @bamboocss/plugin-svelte@1.11.3
  - @bamboocss/plugin-vue@1.11.3
  - @bamboocss/reporter@1.11.3
  - @bamboocss/shared@1.11.3
  - @bamboocss/token-dictionary@1.11.3
  - @bamboocss/types@1.11.3

## 1.11.2

### Patch Changes

- 0f49103: migrate build to tsdown
- migrate to tsdown
- Updated dependencies [0f49103]
- Updated dependencies
  - @bamboocss/plugin-lightningcss@1.11.2
  - @bamboocss/token-dictionary@1.11.2
  - @bamboocss/plugin-svelte@1.11.2
  - @bamboocss/plugin-vue@1.11.2
  - @bamboocss/generator@1.11.2
  - @bamboocss/reporter@1.11.2
  - @bamboocss/config@1.11.2
  - @bamboocss/logger@1.11.2
  - @bamboocss/parser@1.11.2
  - @bamboocss/shared@1.11.2
  - @bamboocss/types@1.11.2
  - @bamboocss/core@1.11.2

## 1.11.1

### Patch Changes

- 2f29aa6: Bump `postcss` from `8.5.6` to `8.5.14` to address
  [CVE-2026-41305](https://www.cve.org/CVERecord?id=CVE-2026-41305).
- Updated dependencies [2f29aa6]
- Updated dependencies [1d781ff]
- Updated dependencies [2ea9205]
  - @bamboocss/core@1.11.1
  - @bamboocss/generator@1.11.1
  - @bamboocss/parser@1.11.1
  - @bamboocss/types@1.11.1
  - @bamboocss/reporter@1.11.1
  - @bamboocss/config@1.11.1
  - @bamboocss/logger@1.11.1
  - @bamboocss/plugin-lightningcss@1.11.1
  - @bamboocss/plugin-svelte@1.11.1
  - @bamboocss/plugin-vue@1.11.1
  - @bamboocss/token-dictionary@1.11.1
  - @bamboocss/shared@1.11.1

## 1.11.0

### Patch Changes

- Updated dependencies [b567ae6]
- Updated dependencies [0608e92]
- Updated dependencies [055e69c]
- Updated dependencies [78869ae]
  - @bamboocss/parser@1.11.0
  - @bamboocss/core@1.11.0
  - @bamboocss/types@1.11.0
  - @bamboocss/config@1.11.0
  - @bamboocss/generator@1.11.0
  - @bamboocss/reporter@1.11.0
  - @bamboocss/logger@1.11.0
  - @bamboocss/plugin-lightningcss@1.11.0
  - @bamboocss/plugin-svelte@1.11.0
  - @bamboocss/plugin-vue@1.11.0
  - @bamboocss/token-dictionary@1.11.0
  - @bamboocss/shared@1.11.0

## 1.10.0

### Minor Changes

- bbaa8b3: - Extract Vue, Svelte, and LightningCSS support into standalone plugins.
  - Fix double CSS optimization in PostCSS plugin.

### Patch Changes

- c31f3a2: Improve error handling architecture across all packages.
- 22b444d: Replace discontinued `tsconfck` with [`get-tsconfig`](https://github.com/privatenumber/get-tsconfig) for
  resolving and parsing `tsconfig.json` (including `extends`).
- bc2b8d7: Dependency updates for reported security advisories.
  - **@bamboocss/node** / **@bamboocss/token-dictionary**: bump `picomatch` to 4.0.4
    ([GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p),
    [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj)).
  - **@bamboocss/mcp**: bump `@modelcontextprotocol/sdk` to ^1.25.2.
  - **@bamboocss/astro-plugin-studio**: bump `astro` (dev) to 5.18.1.

- 44457bb: Use TypeScript 6.0 or later with Bamboo. This release updates static analysis and codegen to ts-morph v28 and
  TypeScript 6.0.2.
- Updated dependencies [c31f3a2]
- Updated dependencies [bbaa8b3]
- Updated dependencies [bc2b8d7]
- Updated dependencies [8d3b6f8]
- Updated dependencies [44457bb]
  - @bamboocss/types@1.10.0
  - @bamboocss/logger@1.10.0
  - @bamboocss/shared@1.10.0
  - @bamboocss/core@1.10.0
  - @bamboocss/config@1.10.0
  - @bamboocss/generator@1.10.0
  - @bamboocss/plugin-vue@1.10.0
  - @bamboocss/plugin-svelte@1.10.0
  - @bamboocss/plugin-lightningcss@1.10.0
  - @bamboocss/parser@1.10.0
  - @bamboocss/token-dictionary@1.10.0
  - @bamboocss/reporter@1.10.0

## 1.9.1

### Patch Changes

- Updated dependencies [d02fcf6]
- Updated dependencies [8fda1a5]
  - @bamboocss/token-dictionary@1.9.1
  - @bamboocss/core@1.9.1
  - @bamboocss/generator@1.9.1
  - @bamboocss/reporter@1.9.1
  - @bamboocss/config@1.9.1
  - @bamboocss/parser@1.9.1
  - @bamboocss/logger@1.9.1
  - @bamboocss/shared@1.9.1
  - @bamboocss/types@1.9.1

## 1.9.0

### Patch Changes

- Updated dependencies [3ca1f24]
- Updated dependencies [7d66c0b]
  - @bamboocss/core@1.9.0
  - @bamboocss/parser@1.9.0
  - @bamboocss/generator@1.9.0
  - @bamboocss/reporter@1.9.0
  - @bamboocss/config@1.9.0
  - @bamboocss/logger@1.9.0
  - @bamboocss/shared@1.9.0
  - @bamboocss/token-dictionary@1.9.0
  - @bamboocss/types@1.9.0

## 1.8.2

### Patch Changes

- Updated dependencies [331d1a5]
- Updated dependencies [82d23ab]
  - @bamboocss/types@1.8.2
  - @bamboocss/core@1.8.2
  - @bamboocss/config@1.8.2
  - @bamboocss/generator@1.8.2
  - @bamboocss/logger@1.8.2
  - @bamboocss/parser@1.8.2
  - @bamboocss/reporter@1.8.2
  - @bamboocss/token-dictionary@1.8.2
  - @bamboocss/shared@1.8.2

## 1.8.1

### Patch Changes

- Updated dependencies [3c86c29]
  - @bamboocss/types@1.8.1
  - @bamboocss/config@1.8.1
  - @bamboocss/core@1.8.1
  - @bamboocss/generator@1.8.1
  - @bamboocss/logger@1.8.1
  - @bamboocss/parser@1.8.1
  - @bamboocss/reporter@1.8.1
  - @bamboocss/token-dictionary@1.8.1
  - @bamboocss/shared@1.8.1

## 1.8.0

### Patch Changes

- @bamboocss/config@1.8.0
- @bamboocss/core@1.8.0
- @bamboocss/generator@1.8.0
- @bamboocss/logger@1.8.0
- @bamboocss/parser@1.8.0
- @bamboocss/reporter@1.8.0
- @bamboocss/shared@1.8.0
- @bamboocss/token-dictionary@1.8.0
- @bamboocss/types@1.8.0

## 1.7.3

### Patch Changes

- @bamboocss/config@1.7.3
- @bamboocss/core@1.7.3
- @bamboocss/generator@1.7.3
- @bamboocss/logger@1.7.3
- @bamboocss/parser@1.7.3
- @bamboocss/reporter@1.7.3
- @bamboocss/shared@1.7.3
- @bamboocss/token-dictionary@1.7.3
- @bamboocss/types@1.7.3

## 1.7.2

### Patch Changes

- af2d06b: Fix ESM compatibility by converting `p-limit` and `package-manager-detector` to use dynamic import
  - @bamboocss/config@1.7.2
  - @bamboocss/core@1.7.2
  - @bamboocss/generator@1.7.2
  - @bamboocss/logger@1.7.2
  - @bamboocss/parser@1.7.2
  - @bamboocss/reporter@1.7.2
  - @bamboocss/shared@1.7.2
  - @bamboocss/token-dictionary@1.7.2
  - @bamboocss/types@1.7.2

## 1.7.1

### Patch Changes

- Updated dependencies [cc04ebf]
- Updated dependencies [3f5fea2]
  - @bamboocss/config@1.7.1
  - @bamboocss/generator@1.7.1
  - @bamboocss/parser@1.7.1
  - @bamboocss/reporter@1.7.1
  - @bamboocss/core@1.7.1
  - @bamboocss/logger@1.7.1
  - @bamboocss/shared@1.7.1
  - @bamboocss/token-dictionary@1.7.1
  - @bamboocss/types@1.7.1

## 1.7.0

### Minor Changes

- 86b30b1: Add `bamboo spec` command to generate specification files for your theme (useful for documentation). This
  command generates JSON specification files containing metadata, examples, and usage information.

  ```bash
  # Generate all spec files
  bamboo spec

  # Custom output directory
  bamboo spec --outdir custom/specs
  ```

  **Token Spec Structure:**

  ```json
  {
    "type": "tokens",
    "data": [
      {
        "type": "aspectRatios",
        "values": [
          {
            "name": "square",
            "value": "1 / 1",
            "cssVar": "var(--aspect-ratios-square)"
          }
        ],
        "tokenFunctionExamples": ["token('aspectRatios.square')"],
        "functionExamples": ["css({ aspectRatio: 'square' })"],
        "jsxExamples": ["<Box aspectRatio=\"square\" />"]
      }
    ]
  }
  ```

  **Spec Usage:**

  ```javascript
  import tokens from 'styled-system/specs/tokens'
  import recipes from 'styled-system/specs/recipes'
  ```

### Patch Changes

- Updated dependencies [86b30b1]
- Updated dependencies [f37fd8d]
  - @bamboocss/generator@1.7.0
  - @bamboocss/types@1.7.0
  - @bamboocss/core@1.7.0
  - @bamboocss/parser@1.7.0
  - @bamboocss/reporter@1.7.0
  - @bamboocss/config@1.7.0
  - @bamboocss/logger@1.7.0
  - @bamboocss/token-dictionary@1.7.0
  - @bamboocss/shared@1.7.0

## 1.6.1

### Patch Changes

- Updated dependencies [8f43369]
  - @bamboocss/core@1.6.1
  - @bamboocss/parser@1.6.1
  - @bamboocss/generator@1.6.1
  - @bamboocss/reporter@1.6.1
  - @bamboocss/config@1.6.1
  - @bamboocss/logger@1.6.1
  - @bamboocss/shared@1.6.1
  - @bamboocss/token-dictionary@1.6.1
  - @bamboocss/types@1.6.1

## 1.6.0

### Minor Changes

- 8aa3c64: Add `--splitting` flag to `cssgen` command for per-layer CSS output.

  When enabled, CSS is emitted as separate files instead of a single `styles.css`:

  ```
  styled-system/
  ├── styles.css              # @layer declaration + @imports
  └── styles/
      ├── reset.css           # Preflight/reset CSS
      ├── global.css          # Global CSS
      ├── tokens.css          # Design tokens
      ├── utilities.css       # Utility classes
      ├── recipes/
      │   ├── index.css       # @imports all recipe files
      │   └── {recipe}.css    # Individual recipe styles
      └── themes/
          └── {theme}.css     # Theme tokens (not auto-imported)
  ```

  Usage:

  ```bash
  bamboo cssgen --splitting
  ```

### Patch Changes

- Updated dependencies [8aa3c64]
  - @bamboocss/generator@1.6.0
  - @bamboocss/parser@1.6.0
  - @bamboocss/reporter@1.6.0
  - @bamboocss/config@1.6.0
  - @bamboocss/core@1.6.0
  - @bamboocss/logger@1.6.0
  - @bamboocss/shared@1.6.0
  - @bamboocss/token-dictionary@1.6.0
  - @bamboocss/types@1.6.0

## 1.5.1

### Patch Changes

- Updated dependencies [bd2f8c9]
- Updated dependencies [827566b]
  - @bamboocss/generator@1.5.1
  - @bamboocss/parser@1.5.1
  - @bamboocss/reporter@1.5.1
  - @bamboocss/config@1.5.1
  - @bamboocss/core@1.5.1
  - @bamboocss/logger@1.5.1
  - @bamboocss/shared@1.5.1
  - @bamboocss/token-dictionary@1.5.1
  - @bamboocss/types@1.5.1

## 1.5.0

### Patch Changes

- Updated dependencies [91c65ff]
- Updated dependencies [52e2399]
  - @bamboocss/types@1.5.0
  - @bamboocss/token-dictionary@1.5.0
  - @bamboocss/core@1.5.0
  - @bamboocss/config@1.5.0
  - @bamboocss/generator@1.5.0
  - @bamboocss/parser@1.5.0
  - @bamboocss/logger@1.5.0
  - @bamboocss/reporter@1.5.0
  - @bamboocss/shared@1.5.0

## 1.4.3

### Patch Changes

- bb32028: Fix "Browserslist: caniuse-lite is outdated" warning by updating `browserslist` and PostCSS-related packages:
  - Update `browserslist` from 4.23.3 to 4.24.4
  - Update `postcss` from 8.4.49 to 8.5.6
  - Update `postcss-nested` from 6.0.1 to 7.0.2
  - Update `postcss-merge-rules` from 7.0.4 to 7.0.6
  - Update other PostCSS plugins to latest patch versions

  This resolves the outdated `caniuse-lite` warning that appeared when using lightningcss without affecting CSS output
  or requiring snapshot updates.

- Updated dependencies [bb32028]
- Updated dependencies [58f492a]
- Updated dependencies [84a0de9]
  - @bamboocss/core@1.4.3
  - @bamboocss/generator@1.4.3
  - @bamboocss/config@1.4.3
  - @bamboocss/reporter@1.4.3
  - @bamboocss/parser@1.4.3
  - @bamboocss/logger@1.4.3
  - @bamboocss/shared@1.4.3
  - @bamboocss/token-dictionary@1.4.3
  - @bamboocss/types@1.4.3

## 1.4.2

### Patch Changes

- Updated dependencies [0679f6f]
- Updated dependencies [1290a27]
- Updated dependencies [70420dd]
  - @bamboocss/config@1.4.2
  - @bamboocss/generator@1.4.2
  - @bamboocss/shared@1.4.2
  - @bamboocss/parser@1.4.2
  - @bamboocss/token-dictionary@1.4.2
  - @bamboocss/core@1.4.2
  - @bamboocss/reporter@1.4.2
  - @bamboocss/types@1.4.2
  - @bamboocss/logger@1.4.2

## 1.4.1

### Patch Changes

- Updated dependencies [db237b6]
  - @bamboocss/core@1.4.1
  - @bamboocss/generator@1.4.1
  - @bamboocss/reporter@1.4.1
  - @bamboocss/parser@1.4.1
  - @bamboocss/config@1.4.1
  - @bamboocss/logger@1.4.1
  - @bamboocss/shared@1.4.1
  - @bamboocss/token-dictionary@1.4.1
  - @bamboocss/types@1.4.1

## 1.4.0

### Patch Changes

- Updated dependencies [4c291ca]
- Updated dependencies [ce12373]
  - @bamboocss/core@1.4.0
  - @bamboocss/generator@1.4.0
  - @bamboocss/reporter@1.4.0
  - @bamboocss/parser@1.4.0
  - @bamboocss/config@1.4.0
  - @bamboocss/logger@1.4.0
  - @bamboocss/shared@1.4.0
  - @bamboocss/token-dictionary@1.4.0
  - @bamboocss/types@1.4.0

## 1.3.1

### Patch Changes

- Updated dependencies [e0fca65]
- Updated dependencies [ff9afbc]
- Updated dependencies [7fcd100]
- Updated dependencies [5bfaef3]
  - @bamboocss/generator@1.3.1
  - @bamboocss/core@1.3.1
  - @bamboocss/parser@1.3.1
  - @bamboocss/reporter@1.3.1
  - @bamboocss/config@1.3.1
  - @bamboocss/logger@1.3.1
  - @bamboocss/shared@1.3.1
  - @bamboocss/token-dictionary@1.3.1
  - @bamboocss/types@1.3.1

## 1.3.0

### Patch Changes

- Updated dependencies [7eaeb3c]
- Updated dependencies [70efd73]
- Updated dependencies [2e683fa]
- Updated dependencies [43be051]
  - @bamboocss/generator@1.3.0
  - @bamboocss/types@1.3.0
  - @bamboocss/parser@1.3.0
  - @bamboocss/reporter@1.3.0
  - @bamboocss/config@1.3.0
  - @bamboocss/core@1.3.0
  - @bamboocss/logger@1.3.0
  - @bamboocss/token-dictionary@1.3.0
  - @bamboocss/shared@1.3.0

## 1.2.0

### Patch Changes

- Updated dependencies [a1f5c64]
  - @bamboocss/generator@1.2.0
  - @bamboocss/config@1.2.0
  - @bamboocss/parser@1.2.0
  - @bamboocss/reporter@1.2.0
  - @bamboocss/core@1.2.0
  - @bamboocss/logger@1.2.0
  - @bamboocss/shared@1.2.0
  - @bamboocss/token-dictionary@1.2.0
  - @bamboocss/types@1.2.0

## 1.1.0

### Patch Changes

- Updated dependencies [47a0011]
- Updated dependencies [e8ec0aa]
  - @bamboocss/types@1.1.0
  - @bamboocss/config@1.1.0
  - @bamboocss/shared@1.1.0
  - @bamboocss/core@1.1.0
  - @bamboocss/generator@1.1.0
  - @bamboocss/logger@1.1.0
  - @bamboocss/parser@1.1.0
  - @bamboocss/reporter@1.1.0
  - @bamboocss/token-dictionary@1.1.0

## 1.0.1

### Patch Changes

- Updated dependencies [d236e21]
  - @bamboocss/generator@1.0.1
  - @bamboocss/parser@1.0.1
  - @bamboocss/reporter@1.0.1
  - @bamboocss/config@1.0.1
  - @bamboocss/core@1.0.1
  - @bamboocss/logger@1.0.1
  - @bamboocss/shared@1.0.1
  - @bamboocss/token-dictionary@1.0.1
  - @bamboocss/types@1.0.1

## 1.0.0

### Major Changes

- a3bcbea: Stable release of BambooCSS

  ### Style Context

  Add `createStyleContext` function to framework artifacts for React, Preact, Solid, and Vue frameworks

  ```tsx
  import { sva } from 'styled-system/css'
  import { createStyleContext } from 'styled-system/jsx'

  const card = sva({
    slots: ['root', 'label'],
    base: {
      root: {
        color: 'red',
        bg: 'red.300',
      },
      label: {
        fontWeight: 'medium',
      },
    },
    variants: {
      size: {
        sm: {
          root: {
            padding: '10px',
          },
        },
        md: {
          root: {
            padding: '20px',
          },
        },
      },
    },
    defaultVariants: {
      size: 'sm',
    },
  })

  const { withProvider, withContext } = createStyleContext(card)

  const CardRoot = withProvider('div', 'root')
  const CardLabel = withContext('label', 'label')
  ```

  Then, use like this:

  ```tsx
  <CardRoot size="sm">
    <CardLabel>Hello</CardLabel>
  </CardRoot>
  ```

### Patch Changes

- Updated dependencies [a3bcbea]
- Updated dependencies [a20811c]
  - @bamboocss/config@1.0.0
  - @bamboocss/core@1.0.0
  - @bamboocss/generator@1.0.0
  - @bamboocss/logger@1.0.0
  - @bamboocss/parser@1.0.0
  - @bamboocss/reporter@1.0.0
  - @bamboocss/shared@1.0.0
  - @bamboocss/token-dictionary@1.0.0
  - @bamboocss/types@1.0.0

## 0.54.0

### Patch Changes

- 76c4e61: Revert `tinyglobally` to `fast-glob` change to fix issues with glob matching
- Updated dependencies [efa060d]
- Updated dependencies [941a208]
- Updated dependencies [d2aede5]
- Updated dependencies [fdf5142]
  - @bamboocss/shared@0.54.0
  - @bamboocss/generator@0.54.0
  - @bamboocss/token-dictionary@0.54.0
  - @bamboocss/config@0.54.0
  - @bamboocss/core@0.54.0
  - @bamboocss/parser@0.54.0
  - @bamboocss/reporter@0.54.0
  - @bamboocss/types@0.54.0
  - @bamboocss/logger@0.54.0

## 0.53.7

### Patch Changes

- Updated dependencies [5e5af6b]
- Updated dependencies [9453c9b]
- Updated dependencies [a67f920]
  - @bamboocss/core@0.53.7
  - @bamboocss/generator@0.53.7
  - @bamboocss/parser@0.53.7
  - @bamboocss/reporter@0.53.7
  - @bamboocss/config@0.53.7
  - @bamboocss/logger@0.53.7
  - @bamboocss/shared@0.53.7
  - @bamboocss/token-dictionary@0.53.7
  - @bamboocss/types@0.53.7

## 0.53.6

### Patch Changes

- Updated dependencies [a292e9a]
  - @bamboocss/generator@0.53.6
  - @bamboocss/parser@0.53.6
  - @bamboocss/reporter@0.53.6
  - @bamboocss/config@0.53.6
  - @bamboocss/core@0.53.6
  - @bamboocss/logger@0.53.6
  - @bamboocss/shared@0.53.6
  - @bamboocss/token-dictionary@0.53.6
  - @bamboocss/types@0.53.6

## 0.53.5

### Patch Changes

- Updated dependencies [fe3e943]
  - @bamboocss/generator@0.53.5
  - @bamboocss/parser@0.53.5
  - @bamboocss/reporter@0.53.5
  - @bamboocss/config@0.53.5
  - @bamboocss/core@0.53.5
  - @bamboocss/logger@0.53.5
  - @bamboocss/shared@0.53.5
  - @bamboocss/token-dictionary@0.53.5
  - @bamboocss/types@0.53.5

## 0.53.4

### Patch Changes

- Updated dependencies [57343c1]
- Updated dependencies [a2bc49d]
  - @bamboocss/core@0.53.4
  - @bamboocss/generator@0.53.4
  - @bamboocss/parser@0.53.4
  - @bamboocss/reporter@0.53.4
  - @bamboocss/config@0.53.4
  - @bamboocss/logger@0.53.4
  - @bamboocss/shared@0.53.4
  - @bamboocss/token-dictionary@0.53.4
  - @bamboocss/types@0.53.4

## 0.53.3

### Patch Changes

- Updated dependencies [00aa868]
  - @bamboocss/generator@0.53.3
  - @bamboocss/config@0.53.3
  - @bamboocss/parser@0.53.3
  - @bamboocss/reporter@0.53.3
  - @bamboocss/core@0.53.3
  - @bamboocss/logger@0.53.3
  - @bamboocss/shared@0.53.3
  - @bamboocss/token-dictionary@0.53.3
  - @bamboocss/types@0.53.3

## 0.53.2

### Patch Changes

- Updated dependencies [cde9a0b]
  - @bamboocss/config@0.53.2
  - @bamboocss/parser@0.53.2
  - @bamboocss/core@0.53.2
  - @bamboocss/generator@0.53.2
  - @bamboocss/logger@0.53.2
  - @bamboocss/reporter@0.53.2
  - @bamboocss/shared@0.53.2
  - @bamboocss/token-dictionary@0.53.2
  - @bamboocss/types@0.53.2

## 0.53.1

### Patch Changes

- b67a2a5: Fix issue where file watching doesn't work due the recent security upgrade of the `chokidar` package.
  - @bamboocss/config@0.53.1
  - @bamboocss/core@0.53.1
  - @bamboocss/generator@0.53.1
  - @bamboocss/logger@0.53.1
  - @bamboocss/parser@0.53.1
  - @bamboocss/reporter@0.53.1
  - @bamboocss/shared@0.53.1
  - @bamboocss/token-dictionary@0.53.1
  - @bamboocss/types@0.53.1

## 0.53.0

### Patch Changes

- Updated dependencies [5286731]
  - @bamboocss/generator@0.53.0
  - @bamboocss/types@0.53.0
  - @bamboocss/core@0.53.0
  - @bamboocss/parser@0.53.0
  - @bamboocss/reporter@0.53.0
  - @bamboocss/config@0.53.0
  - @bamboocss/logger@0.53.0
  - @bamboocss/token-dictionary@0.53.0
  - @bamboocss/shared@0.53.0

## 0.52.0

### Patch Changes

- 2f1165c: Security: Update chokidar to remove vulnerability
  - @bamboocss/config@0.52.0
  - @bamboocss/parser@0.52.0
  - @bamboocss/core@0.52.0
  - @bamboocss/generator@0.52.0
  - @bamboocss/logger@0.52.0
  - @bamboocss/reporter@0.52.0
  - @bamboocss/shared@0.52.0
  - @bamboocss/token-dictionary@0.52.0
  - @bamboocss/types@0.52.0

## 0.51.1

### Patch Changes

- Updated dependencies [9c1327e]
  - @bamboocss/reporter@0.51.1
  - @bamboocss/config@0.51.1
  - @bamboocss/core@0.51.1
  - @bamboocss/generator@0.51.1
  - @bamboocss/logger@0.51.1
  - @bamboocss/parser@0.51.1
  - @bamboocss/shared@0.51.1
  - @bamboocss/token-dictionary@0.51.1
  - @bamboocss/types@0.51.1

## 0.51.0

### Minor Changes

- d68ad1f: **[BREAKING]**: Fix issue where Next.js build might fail intermittently due to version mismatch between
  internal `ts-morph` and userland `typescript`.

  > The current version of TS supported is `5.6.2`

### Patch Changes

- Updated dependencies [d68ad1f]
  - @bamboocss/config@0.51.0
  - @bamboocss/parser@0.51.0
  - @bamboocss/types@0.51.0
  - @bamboocss/core@0.51.0
  - @bamboocss/generator@0.51.0
  - @bamboocss/logger@0.51.0
  - @bamboocss/reporter@0.51.0
  - @bamboocss/token-dictionary@0.51.0
  - @bamboocss/shared@0.51.0

## 0.50.0

### Minor Changes

- fea78c7: Adds support for static analysis of used tokens and recipe variants. It helps to get a birds-eye view of how
  your design system is used and answers the following questions:
  - What tokens are most used?
  - What recipe variants are most used?
  - How many hardcoded values vs tokens do we have?

  ```sh
  bamboo analyze --scope=<token|recipe>
  ```

  > Still work in progress but we're excited to get your feedback!

### Patch Changes

- Updated dependencies [fea78c7]
- Updated dependencies [ad89b90]
- Updated dependencies [7c85ac7]
  - @bamboocss/types@0.50.0
  - @bamboocss/reporter@0.50.0
  - @bamboocss/token-dictionary@0.50.0
  - @bamboocss/generator@0.50.0
  - @bamboocss/parser@0.50.0
  - @bamboocss/core@0.50.0
  - @bamboocss/config@0.50.0
  - @bamboocss/logger@0.50.0
  - @bamboocss/shared@0.50.0

## 0.49.0

### Patch Changes

- Updated dependencies [97a0e4d]
  - @bamboocss/generator@0.49.0
  - @bamboocss/types@0.49.0
  - @bamboocss/core@0.49.0
  - @bamboocss/config@0.49.0
  - @bamboocss/parser@0.49.0
  - @bamboocss/logger@0.49.0
  - @bamboocss/token-dictionary@0.49.0
  - @bamboocss/extractor@0.49.0
  - @bamboocss/shared@0.49.0

## 0.48.1

### Patch Changes

- fd87f3a: Fix issue where `staticCss` artifacts were not included in the build info json.
- Updated dependencies [af9715a]
  - @bamboocss/generator@0.48.1
  - @bamboocss/config@0.48.1
  - @bamboocss/parser@0.48.1
  - @bamboocss/core@0.48.1
  - @bamboocss/extractor@0.48.1
  - @bamboocss/logger@0.48.1
  - @bamboocss/shared@0.48.1
  - @bamboocss/token-dictionary@0.48.1
  - @bamboocss/types@0.48.1

## 0.48.0

### Patch Changes

- Updated dependencies [2bc12d2]
  - @bamboocss/generator@0.48.0
  - @bamboocss/config@0.48.0
  - @bamboocss/parser@0.48.0
  - @bamboocss/core@0.48.0
  - @bamboocss/extractor@0.48.0
  - @bamboocss/logger@0.48.0
  - @bamboocss/shared@0.48.0
  - @bamboocss/token-dictionary@0.48.0
  - @bamboocss/types@0.48.0

## 0.47.1

### Patch Changes

- Updated dependencies [144113f]
  - @bamboocss/token-dictionary@0.47.1
  - @bamboocss/core@0.47.1
  - @bamboocss/generator@0.47.1
  - @bamboocss/parser@0.47.1
  - @bamboocss/config@0.47.1
  - @bamboocss/extractor@0.47.1
  - @bamboocss/logger@0.47.1
  - @bamboocss/shared@0.47.1
  - @bamboocss/types@0.47.1

## 0.47.0

### Patch Changes

- Updated dependencies [ff8602f]
- Updated dependencies [5e683ee]
  - @bamboocss/generator@0.47.0
  - @bamboocss/token-dictionary@0.47.0
  - @bamboocss/types@0.47.0
  - @bamboocss/parser@0.47.0
  - @bamboocss/core@0.47.0
  - @bamboocss/config@0.47.0
  - @bamboocss/logger@0.47.0
  - @bamboocss/extractor@0.47.0
  - @bamboocss/shared@0.47.0

## 0.46.1

### Patch Changes

- Updated dependencies [9fbd2d8]
  - @bamboocss/core@0.46.1
  - @bamboocss/generator@0.46.1
  - @bamboocss/parser@0.46.1
  - @bamboocss/config@0.46.1
  - @bamboocss/extractor@0.46.1
  - @bamboocss/logger@0.46.1
  - @bamboocss/shared@0.46.1
  - @bamboocss/token-dictionary@0.46.1
  - @bamboocss/types@0.46.1

## 0.46.0

### Patch Changes

- Updated dependencies [b7ed157]
- Updated dependencies [54426a2]
- Updated dependencies [54426a2]
  - @bamboocss/generator@0.46.0
  - @bamboocss/core@0.46.0
  - @bamboocss/shared@0.46.0
  - @bamboocss/config@0.46.0
  - @bamboocss/parser@0.46.0
  - @bamboocss/extractor@0.46.0
  - @bamboocss/token-dictionary@0.46.0
  - @bamboocss/types@0.46.0
  - @bamboocss/logger@0.46.0

## 0.45.2

### Patch Changes

- Updated dependencies [8c276ff]
  - @bamboocss/generator@0.45.2
  - @bamboocss/parser@0.45.2
  - @bamboocss/config@0.45.2
  - @bamboocss/core@0.45.2
  - @bamboocss/extractor@0.45.2
  - @bamboocss/logger@0.45.2
  - @bamboocss/shared@0.45.2
  - @bamboocss/token-dictionary@0.45.2
  - @bamboocss/types@0.45.2

## 0.45.1

### Patch Changes

- 26924c7: chore: switch to package-manager-detector to reduce dependencies
- Updated dependencies [3439ecf]
  - @bamboocss/token-dictionary@0.45.1
  - @bamboocss/core@0.45.1
  - @bamboocss/generator@0.45.1
  - @bamboocss/parser@0.45.1
  - @bamboocss/config@0.45.1
  - @bamboocss/extractor@0.45.1
  - @bamboocss/logger@0.45.1
  - @bamboocss/shared@0.45.1
  - @bamboocss/types@0.45.1

## 0.45.0

### Patch Changes

- Updated dependencies [dcc9053]
- Updated dependencies [a21fcfe]
- Updated dependencies [1e4da63]
- Updated dependencies [552dd4b]
  - @bamboocss/generator@0.45.0
  - @bamboocss/types@0.45.0
  - @bamboocss/token-dictionary@0.45.0
  - @bamboocss/core@0.45.0
  - @bamboocss/shared@0.45.0
  - @bamboocss/parser@0.45.0
  - @bamboocss/config@0.45.0
  - @bamboocss/logger@0.45.0
  - @bamboocss/extractor@0.45.0

## 0.44.0

### Patch Changes

- Updated dependencies [d7f5cab]
- Updated dependencies [a8c0cde]
- Updated dependencies [c99cb75]
  - @bamboocss/config@0.44.0
  - @bamboocss/generator@0.44.0
  - @bamboocss/types@0.44.0
  - @bamboocss/parser@0.44.0
  - @bamboocss/core@0.44.0
  - @bamboocss/logger@0.44.0
  - @bamboocss/token-dictionary@0.44.0
  - @bamboocss/extractor@0.44.0
  - @bamboocss/shared@0.44.0

## 0.43.0

### Patch Changes

- Updated dependencies [e952f82]
  - @bamboocss/generator@0.43.0
  - @bamboocss/types@0.43.0
  - @bamboocss/core@0.43.0
  - @bamboocss/parser@0.43.0
  - @bamboocss/config@0.43.0
  - @bamboocss/logger@0.43.0
  - @bamboocss/token-dictionary@0.43.0
  - @bamboocss/extractor@0.43.0
  - @bamboocss/shared@0.43.0

## 0.42.0

### Patch Changes

- 19c3a2c: Minor changes to the format of the `bamboo analyze --output coverage.json` file
- ec64819: Change recipes `className` to be optional, both for `recipes` and `slotRecipes`, with a fallback to its name.

  ```ts
  import { defineConfig } from '@bamboocss/core'

  export default defineConfig({
    recipes: {
      button: {
        className: 'button', // 👈 was mandatory, is now optional
        variants: {
          size: {
            sm: { padding: '2', borderRadius: 'sm' },
            md: { padding: '4', borderRadius: 'md' },
          },
        },
      },
    },
  })
  ```

- 17a1932: [BREAKING] Removed the legacy `config.optimize` option because it was redundant. Now, we always optimize the
  generated CSS where possible.
- Updated dependencies [e157dd1]
- Updated dependencies [19c3a2c]
- Updated dependencies [f00ff88]
- Updated dependencies [ec64819]
- Updated dependencies [17a1932]
  - @bamboocss/generator@0.42.0
  - @bamboocss/parser@0.42.0
  - @bamboocss/types@0.42.0
  - @bamboocss/core@0.42.0
  - @bamboocss/extractor@0.42.0
  - @bamboocss/config@0.42.0
  - @bamboocss/logger@0.42.0
  - @bamboocss/token-dictionary@0.42.0
  - @bamboocss/shared@0.42.0

## 0.41.0

### Patch Changes

- Updated dependencies [af8a29a]
- Updated dependencies [2750261]
  - @bamboocss/generator@0.41.0
  - @bamboocss/extractor@0.41.0
  - @bamboocss/parser@0.41.0
  - @bamboocss/core@0.41.0
  - @bamboocss/types@0.41.0
  - @bamboocss/config@0.41.0
  - @bamboocss/logger@0.41.0
  - @bamboocss/shared@0.41.0
  - @bamboocss/token-dictionary@0.41.0

## 0.40.1

### Patch Changes

- 48ff2b8: Improve `bamboo init --outdir=<x>` command to reflect `outdir` in generated bamboo config file.
- Updated dependencies [d2cc156]
  - @bamboocss/generator@0.40.1
  - @bamboocss/core@0.40.1
  - @bamboocss/parser@0.40.1
  - @bamboocss/config@0.40.1
  - @bamboocss/extractor@0.40.1
  - @bamboocss/logger@0.40.1
  - @bamboocss/shared@0.40.1
  - @bamboocss/token-dictionary@0.40.1
  - @bamboocss/types@0.40.1

## 0.40.0

### Minor Changes

- 5dcdae4: Improve monorepo setup DX by exposing some cli flags

  ### `bamboo init`
  - Added new flag `--no-codegen` to skip codegen during initialization
  - Added new flag `--outdir` to specify the output directory for generated files

  ### `bamboo emit-pkg`
  - Added new `--base` flag to specify the base directory for the entrypoints in the generated `package.json#exports`
    field

### Patch Changes

- Updated dependencies [5dcdae4]
  - @bamboocss/core@0.40.0
  - @bamboocss/generator@0.40.0
  - @bamboocss/parser@0.40.0
  - @bamboocss/config@0.40.0
  - @bamboocss/extractor@0.40.0
  - @bamboocss/logger@0.40.0
  - @bamboocss/shared@0.40.0
  - @bamboocss/token-dictionary@0.40.0
  - @bamboocss/types@0.40.0

## 0.39.2

### Patch Changes

- 1f636eb: Fix a cache issue that leads to HMR growing slower in some cases
- af15ae9: Fix `bamboo analyze` JSON output serialization
- Updated dependencies [39c305f]
- Updated dependencies [2f63a4c]
- Updated dependencies [1f636eb]
- Updated dependencies [8b07cdf]
  - @bamboocss/generator@0.39.2
  - @bamboocss/config@0.39.2
  - @bamboocss/shared@0.39.2
  - @bamboocss/core@0.39.2
  - @bamboocss/token-dictionary@0.39.2
  - @bamboocss/parser@0.39.2
  - @bamboocss/extractor@0.39.2
  - @bamboocss/types@0.39.2
  - @bamboocss/logger@0.39.2

## 0.39.1

### Patch Changes

- Updated dependencies [99be6f1]
  - @bamboocss/generator@0.39.1
  - @bamboocss/parser@0.39.1
  - @bamboocss/config@0.39.1
  - @bamboocss/core@0.39.1
  - @bamboocss/extractor@0.39.1
  - @bamboocss/logger@0.39.1
  - @bamboocss/shared@0.39.1
  - @bamboocss/token-dictionary@0.39.1
  - @bamboocss/types@0.39.1

## 0.39.0

### Patch Changes

- Updated dependencies [df2546a]
- Updated dependencies [221c9a2]
- Updated dependencies [0714f31]
- Updated dependencies [2116abe]
- Updated dependencies [c3e797e]
- Updated dependencies [935ec86]
  - @bamboocss/generator@0.39.0
  - @bamboocss/parser@0.39.0
  - @bamboocss/types@0.39.0
  - @bamboocss/core@0.39.0
  - @bamboocss/shared@0.39.0
  - @bamboocss/config@0.39.0
  - @bamboocss/logger@0.39.0
  - @bamboocss/token-dictionary@0.39.0
  - @bamboocss/extractor@0.39.0

## 0.38.0

### Minor Changes

- 2c8b933: Add least resource used (LRU) cache in the hot parts to prevent memory from growing infinitely

### Patch Changes

- Updated dependencies [96b47b3]
- Updated dependencies [bc09d89]
- Updated dependencies [7a96298]
- Updated dependencies [1e50336]
- Updated dependencies [2c8b933]
- Updated dependencies [b1e9e36]
  - @bamboocss/generator@0.38.0
  - @bamboocss/parser@0.38.0
  - @bamboocss/types@0.38.0
  - @bamboocss/core@0.38.0
  - @bamboocss/token-dictionary@0.38.0
  - @bamboocss/shared@0.38.0
  - @bamboocss/config@0.38.0
  - @bamboocss/logger@0.38.0
  - @bamboocss/extractor@0.38.0

## 0.37.2

### Patch Changes

- 84edd38: fix: build correct path for debug files on windows
- Updated dependencies [74dfb3e]
- Updated dependencies [b3beef4]
  - @bamboocss/generator@0.37.2
  - @bamboocss/types@0.37.2
  - @bamboocss/parser@0.37.2
  - @bamboocss/config@0.37.2
  - @bamboocss/core@0.37.2
  - @bamboocss/logger@0.37.2
  - @bamboocss/token-dictionary@0.37.2
  - @bamboocss/extractor@0.37.2
  - @bamboocss/shared@0.37.2

## 0.37.1

### Patch Changes

- Updated dependencies [93dc9f5]
- Updated dependencies [88049c5]
- Updated dependencies [885963c]
- Updated dependencies [99870bb]
  - @bamboocss/token-dictionary@0.37.1
  - @bamboocss/config@0.37.1
  - @bamboocss/generator@0.37.1
  - @bamboocss/types@0.37.1
  - @bamboocss/parser@0.37.1
  - @bamboocss/shared@0.37.1
  - @bamboocss/core@0.37.1
  - @bamboocss/logger@0.37.1
  - @bamboocss/extractor@0.37.1

## 0.37.0

### Patch Changes

- Updated dependencies [4e6cf85]
- Updated dependencies [7daf159]
- Updated dependencies [bcfb5c5]
- Updated dependencies [6247dfb]
  - @bamboocss/generator@0.37.0
  - @bamboocss/parser@0.37.0
  - @bamboocss/shared@0.37.0
  - @bamboocss/types@0.37.0
  - @bamboocss/core@0.37.0
  - @bamboocss/config@0.37.0
  - @bamboocss/extractor@0.37.0
  - @bamboocss/token-dictionary@0.37.0
  - @bamboocss/logger@0.37.0

## 0.36.1

### Patch Changes

- Updated dependencies [35bd134]
- Updated dependencies [bd0cb07]
  - @bamboocss/parser@0.36.1
  - @bamboocss/generator@0.36.1
  - @bamboocss/types@0.36.1
  - @bamboocss/config@0.36.1
  - @bamboocss/core@0.36.1
  - @bamboocss/logger@0.36.1
  - @bamboocss/token-dictionary@0.36.1
  - @bamboocss/extractor@0.36.1
  - @bamboocss/shared@0.36.1

## 0.36.0

### Patch Changes

- Updated dependencies [445c7b6]
- Updated dependencies [3af3940]
- Updated dependencies [861a280]
- Updated dependencies [656ff02]
- Updated dependencies [2691f16]
- Updated dependencies [340f4f1]
- Updated dependencies [fabdabe]
  - @bamboocss/config@0.36.0
  - @bamboocss/token-dictionary@0.36.0
  - @bamboocss/generator@0.36.0
  - @bamboocss/types@0.36.0
  - @bamboocss/core@0.36.0
  - @bamboocss/parser@0.36.0
  - @bamboocss/logger@0.36.0
  - @bamboocss/extractor@0.36.0
  - @bamboocss/shared@0.36.0

## 0.35.0

### Patch Changes

- Updated dependencies [f2fdc48]
- Updated dependencies [5585696]
- Updated dependencies [50db354]
- Updated dependencies [c459b43]
- Updated dependencies [44589ec]
- Updated dependencies [f6befbf]
- Updated dependencies [a0c4d27]
  - @bamboocss/token-dictionary@0.35.0
  - @bamboocss/generator@0.35.0
  - @bamboocss/config@0.35.0
  - @bamboocss/parser@0.35.0
  - @bamboocss/types@0.35.0
  - @bamboocss/core@0.35.0
  - @bamboocss/logger@0.35.0
  - @bamboocss/extractor@0.35.0
  - @bamboocss/shared@0.35.0

## 0.34.3

### Patch Changes

- Updated dependencies [39f529e]
- Updated dependencies [4576a60]
  - @bamboocss/generator@0.34.3
  - @bamboocss/parser@0.34.3
  - @bamboocss/config@0.34.3
  - @bamboocss/core@0.34.3
  - @bamboocss/extractor@0.34.3
  - @bamboocss/logger@0.34.3
  - @bamboocss/shared@0.34.3
  - @bamboocss/token-dictionary@0.34.3
  - @bamboocss/types@0.34.3

## 0.34.2

### Patch Changes

- Updated dependencies [a48f963]
- Updated dependencies [0bf09f2]
- Updated dependencies [58388de]
  - @bamboocss/generator@0.34.2
  - @bamboocss/extractor@0.34.2
  - @bamboocss/parser@0.34.2
  - @bamboocss/core@0.34.2
  - @bamboocss/config@0.34.2
  - @bamboocss/types@0.34.2
  - @bamboocss/logger@0.34.2
  - @bamboocss/shared@0.34.2
  - @bamboocss/token-dictionary@0.34.2

## 0.34.1

### Patch Changes

- Updated dependencies [d4942e0]
  - @bamboocss/token-dictionary@0.34.1
  - @bamboocss/generator@0.34.1
  - @bamboocss/core@0.34.1
  - @bamboocss/parser@0.34.1
  - @bamboocss/config@0.34.1
  - @bamboocss/extractor@0.34.1
  - @bamboocss/logger@0.34.1
  - @bamboocss/shared@0.34.1
  - @bamboocss/types@0.34.1

## 0.34.0

### Patch Changes

- Updated dependencies [1c63216]
- Updated dependencies [64d5144]
- Updated dependencies [d1516c8]
- Updated dependencies [7e348ae]
- Updated dependencies [9f04427]
  - @bamboocss/generator@0.34.0
  - @bamboocss/config@0.34.0
  - @bamboocss/token-dictionary@0.34.0
  - @bamboocss/core@0.34.0
  - @bamboocss/types@0.34.0
  - @bamboocss/parser@0.34.0
  - @bamboocss/logger@0.34.0
  - @bamboocss/extractor@0.34.0
  - @bamboocss/shared@0.34.0

## 0.33.0

### Patch Changes

- 1968da5: Allow dynamically recording profiling session by pressing the `p` key in your terminal when using the
  `--cpu-prof` flag for long-running sessions (with `-w` or `--watch` for `bamboo` / `bamboo cssgen` /
  `bamboo codegen`).
- Updated dependencies [34d94cf]
- Updated dependencies [4736057]
- Updated dependencies [e855c64]
- Updated dependencies [8feeb95]
- Updated dependencies [5a205e7]
- Updated dependencies [cca50d5]
- Updated dependencies [fde37d8]
  - @bamboocss/token-dictionary@0.33.0
  - @bamboocss/generator@0.33.0
  - @bamboocss/core@0.33.0
  - @bamboocss/config@0.33.0
  - @bamboocss/types@0.33.0
  - @bamboocss/parser@0.33.0
  - @bamboocss/logger@0.33.0
  - @bamboocss/extractor@0.33.0
  - @bamboocss/shared@0.33.0

## 0.32.1

### Patch Changes

- 89ffb6b: Add missing config dependencies for some `styled-system/types` files
- Updated dependencies [a032375]
- Updated dependencies [31071ba]
- Updated dependencies [5184771]
- Updated dependencies [f419993]
- Updated dependencies [6d8c884]
- Updated dependencies [89ffb6b]
  - @bamboocss/generator@0.32.1
  - @bamboocss/config@0.32.1
  - @bamboocss/types@0.32.1
  - @bamboocss/core@0.32.1
  - @bamboocss/parser@0.32.1
  - @bamboocss/token-dictionary@0.32.1
  - @bamboocss/logger@0.32.1
  - @bamboocss/extractor@0.32.1
  - @bamboocss/shared@0.32.1

## 0.32.0

### Minor Changes

- de4d9ef: Allow `config.hooks` to be shared in `plugins`

  For hooks that can transform Bamboo's internal state by returning something (like `cssgen:done` and
  `codegen:prepare`), each hook instance will be called sequentially and the return result (if any) of the previous hook
  call is passed to the next hook so that they can be chained together.

### Patch Changes

- Updated dependencies [433a364]
- Updated dependencies [7e70b6b]
- Updated dependencies [8cd8c19]
- Updated dependencies [60cace3]
- Updated dependencies [de4d9ef]
- Updated dependencies [b32d817]
  - @bamboocss/core@0.32.0
  - @bamboocss/extractor@0.32.0
  - @bamboocss/shared@0.32.0
  - @bamboocss/generator@0.32.0
  - @bamboocss/types@0.32.0
  - @bamboocss/config@0.32.0
  - @bamboocss/parser@0.32.0
  - @bamboocss/token-dictionary@0.32.0
  - @bamboocss/logger@0.32.0

## 0.31.0

### Minor Changes

- f0296249: - Sort the longhand/shorthand atomic rules in a deterministic order to prevent property conflicts
  - Automatically merge the `base` object in the `css` root styles in the runtime
  - This may be a breaking change depending on how your styles are created

  Ex:

  ```ts
  css({
    padding: '1px',
    paddingTop: '3px',
    paddingBottom: '4px',
  })
  ```

  Will now always generate the following css:

  ```css
  @layer utilities {
    .p_1px {
      padding: 1px;
    }

    .pt_3px {
      padding-top: 3px;
    }

    .pb_4px {
      padding-bottom: 4px;
    }
  }
  ```

### Patch Changes

- 2d69b340: Fix `styled` factory nested composition with `cva`
- ddeda8ac: Add missing log with the `bamboo -w` CLI, expose `resolveConfig` from `@bamboocss/config`
- Updated dependencies [8f36f9af]
- Updated dependencies [f0296249]
- Updated dependencies [e2ad0eed]
- Updated dependencies [a17fe387]
- Updated dependencies [2d69b340]
- Updated dependencies [ddeda8ac]
  - @bamboocss/generator@0.31.0
  - @bamboocss/types@0.31.0
  - @bamboocss/config@0.31.0
  - @bamboocss/parser@0.31.0
  - @bamboocss/shared@0.31.0
  - @bamboocss/core@0.31.0
  - @bamboocss/logger@0.31.0
  - @bamboocss/token-dictionary@0.31.0
  - @bamboocss/extractor@0.31.0

## 0.30.2

### Patch Changes

- Updated dependencies [97efdb43]
- Updated dependencies [7233cd2e]
- Updated dependencies [6b829cab]
  - @bamboocss/generator@0.30.2
  - @bamboocss/parser@0.30.2
  - @bamboocss/types@0.30.2
  - @bamboocss/core@0.30.2
  - @bamboocss/config@0.30.2
  - @bamboocss/logger@0.30.2
  - @bamboocss/token-dictionary@0.30.2
  - @bamboocss/extractor@0.30.2
  - @bamboocss/shared@0.30.2

## 0.30.1

### Patch Changes

- Updated dependencies [ffe177fd]
  - @bamboocss/config@0.30.1
  - @bamboocss/parser@0.30.1
  - @bamboocss/core@0.30.1
  - @bamboocss/extractor@0.30.1
  - @bamboocss/generator@0.30.1
  - @bamboocss/logger@0.30.1
  - @bamboocss/shared@0.30.1
  - @bamboocss/token-dictionary@0.30.1
  - @bamboocss/types@0.30.1

## 0.30.0

### Patch Changes

- 05686b9d: Refactor the `--cpu-prof` profiler to use the `node:inspector` instead of relying on an external module
  (`v8-profiler-next`, which required `node-gyp`)
- ab32d1d7: Introduce 3 new hooks:

  ## `tokens:created`

  This hook is called when the token engine has been created. You can use this hook to add your format token names and
  variables.

  > This is especially useful when migrating from other css-in-js libraries, like Stitches.

  ```ts
  export default defineConfig({
    // ...
    hooks: {
      'tokens:created': ({ configure }) => {
        configure({
          formatTokenName: (path) => '
  ```

## 0.29.1

### Patch Changes

- a5c75607: Fix an issue (introduced in v0.29) with `bamboo init` and add an assert on the new `colorMix` utility
  function
- Updated dependencies [a5c75607]
  - @bamboocss/core@0.29.1
  - @bamboocss/generator@0.29.1
  - @bamboocss/parser@0.29.1
  - @bamboocss/config@0.29.1
  - @bamboocss/extractor@0.29.1
  - @bamboocss/logger@0.29.1
  - @bamboocss/shared@0.29.1
  - @bamboocss/token-dictionary@0.29.1
  - @bamboocss/types@0.29.1

## 0.29.0

### Minor Changes

- a2fb5cc6: - Add support for explicitly specifying config related files that should trigger a context reload on change.

  > We automatically track the config file and (transitive) files imported by the config file as much as possible, but
  > sometimes we might miss some. You can use this option as a workaround for those edge cases.

  Set the `dependencies` option in `bamboo.config.ts` to a glob or list of files.

  ```ts
  export default defineConfig({
    // ...
    dependencies: ['path/to/files/**.ts'],
  })
  ```

  - Invoke `config:change` hook in more situations (when the `--watch` flag is passed to `bamboo codegen`,
    `bamboo cssgen`, `bamboo ship`)

  - Watch for more config options paths changes, so that the related artifacts will be regenerated a bit more reliably
    (ex: updating the `config.hooks` will now trigger a full regeneration of `styled-system`)

### Patch Changes

- Updated dependencies [5fcdeb75]
- Updated dependencies [7c7340ec]
- Updated dependencies [f778d3e5]
- Updated dependencies [2e32794d]
- Updated dependencies [ea3f5548]
- Updated dependencies [250b4d11]
- Updated dependencies [a2fb5cc6]
  - @bamboocss/types@0.29.0
  - @bamboocss/core@0.29.0
  - @bamboocss/token-dictionary@0.29.0
  - @bamboocss/parser@0.29.0
  - @bamboocss/generator@0.29.0
  - @bamboocss/config@0.29.0
  - @bamboocss/extractor@0.29.0
  - @bamboocss/logger@0.29.0
  - @bamboocss/shared@0.29.0

## 0.28.0

### Minor Changes

- f58f6df2: Refactor `config.hooks` to be much more powerful, you can now:
  - Tweak the config after it has been resolved (after presets are loaded and merged), this could be used to dynamically
    load all `recipes` from a folder
  - Transform a source file's content before parsing it, this could be used to transform the file content to a
    `tsx`-friendly syntax so that Bamboo's parser can parse it.
  - Implement your own parser logic and add the extracted results to the classic Bamboo pipeline, this could be used to
    parse style usage from any template language
  - Tweak the CSS content for any `@layer` or even right before it's written to disk (if using the CLI) or injected
    through the postcss plugin, allowing all kinds of customizations like removing the unused CSS variables, etc.
  - React to any config change or after the codegen step (your outdir, the `styled-system` folder) have been generated

  See the list of available `config.hooks` here:

  ```ts
  export interface BambooHooks {
    /**
     * Called when the config is resolved, after all the presets are loaded and merged.
     * This is the first hook called, you can use it to tweak the config before the context is created.
     */
    'config:resolved': (args: { conf: LoadConfigResult }) => MaybeAsyncReturn
    /**
     * Called when the Bamboo context has been created and the API is ready to be used.
     */
    'context:created': (args: { ctx: ApiInterface; logger: LoggerInterface }) => void
    /**
     * Called when the config file or one of its dependencies (imports) has changed.
     */
    'config:change': (args: { config: UserConfig }) => MaybeAsyncReturn
    /**
     * Called after reading the file content but before parsing it.
     * You can use this hook to transform the file content to a tsx-friendly syntax so that Bamboo's parser can parse it.
     * You can also use this hook to parse the file's content on your side using a custom parser, in this case you don't have to return anything.
     */
    'parser:before': (args: { filePath: string; content: string }) => string | void
    /**
     * Called after the file styles are extracted and processed into the resulting ParserResult object.
     * You can also use this hook to add your own extraction results from your custom parser to the ParserResult object.
     */
    'parser:after': (args: { filePath: string; result: ParserResultInterface | undefined }) => void
    /**
     * Called after the codegen is completed
     */
    'codegen:done': () => MaybeAsyncReturn
    /**
     * Called right before adding the design-system CSS (global, static, preflight, tokens, keyframes) to the final CSS
     * Called right before writing/injecting the final CSS (styles.css) that contains the design-system CSS and the parser CSS
     * You can use it to tweak the CSS content before it's written to disk or injected through the postcss plugin.
     */
    'cssgen:done': (args: {
      artifact: 'global' | 'static' | 'reset' | 'tokens' | 'keyframes' | 'styles.css'
      content: string
    }) => string | void
  }
  ```

### Patch Changes

- f255342f: Add a `--cpu-prof` flag to `bamboo`, `bamboo cssgen`, `bamboo codegen` and `bamboo debug` commands This is
  useful for debugging performance issues in `bamboo` itself. This will generate a
  `bamboo-{command}-{timestamp}.cpuprofile` file in the current working directory, which can be opened in tools like
  [Speedscope](https://www.speedscope.app/)

  This is mostly intended for maintainers or can be asked by maintainers to help debug issues.

- Updated dependencies [f58f6df2]
- Updated dependencies [e463ce0e]
- Updated dependencies [77cab9fe]
- Updated dependencies [770c7aa4]
- Updated dependencies [1edadf30]
- Updated dependencies [d4fa5de9]
- Updated dependencies [9d000dcd]
- Updated dependencies [6d7e7b07]
  - @bamboocss/generator@0.28.0
  - @bamboocss/config@0.28.0
  - @bamboocss/parser@0.28.0
  - @bamboocss/types@0.28.0
  - @bamboocss/core@0.28.0
  - @bamboocss/shared@0.28.0
  - @bamboocss/token-dictionary@0.28.0
  - @bamboocss/error@0.28.0
  - @bamboocss/extractor@0.28.0
  - @bamboocss/logger@0.28.0

## 0.27.3

### Patch Changes

- 1ed4df77: Fix issue where HMR doesn't work when tsconfig paths is used.
- 39d10c79: Fix `prettier` parser warning in bamboo config setup.
- Updated dependencies [1ed4df77]
  - @bamboocss/types@0.27.3
  - @bamboocss/core@0.27.3
  - @bamboocss/config@0.27.3
  - @bamboocss/generator@0.27.3
  - @bamboocss/parser@0.27.3
  - @bamboocss/token-dictionary@0.27.3
  - @bamboocss/error@0.27.3
  - @bamboocss/extractor@0.27.3
  - @bamboocss/logger@0.27.3
  - @bamboocss/shared@0.27.3

## 0.27.2

### Patch Changes

- bfa8b1ee: Switch back to `node:path` from `pathe` to resolve issues with windows path in PostCSS + Webpack set up
  - @bamboocss/config@0.27.2
  - @bamboocss/core@0.27.2
  - @bamboocss/error@0.27.2
  - @bamboocss/extractor@0.27.2
  - @bamboocss/generator@0.27.2
  - @bamboocss/logger@0.27.2
  - @bamboocss/parser@0.27.2
  - @bamboocss/shared@0.27.2
  - @bamboocss/token-dictionary@0.27.2
  - @bamboocss/types@0.27.2

## 0.27.1

### Patch Changes

- ee9341db: Fix issue in windows environments where HMR doesn't work in webpack projects.
- Updated dependencies [ee9341db]
  - @bamboocss/types@0.27.1
  - @bamboocss/config@0.27.1
  - @bamboocss/core@0.27.1
  - @bamboocss/generator@0.27.1
  - @bamboocss/parser@0.27.1
  - @bamboocss/token-dictionary@0.27.1
  - @bamboocss/error@0.27.1
  - @bamboocss/extractor@0.27.1
  - @bamboocss/logger@0.27.1
  - @bamboocss/shared@0.27.1

## 0.27.0

### Minor Changes

- 84304901: Improve performance, mostly for the CSS generation by removing a lot of `postcss` usage (and plugins).

  ## Public changes:
  - Introduce a new `config.lightningcss` option to use `lightningcss` (currently disabled by default) instead of
    `postcss`.
  - Add a new `config.browserslist` option to configure the browserslist used by `lightningcss`.
  - Add a `--lightningcss` flag to the `bamboo` and `bamboo cssgen` command to use `lightningcss` instead of `postcss`
    for this run.

  ## Internal changes:
  - `markImportant` fn from JS instead of walking through postcss AST nodes
  - use a fork of `stitches` `stringify` function instead of `postcss-css-in-js` to write the CSS string from a JS
    object
  - only compute once `TokenDictionary` properties
  - refactor `serializeStyle` to use the same code path as the rest of the pipeline with `StyleEncoder` / `StyleDecoder`
    and rename it to `transformStyles` to better convey what it does

### Patch Changes

- Updated dependencies [dce0b3b2]
- Updated dependencies [84304901]
- Updated dependencies [bee3ec85]
- Updated dependencies [74ac0d9d]
- Updated dependencies [c9195a4e]
  - @bamboocss/generator@0.27.0
  - @bamboocss/token-dictionary@0.27.0
  - @bamboocss/extractor@0.27.0
  - @bamboocss/config@0.27.0
  - @bamboocss/logger@0.27.0
  - @bamboocss/parser@0.27.0
  - @bamboocss/shared@0.27.0
  - @bamboocss/error@0.27.0
  - @bamboocss/types@0.27.0
  - @bamboocss/core@0.27.0

## 0.26.2

### Patch Changes

- @bamboocss/config@0.26.2
- @bamboocss/parser@0.26.2
- @bamboocss/core@0.26.2
- @bamboocss/error@0.26.2
- @bamboocss/extractor@0.26.2
- @bamboocss/generator@0.26.2
- @bamboocss/logger@0.26.2
- @bamboocss/shared@0.26.2
- @bamboocss/token-dictionary@0.26.2
- @bamboocss/types@0.26.2

## 0.26.1

### Patch Changes

- Updated dependencies [6de4c737]
  - @bamboocss/generator@0.26.1
  - @bamboocss/parser@0.26.1
  - @bamboocss/config@0.26.1
  - @bamboocss/core@0.26.1
  - @bamboocss/error@0.26.1
  - @bamboocss/extractor@0.26.1
  - @bamboocss/logger@0.26.1
  - @bamboocss/shared@0.26.1
  - @bamboocss/token-dictionary@0.26.1
  - @bamboocss/types@0.26.1

## 0.26.0

### Minor Changes

- 1bd7fbb7: Fix `@bamboocss/postcss` plugin regression when the entry CSS file (with `@layer` rules order) contains
  user-defined rules, those user-defined rules would not be reloaded correctly after being changed.

### Patch Changes

- 1bd7fbb7: Fix an edge-case for when the `config.outdir` would not be set in the `bamboo.config`

  Internal details: The `outdir` would not have any value after a config change due to the fallback being set in the
  initial config resolving code path but not in context reloading code path, moving it inside the config loading
  function fixes this issue.

- Updated dependencies [a179d74f]
- Updated dependencies [657ca5da]
- Updated dependencies [b5cf6ee6]
- Updated dependencies [58df7d74]
- Updated dependencies [14033e00]
- Updated dependencies [1bd7fbb7]
- Updated dependencies [d420c676]
  - @bamboocss/generator@0.26.0
  - @bamboocss/shared@0.26.0
  - @bamboocss/types@0.26.0
  - @bamboocss/core@0.26.0
  - @bamboocss/config@0.26.0
  - @bamboocss/parser@0.26.0
  - @bamboocss/token-dictionary@0.26.0
  - @bamboocss/error@0.26.0
  - @bamboocss/extractor@0.26.0
  - @bamboocss/logger@0.26.0

## 0.25.0

### Patch Changes

- bc154358: Fix config dependencies detection by re-introducing the file tracing utility
- Updated dependencies [59fd291c]
- Updated dependencies [de282f60]
- Updated dependencies [de282f60]
  - @bamboocss/generator@0.25.0
  - @bamboocss/types@0.25.0
  - @bamboocss/core@0.25.0
  - @bamboocss/token-dictionary@0.25.0
  - @bamboocss/parser@0.25.0
  - @bamboocss/config@0.25.0
  - @bamboocss/error@0.25.0
  - @bamboocss/extractor@0.25.0
  - @bamboocss/logger@0.25.0
  - @bamboocss/shared@0.25.0

## 0.24.2

### Patch Changes

- Updated dependencies [71e82a4e]
- Updated dependencies [61ebf3d2]
  - @bamboocss/shared@0.24.2
  - @bamboocss/types@0.24.2
  - @bamboocss/core@0.24.2
  - @bamboocss/config@0.24.2
  - @bamboocss/generator@0.24.2
  - @bamboocss/parser@0.24.2
  - @bamboocss/token-dictionary@0.24.2
  - @bamboocss/error@0.24.2
  - @bamboocss/extractor@0.24.2
  - @bamboocss/logger@0.24.2

## 0.24.1

### Patch Changes

- 10e74428: - Fix an issue with the `@bamboocss/postcss` (and therefore `@bamboocss/astro`) where the initial @layer CSS
  wasn't applied correctly
  - Fix an issue with `staticCss` where it was only generated when it was included in the config (we can generate it
    through the config recipes)
- Updated dependencies [10e74428]
  - @bamboocss/generator@0.24.1
  - @bamboocss/parser@0.24.1
  - @bamboocss/config@0.24.1
  - @bamboocss/core@0.24.1
  - @bamboocss/error@0.24.1
  - @bamboocss/extractor@0.24.1
  - @bamboocss/logger@0.24.1
  - @bamboocss/shared@0.24.1
  - @bamboocss/token-dictionary@0.24.1
  - @bamboocss/types@0.24.1

## 0.24.0

### Minor Changes

- 63b3f1f2: - Boost style extraction performance by moving more work away from postcss
  - Using a hashing strategy, the compiler only computes styles/classname once per style object and prop-value-condition
    pair
  - Fix regression in previous implementation that increased memory usage per extraction, leading to slower performance
    over time

### Patch Changes

- Updated dependencies [63b3f1f2]
- Updated dependencies [f6881022]
  - @bamboocss/core@0.24.0
  - @bamboocss/generator@0.24.0
  - @bamboocss/parser@0.24.0
  - @bamboocss/types@0.24.0
  - @bamboocss/config@0.24.0
  - @bamboocss/token-dictionary@0.24.0
  - @bamboocss/error@0.24.0
  - @bamboocss/extractor@0.24.0
  - @bamboocss/logger@0.24.0
  - @bamboocss/shared@0.24.0

## 0.23.0

### Patch Changes

- 1ea7459c: Fix performance issue where process could get slower due to postcss rules held in memory.
- 383b6d1b: Fix an issue with the postcss plugin when a config change sometimes didn't trigger files extraction
- 840ed66b: Fix an issue with config change detection when using a custom `config.slotRecipes[xxx].jsx` array
- Updated dependencies [d30b1737]
- Updated dependencies [1ea7459c]
- Updated dependencies [80ada336]
- Updated dependencies [b01eb049]
- Updated dependencies [a3b6ed5f]
- Updated dependencies [bd552b1f]
- Updated dependencies [840ed66b]
  - @bamboocss/generator@0.23.0
  - @bamboocss/core@0.23.0
  - @bamboocss/parser@0.23.0
  - @bamboocss/logger@0.23.0
  - @bamboocss/config@0.23.0
  - @bamboocss/error@0.23.0
  - @bamboocss/extractor@0.23.0
  - @bamboocss/is-valid-prop@0.23.0
  - @bamboocss/shared@0.23.0
  - @bamboocss/token-dictionary@0.23.0
  - @bamboocss/types@0.23.0

## 0.22.1

### Patch Changes

- Updated dependencies [8f4ce97c]
- Updated dependencies [647f05c9]
- Updated dependencies [647f05c9]
  - @bamboocss/generator@0.22.1
  - @bamboocss/types@0.22.1
  - @bamboocss/parser@0.22.1
  - @bamboocss/shared@0.22.1
  - @bamboocss/config@0.22.1
  - @bamboocss/core@0.22.1
  - @bamboocss/token-dictionary@0.22.1
  - @bamboocss/error@0.22.1
  - @bamboocss/extractor@0.22.1
  - @bamboocss/is-valid-prop@0.22.1
  - @bamboocss/logger@0.22.1

## 0.22.0

### Patch Changes

- a2f6c2c8: Fix potential cross-platform issues with path resolving by using `pathe` instead of `path`
- 11753fea: Improve initial css extraction time by at least 5x 🚀

  Initial extraction time can get slow when using static CSS with lots of recipes or parsing a lot of files.

  **Scenarios**
  - Park UI went from 3500ms to 580ms (6x faster)
  - Bamboo Website went from 2900ms to 208ms (14x faster)

  **Potential Breaking Change**

  If you use `hooks` in your `bamboo.config` file to listen for when css is extracted, we no longer return the `css`
  string for performance reasons. We might reconsider this in the future.

- Updated dependencies [526c6e34]
- Updated dependencies [8db47ec6]
- Updated dependencies [9c0d3f8f]
- Updated dependencies [11753fea]
- Updated dependencies [c95c40bd]
- Updated dependencies [e83afef0]
  - @bamboocss/types@0.22.0
  - @bamboocss/generator@0.22.0
  - @bamboocss/shared@0.22.0
  - @bamboocss/core@0.22.0
  - @bamboocss/config@0.22.0
  - @bamboocss/parser@0.22.0
  - @bamboocss/token-dictionary@0.22.0
  - @bamboocss/error@0.22.0
  - @bamboocss/extractor@0.22.0
  - @bamboocss/is-valid-prop@0.22.0
  - @bamboocss/logger@0.22.0

## 0.21.0

### Patch Changes

- 7f846be2: Add `configPath` and `cwd` options in the `@bamboocss/astro` integration just like in the
  `@bamboocss/postcss`

  This can be useful with Nx monorepos where the `bamboo.config.ts` is not in the root of the project.

- Updated dependencies [1464460f]
- Updated dependencies [788aaba3]
- Updated dependencies [26e6051a]
- Updated dependencies [5b061615]
- Updated dependencies [d81dcbe6]
- Updated dependencies [105f74ce]
- Updated dependencies [052283c2]
  - @bamboocss/extractor@0.21.0
  - @bamboocss/core@0.21.0
  - @bamboocss/generator@0.21.0
  - @bamboocss/shared@0.21.0
  - @bamboocss/types@0.21.0
  - @bamboocss/parser@0.21.0
  - @bamboocss/config@0.21.0
  - @bamboocss/token-dictionary@0.21.0
  - @bamboocss/error@0.21.0
  - @bamboocss/is-valid-prop@0.21.0
  - @bamboocss/logger@0.21.0

## 0.20.1

### Patch Changes

- @bamboocss/config@0.20.1
- @bamboocss/parser@0.20.1
- @bamboocss/core@0.20.1
- @bamboocss/generator@0.20.1
- @bamboocss/token-dictionary@0.20.1
- @bamboocss/error@0.20.1
- @bamboocss/extractor@0.20.1
- @bamboocss/is-valid-prop@0.20.1
- @bamboocss/logger@0.20.1
- @bamboocss/shared@0.20.1
- @bamboocss/types@0.20.1

## 0.20.0

### Patch Changes

- 24ee49a5: - Add support for granular config change detection
  - Improve the `codegen` experience by only rewriting files affecteds by a config change
- Updated dependencies [e4fdc64a]
- Updated dependencies [24ee49a5]
- Updated dependencies [4ba982f3]
- Updated dependencies [904aec7b]
  - @bamboocss/generator@0.20.0
  - @bamboocss/config@0.20.0
  - @bamboocss/parser@0.20.0
  - @bamboocss/types@0.20.0
  - @bamboocss/core@0.20.0
  - @bamboocss/token-dictionary@0.20.0
  - @bamboocss/error@0.20.0
  - @bamboocss/extractor@0.20.0
  - @bamboocss/is-valid-prop@0.20.0
  - @bamboocss/logger@0.20.0
  - @bamboocss/shared@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [61831040]
- Updated dependencies [92a7fbe5]
- Updated dependencies [89f86923]
- Updated dependencies [402afbee]
- Updated dependencies [9f5711f9]
  - @bamboocss/generator@0.19.0
  - @bamboocss/types@0.19.0
  - @bamboocss/core@0.19.0
  - @bamboocss/parser@0.19.0
  - @bamboocss/config@0.19.0
  - @bamboocss/token-dictionary@0.19.0
  - @bamboocss/error@0.19.0
  - @bamboocss/extractor@0.19.0
  - @bamboocss/is-valid-prop@0.19.0
  - @bamboocss/logger@0.19.0
  - @bamboocss/shared@0.19.0

## 0.18.3

### Patch Changes

- Updated dependencies [78b940b2]
  - @bamboocss/generator@0.18.3
  - @bamboocss/parser@0.18.3
  - @bamboocss/config@0.18.3
  - @bamboocss/core@0.18.3
  - @bamboocss/error@0.18.3
  - @bamboocss/extractor@0.18.3
  - @bamboocss/is-valid-prop@0.18.3
  - @bamboocss/logger@0.18.3
  - @bamboocss/shared@0.18.3
  - @bamboocss/token-dictionary@0.18.3
  - @bamboocss/types@0.18.3

## 0.18.2

### Patch Changes

- @bamboocss/config@0.18.2
- @bamboocss/parser@0.18.2
- @bamboocss/core@0.18.2
- @bamboocss/generator@0.18.2
- @bamboocss/token-dictionary@0.18.2
- @bamboocss/error@0.18.2
- @bamboocss/extractor@0.18.2
- @bamboocss/is-valid-prop@0.18.2
- @bamboocss/logger@0.18.2
- @bamboocss/shared@0.18.2
- @bamboocss/types@0.18.2

## 0.18.1

### Patch Changes

- Updated dependencies [566fd28a]
- Updated dependencies [43bfa510]
- Updated dependencies [8c76cd0f]
  - @bamboocss/token-dictionary@0.18.1
  - @bamboocss/generator@0.18.1
  - @bamboocss/core@0.18.1
  - @bamboocss/config@0.18.1
  - @bamboocss/parser@0.18.1
  - @bamboocss/error@0.18.1
  - @bamboocss/extractor@0.18.1
  - @bamboocss/is-valid-prop@0.18.1
  - @bamboocss/logger@0.18.1
  - @bamboocss/shared@0.18.1
  - @bamboocss/types@0.18.1

## 0.18.0

### Patch Changes

- 3010af28: Add a `--only-config` flag for the `bamboo debug` command, to skip writing app files and just output the
  resolved config.
- 866c12aa: Fix CLI interactive mode `syntax` question values and prettify the generated `bamboo.config.ts` file
- Updated dependencies [ba9e32fa]
- Updated dependencies [b7cb2073]
- Updated dependencies [336fd0b0]
  - @bamboocss/generator@0.18.0
  - @bamboocss/shared@0.18.0
  - @bamboocss/extractor@0.18.0
  - @bamboocss/parser@0.18.0
  - @bamboocss/core@0.18.0
  - @bamboocss/token-dictionary@0.18.0
  - @bamboocss/types@0.18.0
  - @bamboocss/config@0.18.0
  - @bamboocss/error@0.18.0
  - @bamboocss/is-valid-prop@0.18.0
  - @bamboocss/logger@0.18.0

## 0.17.5

### Patch Changes

- 17f68b3f: Ensure dir exists before writing file for the `bamboo cssgen` / `bamboo ship` / `bamboo analyze` commands
  when specifying an outfile.
- Updated dependencies [6718f81b]
- Updated dependencies [a6dfc944]
- Updated dependencies [3ce70c37]
  - @bamboocss/generator@0.17.5
  - @bamboocss/core@0.17.5
  - @bamboocss/parser@0.17.5
  - @bamboocss/config@0.17.5
  - @bamboocss/error@0.17.5
  - @bamboocss/extractor@0.17.5
  - @bamboocss/is-valid-prop@0.17.5
  - @bamboocss/logger@0.17.5
  - @bamboocss/shared@0.17.5
  - @bamboocss/token-dictionary@0.17.5
  - @bamboocss/types@0.17.5

## 0.17.4

### Patch Changes

- Updated dependencies [fa77080a]
  - @bamboocss/types@0.17.4
  - @bamboocss/config@0.17.4
  - @bamboocss/core@0.17.4
  - @bamboocss/generator@0.17.4
  - @bamboocss/parser@0.17.4
  - @bamboocss/token-dictionary@0.17.4
  - @bamboocss/error@0.17.4
  - @bamboocss/extractor@0.17.4
  - @bamboocss/is-valid-prop@0.17.4
  - @bamboocss/logger@0.17.4
  - @bamboocss/shared@0.17.4

## 0.17.3

### Patch Changes

- 60f2c8a3: Fix issue in studio command where `fs-extra` imports could not be resolved.
- Updated dependencies [529a262e]
  - @bamboocss/types@0.17.3
  - @bamboocss/config@0.17.3
  - @bamboocss/core@0.17.3
  - @bamboocss/generator@0.17.3
  - @bamboocss/parser@0.17.3
  - @bamboocss/token-dictionary@0.17.3
  - @bamboocss/error@0.17.3
  - @bamboocss/extractor@0.17.3
  - @bamboocss/is-valid-prop@0.17.3
  - @bamboocss/logger@0.17.3
  - @bamboocss/shared@0.17.3

## 0.17.2

### Patch Changes

- @bamboocss/config@0.17.2
- @bamboocss/core@0.17.2
- @bamboocss/error@0.17.2
- @bamboocss/extractor@0.17.2
- @bamboocss/generator@0.17.2
- @bamboocss/is-valid-prop@0.17.2
- @bamboocss/logger@0.17.2
- @bamboocss/parser@0.17.2
- @bamboocss/shared@0.17.2
- @bamboocss/token-dictionary@0.17.2
- @bamboocss/types@0.17.2

## 0.17.1

### Patch Changes

- 56299cb2: Fix persistent error that causes CI builds to fail due to PostCSS plugin emitting artifacts in the middle of
  a build process.
- ddcaf7b2: Fix issue where FileSystem writes cause intermittent errors in different build contexts (Vercel, Docker).
  This was solved by limiting the concurrency using the `p-limit` library
- Updated dependencies [296d62b1]
- Updated dependencies [42520626]
- Updated dependencies [7b981422]
- Updated dependencies [9382e687]
- Updated dependencies [aea28c9f]
- Updated dependencies [a76b279e]
- Updated dependencies [5ce359f6]
  - @bamboocss/generator@0.17.1
  - @bamboocss/core@0.17.1
  - @bamboocss/extractor@0.17.1
  - @bamboocss/shared@0.17.1
  - @bamboocss/parser@0.17.1
  - @bamboocss/types@0.17.1
  - @bamboocss/token-dictionary@0.17.1
  - @bamboocss/config@0.17.1
  - @bamboocss/error@0.17.1
  - @bamboocss/is-valid-prop@0.17.1
  - @bamboocss/logger@0.17.1

## 0.17.0

### Minor Changes

- 12281ff8: Improve support for styled element composition. This ensures that you can compose two styled elements
  together and the styles will be merged correctly.

  ```jsx
  const Box = styled('div', {
    base: {
      background: 'red.light',
      color: 'white',
    },
  })

  const ExtendedBox = styled(Box, {
    base: { background: 'red.dark' },
  })

  // <ExtendedBox> will have a background of `red.dark` and a color of `white`
  ```

  **Limitation:** This feature does not allow compose mixed styled composition. A mixed styled composition happens when
  an element is created from a cva/inline cva, and another created from a config recipe.
  - CVA or Inline CVA + CVA or Inline CVA = ✅
  - Config Recipe + Config Recipe = ✅
  - CVA or Inline CVA + Config Recipe = ❌

  ```jsx
  import { button } from '../styled-system/recipes'

  const Button = styled('div', button)

  // ❌ This will throw an error
  const ExtendedButton = styled(Button, {
    base: { background: 'red.dark' },
  })
  ```

### Patch Changes

- dd6811b3: Apply `config.logLevel` from the Bamboo config to the logger in every context.

  Fixes https://github.com/gajus/bamboocss/issues/1451

- Updated dependencies [93996aaf]
- Updated dependencies [12281ff8]
- Updated dependencies [fc4688e6]
- Updated dependencies [e73ea803]
- Updated dependencies [fbf062c6]
  - @bamboocss/generator@0.17.0
  - @bamboocss/shared@0.17.0
  - @bamboocss/types@0.17.0
  - @bamboocss/core@0.17.0
  - @bamboocss/parser@0.17.0
  - @bamboocss/token-dictionary@0.17.0
  - @bamboocss/config@0.17.0
  - @bamboocss/error@0.17.0
  - @bamboocss/extractor@0.17.0
  - @bamboocss/is-valid-prop@0.17.0
  - @bamboocss/logger@0.17.0

## 0.16.0

### Minor Changes

- 36252b1d: ## --minimal flag

  Adds a new `--minimal` flag for the CLI on the `bamboo cssgen` command to skip generating CSS for theme tokens,
  preflightkeyframes, static and global css

  Thich means that the generated CSS will only contain the CSS related to the styles found in the included files.

  > Note that you can use a `glob` to override the `config.include` option like this:
  > `bamboo cssgen "src/**/*.css" --minimal`

  This is useful when you want to split your CSS into multiple files, for example if you want to split by pages.

  Use it like this:

  ```bash
  bamboo cssgen "src/**/pages/*.css" --minimal --outfile dist/pages.css
  ```

  ***

  ## cssgen {type}

  In addition to the optional `glob` that you can already pass to override the config.include option, the
  `bamboo cssgen` command now accepts a new `{type}` argument to generate only a specific type of CSS:
  - preflight
  - tokens
  - static
  - global
  - keyframes

  > Note that this only works when passing an `--outfile`.

  You can use it like this:

  ```bash
  bamboo cssgen "static" --outfile dist/static.css
  ```

### Patch Changes

- 20f4e204: Apply a few optmizations on the resulting CSS generated from `bamboo cssgen` command
- Updated dependencies [2b5cbf73]
- Updated dependencies [20f4e204]
- Updated dependencies [36252b1d]
  - @bamboocss/generator@0.16.0
  - @bamboocss/core@0.16.0
  - @bamboocss/parser@0.16.0
  - @bamboocss/config@0.16.0
  - @bamboocss/token-dictionary@0.16.0
  - @bamboocss/error@0.16.0
  - @bamboocss/extractor@0.16.0
  - @bamboocss/is-valid-prop@0.16.0
  - @bamboocss/logger@0.16.0
  - @bamboocss/shared@0.16.0
  - @bamboocss/types@0.16.0

## 0.15.5

### Patch Changes

- 909fcbe8: - Fix issue with `Promise.all` where it aborts premature ine weird events. Switched to `Promise.allSettled`
- Updated dependencies [d12aed2b]
- Updated dependencies [909fcbe8]
- Updated dependencies [3d5971e5]
  - @bamboocss/generator@0.15.5
  - @bamboocss/parser@0.15.5
  - @bamboocss/config@0.15.5
  - @bamboocss/core@0.15.5
  - @bamboocss/error@0.15.5
  - @bamboocss/extractor@0.15.5
  - @bamboocss/is-valid-prop@0.15.5
  - @bamboocss/logger@0.15.5
  - @bamboocss/shared@0.15.5
  - @bamboocss/token-dictionary@0.15.5
  - @bamboocss/types@0.15.5

## 0.15.4

### Patch Changes

- Updated dependencies [abd7c47a]
- Updated dependencies [bf0e6a30]
- Updated dependencies [69699ba4]
- Updated dependencies [3a04a927]
  - @bamboocss/config@0.15.4
  - @bamboocss/generator@0.15.4
  - @bamboocss/parser@0.15.4
  - @bamboocss/extractor@0.15.4
  - @bamboocss/types@0.15.4
  - @bamboocss/core@0.15.4
  - @bamboocss/error@0.15.4
  - @bamboocss/is-valid-prop@0.15.4
  - @bamboocss/logger@0.15.4
  - @bamboocss/shared@0.15.4
  - @bamboocss/token-dictionary@0.15.4

## 0.15.3

### Patch Changes

- Updated dependencies [d34c8b48]
- Updated dependencies [95b06bb1]
- Updated dependencies [1ac2011b]
- Updated dependencies [58743bc4]
- Updated dependencies [1eb31118]
  - @bamboocss/generator@0.15.3
  - @bamboocss/shared@0.15.3
  - @bamboocss/core@0.15.3
  - @bamboocss/parser@0.15.3
  - @bamboocss/types@0.15.3
  - @bamboocss/token-dictionary@0.15.3
  - @bamboocss/config@0.15.3
  - @bamboocss/error@0.15.3
  - @bamboocss/extractor@0.15.3
  - @bamboocss/is-valid-prop@0.15.3
  - @bamboocss/logger@0.15.3

## 0.15.2

### Patch Changes

- f3c30d60: Update supported bamboo config extensions
- Updated dependencies [6d15776c]
- Updated dependencies [26a788c0]
- Updated dependencies [2645c2da]
  - @bamboocss/generator@0.15.2
  - @bamboocss/types@0.15.2
  - @bamboocss/config@0.15.2
  - @bamboocss/parser@0.15.2
  - @bamboocss/core@0.15.2
  - @bamboocss/token-dictionary@0.15.2
  - @bamboocss/error@0.15.2
  - @bamboocss/extractor@0.15.2
  - @bamboocss/is-valid-prop@0.15.2
  - @bamboocss/logger@0.15.2
  - @bamboocss/shared@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies [7e8bcb03]
- Updated dependencies [848936e0]
- Updated dependencies [433f88cd]
- Updated dependencies [c40ae1b9]
- Updated dependencies [26f6982c]
- Updated dependencies [4e003bfb]
- Updated dependencies [7499bbd2]
  - @bamboocss/generator@0.15.1
  - @bamboocss/core@0.15.1
  - @bamboocss/extractor@0.15.1
  - @bamboocss/parser@0.15.1
  - @bamboocss/shared@0.15.1
  - @bamboocss/token-dictionary@0.15.1
  - @bamboocss/types@0.15.1
  - @bamboocss/config@0.15.1
  - @bamboocss/error@0.15.1
  - @bamboocss/is-valid-prop@0.15.1
  - @bamboocss/logger@0.15.1

## 0.15.0

### Patch Changes

- 39298609: Make the types suggestion faster (updated `DeepPartial`)
- Updated dependencies [be24d1a0]
- Updated dependencies [4bc515ea]
- Updated dependencies [9f429d35]
- Updated dependencies [93d9ee7e]
- Updated dependencies [bc3b077d]
- Updated dependencies [35793d85]
- Updated dependencies [39298609]
- Updated dependencies [dd47b6e6]
- Updated dependencies [7c1ab170]
- Updated dependencies [f27146d6]
  - @bamboocss/extractor@0.15.0
  - @bamboocss/types@0.15.0
  - @bamboocss/generator@0.15.0
  - @bamboocss/shared@0.15.0
  - @bamboocss/core@0.15.0
  - @bamboocss/parser@0.15.0
  - @bamboocss/config@0.15.0
  - @bamboocss/token-dictionary@0.15.0
  - @bamboocss/error@0.15.0
  - @bamboocss/is-valid-prop@0.15.0
  - @bamboocss/logger@0.15.0

## 0.14.0

### Minor Changes

- 8106b411: Add `generator:done` hook to perform actions when codegen artifacts are emitted.

### Patch Changes

- Updated dependencies [b1c31fdd]
- Updated dependencies [bdd30d18]
- Updated dependencies [bff17df2]
- Updated dependencies [6548f4f7]
- Updated dependencies [8106b411]
- Updated dependencies [9e799554]
- Updated dependencies [e6459a59]
- Updated dependencies [6f7ee198]
- Updated dependencies [623e321f]
- Updated dependencies [542d1ebc]
- Updated dependencies [39b20797]
- Updated dependencies [02161d41]
  - @bamboocss/token-dictionary@0.14.0
  - @bamboocss/generator@0.14.0
  - @bamboocss/types@0.14.0
  - @bamboocss/core@0.14.0
  - @bamboocss/parser@0.14.0
  - @bamboocss/config@0.14.0
  - @bamboocss/error@0.14.0
  - @bamboocss/extractor@0.14.0
  - @bamboocss/is-valid-prop@0.14.0
  - @bamboocss/logger@0.14.0
  - @bamboocss/shared@0.14.0

## 0.13.1

### Patch Changes

- Updated dependencies [a5d7d514]
- Updated dependencies [577dcb9d]
- Updated dependencies [192d5e49]
- Updated dependencies [d0fbc7cc]
  - @bamboocss/generator@0.13.1
  - @bamboocss/parser@0.13.1
  - @bamboocss/error@0.13.1
  - @bamboocss/config@0.13.1
  - @bamboocss/core@0.13.1
  - @bamboocss/extractor@0.13.1
  - @bamboocss/is-valid-prop@0.13.1
  - @bamboocss/logger@0.13.1
  - @bamboocss/shared@0.13.1
  - @bamboocss/token-dictionary@0.13.1
  - @bamboocss/types@0.13.1

## 0.13.0

### Patch Changes

- Updated dependencies [04b5fd6c]
- Updated dependencies [a9690110]
- Updated dependencies [32ceac3f]
  - @bamboocss/core@0.13.0
  - @bamboocss/generator@0.13.0
  - @bamboocss/parser@0.13.0
  - @bamboocss/config@0.13.0
  - @bamboocss/error@0.13.0
  - @bamboocss/extractor@0.13.0
  - @bamboocss/is-valid-prop@0.13.0
  - @bamboocss/logger@0.13.0
  - @bamboocss/shared@0.13.0
  - @bamboocss/token-dictionary@0.13.0
  - @bamboocss/types@0.13.0

## 0.12.2

### Patch Changes

- Updated dependencies [6588c8e0]
- Updated dependencies [36fdff89]
  - @bamboocss/generator@0.12.2
  - @bamboocss/parser@0.12.2
  - @bamboocss/config@0.12.2
  - @bamboocss/core@0.12.2
  - @bamboocss/error@0.12.2
  - @bamboocss/extractor@0.12.2
  - @bamboocss/is-valid-prop@0.12.2
  - @bamboocss/logger@0.12.2
  - @bamboocss/shared@0.12.2
  - @bamboocss/token-dictionary@0.12.2
  - @bamboocss/types@0.12.2

## 0.12.1

### Patch Changes

- Updated dependencies [599fbc1a]
  - @bamboocss/generator@0.12.1
  - @bamboocss/parser@0.12.1
  - @bamboocss/config@0.12.1
  - @bamboocss/core@0.12.1
  - @bamboocss/error@0.12.1
  - @bamboocss/extractor@0.12.1
  - @bamboocss/is-valid-prop@0.12.1
  - @bamboocss/logger@0.12.1
  - @bamboocss/shared@0.12.1
  - @bamboocss/token-dictionary@0.12.1
  - @bamboocss/types@0.12.1

## 0.12.0

### Patch Changes

- Updated dependencies [a41515de]
- Updated dependencies [bf2ff391]
- Updated dependencies [ad1518b8]
  - @bamboocss/generator@0.12.0
  - @bamboocss/parser@0.12.0
  - @bamboocss/config@0.12.0
  - @bamboocss/core@0.12.0
  - @bamboocss/token-dictionary@0.12.0
  - @bamboocss/error@0.12.0
  - @bamboocss/extractor@0.12.0
  - @bamboocss/is-valid-prop@0.12.0
  - @bamboocss/logger@0.12.0
  - @bamboocss/shared@0.12.0
  - @bamboocss/types@0.12.0

## 0.11.1

### Patch Changes

- 23b516f4: Make layers customizable
- Updated dependencies [c07e1beb]
- Updated dependencies [dfb3f85f]
- Updated dependencies [23b516f4]
  - @bamboocss/generator@0.11.1
  - @bamboocss/shared@0.11.1
  - @bamboocss/is-valid-prop@0.11.1
  - @bamboocss/types@0.11.1
  - @bamboocss/core@0.11.1
  - @bamboocss/parser@0.11.1
  - @bamboocss/token-dictionary@0.11.1
  - @bamboocss/config@0.11.1
  - @bamboocss/error@0.11.1
  - @bamboocss/extractor@0.11.1
  - @bamboocss/logger@0.11.1

## 0.11.0

### Patch Changes

- cde9702e: Add an optional `glob` argument that overrides the config.include on the `bamboo cssgen` CLI command.
- Updated dependencies [dead08a2]
- Updated dependencies [5b95caf5]
- Updated dependencies [39b80b49]
- Updated dependencies [1dc788bd]
  - @bamboocss/config@0.11.0
  - @bamboocss/generator@0.11.0
  - @bamboocss/types@0.11.0
  - @bamboocss/parser@0.11.0
  - @bamboocss/core@0.11.0
  - @bamboocss/token-dictionary@0.11.0
  - @bamboocss/error@0.11.0
  - @bamboocss/extractor@0.11.0
  - @bamboocss/is-valid-prop@0.11.0
  - @bamboocss/logger@0.11.0
  - @bamboocss/shared@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [24e783b3]
- Updated dependencies [9d4aa918]
- Updated dependencies [2d2a42da]
- Updated dependencies [386e5098]
- Updated dependencies [6d4eaa68]
- Updated dependencies [a669f4d5]
  - @bamboocss/is-valid-prop@0.10.0
  - @bamboocss/generator@0.10.0
  - @bamboocss/shared@0.10.0
  - @bamboocss/types@0.10.0
  - @bamboocss/token-dictionary@0.10.0
  - @bamboocss/core@0.10.0
  - @bamboocss/parser@0.10.0
  - @bamboocss/config@0.10.0
  - @bamboocss/error@0.10.0
  - @bamboocss/extractor@0.10.0
  - @bamboocss/logger@0.10.0

## 0.9.0

### Patch Changes

- f10e706a: Fix PostCSS edge-case where the config file is not in the app root
- Updated dependencies [c08de87f]
- Updated dependencies [3269b411]
  - @bamboocss/generator@0.9.0
  - @bamboocss/parser@0.9.0
  - @bamboocss/types@0.9.0
  - @bamboocss/core@0.9.0
  - @bamboocss/extractor@0.9.0
  - @bamboocss/config@0.9.0
  - @bamboocss/token-dictionary@0.9.0
  - @bamboocss/error@0.9.0
  - @bamboocss/is-valid-prop@0.9.0
  - @bamboocss/logger@0.9.0
  - @bamboocss/shared@0.9.0

## 0.8.0

### Patch Changes

- 5d1d376b: Adding missing comma for generated bamboo config
- be0ad578: Fix parser issue with TS path mappings
- 78612d7f: Fix node evaluation in extractor process (can happen when using a BinaryExpression, simple CallExpression or
  conditions)
- Updated dependencies [3f1e7e32]
- Updated dependencies [fb449016]
- Updated dependencies [ac078416]
- Updated dependencies [e1f6318a]
- Updated dependencies [be0ad578]
- Updated dependencies [b75905d8]
- Updated dependencies [78612d7f]
- Updated dependencies [9ddf258b]
- Updated dependencies [0520ba83]
- Updated dependencies [156b6bde]
  - @bamboocss/generator@0.8.0
  - @bamboocss/core@0.8.0
  - @bamboocss/extractor@0.8.0
  - @bamboocss/parser@0.8.0
  - @bamboocss/token-dictionary@0.8.0
  - @bamboocss/config@0.8.0
  - @bamboocss/types@0.8.0
  - @bamboocss/error@0.8.0
  - @bamboocss/is-valid-prop@0.8.0
  - @bamboocss/logger@0.8.0
  - @bamboocss/shared@0.8.0

## 0.7.0

### Patch Changes

- f4bb0576: Fix postcss issue where `@layer reset, base, tokens, recipes, utilities` check was too strict
- d8ebaf2f: Fix issue where hot module reloading is inconsistent in the PostCSS plugin when external files are changed
- 4ff7ddea: Fix issue where hot module reloading is inconsistent in the PostCSS plugin when another internal package is
  changed
- Updated dependencies [16cd3764]
- Updated dependencies [f2abf34d]
- Updated dependencies [f59154fb]
- Updated dependencies [a9c189b7]
- Updated dependencies [7bc69e4b]
- Updated dependencies [1a05c4bb]
  - @bamboocss/parser@0.7.0
  - @bamboocss/extractor@0.7.0
  - @bamboocss/shared@0.7.0
  - @bamboocss/generator@0.7.0
  - @bamboocss/types@0.7.0
  - @bamboocss/config@0.7.0
  - @bamboocss/core@0.7.0
  - @bamboocss/token-dictionary@0.7.0
  - @bamboocss/error@0.7.0
  - @bamboocss/is-valid-prop@0.7.0
  - @bamboocss/logger@0.7.0

## 0.6.0

### Patch Changes

- 032c152a: Fix issue where `bamboo cssgen --outfile` doesn't extract files to chunks before bundling them into the css
  out file
- Updated dependencies [cd912f35]
- Updated dependencies [dc4e80f7]
- Updated dependencies [12c900ee]
- Updated dependencies [21295f2e]
- Updated dependencies [5bd88c41]
- Updated dependencies [ef1dd676]
- Updated dependencies [b50675ca]
  - @bamboocss/generator@0.6.0
  - @bamboocss/core@0.6.0
  - @bamboocss/extractor@0.6.0
  - @bamboocss/parser@0.6.0
  - @bamboocss/config@0.6.0
  - @bamboocss/types@0.6.0
  - @bamboocss/token-dictionary@0.6.0
  - @bamboocss/error@0.6.0
  - @bamboocss/is-valid-prop@0.6.0
  - @bamboocss/logger@0.6.0
  - @bamboocss/shared@0.6.0

## 0.5.1

### Patch Changes

- 5b09ab3b: Add support for `--outfile` flag in the `cssgen` command.

  ```bash
  bamboo cssgen --outfile dist/styles.css
  ```

- 78ed6ed4: Fix issue where using a nested outdir like `src/styled-system` with a baseUrl like `./src` would result on
  parser NOT matching imports like `import { container } from "styled-system/patterns";` cause it would expect the full
  path `src/styled-system`
- e48b130a: - Remove `stack` from `box.toJSON()` so that generated JSON files have less noise, mostly useful to get make
  the `bamboo debug` command easier to read
  - Also use the `ParserResult.toJSON()` method on `bamboo debug` command for the same reason

  instead of:

  ```json
  [
    {
      "type": "map",
      "value": {
        "padding": {
          "type": "literal",
          "value": "25px",
          "node": "StringLiteral",
          "stack": [
            "CallExpression",
            "ObjectLiteralExpression",
            "PropertyAssignment",
            "Identifier",
            "Identifier",
            "VariableDeclaration",
            "StringLiteral"
          ],
          "line": 10,
          "column": 20
        },
        "fontSize": {
          "type": "literal",
          "value": "2xl",
          "node": "StringLiteral",
          "stack": [
            "CallExpression",
            "ObjectLiteralExpression",
            "PropertyAssignment",
            "ConditionalExpression"
          ],
          "line": 11,
          "column": 67
        }
      },
      "node": "CallExpression",
      "stack": [
        "CallExpression",
        "ObjectLiteralExpression"
      ],
      "line": 11,
      "column": 21
    },
  ```

  we now have:

  ```json
  {
    "css": [
      {
        "type": "object",
        "name": "css",
        "box": {
          "type": "map",
          "value": {},
          "node": "CallExpression",
          "line": 15,
          "column": 27
        },
        "data": [
          {
            "alignItems": "center",
            "backgroundColor": "white",
            "border": "1px solid black",
            "borderRadius": "8px",
            "display": "flex",
            "gap": "16px",
            "p": "8px",
            "pr": "16px"
          }
        ]
      }
    ],
    "cva": [],
    "recipe": {
      "checkboxRoot": [
        {
          "type": "recipe",
          "name": "checkboxRoot",
          "box": {
            "type": "map",
            "value": {},
            "node": "CallExpression",
            "line": 38,
            "column": 47
          },
          "data": [
            {}
          ]
        }
      ],
  ```

- 1a2c0e2b: Fix `bamboo.config.xxx` file dependencies detection when using the builder (= with PostCSS or with the
  VSCode extension). It will now also properly resolve tsconfig path aliases.
- Updated dependencies [6f03ead3]
- Updated dependencies [8c670d60]
- Updated dependencies [33198907]
- Updated dependencies [53fb0708]
- Updated dependencies [c0335cf4]
- Updated dependencies [762fd0c9]
- Updated dependencies [f9247e52]
- Updated dependencies [1ed239cd]
- Updated dependencies [09ebaf2e]
- Updated dependencies [78ed6ed4]
- Updated dependencies [e48b130a]
- Updated dependencies [1a2c0e2b]
- Updated dependencies [b8f8c2a6]
- Updated dependencies [a3d760ce]
- Updated dependencies [d9bc63e7]
  - @bamboocss/extractor@0.5.1
  - @bamboocss/types@0.5.1
  - @bamboocss/config@0.5.1
  - @bamboocss/generator@0.5.1
  - @bamboocss/shared@0.5.1
  - @bamboocss/logger@0.5.1
  - @bamboocss/core@0.5.1
  - @bamboocss/parser@0.5.1
  - @bamboocss/token-dictionary@0.5.1
  - @bamboocss/error@0.5.1
  - @bamboocss/is-valid-prop@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies [60df9bd1]
- Updated dependencies [30f41e01]
- Updated dependencies [ead9eaa3]
  - @bamboocss/shared@0.5.0
  - @bamboocss/parser@0.5.0
  - @bamboocss/extractor@0.5.0
  - @bamboocss/generator@0.5.0
  - @bamboocss/types@0.5.0
  - @bamboocss/core@0.5.0
  - @bamboocss/token-dictionary@0.5.0
  - @bamboocss/config@0.5.0
  - @bamboocss/error@0.5.0
  - @bamboocss/is-valid-prop@0.5.0
  - @bamboocss/logger@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [8991b1e4]
- Updated dependencies [2a1e9386]
- Updated dependencies [54a8913c]
- Updated dependencies [c7b42325]
- Updated dependencies [a48e5b00]
- Updated dependencies [5b344b9c]
  - @bamboocss/parser@0.4.0
  - @bamboocss/core@0.4.0
  - @bamboocss/is-valid-prop@0.4.0
  - @bamboocss/generator@0.4.0
  - @bamboocss/types@0.4.0
  - @bamboocss/config@0.4.0
  - @bamboocss/token-dictionary@0.4.0
  - @bamboocss/error@0.4.0
  - @bamboocss/extractor@0.4.0
  - @bamboocss/logger@0.4.0
  - @bamboocss/shared@0.4.0

## 0.3.2

### Patch Changes

- Updated dependencies [9822d79a]
  - @bamboocss/config@0.3.2
  - @bamboocss/core@0.3.2
  - @bamboocss/error@0.3.2
  - @bamboocss/extractor@0.3.2
  - @bamboocss/generator@0.3.2
  - @bamboocss/is-valid-prop@0.3.2
  - @bamboocss/logger@0.3.2
  - @bamboocss/parser@0.3.2
  - @bamboocss/shared@0.3.2
  - @bamboocss/token-dictionary@0.3.2
  - @bamboocss/types@0.3.2

## 0.3.1

### Patch Changes

- efd79d83: Baseline release for the launch
- Updated dependencies [efd79d83]
  - @bamboocss/config@0.3.1
  - @bamboocss/core@0.3.1
  - @bamboocss/error@0.3.1
  - @bamboocss/extractor@0.3.1
  - @bamboocss/generator@0.3.1
  - @bamboocss/is-valid-prop@0.3.1
  - @bamboocss/logger@0.3.1
  - @bamboocss/parser@0.3.1
  - @bamboocss/shared@0.3.1
  - @bamboocss/token-dictionary@0.3.1
  - @bamboocss/types@0.3.1

## 0.3.0

### Patch Changes

- b8ab0868: Fix white space when updating the `.gitignore` file
- Updated dependencies [6d81ee9e]
  - @bamboocss/generator@0.3.0
  - @bamboocss/parser@0.3.0
  - @bamboocss/types@0.3.0
  - @bamboocss/config@0.3.0
  - @bamboocss/core@0.3.0
  - @bamboocss/token-dictionary@0.3.0
  - @bamboocss/error@0.3.0
  - @bamboocss/extractor@0.3.0
  - @bamboocss/is-valid-prop@0.3.0
  - @bamboocss/logger@0.3.0
  - @bamboocss/shared@0.3.0

## 0.0.2

### Patch Changes

- fb40fff2: Initial release of all packages
  - Internal AST parser for TS and TSX
  - Support for defining presets in config
  - Support for design tokens (core and semantic)
  - Add `outExtension` key to config to allow file extension options for generated javascript. `.js` or `.mjs`
  - Add `jsxElement` option to patterns, to allow specifying the jsx element rendered by the patterns.

- Updated dependencies [c308e8be]
- Updated dependencies [fb40fff2]
  - @bamboocss/config@0.0.2
  - @bamboocss/types@0.0.2
  - @bamboocss/core@0.0.2
  - @bamboocss/error@0.0.2
  - @bamboocss/extractor@0.0.2
  - @bamboocss/generator@0.0.2
  - @bamboocss/is-valid-prop@0.0.2
  - @bamboocss/logger@0.0.2
  - @bamboocss/parser@0.0.2
  - @bamboocss/shared@0.0.2
  - @bamboocss/token-dictionary@0.0.2

* path.join('-'), }) }, }, })

````

## `utility:created`

This hook is called when the internal classname engine has been created. You can override the default `toHash` function
used when `config.hash` is set to `true`

```ts
export default defineConfig({
  // ...
  hooks: {
    'utility:created': ({ configure }) => {
      configure({
        toHash: (paths, toHash) => {
          const stringConds = paths.join(':')
          const splitConds = stringConds.split('_')
          const hashConds = splitConds.map(toHash)
          return hashConds.join('_')
        },
      })
    },
  },
})
````

## `codegen:prepare`

This hook is called right before writing the codegen files to disk. You can use this hook to tweak the codegen files

```ts
export default defineConfig({
  // ...
  hooks: {
    'codegen:prepare': ({ artifacts, changed }) => {
      // do something with the emitted js/d.ts files
    },
  },
})
```

- d5977c24: - Add a `--logfile` flag to the `bamboo`, `bamboo codegen`, `bamboo cssgen` and `bamboo debug` commands.
  - Add a `logfile` option to the postcss plugin

  Logs will be streamed to the file specified by the `--logfile` flag or the `logfile` option. This is useful for
  debugging issues that occur during the build process.

  ```sh
  bamboo --logfile ./logs/bamboo.log
  ```

  ```js
  module.exports = {
    plugins: {
      '@bamboocss/dev/postcss': {
        logfile: './logs/bamboo.log',
      },
    },
  }
  ```

- Updated dependencies [0dd45b6a]
- Updated dependencies [74485ef1]
- Updated dependencies [ab32d1d7]
- Updated dependencies [ab32d1d7]
- Updated dependencies [49c760cd]
- Updated dependencies [d5977c24]
  - @bamboocss/config@0.30.0
  - @bamboocss/types@0.30.0
  - @bamboocss/token-dictionary@0.30.0
  - @bamboocss/generator@0.30.0
  - @bamboocss/shared@0.30.0
  - @bamboocss/core@0.30.0
  - @bamboocss/logger@0.30.0
  - @bamboocss/parser@0.30.0
  - @bamboocss/extractor@0.30.0

## 0.29.1

### Patch Changes

- a5c75607: Fix an issue (introduced in v0.29) with `bamboo init` and add an assert on the new `colorMix` utility
  function
- Updated dependencies [a5c75607]
  - @bamboocss/core@0.29.1
  - @bamboocss/generator@0.29.1
  - @bamboocss/parser@0.29.1
  - @bamboocss/config@0.29.1
  - @bamboocss/extractor@0.29.1
  - @bamboocss/logger@0.29.1
  - @bamboocss/shared@0.29.1
  - @bamboocss/token-dictionary@0.29.1
  - @bamboocss/types@0.29.1

## 0.29.0

### Minor Changes

- a2fb5cc6: - Add support for explicitly specifying config related files that should trigger a context reload on change.

  > We automatically track the config file and (transitive) files imported by the config file as much as possible, but
  > sometimes we might miss some. You can use this option as a workaround for those edge cases.

  Set the `dependencies` option in `bamboo.config.ts` to a glob or list of files.

  ```ts
  export default defineConfig({
    // ...
    dependencies: ['path/to/files/**.ts'],
  })
  ```

  - Invoke `config:change` hook in more situations (when the `--watch` flag is passed to `bamboo codegen`,
    `bamboo cssgen`, `bamboo ship`)

  - Watch for more config options paths changes, so that the related artifacts will be regenerated a bit more reliably
    (ex: updating the `config.hooks` will now trigger a full regeneration of `styled-system`)

### Patch Changes

- Updated dependencies [5fcdeb75]
- Updated dependencies [7c7340ec]
- Updated dependencies [f778d3e5]
- Updated dependencies [2e32794d]
- Updated dependencies [ea3f5548]
- Updated dependencies [250b4d11]
- Updated dependencies [a2fb5cc6]
  - @bamboocss/types@0.29.0
  - @bamboocss/core@0.29.0
  - @bamboocss/token-dictionary@0.29.0
  - @bamboocss/parser@0.29.0
  - @bamboocss/generator@0.29.0
  - @bamboocss/config@0.29.0
  - @bamboocss/extractor@0.29.0
  - @bamboocss/logger@0.29.0
  - @bamboocss/shared@0.29.0

## 0.28.0

### Minor Changes

- f58f6df2: Refactor `config.hooks` to be much more powerful, you can now:
  - Tweak the config after it has been resolved (after presets are loaded and merged), this could be used to dynamically
    load all `recipes` from a folder
  - Transform a source file's content before parsing it, this could be used to transform the file content to a
    `tsx`-friendly syntax so that Bamboo's parser can parse it.
  - Implement your own parser logic and add the extracted results to the classic Bamboo pipeline, this could be used to
    parse style usage from any template language
  - Tweak the CSS content for any `@layer` or even right before it's written to disk (if using the CLI) or injected
    through the postcss plugin, allowing all kinds of customizations like removing the unused CSS variables, etc.
  - React to any config change or after the codegen step (your outdir, the `styled-system` folder) have been generated

  See the list of available `config.hooks` here:

  ```ts
  export interface BambooHooks {
    /**
     * Called when the config is resolved, after all the presets are loaded and merged.
     * This is the first hook called, you can use it to tweak the config before the context is created.
     */
    'config:resolved': (args: { conf: LoadConfigResult }) => MaybeAsyncReturn
    /**
     * Called when the Bamboo context has been created and the API is ready to be used.
     */
    'context:created': (args: { ctx: ApiInterface; logger: LoggerInterface }) => void
    /**
     * Called when the config file or one of its dependencies (imports) has changed.
     */
    'config:change': (args: { config: UserConfig }) => MaybeAsyncReturn
    /**
     * Called after reading the file content but before parsing it.
     * You can use this hook to transform the file content to a tsx-friendly syntax so that Bamboo's parser can parse it.
     * You can also use this hook to parse the file's content on your side using a custom parser, in this case you don't have to return anything.
     */
    'parser:before': (args: { filePath: string; content: string }) => string | void
    /**
     * Called after the file styles are extracted and processed into the resulting ParserResult object.
     * You can also use this hook to add your own extraction results from your custom parser to the ParserResult object.
     */
    'parser:after': (args: { filePath: string; result: ParserResultInterface | undefined }) => void
    /**
     * Called after the codegen is completed
     */
    'codegen:done': () => MaybeAsyncReturn
    /**
     * Called right before adding the design-system CSS (global, static, preflight, tokens, keyframes) to the final CSS
     * Called right before writing/injecting the final CSS (styles.css) that contains the design-system CSS and the parser CSS
     * You can use it to tweak the CSS content before it's written to disk or injected through the postcss plugin.
     */
    'cssgen:done': (args: {
      artifact: 'global' | 'static' | 'reset' | 'tokens' | 'keyframes' | 'styles.css'
      content: string
    }) => string | void
  }
  ```

### Patch Changes

- f255342f: Add a `--cpu-prof` flag to `bamboo`, `bamboo cssgen`, `bamboo codegen` and `bamboo debug` commands This is
  useful for debugging performance issues in `bamboo` itself. This will generate a
  `bamboo-{command}-{timestamp}.cpuprofile` file in the current working directory, which can be opened in tools like
  [Speedscope](https://www.speedscope.app/)

  This is mostly intended for maintainers or can be asked by maintainers to help debug issues.

- Updated dependencies [f58f6df2]
- Updated dependencies [e463ce0e]
- Updated dependencies [77cab9fe]
- Updated dependencies [770c7aa4]
- Updated dependencies [1edadf30]
- Updated dependencies [d4fa5de9]
- Updated dependencies [9d000dcd]
- Updated dependencies [6d7e7b07]
  - @bamboocss/generator@0.28.0
  - @bamboocss/config@0.28.0
  - @bamboocss/parser@0.28.0
  - @bamboocss/types@0.28.0
  - @bamboocss/core@0.28.0
  - @bamboocss/shared@0.28.0
  - @bamboocss/token-dictionary@0.28.0
  - @bamboocss/error@0.28.0
  - @bamboocss/extractor@0.28.0
  - @bamboocss/logger@0.28.0

## 0.27.3

### Patch Changes

- 1ed4df77: Fix issue where HMR doesn't work when tsconfig paths is used.
- 39d10c79: Fix `prettier` parser warning in bamboo config setup.
- Updated dependencies [1ed4df77]
  - @bamboocss/types@0.27.3
  - @bamboocss/core@0.27.3
  - @bamboocss/config@0.27.3
  - @bamboocss/generator@0.27.3
  - @bamboocss/parser@0.27.3
  - @bamboocss/token-dictionary@0.27.3
  - @bamboocss/error@0.27.3
  - @bamboocss/extractor@0.27.3
  - @bamboocss/logger@0.27.3
  - @bamboocss/shared@0.27.3

## 0.27.2

### Patch Changes

- bfa8b1ee: Switch back to `node:path` from `pathe` to resolve issues with windows path in PostCSS + Webpack set up
  - @bamboocss/config@0.27.2
  - @bamboocss/core@0.27.2
  - @bamboocss/error@0.27.2
  - @bamboocss/extractor@0.27.2
  - @bamboocss/generator@0.27.2
  - @bamboocss/logger@0.27.2
  - @bamboocss/parser@0.27.2
  - @bamboocss/shared@0.27.2
  - @bamboocss/token-dictionary@0.27.2
  - @bamboocss/types@0.27.2

## 0.27.1

### Patch Changes

- ee9341db: Fix issue in windows environments where HMR doesn't work in webpack projects.
- Updated dependencies [ee9341db]
  - @bamboocss/types@0.27.1
  - @bamboocss/config@0.27.1
  - @bamboocss/core@0.27.1
  - @bamboocss/generator@0.27.1
  - @bamboocss/parser@0.27.1
  - @bamboocss/token-dictionary@0.27.1
  - @bamboocss/error@0.27.1
  - @bamboocss/extractor@0.27.1
  - @bamboocss/logger@0.27.1
  - @bamboocss/shared@0.27.1

## 0.27.0

### Minor Changes

- 84304901: Improve performance, mostly for the CSS generation by removing a lot of `postcss` usage (and plugins).

  ## Public changes:
  - Introduce a new `config.lightningcss` option to use `lightningcss` (currently disabled by default) instead of
    `postcss`.
  - Add a new `config.browserslist` option to configure the browserslist used by `lightningcss`.
  - Add a `--lightningcss` flag to the `bamboo` and `bamboo cssgen` command to use `lightningcss` instead of `postcss`
    for this run.

  ## Internal changes:
  - `markImportant` fn from JS instead of walking through postcss AST nodes
  - use a fork of `stitches` `stringify` function instead of `postcss-css-in-js` to write the CSS string from a JS
    object
  - only compute once `TokenDictionary` properties
  - refactor `serializeStyle` to use the same code path as the rest of the pipeline with `StyleEncoder` / `StyleDecoder`
    and rename it to `transformStyles` to better convey what it does

### Patch Changes

- Updated dependencies [dce0b3b2]
- Updated dependencies [84304901]
- Updated dependencies [bee3ec85]
- Updated dependencies [74ac0d9d]
- Updated dependencies [c9195a4e]
  - @bamboocss/generator@0.27.0
  - @bamboocss/token-dictionary@0.27.0
  - @bamboocss/extractor@0.27.0
  - @bamboocss/config@0.27.0
  - @bamboocss/logger@0.27.0
  - @bamboocss/parser@0.27.0
  - @bamboocss/shared@0.27.0
  - @bamboocss/error@0.27.0
  - @bamboocss/types@0.27.0
  - @bamboocss/core@0.27.0

## 0.26.2

### Patch Changes

- @bamboocss/config@0.26.2
- @bamboocss/parser@0.26.2
- @bamboocss/core@0.26.2
- @bamboocss/error@0.26.2
- @bamboocss/extractor@0.26.2
- @bamboocss/generator@0.26.2
- @bamboocss/logger@0.26.2
- @bamboocss/shared@0.26.2
- @bamboocss/token-dictionary@0.26.2
- @bamboocss/types@0.26.2

## 0.26.1

### Patch Changes

- Updated dependencies [6de4c737]
  - @bamboocss/generator@0.26.1
  - @bamboocss/parser@0.26.1
  - @bamboocss/config@0.26.1
  - @bamboocss/core@0.26.1
  - @bamboocss/error@0.26.1
  - @bamboocss/extractor@0.26.1
  - @bamboocss/logger@0.26.1
  - @bamboocss/shared@0.26.1
  - @bamboocss/token-dictionary@0.26.1
  - @bamboocss/types@0.26.1

## 0.26.0

### Minor Changes

- 1bd7fbb7: Fix `@bamboocss/postcss` plugin regression when the entry CSS file (with `@layer` rules order) contains
  user-defined rules, those user-defined rules would not be reloaded correctly after being changed.

### Patch Changes

- 1bd7fbb7: Fix an edge-case for when the `config.outdir` would not be set in the `bamboo.config`

  Internal details: The `outdir` would not have any value after a config change due to the fallback being set in the
  initial config resolving code path but not in context reloading code path, moving it inside the config loading
  function fixes this issue.

- Updated dependencies [a179d74f]
- Updated dependencies [657ca5da]
- Updated dependencies [b5cf6ee6]
- Updated dependencies [58df7d74]
- Updated dependencies [14033e00]
- Updated dependencies [1bd7fbb7]
- Updated dependencies [d420c676]
  - @bamboocss/generator@0.26.0
  - @bamboocss/shared@0.26.0
  - @bamboocss/types@0.26.0
  - @bamboocss/core@0.26.0
  - @bamboocss/config@0.26.0
  - @bamboocss/parser@0.26.0
  - @bamboocss/token-dictionary@0.26.0
  - @bamboocss/error@0.26.0
  - @bamboocss/extractor@0.26.0
  - @bamboocss/logger@0.26.0

## 0.25.0

### Patch Changes

- bc154358: Fix config dependencies detection by re-introducing the file tracing utility
- Updated dependencies [59fd291c]
- Updated dependencies [de282f60]
- Updated dependencies [de282f60]
  - @bamboocss/generator@0.25.0
  - @bamboocss/types@0.25.0
  - @bamboocss/core@0.25.0
  - @bamboocss/token-dictionary@0.25.0
  - @bamboocss/parser@0.25.0
  - @bamboocss/config@0.25.0
  - @bamboocss/error@0.25.0
  - @bamboocss/extractor@0.25.0
  - @bamboocss/logger@0.25.0
  - @bamboocss/shared@0.25.0

## 0.24.2

### Patch Changes

- Updated dependencies [71e82a4e]
- Updated dependencies [61ebf3d2]
  - @bamboocss/shared@0.24.2
  - @bamboocss/types@0.24.2
  - @bamboocss/core@0.24.2
  - @bamboocss/config@0.24.2
  - @bamboocss/generator@0.24.2
  - @bamboocss/parser@0.24.2
  - @bamboocss/token-dictionary@0.24.2
  - @bamboocss/error@0.24.2
  - @bamboocss/extractor@0.24.2
  - @bamboocss/logger@0.24.2

## 0.24.1

### Patch Changes

- 10e74428: - Fix an issue with the `@bamboocss/postcss` (and therefore `@bamboocss/astro`) where the initial @layer CSS
  wasn't applied correctly
  - Fix an issue with `staticCss` where it was only generated when it was included in the config (we can generate it
    through the config recipes)
- Updated dependencies [10e74428]
  - @bamboocss/generator@0.24.1
  - @bamboocss/parser@0.24.1
  - @bamboocss/config@0.24.1
  - @bamboocss/core@0.24.1
  - @bamboocss/error@0.24.1
  - @bamboocss/extractor@0.24.1
  - @bamboocss/logger@0.24.1
  - @bamboocss/shared@0.24.1
  - @bamboocss/token-dictionary@0.24.1
  - @bamboocss/types@0.24.1

## 0.24.0

### Minor Changes

- 63b3f1f2: - Boost style extraction performance by moving more work away from postcss
  - Using a hashing strategy, the compiler only computes styles/classname once per style object and prop-value-condition
    pair
  - Fix regression in previous implementation that increased memory usage per extraction, leading to slower performance
    over time

### Patch Changes

- Updated dependencies [63b3f1f2]
- Updated dependencies [f6881022]
  - @bamboocss/core@0.24.0
  - @bamboocss/generator@0.24.0
  - @bamboocss/parser@0.24.0
  - @bamboocss/types@0.24.0
  - @bamboocss/config@0.24.0
  - @bamboocss/token-dictionary@0.24.0
  - @bamboocss/error@0.24.0
  - @bamboocss/extractor@0.24.0
  - @bamboocss/logger@0.24.0
  - @bamboocss/shared@0.24.0

## 0.23.0

### Patch Changes

- 1ea7459c: Fix performance issue where process could get slower due to postcss rules held in memory.
- 383b6d1b: Fix an issue with the postcss plugin when a config change sometimes didn't trigger files extraction
- 840ed66b: Fix an issue with config change detection when using a custom `config.slotRecipes[xxx].jsx` array
- Updated dependencies [d30b1737]
- Updated dependencies [1ea7459c]
- Updated dependencies [80ada336]
- Updated dependencies [b01eb049]
- Updated dependencies [a3b6ed5f]
- Updated dependencies [bd552b1f]
- Updated dependencies [840ed66b]
  - @bamboocss/generator@0.23.0
  - @bamboocss/core@0.23.0
  - @bamboocss/parser@0.23.0
  - @bamboocss/logger@0.23.0
  - @bamboocss/config@0.23.0
  - @bamboocss/error@0.23.0
  - @bamboocss/extractor@0.23.0
  - @bamboocss/is-valid-prop@0.23.0
  - @bamboocss/shared@0.23.0
  - @bamboocss/token-dictionary@0.23.0
  - @bamboocss/types@0.23.0

## 0.22.1

### Patch Changes

- Updated dependencies [8f4ce97c]
- Updated dependencies [647f05c9]
- Updated dependencies [647f05c9]
  - @bamboocss/generator@0.22.1
  - @bamboocss/types@0.22.1
  - @bamboocss/parser@0.22.1
  - @bamboocss/shared@0.22.1
  - @bamboocss/config@0.22.1
  - @bamboocss/core@0.22.1
  - @bamboocss/token-dictionary@0.22.1
  - @bamboocss/error@0.22.1
  - @bamboocss/extractor@0.22.1
  - @bamboocss/is-valid-prop@0.22.1
  - @bamboocss/logger@0.22.1

## 0.22.0

### Patch Changes

- a2f6c2c8: Fix potential cross-platform issues with path resolving by using `pathe` instead of `path`
- 11753fea: Improve initial css extraction time by at least 5x 🚀

  Initial extraction time can get slow when using static CSS with lots of recipes or parsing a lot of files.

  **Scenarios**
  - Park UI went from 3500ms to 580ms (6x faster)
  - Bamboo Website went from 2900ms to 208ms (14x faster)

  **Potential Breaking Change**

  If you use `hooks` in your `bamboo.config` file to listen for when css is extracted, we no longer return the `css`
  string for performance reasons. We might reconsider this in the future.

- Updated dependencies [526c6e34]
- Updated dependencies [8db47ec6]
- Updated dependencies [9c0d3f8f]
- Updated dependencies [11753fea]
- Updated dependencies [c95c40bd]
- Updated dependencies [e83afef0]
  - @bamboocss/types@0.22.0
  - @bamboocss/generator@0.22.0
  - @bamboocss/shared@0.22.0
  - @bamboocss/core@0.22.0
  - @bamboocss/config@0.22.0
  - @bamboocss/parser@0.22.0
  - @bamboocss/token-dictionary@0.22.0
  - @bamboocss/error@0.22.0
  - @bamboocss/extractor@0.22.0
  - @bamboocss/is-valid-prop@0.22.0
  - @bamboocss/logger@0.22.0

## 0.21.0

### Patch Changes

- 7f846be2: Add `configPath` and `cwd` options in the `@bamboocss/astro` integration just like in the
  `@bamboocss/postcss`

  This can be useful with Nx monorepos where the `bamboo.config.ts` is not in the root of the project.

- Updated dependencies [1464460f]
- Updated dependencies [788aaba3]
- Updated dependencies [26e6051a]
- Updated dependencies [5b061615]
- Updated dependencies [d81dcbe6]
- Updated dependencies [105f74ce]
- Updated dependencies [052283c2]
  - @bamboocss/extractor@0.21.0
  - @bamboocss/core@0.21.0
  - @bamboocss/generator@0.21.0
  - @bamboocss/shared@0.21.0
  - @bamboocss/types@0.21.0
  - @bamboocss/parser@0.21.0
  - @bamboocss/config@0.21.0
  - @bamboocss/token-dictionary@0.21.0
  - @bamboocss/error@0.21.0
  - @bamboocss/is-valid-prop@0.21.0
  - @bamboocss/logger@0.21.0

## 0.20.1

### Patch Changes

- @bamboocss/config@0.20.1
- @bamboocss/parser@0.20.1
- @bamboocss/core@0.20.1
- @bamboocss/generator@0.20.1
- @bamboocss/token-dictionary@0.20.1
- @bamboocss/error@0.20.1
- @bamboocss/extractor@0.20.1
- @bamboocss/is-valid-prop@0.20.1
- @bamboocss/logger@0.20.1
- @bamboocss/shared@0.20.1
- @bamboocss/types@0.20.1

## 0.20.0

### Patch Changes

- 24ee49a5: - Add support for granular config change detection
  - Improve the `codegen` experience by only rewriting files affecteds by a config change
- Updated dependencies [e4fdc64a]
- Updated dependencies [24ee49a5]
- Updated dependencies [4ba982f3]
- Updated dependencies [904aec7b]
  - @bamboocss/generator@0.20.0
  - @bamboocss/config@0.20.0
  - @bamboocss/parser@0.20.0
  - @bamboocss/types@0.20.0
  - @bamboocss/core@0.20.0
  - @bamboocss/token-dictionary@0.20.0
  - @bamboocss/error@0.20.0
  - @bamboocss/extractor@0.20.0
  - @bamboocss/is-valid-prop@0.20.0
  - @bamboocss/logger@0.20.0
  - @bamboocss/shared@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [61831040]
- Updated dependencies [92a7fbe5]
- Updated dependencies [89f86923]
- Updated dependencies [402afbee]
- Updated dependencies [9f5711f9]
  - @bamboocss/generator@0.19.0
  - @bamboocss/types@0.19.0
  - @bamboocss/core@0.19.0
  - @bamboocss/parser@0.19.0
  - @bamboocss/config@0.19.0
  - @bamboocss/token-dictionary@0.19.0
  - @bamboocss/error@0.19.0
  - @bamboocss/extractor@0.19.0
  - @bamboocss/is-valid-prop@0.19.0
  - @bamboocss/logger@0.19.0
  - @bamboocss/shared@0.19.0

## 0.18.3

### Patch Changes

- Updated dependencies [78b940b2]
  - @bamboocss/generator@0.18.3
  - @bamboocss/parser@0.18.3
  - @bamboocss/config@0.18.3
  - @bamboocss/core@0.18.3
  - @bamboocss/error@0.18.3
  - @bamboocss/extractor@0.18.3
  - @bamboocss/is-valid-prop@0.18.3
  - @bamboocss/logger@0.18.3
  - @bamboocss/shared@0.18.3
  - @bamboocss/token-dictionary@0.18.3
  - @bamboocss/types@0.18.3

## 0.18.2

### Patch Changes

- @bamboocss/config@0.18.2
- @bamboocss/parser@0.18.2
- @bamboocss/core@0.18.2
- @bamboocss/generator@0.18.2
- @bamboocss/token-dictionary@0.18.2
- @bamboocss/error@0.18.2
- @bamboocss/extractor@0.18.2
- @bamboocss/is-valid-prop@0.18.2
- @bamboocss/logger@0.18.2
- @bamboocss/shared@0.18.2
- @bamboocss/types@0.18.2

## 0.18.1

### Patch Changes

- Updated dependencies [566fd28a]
- Updated dependencies [43bfa510]
- Updated dependencies [8c76cd0f]
  - @bamboocss/token-dictionary@0.18.1
  - @bamboocss/generator@0.18.1
  - @bamboocss/core@0.18.1
  - @bamboocss/config@0.18.1
  - @bamboocss/parser@0.18.1
  - @bamboocss/error@0.18.1
  - @bamboocss/extractor@0.18.1
  - @bamboocss/is-valid-prop@0.18.1
  - @bamboocss/logger@0.18.1
  - @bamboocss/shared@0.18.1
  - @bamboocss/types@0.18.1

## 0.18.0

### Patch Changes

- 3010af28: Add a `--only-config` flag for the `bamboo debug` command, to skip writing app files and just output the
  resolved config.
- 866c12aa: Fix CLI interactive mode `syntax` question values and prettify the generated `bamboo.config.ts` file
- Updated dependencies [ba9e32fa]
- Updated dependencies [b7cb2073]
- Updated dependencies [336fd0b0]
  - @bamboocss/generator@0.18.0
  - @bamboocss/shared@0.18.0
  - @bamboocss/extractor@0.18.0
  - @bamboocss/parser@0.18.0
  - @bamboocss/core@0.18.0
  - @bamboocss/token-dictionary@0.18.0
  - @bamboocss/types@0.18.0
  - @bamboocss/config@0.18.0
  - @bamboocss/error@0.18.0
  - @bamboocss/is-valid-prop@0.18.0
  - @bamboocss/logger@0.18.0

## 0.17.5

### Patch Changes

- 17f68b3f: Ensure dir exists before writing file for the `bamboo cssgen` / `bamboo ship` / `bamboo analyze` commands
  when specifying an outfile.
- Updated dependencies [6718f81b]
- Updated dependencies [a6dfc944]
- Updated dependencies [3ce70c37]
  - @bamboocss/generator@0.17.5
  - @bamboocss/core@0.17.5
  - @bamboocss/parser@0.17.5
  - @bamboocss/config@0.17.5
  - @bamboocss/error@0.17.5
  - @bamboocss/extractor@0.17.5
  - @bamboocss/is-valid-prop@0.17.5
  - @bamboocss/logger@0.17.5
  - @bamboocss/shared@0.17.5
  - @bamboocss/token-dictionary@0.17.5
  - @bamboocss/types@0.17.5

## 0.17.4

### Patch Changes

- Updated dependencies [fa77080a]
  - @bamboocss/types@0.17.4
  - @bamboocss/config@0.17.4
  - @bamboocss/core@0.17.4
  - @bamboocss/generator@0.17.4
  - @bamboocss/parser@0.17.4
  - @bamboocss/token-dictionary@0.17.4
  - @bamboocss/error@0.17.4
  - @bamboocss/extractor@0.17.4
  - @bamboocss/is-valid-prop@0.17.4
  - @bamboocss/logger@0.17.4
  - @bamboocss/shared@0.17.4

## 0.17.3

### Patch Changes

- 60f2c8a3: Fix issue in studio command where `fs-extra` imports could not be resolved.
- Updated dependencies [529a262e]
  - @bamboocss/types@0.17.3
  - @bamboocss/config@0.17.3
  - @bamboocss/core@0.17.3
  - @bamboocss/generator@0.17.3
  - @bamboocss/parser@0.17.3
  - @bamboocss/token-dictionary@0.17.3
  - @bamboocss/error@0.17.3
  - @bamboocss/extractor@0.17.3
  - @bamboocss/is-valid-prop@0.17.3
  - @bamboocss/logger@0.17.3
  - @bamboocss/shared@0.17.3

## 0.17.2

### Patch Changes

- @bamboocss/config@0.17.2
- @bamboocss/core@0.17.2
- @bamboocss/error@0.17.2
- @bamboocss/extractor@0.17.2
- @bamboocss/generator@0.17.2
- @bamboocss/is-valid-prop@0.17.2
- @bamboocss/logger@0.17.2
- @bamboocss/parser@0.17.2
- @bamboocss/shared@0.17.2
- @bamboocss/token-dictionary@0.17.2
- @bamboocss/types@0.17.2

## 0.17.1

### Patch Changes

- 56299cb2: Fix persistent error that causes CI builds to fail due to PostCSS plugin emitting artifacts in the middle of
  a build process.
- ddcaf7b2: Fix issue where FileSystem writes cause intermittent errors in different build contexts (Vercel, Docker).
  This was solved by limiting the concurrency using the `p-limit` library
- Updated dependencies [296d62b1]
- Updated dependencies [42520626]
- Updated dependencies [7b981422]
- Updated dependencies [9382e687]
- Updated dependencies [aea28c9f]
- Updated dependencies [a76b279e]
- Updated dependencies [5ce359f6]
  - @bamboocss/generator@0.17.1
  - @bamboocss/core@0.17.1
  - @bamboocss/extractor@0.17.1
  - @bamboocss/shared@0.17.1
  - @bamboocss/parser@0.17.1
  - @bamboocss/types@0.17.1
  - @bamboocss/token-dictionary@0.17.1
  - @bamboocss/config@0.17.1
  - @bamboocss/error@0.17.1
  - @bamboocss/is-valid-prop@0.17.1
  - @bamboocss/logger@0.17.1

## 0.17.0

### Minor Changes

- 12281ff8: Improve support for styled element composition. This ensures that you can compose two styled elements
  together and the styles will be merged correctly.

  ```jsx
  const Box = styled('div', {
    base: {
      background: 'red.light',
      color: 'white',
    },
  })

  const ExtendedBox = styled(Box, {
    base: { background: 'red.dark' },
  })

  // <ExtendedBox> will have a background of `red.dark` and a color of `white`
  ```

  **Limitation:** This feature does not allow compose mixed styled composition. A mixed styled composition happens when
  an element is created from a cva/inline cva, and another created from a config recipe.
  - CVA or Inline CVA + CVA or Inline CVA = ✅
  - Config Recipe + Config Recipe = ✅
  - CVA or Inline CVA + Config Recipe = ❌

  ```jsx
  import { button } from '../styled-system/recipes'

  const Button = styled('div', button)

  // ❌ This will throw an error
  const ExtendedButton = styled(Button, {
    base: { background: 'red.dark' },
  })
  ```

### Patch Changes

- dd6811b3: Apply `config.logLevel` from the Bamboo config to the logger in every context.

  Fixes https://github.com/gajus/bamboocss/issues/1451

- Updated dependencies [93996aaf]
- Updated dependencies [12281ff8]
- Updated dependencies [fc4688e6]
- Updated dependencies [e73ea803]
- Updated dependencies [fbf062c6]
  - @bamboocss/generator@0.17.0
  - @bamboocss/shared@0.17.0
  - @bamboocss/types@0.17.0
  - @bamboocss/core@0.17.0
  - @bamboocss/parser@0.17.0
  - @bamboocss/token-dictionary@0.17.0
  - @bamboocss/config@0.17.0
  - @bamboocss/error@0.17.0
  - @bamboocss/extractor@0.17.0
  - @bamboocss/is-valid-prop@0.17.0
  - @bamboocss/logger@0.17.0

## 0.16.0

### Minor Changes

- 36252b1d: ## --minimal flag

  Adds a new `--minimal` flag for the CLI on the `bamboo cssgen` command to skip generating CSS for theme tokens,
  preflightkeyframes, static and global css

  Thich means that the generated CSS will only contain the CSS related to the styles found in the included files.

  > Note that you can use a `glob` to override the `config.include` option like this:
  > `bamboo cssgen "src/**/*.css" --minimal`

  This is useful when you want to split your CSS into multiple files, for example if you want to split by pages.

  Use it like this:

  ```bash
  bamboo cssgen "src/**/pages/*.css" --minimal --outfile dist/pages.css
  ```

  ***

  ## cssgen {type}

  In addition to the optional `glob` that you can already pass to override the config.include option, the
  `bamboo cssgen` command now accepts a new `{type}` argument to generate only a specific type of CSS:
  - preflight
  - tokens
  - static
  - global
  - keyframes

  > Note that this only works when passing an `--outfile`.

  You can use it like this:

  ```bash
  bamboo cssgen "static" --outfile dist/static.css
  ```

### Patch Changes

- 20f4e204: Apply a few optmizations on the resulting CSS generated from `bamboo cssgen` command
- Updated dependencies [2b5cbf73]
- Updated dependencies [20f4e204]
- Updated dependencies [36252b1d]
  - @bamboocss/generator@0.16.0
  - @bamboocss/core@0.16.0
  - @bamboocss/parser@0.16.0
  - @bamboocss/config@0.16.0
  - @bamboocss/token-dictionary@0.16.0
  - @bamboocss/error@0.16.0
  - @bamboocss/extractor@0.16.0
  - @bamboocss/is-valid-prop@0.16.0
  - @bamboocss/logger@0.16.0
  - @bamboocss/shared@0.16.0
  - @bamboocss/types@0.16.0

## 0.15.5

### Patch Changes

- 909fcbe8: - Fix issue with `Promise.all` where it aborts premature ine weird events. Switched to `Promise.allSettled`
- Updated dependencies [d12aed2b]
- Updated dependencies [909fcbe8]
- Updated dependencies [3d5971e5]
  - @bamboocss/generator@0.15.5
  - @bamboocss/parser@0.15.5
  - @bamboocss/config@0.15.5
  - @bamboocss/core@0.15.5
  - @bamboocss/error@0.15.5
  - @bamboocss/extractor@0.15.5
  - @bamboocss/is-valid-prop@0.15.5
  - @bamboocss/logger@0.15.5
  - @bamboocss/shared@0.15.5
  - @bamboocss/token-dictionary@0.15.5
  - @bamboocss/types@0.15.5

## 0.15.4

### Patch Changes

- Updated dependencies [abd7c47a]
- Updated dependencies [bf0e6a30]
- Updated dependencies [69699ba4]
- Updated dependencies [3a04a927]
  - @bamboocss/config@0.15.4
  - @bamboocss/generator@0.15.4
  - @bamboocss/parser@0.15.4
  - @bamboocss/extractor@0.15.4
  - @bamboocss/types@0.15.4
  - @bamboocss/core@0.15.4
  - @bamboocss/error@0.15.4
  - @bamboocss/is-valid-prop@0.15.4
  - @bamboocss/logger@0.15.4
  - @bamboocss/shared@0.15.4
  - @bamboocss/token-dictionary@0.15.4

## 0.15.3

### Patch Changes

- Updated dependencies [d34c8b48]
- Updated dependencies [95b06bb1]
- Updated dependencies [1ac2011b]
- Updated dependencies [58743bc4]
- Updated dependencies [1eb31118]
  - @bamboocss/generator@0.15.3
  - @bamboocss/shared@0.15.3
  - @bamboocss/core@0.15.3
  - @bamboocss/parser@0.15.3
  - @bamboocss/types@0.15.3
  - @bamboocss/token-dictionary@0.15.3
  - @bamboocss/config@0.15.3
  - @bamboocss/error@0.15.3
  - @bamboocss/extractor@0.15.3
  - @bamboocss/is-valid-prop@0.15.3
  - @bamboocss/logger@0.15.3

## 0.15.2

### Patch Changes

- f3c30d60: Update supported bamboo config extensions
- Updated dependencies [6d15776c]
- Updated dependencies [26a788c0]
- Updated dependencies [2645c2da]
  - @bamboocss/generator@0.15.2
  - @bamboocss/types@0.15.2
  - @bamboocss/config@0.15.2
  - @bamboocss/parser@0.15.2
  - @bamboocss/core@0.15.2
  - @bamboocss/token-dictionary@0.15.2
  - @bamboocss/error@0.15.2
  - @bamboocss/extractor@0.15.2
  - @bamboocss/is-valid-prop@0.15.2
  - @bamboocss/logger@0.15.2
  - @bamboocss/shared@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies [7e8bcb03]
- Updated dependencies [848936e0]
- Updated dependencies [433f88cd]
- Updated dependencies [c40ae1b9]
- Updated dependencies [26f6982c]
- Updated dependencies [4e003bfb]
- Updated dependencies [7499bbd2]
  - @bamboocss/generator@0.15.1
  - @bamboocss/core@0.15.1
  - @bamboocss/extractor@0.15.1
  - @bamboocss/parser@0.15.1
  - @bamboocss/shared@0.15.1
  - @bamboocss/token-dictionary@0.15.1
  - @bamboocss/types@0.15.1
  - @bamboocss/config@0.15.1
  - @bamboocss/error@0.15.1
  - @bamboocss/is-valid-prop@0.15.1
  - @bamboocss/logger@0.15.1

## 0.15.0

### Patch Changes

- 39298609: Make the types suggestion faster (updated `DeepPartial`)
- Updated dependencies [be24d1a0]
- Updated dependencies [4bc515ea]
- Updated dependencies [9f429d35]
- Updated dependencies [93d9ee7e]
- Updated dependencies [bc3b077d]
- Updated dependencies [35793d85]
- Updated dependencies [39298609]
- Updated dependencies [dd47b6e6]
- Updated dependencies [7c1ab170]
- Updated dependencies [f27146d6]
  - @bamboocss/extractor@0.15.0
  - @bamboocss/types@0.15.0
  - @bamboocss/generator@0.15.0
  - @bamboocss/shared@0.15.0
  - @bamboocss/core@0.15.0
  - @bamboocss/parser@0.15.0
  - @bamboocss/config@0.15.0
  - @bamboocss/token-dictionary@0.15.0
  - @bamboocss/error@0.15.0
  - @bamboocss/is-valid-prop@0.15.0
  - @bamboocss/logger@0.15.0

## 0.14.0

### Minor Changes

- 8106b411: Add `generator:done` hook to perform actions when codegen artifacts are emitted.

### Patch Changes

- Updated dependencies [b1c31fdd]
- Updated dependencies [bdd30d18]
- Updated dependencies [bff17df2]
- Updated dependencies [6548f4f7]
- Updated dependencies [8106b411]
- Updated dependencies [9e799554]
- Updated dependencies [e6459a59]
- Updated dependencies [6f7ee198]
- Updated dependencies [623e321f]
- Updated dependencies [542d1ebc]
- Updated dependencies [39b20797]
- Updated dependencies [02161d41]
  - @bamboocss/token-dictionary@0.14.0
  - @bamboocss/generator@0.14.0
  - @bamboocss/types@0.14.0
  - @bamboocss/core@0.14.0
  - @bamboocss/parser@0.14.0
  - @bamboocss/config@0.14.0
  - @bamboocss/error@0.14.0
  - @bamboocss/extractor@0.14.0
  - @bamboocss/is-valid-prop@0.14.0
  - @bamboocss/logger@0.14.0
  - @bamboocss/shared@0.14.0

## 0.13.1

### Patch Changes

- Updated dependencies [a5d7d514]
- Updated dependencies [577dcb9d]
- Updated dependencies [192d5e49]
- Updated dependencies [d0fbc7cc]
  - @bamboocss/generator@0.13.1
  - @bamboocss/parser@0.13.1
  - @bamboocss/error@0.13.1
  - @bamboocss/config@0.13.1
  - @bamboocss/core@0.13.1
  - @bamboocss/extractor@0.13.1
  - @bamboocss/is-valid-prop@0.13.1
  - @bamboocss/logger@0.13.1
  - @bamboocss/shared@0.13.1
  - @bamboocss/token-dictionary@0.13.1
  - @bamboocss/types@0.13.1

## 0.13.0

### Patch Changes

- Updated dependencies [04b5fd6c]
- Updated dependencies [a9690110]
- Updated dependencies [32ceac3f]
  - @bamboocss/core@0.13.0
  - @bamboocss/generator@0.13.0
  - @bamboocss/parser@0.13.0
  - @bamboocss/config@0.13.0
  - @bamboocss/error@0.13.0
  - @bamboocss/extractor@0.13.0
  - @bamboocss/is-valid-prop@0.13.0
  - @bamboocss/logger@0.13.0
  - @bamboocss/shared@0.13.0
  - @bamboocss/token-dictionary@0.13.0
  - @bamboocss/types@0.13.0

## 0.12.2

### Patch Changes

- Updated dependencies [6588c8e0]
- Updated dependencies [36fdff89]
  - @bamboocss/generator@0.12.2
  - @bamboocss/parser@0.12.2
  - @bamboocss/config@0.12.2
  - @bamboocss/core@0.12.2
  - @bamboocss/error@0.12.2
  - @bamboocss/extractor@0.12.2
  - @bamboocss/is-valid-prop@0.12.2
  - @bamboocss/logger@0.12.2
  - @bamboocss/shared@0.12.2
  - @bamboocss/token-dictionary@0.12.2
  - @bamboocss/types@0.12.2

## 0.12.1

### Patch Changes

- Updated dependencies [599fbc1a]
  - @bamboocss/generator@0.12.1
  - @bamboocss/parser@0.12.1
  - @bamboocss/config@0.12.1
  - @bamboocss/core@0.12.1
  - @bamboocss/error@0.12.1
  - @bamboocss/extractor@0.12.1
  - @bamboocss/is-valid-prop@0.12.1
  - @bamboocss/logger@0.12.1
  - @bamboocss/shared@0.12.1
  - @bamboocss/token-dictionary@0.12.1
  - @bamboocss/types@0.12.1

## 0.12.0

### Patch Changes

- Updated dependencies [a41515de]
- Updated dependencies [bf2ff391]
- Updated dependencies [ad1518b8]
  - @bamboocss/generator@0.12.0
  - @bamboocss/parser@0.12.0
  - @bamboocss/config@0.12.0
  - @bamboocss/core@0.12.0
  - @bamboocss/token-dictionary@0.12.0
  - @bamboocss/error@0.12.0
  - @bamboocss/extractor@0.12.0
  - @bamboocss/is-valid-prop@0.12.0
  - @bamboocss/logger@0.12.0
  - @bamboocss/shared@0.12.0
  - @bamboocss/types@0.12.0

## 0.11.1

### Patch Changes

- 23b516f4: Make layers customizable
- Updated dependencies [c07e1beb]
- Updated dependencies [dfb3f85f]
- Updated dependencies [23b516f4]
  - @bamboocss/generator@0.11.1
  - @bamboocss/shared@0.11.1
  - @bamboocss/is-valid-prop@0.11.1
  - @bamboocss/types@0.11.1
  - @bamboocss/core@0.11.1
  - @bamboocss/parser@0.11.1
  - @bamboocss/token-dictionary@0.11.1
  - @bamboocss/config@0.11.1
  - @bamboocss/error@0.11.1
  - @bamboocss/extractor@0.11.1
  - @bamboocss/logger@0.11.1

## 0.11.0

### Patch Changes

- cde9702e: Add an optional `glob` argument that overrides the config.include on the `bamboo cssgen` CLI command.
- Updated dependencies [dead08a2]
- Updated dependencies [5b95caf5]
- Updated dependencies [39b80b49]
- Updated dependencies [1dc788bd]
  - @bamboocss/config@0.11.0
  - @bamboocss/generator@0.11.0
  - @bamboocss/types@0.11.0
  - @bamboocss/parser@0.11.0
  - @bamboocss/core@0.11.0
  - @bamboocss/token-dictionary@0.11.0
  - @bamboocss/error@0.11.0
  - @bamboocss/extractor@0.11.0
  - @bamboocss/is-valid-prop@0.11.0
  - @bamboocss/logger@0.11.0
  - @bamboocss/shared@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [24e783b3]
- Updated dependencies [9d4aa918]
- Updated dependencies [2d2a42da]
- Updated dependencies [386e5098]
- Updated dependencies [6d4eaa68]
- Updated dependencies [a669f4d5]
  - @bamboocss/is-valid-prop@0.10.0
  - @bamboocss/generator@0.10.0
  - @bamboocss/shared@0.10.0
  - @bamboocss/types@0.10.0
  - @bamboocss/token-dictionary@0.10.0
  - @bamboocss/core@0.10.0
  - @bamboocss/parser@0.10.0
  - @bamboocss/config@0.10.0
  - @bamboocss/error@0.10.0
  - @bamboocss/extractor@0.10.0
  - @bamboocss/logger@0.10.0

## 0.9.0

### Patch Changes

- f10e706a: Fix PostCSS edge-case where the config file is not in the app root
- Updated dependencies [c08de87f]
- Updated dependencies [3269b411]
  - @bamboocss/generator@0.9.0
  - @bamboocss/parser@0.9.0
  - @bamboocss/types@0.9.0
  - @bamboocss/core@0.9.0
  - @bamboocss/extractor@0.9.0
  - @bamboocss/config@0.9.0
  - @bamboocss/token-dictionary@0.9.0
  - @bamboocss/error@0.9.0
  - @bamboocss/is-valid-prop@0.9.0
  - @bamboocss/logger@0.9.0
  - @bamboocss/shared@0.9.0

## 0.8.0

### Patch Changes

- 5d1d376b: Adding missing comma for generated bamboo config
- be0ad578: Fix parser issue with TS path mappings
- 78612d7f: Fix node evaluation in extractor process (can happen when using a BinaryExpression, simple CallExpression or
  conditions)
- Updated dependencies [3f1e7e32]
- Updated dependencies [fb449016]
- Updated dependencies [ac078416]
- Updated dependencies [e1f6318a]
- Updated dependencies [be0ad578]
- Updated dependencies [b75905d8]
- Updated dependencies [78612d7f]
- Updated dependencies [9ddf258b]
- Updated dependencies [0520ba83]
- Updated dependencies [156b6bde]
  - @bamboocss/generator@0.8.0
  - @bamboocss/core@0.8.0
  - @bamboocss/extractor@0.8.0
  - @bamboocss/parser@0.8.0
  - @bamboocss/token-dictionary@0.8.0
  - @bamboocss/config@0.8.0
  - @bamboocss/types@0.8.0
  - @bamboocss/error@0.8.0
  - @bamboocss/is-valid-prop@0.8.0
  - @bamboocss/logger@0.8.0
  - @bamboocss/shared@0.8.0

## 0.7.0

### Patch Changes

- f4bb0576: Fix postcss issue where `@layer reset, base, tokens, recipes, utilities` check was too strict
- d8ebaf2f: Fix issue where hot module reloading is inconsistent in the PostCSS plugin when external files are changed
- 4ff7ddea: Fix issue where hot module reloading is inconsistent in the PostCSS plugin when another internal package is
  changed
- Updated dependencies [16cd3764]
- Updated dependencies [f2abf34d]
- Updated dependencies [f59154fb]
- Updated dependencies [a9c189b7]
- Updated dependencies [7bc69e4b]
- Updated dependencies [1a05c4bb]
  - @bamboocss/parser@0.7.0
  - @bamboocss/extractor@0.7.0
  - @bamboocss/shared@0.7.0
  - @bamboocss/generator@0.7.0
  - @bamboocss/types@0.7.0
  - @bamboocss/config@0.7.0
  - @bamboocss/core@0.7.0
  - @bamboocss/token-dictionary@0.7.0
  - @bamboocss/error@0.7.0
  - @bamboocss/is-valid-prop@0.7.0
  - @bamboocss/logger@0.7.0

## 0.6.0

### Patch Changes

- 032c152a: Fix issue where `bamboo cssgen --outfile` doesn't extract files to chunks before bundling them into the css
  out file
- Updated dependencies [cd912f35]
- Updated dependencies [dc4e80f7]
- Updated dependencies [12c900ee]
- Updated dependencies [21295f2e]
- Updated dependencies [5bd88c41]
- Updated dependencies [ef1dd676]
- Updated dependencies [b50675ca]
  - @bamboocss/generator@0.6.0
  - @bamboocss/core@0.6.0
  - @bamboocss/extractor@0.6.0
  - @bamboocss/parser@0.6.0
  - @bamboocss/config@0.6.0
  - @bamboocss/types@0.6.0
  - @bamboocss/token-dictionary@0.6.0
  - @bamboocss/error@0.6.0
  - @bamboocss/is-valid-prop@0.6.0
  - @bamboocss/logger@0.6.0
  - @bamboocss/shared@0.6.0

## 0.5.1

### Patch Changes

- 5b09ab3b: Add support for `--outfile` flag in the `cssgen` command.

  ```bash
  bamboo cssgen --outfile dist/styles.css
  ```

- 78ed6ed4: Fix issue where using a nested outdir like `src/styled-system` with a baseUrl like `./src` would result on
  parser NOT matching imports like `import { container } from "styled-system/patterns";` cause it would expect the full
  path `src/styled-system`
- e48b130a: - Remove `stack` from `box.toJSON()` so that generated JSON files have less noise, mostly useful to get make
  the `bamboo debug` command easier to read
  - Also use the `ParserResult.toJSON()` method on `bamboo debug` command for the same reason

  instead of:

  ```json
  [
    {
      "type": "map",
      "value": {
        "padding": {
          "type": "literal",
          "value": "25px",
          "node": "StringLiteral",
          "stack": [
            "CallExpression",
            "ObjectLiteralExpression",
            "PropertyAssignment",
            "Identifier",
            "Identifier",
            "VariableDeclaration",
            "StringLiteral"
          ],
          "line": 10,
          "column": 20
        },
        "fontSize": {
          "type": "literal",
          "value": "2xl",
          "node": "StringLiteral",
          "stack": [
            "CallExpression",
            "ObjectLiteralExpression",
            "PropertyAssignment",
            "ConditionalExpression"
          ],
          "line": 11,
          "column": 67
        }
      },
      "node": "CallExpression",
      "stack": [
        "CallExpression",
        "ObjectLiteralExpression"
      ],
      "line": 11,
      "column": 21
    },
  ```

  we now have:

  ```json
  {
    "css": [
      {
        "type": "object",
        "name": "css",
        "box": {
          "type": "map",
          "value": {},
          "node": "CallExpression",
          "line": 15,
          "column": 27
        },
        "data": [
          {
            "alignItems": "center",
            "backgroundColor": "white",
            "border": "1px solid black",
            "borderRadius": "8px",
            "display": "flex",
            "gap": "16px",
            "p": "8px",
            "pr": "16px"
          }
        ]
      }
    ],
    "cva": [],
    "recipe": {
      "checkboxRoot": [
        {
          "type": "recipe",
          "name": "checkboxRoot",
          "box": {
            "type": "map",
            "value": {},
            "node": "CallExpression",
            "line": 38,
            "column": 47
          },
          "data": [
            {}
          ]
        }
      ],
  ```

- 1a2c0e2b: Fix `bamboo.config.xxx` file dependencies detection when using the builder (= with PostCSS or with the
  VSCode extension). It will now also properly resolve tsconfig path aliases.
- Updated dependencies [6f03ead3]
- Updated dependencies [8c670d60]
- Updated dependencies [33198907]
- Updated dependencies [53fb0708]
- Updated dependencies [c0335cf4]
- Updated dependencies [762fd0c9]
- Updated dependencies [f9247e52]
- Updated dependencies [1ed239cd]
- Updated dependencies [09ebaf2e]
- Updated dependencies [78ed6ed4]
- Updated dependencies [e48b130a]
- Updated dependencies [1a2c0e2b]
- Updated dependencies [b8f8c2a6]
- Updated dependencies [a3d760ce]
- Updated dependencies [d9bc63e7]
  - @bamboocss/extractor@0.5.1
  - @bamboocss/types@0.5.1
  - @bamboocss/config@0.5.1
  - @bamboocss/generator@0.5.1
  - @bamboocss/shared@0.5.1
  - @bamboocss/logger@0.5.1
  - @bamboocss/core@0.5.1
  - @bamboocss/parser@0.5.1
  - @bamboocss/token-dictionary@0.5.1
  - @bamboocss/error@0.5.1
  - @bamboocss/is-valid-prop@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies [60df9bd1]
- Updated dependencies [30f41e01]
- Updated dependencies [ead9eaa3]
  - @bamboocss/shared@0.5.0
  - @bamboocss/parser@0.5.0
  - @bamboocss/extractor@0.5.0
  - @bamboocss/generator@0.5.0
  - @bamboocss/types@0.5.0
  - @bamboocss/core@0.5.0
  - @bamboocss/token-dictionary@0.5.0
  - @bamboocss/config@0.5.0
  - @bamboocss/error@0.5.0
  - @bamboocss/is-valid-prop@0.5.0
  - @bamboocss/logger@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [8991b1e4]
- Updated dependencies [2a1e9386]
- Updated dependencies [54a8913c]
- Updated dependencies [c7b42325]
- Updated dependencies [a48e5b00]
- Updated dependencies [5b344b9c]
  - @bamboocss/parser@0.4.0
  - @bamboocss/core@0.4.0
  - @bamboocss/is-valid-prop@0.4.0
  - @bamboocss/generator@0.4.0
  - @bamboocss/types@0.4.0
  - @bamboocss/config@0.4.0
  - @bamboocss/token-dictionary@0.4.0
  - @bamboocss/error@0.4.0
  - @bamboocss/extractor@0.4.0
  - @bamboocss/logger@0.4.0
  - @bamboocss/shared@0.4.0

## 0.3.2

### Patch Changes

- Updated dependencies [9822d79a]
  - @bamboocss/config@0.3.2
  - @bamboocss/core@0.3.2
  - @bamboocss/error@0.3.2
  - @bamboocss/extractor@0.3.2
  - @bamboocss/generator@0.3.2
  - @bamboocss/is-valid-prop@0.3.2
  - @bamboocss/logger@0.3.2
  - @bamboocss/parser@0.3.2
  - @bamboocss/shared@0.3.2
  - @bamboocss/token-dictionary@0.3.2
  - @bamboocss/types@0.3.2

## 0.3.1

### Patch Changes

- efd79d83: Baseline release for the launch
- Updated dependencies [efd79d83]
  - @bamboocss/config@0.3.1
  - @bamboocss/core@0.3.1
  - @bamboocss/error@0.3.1
  - @bamboocss/extractor@0.3.1
  - @bamboocss/generator@0.3.1
  - @bamboocss/is-valid-prop@0.3.1
  - @bamboocss/logger@0.3.1
  - @bamboocss/parser@0.3.1
  - @bamboocss/shared@0.3.1
  - @bamboocss/token-dictionary@0.3.1
  - @bamboocss/types@0.3.1

## 0.3.0

### Patch Changes

- b8ab0868: Fix white space when updating the `.gitignore` file
- Updated dependencies [6d81ee9e]
  - @bamboocss/generator@0.3.0
  - @bamboocss/parser@0.3.0
  - @bamboocss/types@0.3.0
  - @bamboocss/config@0.3.0
  - @bamboocss/core@0.3.0
  - @bamboocss/token-dictionary@0.3.0
  - @bamboocss/error@0.3.0
  - @bamboocss/extractor@0.3.0
  - @bamboocss/is-valid-prop@0.3.0
  - @bamboocss/logger@0.3.0
  - @bamboocss/shared@0.3.0

## 0.0.2

### Patch Changes

- fb40fff2: Initial release of all packages
  - Internal AST parser for TS and TSX
  - Support for defining presets in config
  - Support for design tokens (core and semantic)
  - Add `outExtension` key to config to allow file extension options for generated javascript. `.js` or `.mjs`
  - Add `jsxElement` option to patterns, to allow specifying the jsx element rendered by the patterns.

- Updated dependencies [c308e8be]
- Updated dependencies [fb40fff2]
  - @bamboocss/config@0.0.2
  - @bamboocss/types@0.0.2
  - @bamboocss/core@0.0.2
  - @bamboocss/error@0.0.2
  - @bamboocss/extractor@0.0.2
  - @bamboocss/generator@0.0.2
  - @bamboocss/is-valid-prop@0.0.2
  - @bamboocss/logger@0.0.2
  - @bamboocss/parser@0.0.2
  - @bamboocss/shared@0.0.2
  - @bamboocss/token-dictionary@0.0.2
