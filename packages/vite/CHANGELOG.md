# @bamboocss/vite

## 2.0.3

### Patch Changes

- 44e69f3: Build React Router and other multi-environment apps faster.
  - The dev server React Router starts inside a build, to read what routes export, no longer extracts the whole project.
  - The server build reuses the analysis the client build made of each module.

- Updated dependencies [44e69f3]
  - @bamboocss/core@2.0.3
  - @bamboocss/types@2.0.3
  - @bamboocss/node@2.0.3
  - @bamboocss/config@2.0.3
  - @bamboocss/logger@2.0.3
  - @bamboocss/shared@2.0.3

## 2.0.2

### Patch Changes

- 8c4e975: Fix a stylesheet that a framework's own manifest kept naming after the build renamed it. A style only server
  code uses can give the client's stylesheet a rule back, and with it a new name. References in files the bundler
  reports were rewritten, but React Router writes its browser manifest to disk itself, and that one named a file that
  was gone. The output directories are now searched for such files, and the subresource integrity of each script
  rewritten is updated.
- 8c4e975: Make recipe output smaller and quicker to use.
  - Recipe class names end in 6 characters rather than 11. The build fails if two recipe styles ever get the same name.
  - A production build's `cx()` no longer looks for recipe classes at runtime. TypeScript, the compiler and the dev
    server still reject them.
  - Selector lists such as `& > :is(td, th)` in a recipe are written out as one selector each, as they are in `css()`,
    so a browser can find the rules by the element they style.

- Updated dependencies [8c4e975]
- Updated dependencies [8c4e975]
  - @bamboocss/node@2.0.2
  - @bamboocss/types@2.0.2
  - @bamboocss/core@2.0.2
  - @bamboocss/config@2.0.2
  - @bamboocss/logger@2.0.2
  - @bamboocss/shared@2.0.2

## 2.0.1

### Patch Changes

- d76b5b2: Bamboo can discard unreachable variants and compounds for literal ternaries and boolean comparisons. Recipes
  with a base and a single dynamic choice can reuse prepared class strings across renders. Route stylesheets can now
  load mutually exclusive variants independently, even when they set the same property.
- Updated dependencies [d76b5b2]
  - @bamboocss/node@2.0.1
  - @bamboocss/shared@2.0.1
  - @bamboocss/config@2.0.1
  - @bamboocss/core@2.0.1
  - @bamboocss/logger@2.0.1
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
  - @bamboocss/node@2.0.0
  - @bamboocss/types@2.0.0
  - @bamboocss/config@2.0.0
  - @bamboocss/logger@2.0.0
  - @bamboocss/shared@2.0.0

## 1.69.0

### Minor Changes

- acef3be: Production builds keep more descendant and sibling rules in the chunks that use them. When a utility targets
  a list of equally specific tags or classes, Bamboo can emit direct selectors such as `.grid > td, .grid > th` for
  `.grid > :is(td, th)`. This can reduce style recalculation at the cost of a slightly larger stylesheet.

  Enable `reportSelectors` to see which source files contribute the most universal or positional selectors to the entry
  stylesheet, with example selectors and call sites.

### Patch Changes

- acef3be: Production builds now write atomic utility classes directly. This removes duplicate selectors and the runtime
  class registry. HTML and JavaScript class strings can grow. Recipe `compoundVariants` continue to work.

  Remove `compoundClasses` from Vite and compiler options. Regenerate the styled system and rebuild libraries, client
  assets and server bundles together so that rendered classes match the stylesheet and `cx()` runtime. Native analysis
  no longer returns `styleBindings` or `styleExports`.

- Updated dependencies [acef3be]
  - @bamboocss/node@1.69.0
  - @bamboocss/config@1.69.0
  - @bamboocss/core@1.69.0
  - @bamboocss/logger@1.69.0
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

- 539e4ba: A React Router app that links the stylesheet by its URL builds again.
  - With `import sheet from 'virtual:bamboo.css?url'`, Vite's manifest listed the sheet under the name it had before
    Bamboo pruned it, which no file was written by. React Router moves each asset a server's manifest lists to the
    client's output, and stopped the build over that one.
  - The manifest now lists the name the sheet is written by, for any tool that reads it.

- Updated dependencies [d0cb757]
- Updated dependencies [2adadc1]
  - @bamboocss/node@1.68.4
  - @bamboocss/config@1.68.4
  - @bamboocss/core@1.68.4
  - @bamboocss/logger@1.68.4
  - @bamboocss/shared@1.68.4
  - @bamboocss/types@1.68.4

## 1.68.3

### Patch Changes

- Updated dependencies [4ae9b8b]
  - @bamboocss/core@1.68.3
  - @bamboocss/node@1.68.3
  - @bamboocss/config@1.68.3
  - @bamboocss/logger@1.68.3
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

- 0d41dd9: An application's build writes the cascade layers inside `utilities` as a tree, which makes the sheets of lazy
  and per-page chunks less than half their size and lets Chrome apply a page's CSS faster.
  - The first nine layers stay where they were, `u0` to `u8`, and the rest go inside `u9`, nine to a layer: what was
    `u92` is `u9.b.a.c`. Each sheet says the order at each level as far as the last layer it uses, so the browser can
    still load a page's sheets in any order. A sheet of nine layers or fewer changes in the statement ordering them
    alone, if at all.
  - Each chunk's sheet used to list every layer for the few it holds. A production app's 724 chunk sheets are 1.48 MB
    together where they were 3.24 MB, and the CSS of a page is 2.7% smaller at the median and 11% smaller at the 90th
    percentile under brotli.
  - Chrome looks a layer up by name among its siblings, one at a time. It parses and applies the 34 sheets of that app's
    home page and styles the page for the first time in 12.5 ms where it took 18.6. Later restyles take as long as
    before, and every element computes the same styles.
  - Where a library's sheet with no mixins came first in the application's CSS, the application's mixins ranked above
    the first utilities. They now rank below all of them, as they do without the library.
  - The dev server, a library's build and a build with `pruneCss: false` write the layers side by side as before.

- Updated dependencies [eb47d3d]
  - @bamboocss/node@1.68.2
  - @bamboocss/config@1.68.2
  - @bamboocss/core@1.68.2
  - @bamboocss/logger@1.68.2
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

- Updated dependencies [e337042]
  - @bamboocss/node@1.68.1
  - @bamboocss/config@1.68.1
  - @bamboocss/core@1.68.1
  - @bamboocss/logger@1.68.1
  - @bamboocss/shared@1.68.1
  - @bamboocss/types@1.68.1

## 1.68.0

### Patch Changes

- d01387b: A production build writes the class strings of a recipe's lookup table, and of a `cx()` or `css()` written
  out per combination of its conditions, as a compound per variant value rather than a compound per combination.
  - The atoms the same combinations hold are one compound: the base every combination holds, and each value of a variant
    or each condition's answer. An atom two values share goes into the compound of each, so an element carries about one
    class per variant.
  - A compound per combination named each value's rules in the stylesheet once for every combination holding it. On a
    production app the stylesheet is 5.1% smaller under brotli and 6.7% smaller gzipped, and its pages 0.06% larger
    under brotli. On a documentation site the stylesheet is 2.2% smaller and its pages 0.09% larger.
  - An element gets the same rules as before: a compound matches the rules of the atoms it stands for.

- c1757f3: Utility sublayers whose order decides nothing share one cascade layer, so a production app's stylesheet
  declares 540 layers inside `utilities` where it declared 2,337.
  - Each utility rule still goes into a sublayer keyed by its specificity, condition and property priority, and most of
    the orders those keys give decide nothing: a rule setting `color` and one setting `margin` never compete. Two
    sublayers now go into different layers only where they hold rules of the same specificity that set one value of one
    element or one pseudo-element of it: the same property, a shorthand and its longhand, a logical property and a
    physical one it can resolve to, or an alias. Where one is more specific, specificity decides as the order did, and
    they share a layer.
  - Layers are named by position, `@layer u0, u1, …, important;`, and a minified sheet names the important layer by its
    position too. Nothing resolves differently: the cascade model that pins the winner of every competing pair in a
    corpus ranks the layers as it ranked the sublayers, and in a production app's sheet Chrome's longhands take the same
    winners in every writing mode.
  - Merging a compound's rules runs over a layer, and splitting a sheet per chunk keeps two classes an element carries
    together in one sheet only where they compete in one layer, rather than wherever they shared a sublayer.
  - On a production app, the stylesheet is 2.7% smaller, 2.1% gzipped and 1.5% under brotli, with 81 fewer rules. Chrome
    looks each layer up by name among its siblings one at a time, when it reads a sheet's rules and again when it orders
    every sheet's layers, which it does over whenever a sheet is added. Applying that app's sheet to its home page takes
    2.3 ms (7%) less, and adding a tenth chunk sheet, each declaring every layer, takes 1.0 ms rather than 11.5. A full
    style recalculation of the page is unchanged.

- c5c089b: A production build's stylesheet is smaller where compound classes share rules with atoms that elements carry
  on their own. A compound now leaves such a rule, into its own merged rule for that sublayer, wherever that writes
  fewer bytes than it frees: its selectors there, against the atom's declaration written a second time. A selector
  repeating a condition, as `_dark` writes `.dark &` and `[data-theme=dark] &`, frees the most, as does a merged rule
  several compounds share. Replayed through a production app's 2.3 MB sheet, this took it down 12%, 15% gzipped and 7%
  under brotli, with 23% fewer selectors; a documentation site's came out 0.3% smaller, where moving every compound out
  of such rules had grown it 3.5%. An element carrying a compound still matches what its atoms gave it, in the same
  cascade order, and a sheet pruned a second time, as a framework copying it into another output does, still comes out
  the same.
- bca5374: A production build no longer changes which declaration wins on an element carrying two classes that set one
  property under one condition through different `cx` merge keys, as `srOnly` and `position` both set `position`, and
  `_before` and `&::before` both style `::before`.
  - Merging a compound's rules into one moved its declarations past rules of other classes in between, and it took one
    property under one condition to be set by one class of an element at most. The runtime `cx` keeps one class per
    merge key, not per property, so an element can carry two classes setting `position`, and the merge reversed 189
    pairs of such declarations in a production app's sheet.
  - A rule now merges past a rule setting its property under its condition only where both set it through the same key.
    The key is read off the atom a rule names, and in a rule naming compounds alone, off what their atoms set in the
    sheet before the prune removed them, so a sheet pruned twice in one build still comes out as once.
  - The app's sheet keeps 189 more selectors (0.2%), 0.03% more bytes gzipped and 0.01% more under brotli, and its prune
    takes about a fifth longer, 0.5 s against 0.42.

- 1ee4b34: A production build no longer changes which declaration wins on an element carrying two classes that set one
  value through different properties, as `borderTop` and `borderColor` both set the top border's color.
  - Merging a compound's rules into one moved its declarations to the first of them, past rules of other classes in
    between. It kept a rule in place only where its run set the same property under another condition, so `border-top`
    moved past `border-color`, `gap` past `grid-gap`, and the later of each pair, which won, became the earlier.
    Replayed through a production app's sheet, the pass reversed 3,055 pairs of competing rules that `cx` does not keep
    off one element.
  - The merged rule still goes where the first of the rules it merges was, and a rule now merges only where none of the
    rules it would pass on the way holds a declaration competing with one of its own as specifically, on the same
    element or pseudo-element: the same property under another condition, as before, or a shorthand and its longhand, a
    logical property and a physical one it can resolve to, or an alias and the property it stands for. One property
    under one condition through one `cx` merge key still merges, since no element carries two classes setting it.
  - What competes is read from Chromium's property data (`propertiesCompete` and `propertyFootprint` in
    `@bamboocss/core`), and checked against the longhands Chrome sets for each of 230 shorthands. The app's sheet holds
    107 more selectors (0.1%) than merging without it, for the rules that stay, and 0.04% more bytes under brotli.
    Keeping every rule that shared its run with a competing one instead would have cost it 2,208.

- 37ff26c: Name each compound class in an application's production build with as few characters as tell it apart, rather
  than a 7-character hash.
  - Before compiling, the build reads every module of the project once, in batches, and collects the compounds they
    write. Each goes by the fewest characters of its hash that no other compound's starts with.
  - On a production app with 13,173 compounds, most names are three characters. Its stylesheet is 14.2% smaller under
    brotli and 29% smaller gzipped, with the same rules and selectors, its JavaScript 0.8% smaller and its pages 0.5%. A
    documentation site's stylesheet is 5.3% smaller under brotli and 5.5% gzipped, and its pages 1.9%.
  - Each module's compile reuses what that read made of it, and a batch reads what its modules import once rather than
    once per module: compiling that app's 10,028 modules took 10.2 s, read and all, where it took 15.7 s.
  - A server bundle built apart by `vite build --ssr` reads the same modules and names each compound alike. A module
    outside `include` writes the hash, as does a library build, whose classes meet other builds' on a page. The dev
    server and a build with `pruneCss: false` are unchanged.
  - A name tells compounds apart only within its own build, so two applications built separately and loaded into the
    same page need different `prefix` values.

- 487b856: A production build writes a rule listing more than 4,096 simple selectors as several in a row with the same
  declarations. Chromium ignores every selector of a rule past its 8,192nd simple selector, without an error, and
  listing each compound class beside each of its atoms had made a rule of 7,023 selectors in one production app's sheet,
  close enough that its growth would have left elements unstyled in Chrome alone. WebKit splits such a rule itself, but
  only at the top level of a sheet, and every utility is inside a layer.

  The build also warns of a stylesheet holding more than 262,144 selectors, past which Chromium ignores every rule.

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
- Updated dependencies [dfc6f80]
  - @bamboocss/config@1.68.0
  - @bamboocss/core@1.68.0
  - @bamboocss/shared@1.68.0
  - @bamboocss/node@1.68.0
  - @bamboocss/logger@1.68.0
  - @bamboocss/types@1.68.0

## 1.67.13

### Patch Changes

- 5026846: The dev server updates the modules that compiled a style out of a module that accepts its own hot updates,
  such as a component a framework's plugin writes `import.meta.hot.accept()` into, when that module is edited. They were
  invalidated but never sent to the browser, which kept the class compiled from the previous contents until a full
  reload. For any file the stylesheet extracts, Vite also matches the id-less node the stylesheet watches it through,
  and the plugin took that node, or a module the browser never loaded, for one whose own update would reach them.
  - @bamboocss/config@1.67.13
  - @bamboocss/core@1.67.13
  - @bamboocss/logger@1.67.13
  - @bamboocss/node@1.67.13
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

- Updated dependencies [dbf7a65]
- Updated dependencies [66b04d3]
- Updated dependencies [2758744]
  - @bamboocss/node@1.67.12
  - @bamboocss/core@1.67.12
  - @bamboocss/config@1.67.12
  - @bamboocss/logger@1.67.12
  - @bamboocss/shared@1.67.12
  - @bamboocss/types@1.67.12

## 1.67.11

### Patch Changes

- Updated dependencies [1f98492]
- Updated dependencies [ec77631]
- Updated dependencies [526ed09]
  - @bamboocss/core@1.67.11
  - @bamboocss/shared@1.67.11
  - @bamboocss/node@1.67.11
  - @bamboocss/config@1.67.11
  - @bamboocss/logger@1.67.11
  - @bamboocss/types@1.67.11

## 1.67.10

### Patch Changes

- 2c8c3e4: The per-chunk stylesheet split now reaches the chunks of an app with an entry per page, and compound classes.
  In a multi-page app or under Vike, every page downloaded every page's CSS, and in any app nearly every compound class
  stayed in the entry sheet.
  - A chunk counted as loaded up front if any entry imported it. In a multi-page app, or under Vike, which makes every
    page an entry, that is every chunk but a lazily imported one. Now a chunk counts as loaded up front only when every
    entry reaching the chunk that carries the sheet imports it, so a page's own chunks get sheets of their own, which
    Vite's HTML plugin, its manifest and Vike link on that page alone. A chunk that does not import the one carrying the
    sheet keeps its atoms where they were, since its sheet could be linked ahead of the entry sheet, which the order of
    an atom joined with a class passed in at runtime relies on. An app with one entry splits as before, and so does a
    server environment: Vike links a server page's sheet in the browser wherever the browser's page lacks one hashed the
    same.
  - A compound class was noted as meeting its own atoms on an element, so one standing for an atom another chunk uses
    stayed in the entry sheet with it, and that is nearly every compound. A compound is named in its atoms' rules with
    their declarations, so it cannot compete with them; it now moves with its chunk while the atom stays. What it does
    meet on an element still keeps it in the entry sheet.
  - @bamboocss/config@1.67.10
  - @bamboocss/core@1.67.10
  - @bamboocss/logger@1.67.10
  - @bamboocss/node@1.67.10
  - @bamboocss/shared@1.67.10
  - @bamboocss/types@1.67.10

## 1.67.9

### Patch Changes

- 13bd476: In a production build, an atom whose rule styles an element other than the one carrying its class — written
  under `& > *`, `& svg`, `_icon`, or `& ~ p` with `_hover` — is no longer folded into the compound class written for an
  element's class string. The element carries it beside the compound, as it is. A compound stood for one by a selector
  of its own in the atom's rule, `._compound > *`, which names no class of the element it matches: Chrome files such a
  selector under that element's tag or attribute, or nowhere, and checks it against every element there is on each style
  recalculation, and the sheet held one for every compound of the atom. A production app's sheet held 2,800 of them, and
  its home page of 2,300 elements restyled in 12.5 ms instead of 14.6 ms without them, with every computed style the
  same. Compressed, the stylesheet came out 3 KB smaller, and the page's markup 0.2 KB and its scripts 2 KB larger.
  - A runtime `cx()` written out whole leaves such an atom out of the compound of each combination, and a join of an
    imported style is handed the compound its module writes.
  - @bamboocss/config@1.67.9
  - @bamboocss/core@1.67.9
  - @bamboocss/logger@1.67.9
  - @bamboocss/node@1.67.9
  - @bamboocss/shared@1.67.9
  - @bamboocss/types@1.67.9

## 1.67.8

### Patch Changes

- 171d0ae: In a production build, a selector naming an atom in more than one place — `&&`, `&& > *`, `_dark` with `&&`,
  `& + &` — is no longer rewritten with an `:is()` listing the atom and every compound class holding it at each place,
  which a browser cannot file under a class and so checks against every element on each style recalculation. Where every
  place is on one element, each compound gets a selector of its own, `.compound.compound`; where they are on two, as in
  `& + &`, the selector is written once for each compound at the element it matches and keeps the list at the other.
  Chrome restyled a production app's home page, 2,300 elements, in 5.1 ms instead of 22.3 ms, with every computed style
  the same and the stylesheet the same size within 0.1%.
  - A sheet pruned a second time, as when a framework copies one environment's sheet into another, comes out the same
    instead of nesting `:is()` inside `:is()`.
  - A class under `:not()` or `:nth-child(… of)` is listed with its compounds instead of being replaced by each:
    `.x:not(.compound)` matched an element carrying another compound of the atom, which `.x:not(.atom)` did not.
  - Where an atom and its compound classes number more than 32, `& + &` keeps the list at each element, since writing it
    once for each grows with the square of their number.
  - @bamboocss/config@1.67.8
  - @bamboocss/core@1.67.8
  - @bamboocss/logger@1.67.8
  - @bamboocss/node@1.67.8
  - @bamboocss/shared@1.67.8
  - @bamboocss/types@1.67.8

## 1.67.7

### Patch Changes

- Updated dependencies [ccd577d]
  - @bamboocss/node@1.67.7
  - @bamboocss/config@1.67.7
  - @bamboocss/core@1.67.7
  - @bamboocss/logger@1.67.7
  - @bamboocss/shared@1.67.7
  - @bamboocss/types@1.67.7

## 1.67.6

### Patch Changes

- 07fd640: A production build now merges the rules a compound class is given in each cascade sublayer into one, so an
  element carrying it matches a rule for each sublayer and condition rather than one for each declaration. In
  css-in-js-bench's tabs case, built with `vite build`, an element matched 4.5 rules on average instead of 10.7 in the
  React app and 7.5 instead of 10.7 in the Solid app, and Chromium's style recalculation took 11% less time on a tab
  switch in React and 8% less in Solid, and 13–15% less on the React app's buttons. The sheets come out smaller too:
  2,509 B gzipped instead of 2,641 B for React and 3,196 B instead of 3,244 B for Solid. A documentation site's sheet,
  styled mostly by base and prose rules, shrank 0.5%, and a trial merging its rules this way changed its style
  recalculation by no measurable amount.

  A rule that also names an atom stays as it is, since an element may carry the atom, and so does one holding an
  `!important` declaration or setting a property that its sublayer also sets under another condition, where the order of
  the two rules decides which applies. A sheet pruned a second time, as a framework copying it into another output does,
  comes out the same.
  - @bamboocss/config@1.67.6
  - @bamboocss/core@1.67.6
  - @bamboocss/logger@1.67.6
  - @bamboocss/node@1.67.6
  - @bamboocss/shared@1.67.6
  - @bamboocss/types@1.67.6

## 1.67.5

### Patch Changes

- 8ada673: A `vite build` of one environment now prunes the stylesheet against what the bundle kept, not only against
  what each module's transform wrote. A class keeps its rules only where the emitted JavaScript still writes it, so the
  rules of a component written out at every element using it, of a style whose registration went with its initializer,
  and of a branch a constant decides go with that code. The React app of css-in-js-bench, built with `vite build`, ships
  a sheet of 2,641 B gzipped instead of 3,445 B, and the Solid app one of 3,244 B instead of 3,352 B. Their JavaScript
  is unchanged.

  A registration still in the bundle keeps the rules of its atoms, since a `cx` from another build on the page may read
  it. A build writing an SSR manifest keeps every rule its modules wrote, as a server built in a run of its own can
  render code the client bundle dropped, and so do a watch and a run building several environments or outputs.

  Every pruning build also leaves an atom no element carries out of the `:is()` its compound class is named in, where a
  selector names the atom twice. The prune keeps a selector naming several classes whole, so the atom stayed there
  before.
  - @bamboocss/config@1.67.5
  - @bamboocss/core@1.67.5
  - @bamboocss/logger@1.67.5
  - @bamboocss/node@1.67.5
  - @bamboocss/shared@1.67.5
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

- Updated dependencies [ef32f20]
  - @bamboocss/node@1.67.4
  - @bamboocss/config@1.67.4
  - @bamboocss/core@1.67.4
  - @bamboocss/logger@1.67.4
  - @bamboocss/shared@1.67.4
  - @bamboocss/types@1.67.4

## 1.67.3

### Patch Changes

- cab0fde: Production builds drop the runtime registration of a module-scope style along with the last code reading it.
  A `const base = css(…)` that a runtime `cx()` reads was registered in a statement at the top of its module, which the
  bundler kept after removing every function that read the style, as it does for a component the compiler wrote out at
  every call site. The registration now rides in the style's initializer, as an exported style's already did, so it goes
  with the binding. The stylesheet keeps such a style's rules, since the bundler reports the removal of an export only.
  A style written inline in a component, `cx(css({…}), className)`, still registers where its module starts.
- Updated dependencies [cab0fde]
  - @bamboocss/node@1.67.3
  - @bamboocss/config@1.67.3
  - @bamboocss/core@1.67.3
  - @bamboocss/logger@1.67.3
  - @bamboocss/shared@1.67.3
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

- b8f3136: Read a stylesheet a build left unminified, or one esbuild minified after LightningCSS, as a minified one is
  read.
  - Pruning misread every class after the first of a selector list written with a space after each comma, as a sheet
    left unminified can write one. It kept unused atoms there, or failed the build saying a class it had kept had no
    rule.
  - With `pluginLightningcss()` on Vite 7 or earlier, whose CSS minifier is esbuild, a sheet whose utilities sit in one
    sublayer comes out as `@layer utilities.s010-c0-p3000{…}`, which neither pruning nor `splitCss` read as the
    utilities layer, and the build failed saying its classes had no rule.

- 9c48cea: Bamboo can now compose static properties of local style objects in production builds. For example,
  `cx(styles.card, active && styles.active)` can become a choice between precompiled classes. Properties read only by
  elements or fully compiled joins no longer need runtime registrations.
- 5d0fa4f: Production builds can drop an exported style's runtime registration when the bundler removes the export.
  Bamboo writes the compiled class directly where an intrinsic JSX element reads an exact imported style, unless the
  style is read through a package whose `sideEffects` lets the bundler drop it. Styles passed to components or merged at
  runtime keep their registrations and the CSS rules they need. A `vite build` of one environment that writes no SSR
  manifest also drops the rules only a removed export needed; a run of several `build()` calls sharing the plugin keeps
  them, since a later build can render what an earlier one removed.
- Updated dependencies [8740a1e]
- Updated dependencies [c1505b7]
- Updated dependencies [8f2c7c6]
- Updated dependencies [9c48cea]
- Updated dependencies [5d0fa4f]
  - @bamboocss/node@1.67.2
  - @bamboocss/config@1.67.2
  - @bamboocss/core@1.67.2
  - @bamboocss/logger@1.67.2
  - @bamboocss/shared@1.67.2
  - @bamboocss/types@1.67.2

## 1.67.1

### Patch Changes

- 3be2fa9: A build compiles a recipe lookup that nothing is composed with once per module, where it compiled it again
  for every element written out from the same component. A page of 36 recipe components written out, 12 of them choosing
  a variant at runtime, compiles 12% to 15% faster, and 12% to 16% faster where the components split their props with
  `splitVariantProps`. The dev server writes no component out, so it compiles as it did, and what a build writes is
  unchanged.
  - @bamboocss/config@1.67.1
  - @bamboocss/core@1.67.1
  - @bamboocss/logger@1.67.1
  - @bamboocss/node@1.67.1
  - @bamboocss/shared@1.67.1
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

- e6eb660: Write the same stylesheet from the same sources. A build gave a compound class its rules in the order modules
  finished compiling, which changed from one build to the next, so each build wrote its compounds' selectors in a
  different order and the stylesheet's file name changed with every deploy, though nothing in it had. They are now
  written in name order: three builds of the documentation site write one stylesheet, where two had written two. Only
  the order of selectors within a rule changes, which the cascade does not read.
- 9a04cc0: Read a prop `splitVariantProps` copies as reading it on the props would. Solid 2 compiles a component's props
  to an object whose getters read the caller's scope off `this`, so a getter copied onto the variants or the rest and
  called there found nothing and threw: a Solid 2 recipe component written as the documentation shows one, given a prop
  that reads a signal, failed to render, in the dev server and in builds. Each getter and setter is now bound to the
  props it was copied from. A split of props holding accessors costs about 16 ns more for each, 3% to 8% of the split;
  one of plain values, which is every React component's, costs what it did.
- dda4635: Check what a compiled module still reads of Bamboo against the calls it leaves as written gathered once,
  where each recipe the module declared or imported gathered them again and looked for each of its references in every
  one. A design system's module of thirty recipes, each the class of a component, is checked in about 21 µs where it
  took 32, of about 1.25 ms the compiler spends on it; a module of a few recipes takes what it did. The check runs on
  every module the compiler reads, in the dev server and in builds.
- Updated dependencies [02cfcba]
- Updated dependencies [9a04cc0]
  - @bamboocss/node@1.67.0
  - @bamboocss/shared@1.67.0
  - @bamboocss/config@1.67.0
  - @bamboocss/core@1.67.0
  - @bamboocss/logger@1.67.0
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
  - @bamboocss/node@1.66.0
  - @bamboocss/config@1.66.0
  - @bamboocss/core@1.66.0
  - @bamboocss/logger@1.66.0
  - @bamboocss/shared@1.66.0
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

- Updated dependencies [02da1e9]
- Updated dependencies [6e32b07]
  - @bamboocss/node@1.65.0
  - @bamboocss/shared@1.65.0
  - @bamboocss/config@1.65.0
  - @bamboocss/core@1.65.0
  - @bamboocss/logger@1.65.0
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
- Updated dependencies [41dcb79]
- Updated dependencies [7474779]
- Updated dependencies [61f3ff0]
- Updated dependencies [cc699d7]
  - @bamboocss/core@1.64.12
  - @bamboocss/node@1.64.12
  - @bamboocss/shared@1.64.12
  - @bamboocss/config@1.64.12
  - @bamboocss/logger@1.64.12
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

- 166401c: Import the helpers compiled code calls, `cvaMap` and `splitProps`, from `virtual:bamboo/compiled`, a module
  the Vite plugin serves from its own release, instead of from a `styled-system`. They came from a `styled-system/css`
  the module or its recipe's module imported, which for a recipe of a workspace design system could be that package's
  own `styled-system`, generated by another release. The tables `cvaMap` reads changed format three times in 1.64.8, and
  the `cvaMap` of 1.64.7 reads a table 1.64.8 writes for a wide recipe as selecting nothing: the element lost its
  recipe's classes, with no error. A compiled call and the helper it reaches now always come from the same release.

  The generated `styled-system/css` and `styled-system/css/cx` no longer export `cvaMap` and `splitProps`, which only
  compiled code imported.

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
- Updated dependencies [db3c13a]
- Updated dependencies [67b63c3]
  - @bamboocss/node@1.64.11
  - @bamboocss/shared@1.64.11
  - @bamboocss/config@1.64.11
  - @bamboocss/core@1.64.11
  - @bamboocss/types@1.64.11
  - @bamboocss/logger@1.64.11

## 1.64.10

### Patch Changes

- c981f32: Stop the build's coverage summary counting as declined what never was. A call compiled with the call around
  it, a function that only shares a name with one of Bamboo's, and a `cx()` joining a class the build cannot read were
  all counted as declined, against a share of calls compiled. A project where every call that can compile does read like
  one where some had failed: the docs site printed
  `Compiled 208/237 (88%) … declined: overlapping=13 opaque-composition=13 dynamic=3`.
  - A call nested in one that compiled counts as compiled, and a function that only shares a name is not counted.
  - `cx()` calls that join classes at runtime are named apart. The docs site now prints
    `Compiled 221 calls across 49/60 files; 16 cx() calls join classes at runtime: opaque-composition=13 dynamic=3`.
  - The share is gone. A call that cannot compile fails the build before the summary prints, so it could only ever read
    100%.

- Updated dependencies [f25f83e]
  - @bamboocss/types@1.64.10
  - @bamboocss/node@1.64.10
  - @bamboocss/config@1.64.10
  - @bamboocss/core@1.64.10
  - @bamboocss/logger@1.64.10
  - @bamboocss/shared@1.64.10

## 1.64.9

### Patch Changes

- caf408c: Start `vite dev` without loading TypeScript. To find what the config imports, so that editing one restarts
  the server, the plugin asked the TypeScript compiler to resolve each package the config names, and loading the
  compiler was a third of a small app's start: 236ms became 159ms, and a 1,000-module app's 359ms became 280ms.
  - A package import is resolved as the config bundle resolves it, through `exports` with esbuild's conditions, then
    `module` and `main`, and `#` imports through `imports`. It is followed only into TypeScript source, a workspace
    package whose `main` or `exports` name `src/index.ts`, as before. A build or an installed package is declared once
    the config has loaded, from the files its bundle read.
  - Declaration files are no longer followed. They are never what the config runs, and `@bamboocss/dev` alone led to two
    of them. Where a package gave its types and its source different files, the types were followed and the source was
    not.
  - `@bamboocss/config` no longer depends on TypeScript (24 MB installed), and its declarations no longer import types
    from it.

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
- Updated dependencies [8273a7d]
- Updated dependencies [ab8804e]
  - @bamboocss/config@1.64.9
  - @bamboocss/node@1.64.9
  - @bamboocss/core@1.64.9
  - @bamboocss/logger@1.64.9
  - @bamboocss/shared@1.64.9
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

- 63749e5: A recipe call whose variants are chosen at runtime selects what the same call written with literals selects.
  - A slot read off a slot recipe, `field({ tone, size }).root`, returned the wrong class for most selections where an
    earlier variant styles nothing in that slot: the lookup decided `size` by the value of `tone`. A variant that
    matters only beside another, through a compound variant, did the same to the variants after it.
  - `badge(props)` with `props` undefined selects the defaults, as `badge()` does, where it threw.

- 9a12241: Decide a recipe call's variants apart where each styles declarations of its own:
  `button({ size, tone, shape })`, with `size` setting the padding, `tone` the color and `shape` the radius, compiles to
  a table per variant joined into the same class string, where one table held every combination. Variants decided apart
  do not count toward one another's `maxRecipeStates`, so a recipe with many such variants compiles where it failed the
  build.
  - Variants are still decided together where they write the same property or into the same condition, where both
    override the base, or where a compound variant names them. A call composed with other styles in a `cx()` is decided
    whole.
  - A call with 64 states or fewer keeps one table, which is quicker to read than segments joined on every call.
  - A slot recipe's whole object is a lookup per slot, so each slot's table holds only the variants that style it.

- a6e7819: Declare a recipe lookup's table once at the top of the module, where it was built again inside the call on
  every render: `badge({ tone })` now reads its table rather than allocating one. Calls that select alike share a table,
  and a slot recipe's call still returns an object of its own.
  - A table stays in its call where a statement comes before the module's first import, since that statement would run
    before anything declared there.

- Updated dependencies [c371311]
- Updated dependencies [3e6ecbf]
  - @bamboocss/node@1.64.8
  - @bamboocss/shared@1.64.8
  - @bamboocss/config@1.64.8
  - @bamboocss/core@1.64.8
  - @bamboocss/logger@1.64.8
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

- Updated dependencies [11680bb]
  - @bamboocss/node@1.64.7
  - @bamboocss/config@1.64.7
  - @bamboocss/core@1.64.7
  - @bamboocss/logger@1.64.7
  - @bamboocss/shared@1.64.7
  - @bamboocss/types@1.64.7

## 1.64.6

### Patch Changes

- 9c15d95: Compile recipe calls imported through JavaScript specifiers such as `./styles.js` when they resolve to
  TypeScript source. The Vite skip check now uses the same extension substitutions as the extraction scan, so client and
  SSR bundles keep the recipe's class strings and CSS.
- Updated dependencies [9c15d95]
  - @bamboocss/node@1.64.6
  - @bamboocss/shared@1.64.6
  - @bamboocss/config@1.64.6
  - @bamboocss/core@1.64.6
  - @bamboocss/logger@1.64.6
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

- Updated dependencies [2dbbbc3]
- Updated dependencies [2c3be23]
- Updated dependencies [f1eafd4]
- Updated dependencies [2f924ea]
  - @bamboocss/types@1.64.5
  - @bamboocss/node@1.64.5
  - @bamboocss/config@1.64.5
  - @bamboocss/core@1.64.5
  - @bamboocss/logger@1.64.5
  - @bamboocss/shared@1.64.5

## 1.64.4

### Patch Changes

- 87b7cfe: Skip compiling an included module that names no bamboo entrypoint and imports nothing the project holds, as a
  module outside `include` already was. Parsing one finds no call to fold, and it cost about 0.25 ms a module per build
  environment, 0.43 ms once the module imported packages: a 1,000-module app whose modules mostly hold no styles builds
  42% faster, and 54% faster once those modules import packages.
  - A package import counts when the project holds that package's files, so a workspace design system imported as
    `@acme/ds`, whose source `include` reaches, still has its callers compiled. That now holds for a caller another
    plugin rewrote first, as `@vitejs/plugin-react`'s babel pass does when listed ahead of `bamboocss()`, which shipped
    calling a recipe that no longer existed; and for one outside `include`, which the build now reports instead.
  - Output is unchanged: the docs site's client and server builds, 676 files, are byte-identical.
  - @bamboocss/config@1.64.4
  - @bamboocss/core@1.64.4
  - @bamboocss/logger@1.64.4
  - @bamboocss/node@1.64.4
  - @bamboocss/shared@1.64.4
  - @bamboocss/types@1.64.4

## 1.64.3

### Patch Changes

- Updated dependencies [f777cff]
  - @bamboocss/node@1.64.3
  - @bamboocss/config@1.64.3
  - @bamboocss/core@1.64.3
  - @bamboocss/logger@1.64.3
  - @bamboocss/shared@1.64.3
  - @bamboocss/types@1.64.3

## 1.64.2

### Patch Changes

- Updated dependencies [33bec68]
  - @bamboocss/core@1.64.2
  - @bamboocss/node@1.64.2
  - @bamboocss/config@1.64.2
  - @bamboocss/logger@1.64.2
  - @bamboocss/shared@1.64.2
  - @bamboocss/types@1.64.2

## 1.64.1

### Patch Changes

- 0aebdcf: Compose a `cx()` the compiler can see the way the runtime `cx` merges, by property and conditions, the later
  argument winning. It composed like `css(a, b)`, which merges objects: a later `{ padding: '3' }` replaced an earlier
  `{ padding: { base: '2', md: '4' } }` outright and dropped the `md` padding, which the runtime `cx` keeps when the
  same class arrives as a `className`, so one call rendered differently depending on whether the compiler could see its
  arguments. `{ md: { padding: '4' } }` beside `{ padding: { md: '5' } }` compiled to both classes, and now to the
  later.
  - A recipe lookup the compiler answers beside other `cx()` arguments merges with them the same way.
  - A key that is neither a property nor a condition is reported in every argument, also where a later argument sets the
    same property and the object merge used to drop it unread.
  - @bamboocss/config@1.64.1
  - @bamboocss/core@1.64.1
  - @bamboocss/logger@1.64.1
  - @bamboocss/node@1.64.1
  - @bamboocss/shared@1.64.1
  - @bamboocss/types@1.64.1

## 1.64.0

### Minor Changes

- f002504: Name each utility atom after the property and conditions it sets, so the runtime `cx` merges the classes it
  joins: where a class passed in sets what a component's own class sets, under the same conditions, the later one wins,
  as in `css(a, b)`, however many components forward the `className` on the way, in development and production alike.
  Before, `cx(styles, props.className)` joined the two and the stylesheet's order picked the winner, an order that came
  from the first file to use each value, so an unrelated file could change it.
  - **Every utility class name changes.** A readable name gains a merge code ahead of it, `_`, six characters and `:`:
    `md:w_480px` becomes `_AQSe3b:md:w_480px`. A hashed name is the same code followed by five characters coding the
    value, thirteen characters rather than about six: `_AQSe3b:h5u26`. `cx` merges only names of that shape, so a class
    written by hand is kept as written. Recipe classes keep their names. Both codes are hashes of what the atom sets, so
    builds made apart, a component library and an app, agree on them, and an app's `cx` merges a library's classes when
    the two share a `prefix`.
  - **An important class no longer outlasts a later one for the same property.** `cx` keeps the later, as `css(a, b)`
    does, where both classes used to reach the element and the important one applied. A component that wrote `!` to keep
    its own value over a `className` it is handed loses it to that class.
  - **Regenerate `styled-system`** with `bamboo codegen`: its `cx` does the merging.
  - **A class name written by hand to match a utility has to spell the code**: markup written as HTML, a name assembled
    at runtime for a class `staticCss` emits, a test or a stylesheet selecting a utility by its name. The code is the
    same for every value of one property under one set of conditions, so a readable name can still be assembled from it.
  - **A `toHash` that a `utility:created` hook configures is no longer used**, as a utility class name has the fixed
    shape `cx` reads. The config reports it, and fails under `validation: 'error'`.
  - No two properties share a code under no condition or under one condition the presets define, so a project that does
    not nest conditions or define its own cannot meet a collision. One that does fails the build naming the two pairs,
    rather than let `cx` drop one for the other; at 36 bits that is about one project in 34,000 at 2,000 pairs. Two
    values of one property under one set of conditions landing on one hashed name fail the build as any two hashed names
    always have: about one build in 34,000 at 250 such values, one in 2,100 at a thousand.
  - `cx` keeps each join it has merged, so a repeated join costs a lookup, about what joining did, and a page pays for a
    merge once.
  - `no-unlayered-override` no longer reports a join through Bamboo's `cx`. It still reports every join outside it: a
    template literal, `+`, `clsx` and the like.

### Patch Changes

- Updated dependencies [f002504]
  - @bamboocss/core@1.64.0
  - @bamboocss/types@1.64.0
  - @bamboocss/shared@1.64.0
  - @bamboocss/config@1.64.0
  - @bamboocss/node@1.64.0
  - @bamboocss/logger@1.64.0

## 1.63.0

### Patch Changes

- b190b75: Say so when a class the build finds without a rule had its rule moved into a chunk's own sheet by the
  per-chunk split. A framework that copies an entry sheet into another output without its chunk sheets, as
  `@vitejs/plugin-rsc` did for a server component loaded with `import()`, failed the build with a report blaming a theme
  value nothing resolves, such as a `mixin` the theme does not define. The report now names the chunk and the
  environment that split the sheet, and says the sheet checked is a copy of its entry sheet without those rules.
- c2d8850: Keep the stylesheet whole in the server environment of `@vitejs/plugin-rsc`, so a React Server Components app
  that loads a server component with `import()` builds again. That environment writes the stylesheet, and splitting it
  per chunk gave such a component's chunk a sheet of its utilities, which the plugin links only for a module that
  imports CSS itself. Bamboo's last check, made for the client environment, found those rules missing from the entry
  sheet and failed the build. Other server environments are still split, for a framework such as Astro that links each
  chunk's sheets.
- b165c41: Keep the atoms a `cx()` joins at runtime from its own compiled calls in one sheet when splitting the
  stylesheet per chunk, so a build styles the same split as unsplit. Two runtime recipe lookups in one `cx()`, a lookup
  beside a condition, or more condition combinations than the compiler writes out, are compiled one by one and joined
  rather than merged, so where two set one property the stylesheet's order decides. Each was written in a class string
  of its own, so nothing told the split they meet on one element: one shared with another route stayed in the entry
  sheet while one only this route used moved into its own, which the document orders after the entry sheet rather than
  as the unsplit sheet does. The compiler now records what each such join puts on one element, and the split keeps a
  pair that competes together.
  - @bamboocss/node@1.63.0
  - @bamboocss/config@1.63.0
  - @bamboocss/core@1.63.0
  - @bamboocss/logger@1.63.0
  - @bamboocss/shared@1.63.0
  - @bamboocss/types@1.63.0

## 1.62.1

### Patch Changes

- 24e0bd4: Keep the atoms a `cx()` joins with a class passed in at runtime in the entry sheet when splitting the
  stylesheet per chunk, so what an element ends up with no longer depends on which route the visitor opened first.
  `cx(styles, className)` compiles to a join of the component's atoms with whatever is passed in, and nothing at build
  time says what that is. Where the component sat in a chunk two routes load with `import()`, and both its atom and a
  route's override were used by one chunk each, the two were written into two lazily loaded sheets in one sublayer,
  where source order decides. Each lazy sheet joins the document the first time its chunk loads, so opening one route
  first gave the component's value and opening the other first gave the override, and a reload changed which. From the
  entry sheet, every lazily loaded sheet comes after those atoms.
  - Such atoms are no longer downloaded with their chunk, which makes the entry sheet larger by those atoms.
  - A class joined some other way, through a template literal or `clsx`, is a join the build does not see, and can still
    resolve differently depending on which route loaded first.
  - @bamboocss/config@1.62.1
  - @bamboocss/core@1.62.1
  - @bamboocss/logger@1.62.1
  - @bamboocss/node@1.62.1
  - @bamboocss/shared@1.62.1
  - @bamboocss/types@1.62.1

## 1.62.0

### Patch Changes

- Updated dependencies [65c8c4a]
  - @bamboocss/core@1.62.0
  - @bamboocss/node@1.62.0
  - @bamboocss/config@1.62.0
  - @bamboocss/logger@1.62.0
  - @bamboocss/shared@1.62.0
  - @bamboocss/types@1.62.0

## 1.61.0

### Patch Changes

- 857d4e6: A declaration whose value is an empty string, such as `content: ''`, is reported by the call it is written
  in, as `empty-value`, with what to write instead. CSS has no empty value: the stylesheet drops the declaration, so the
  class the compiler named for it, `content_`, had no rule, and the build failed on that as a mismatch between the
  compiler and the stylesheet, calling it a Bamboo bug and suggesting a workaround that only applies to single-file
  components.
  - An empty `content`, nearly always meant as the empty string a `::before` or `::after` needs to render, is reported
    with `content: '""'`, which is how that is written.
  - Any other empty value is reported as meaning no declaration at all: leave the property out, or write `undefined`
    where it is chosen.
  - The stylesheet no longer reads an empty or blank value back as `0`. `content: ''` was written as `content: 0` under
    `.content_0`, and `width: ''` as `width: var(--sizes-0)`, rules nothing named.

- d1bd873: A mixin compiles to the atoms of the declarations it applies wherever it is applied, alone too, so it ranks
  against every other class on the element as those declarations written there would. A mixin that was the whole style
  kept its one `mixin_*` class, in the `compositions` layer below every other utility, and lost to any of them its
  declarations would rank above:
  - `css({ '& input': { mixin: 'small' } })` lost to the input's own `fontSize`. Since 1.56.5 compiles a mixin combined
    with other styles to atoms, that included the input's own mixin: `css({ flex: '1', mixin: 'large' })` on it won over
    the parent's `small`.
  - `css({ _hover: { mixin: 'card' } })`, and `css({ mixin: 'card' })` with a `_hover` in `card`, never applied on hover
    over a `color` another class on the element set. The same held at a breakpoint.
  - `css({ mixin: 'pad' })` with `paddingTop` in `pad` lost to another class's `padding`, which a longhand outranks.

  The compiler no longer emits `mixin_*` classes: `css({ mixin: 'body' })` compiles to the classes of `body`'s
  declarations written out. A selector or test matching an element by its `mixin_*` class has to match those instead.
  `staticCss` still generates `mixin_*` classes, as before.

  A key in a mixin that is not a condition, such as `_hovr`, is now reported by any call applying the mixin, alone too,
  and fails the build as it already did wherever the mixin was combined with anything else. The mixin's class wrote the
  declaration under no condition at all.

- Updated dependencies [857d4e6]
- Updated dependencies [d1bd873]
  - @bamboocss/core@1.61.0
  - @bamboocss/node@1.61.0
  - @bamboocss/config@1.61.0
  - @bamboocss/logger@1.61.0
  - @bamboocss/shared@1.61.0
  - @bamboocss/types@1.61.0

## 1.60.3

### Patch Changes

- c34dcd4: A Svelte, Astro or Vue component whose markup holds a `<script>`, `<template>` or `<style>` tag is compiled.
  The compiled module carries the tag in a string or a template, as it does for a JSON-LD script in `<svelte:head>`, an
  Astro `<script is:inline>` or a `<template>` element. It was taken for a component not yet compiled and skipped, so
  its `css()` calls reached the browser, where they throw.
- 7a280a9: A shorthand and the property it stands for in one style object, `bg` and `background`, merge as two
  declarations of one CSS rule: the later wins unless the earlier is important and the later is not.
  `css({ bg: 'red!', background: 'blue' })` compiled to `bg_blue`, dropping the important red, in the stylesheet and in
  the class the compiler wrote.
  - Either order keeps the important value, and so does a later value under conditions, which takes it as its base.
  - Otherwise nothing changes: the later still wins, and a later value under conditions still replaces an earlier plain
    one, as it does through `css(a, b)` and a mixin.
  - The generated runtime merge behind `css.raw()` keeps the later value, as before. What it returns is never named at
    runtime, and merging the other way would bring the important parser, 3 KB gzipped, into every bundle that merges
    styles.

- 6f5a5c0: An inline `sva()` written without `slots` compiles, with the slots its styles name. The stylesheet worked
  them out from `base`, `variants` and `compoundVariants`, but the compiler took the recipe for a `cva`, so neither its
  call nor a slot of it was compiled, and the call left in the bundle threw. Both now read the slots through one
  `inferSlots`.
- 55860b3: A dev server restarts for an edit to a preset named by path, `presets: ['./preset.ts']`. Only the config's
  own imports were declared to Vite, and such a preset is bundled on its own as the config loads, so an edit to it
  reached neither Vite's restart nor the plugin's watcher, and the server went on with the old preset until it was
  restarted by hand. The loaded config's files are declared once it has loaded.

  The config's files are declared with `/` on Windows too, which is how Vite names the file an edit reached; spelled
  with `\`, no edit to the config restarted the server there.

- Updated dependencies [4637bce]
- Updated dependencies [7174c56]
- Updated dependencies [4df5660]
- Updated dependencies [e8317ed]
- Updated dependencies [cf5beff]
- Updated dependencies [c2eb8ba]
- Updated dependencies [1d001cb]
- Updated dependencies [8301701]
- Updated dependencies [b33d255]
- Updated dependencies [4e5db20]
- Updated dependencies [140172e]
- Updated dependencies [deb3073]
- Updated dependencies [739ed83]
- Updated dependencies [7a280a9]
- Updated dependencies [492e761]
- Updated dependencies [6f5a5c0]
- Updated dependencies [dc52431]
- Updated dependencies [752bf79]
- Updated dependencies [d3d84ac]
- Updated dependencies [c9ae475]
- Updated dependencies [786db84]
- Updated dependencies [7641d32]
- Updated dependencies [bec901b]
  - @bamboocss/config@1.60.3
  - @bamboocss/core@1.60.3
  - @bamboocss/types@1.60.3
  - @bamboocss/shared@1.60.3
  - @bamboocss/node@1.60.3
  - @bamboocss/logger@1.60.3

## 1.60.2

### Patch Changes

- Updated dependencies [75cb89f]
- Updated dependencies [a624969]
- Updated dependencies [5739004]
- Updated dependencies [ee37e92]
  - @bamboocss/node@1.60.2
  - @bamboocss/shared@1.60.2
  - @bamboocss/config@1.60.2
  - @bamboocss/core@1.60.2
  - @bamboocss/logger@1.60.2
  - @bamboocss/types@1.60.2

## 1.60.1

### Patch Changes

- ea9509e: A `cx()` with four or five conditions now resolves a property the way one with fewer does: the later argument
  wins.

  The compiler writes out every combination of a call's answers, and it used to stop at eight — three conditions. A call
  with more stayed the runtime join, and a join does not merge: where two arguments set the same property, the element
  carried both classes and the browser applied whichever rule the stylesheet held later. That follows where a style was
  declared, not where the call passed it, so `cx(base, !active && muted, …)` with four conditions rendered an inactive
  button in `base`'s color whenever `muted` was declared above `base`.

  The limit is now thirty-two combinations, five conditions. Each combination is still written out whole, so a call's
  output doubles with each condition; one past five stays the runtime join, and is better written as a recipe.

- 9a032f9: The Vite plugin writes `styled-system/` again when a build finds it gone. Having generated it once, a set of
  plugin instances wrote it only after a config change, so a process running several builds with the same plugins and
  cleaning the output between them — a script timing cold builds, a test runner — failed every build after the first on
  `Could not load styled-system/css`.
- Updated dependencies [9a032f9]
  - @bamboocss/node@1.60.1
  - @bamboocss/config@1.60.1
  - @bamboocss/core@1.60.1
  - @bamboocss/logger@1.60.1
  - @bamboocss/shared@1.60.1
  - @bamboocss/types@1.60.1

## 1.60.0

### Minor Changes

- 4f457f5: `cx()` compiles when its arguments name style bindings and choose between them.
  `cx(badge, discount >= 30 && badgeHigh)` — a module-scope `const` holding a `css()` or pattern call, declared beside
  the call or imported from another module, picked with `test && value` or `test ? a : b` — was left to the runtime
  `cx`, which joined the same strings again on every render. Each combination of answers is now composed at build time,
  and the call compiles to a ternary choosing between them:

  ```tsx
  const badge = css({ background: 'amber.500', color: 'white' })
  const badgeHigh = css({ background: 'red.600' })

  cx(badge, discount >= 30 && badgeHigh)
  // (discount >= 30) ? "bg_red.600 c_white" : "bg_amber.500 c_white"
  ```

  They compose as a `cx()` of the `css()` calls themselves always has: declarations merge and later arguments win, so an
  overridden declaration — the amber background above — no longer reaches the markup beside the one that beat it. Where
  the two used to disagree, the stylesheet's order decided which one applied; the argument order decides now, as the
  `cx()` documentation says.

  A class the compiler cannot read — the `className` a component forwards — stays an argument of the runtime `cx`, and
  the rest is composed into one argument beside it: `cx(base, active && selected, className)` compiles to
  `cx((active) ? "…" : "…", className)`, whose two arguments the runtime joins on its fast path. The composed arguments
  merge as above; between them and the forwarded class there is still no conflict guarantee.

  Every condition still runs exactly when, and as often as, it did in the call. Up to three independent conditions —
  eight combinations — are compiled; a call with more, a condition or a forwarded argument reading a Bamboo import or a
  recipe, a forwarded argument standing between two conditions, and a binding that is not a `const` holding a static
  call stay the runtime join they were written as.

### Patch Changes

- Updated dependencies [653bdd2]
- Updated dependencies [f57c834]
  - @bamboocss/core@1.60.0
  - @bamboocss/shared@1.60.0
  - @bamboocss/config@1.60.0
  - @bamboocss/node@1.60.0
  - @bamboocss/logger@1.60.0
  - @bamboocss/types@1.60.0

## 1.59.0

### Patch Changes

- @bamboocss/node@1.59.0
- @bamboocss/config@1.59.0
- @bamboocss/core@1.59.0
- @bamboocss/logger@1.59.0
- @bamboocss/shared@1.59.0
- @bamboocss/types@1.59.0

## 1.58.4

### Patch Changes

- 34bebe6: A style value holding the retired `token(path, fallback)` form, or a curly reference, fails the Vite compile
  in the build's own words. `css({ color: 'token(colors.brand, #fff)' })` failed as a bare `css() — dynamic`, with
  advice to make its values finite and statically analyzable, for a value written as a literal, while `bamboo cssgen`
  named the form and what to write instead. The compiler's line for the call now says the same:
  `` `token(colors.brand, #fff)` in the value `token(colors.brand, #fff)` uses the retired `token(path, fallback)` form. Write `token(colors.brand)` instead. ``
  - The paragraph explaining code the compiler will not run follows only a call the evaluator refused, which it was
    written for. It followed any `dynamic` call with a reason, a `keyframes()` whose stops come from a parameter
    included.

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

- f535866: A `token.value()` of a number compiles under Vite, to the number. Standing alone it failed the build as
  `token() — unresolved-token`, a token that exists, because the compiler wrote string literals only. The default
  preset's `zIndex` tokens are numbers, so `<Dialog zIndex={token.value('zIndex.modal')} />` could not be built. Now
  `token.value('zIndex.modal')` compiles to `1400` and `token.value('zIndex.hide')` to `(-1)`, the numbers the runtime
  returns. A negative one is parenthesized, so a method called on it or a `**` after it reads as it did.
- Updated dependencies [50b8fed]
  - @bamboocss/node@1.58.4
  - @bamboocss/config@1.58.4
  - @bamboocss/core@1.58.4
  - @bamboocss/logger@1.58.4
  - @bamboocss/shared@1.58.4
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
  - @bamboocss/node@1.58.3
  - @bamboocss/types@1.58.3
  - @bamboocss/config@1.58.3
  - @bamboocss/logger@1.58.3
  - @bamboocss/shared@1.58.3

## 1.58.2

### Patch Changes

- Updated dependencies [a046afc]
- Updated dependencies [9f1b8c6]
- Updated dependencies [354a80f]
- Updated dependencies [5a44371]
- Updated dependencies [fb1f988]
- Updated dependencies [0338a3f]
  - @bamboocss/core@1.58.2
  - @bamboocss/config@1.58.2
  - @bamboocss/types@1.58.2
  - @bamboocss/node@1.58.2
  - @bamboocss/logger@1.58.2
  - @bamboocss/shared@1.58.2

## 1.58.1

### Patch Changes

- Updated dependencies [f6480a6]
  - @bamboocss/core@1.58.1
  - @bamboocss/node@1.58.1
  - @bamboocss/config@1.58.1
  - @bamboocss/logger@1.58.1
  - @bamboocss/shared@1.58.1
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

- 26e3978: Compile a `token()` call written inside a `cva` or `sva` config,
  `cva({ base: { color: token('colors.red.300') } })`. It was rewritten in place before the declaration around it was
  erased, and the two edits collided, so the declaration stayed and the build failed reporting the `cva` import as
  `runtime-binding` at it. The call now goes with the declaration, since the stylesheet has already read its value out
  of the config. The same holds for `keyframes()`.
- 98f89b1: A responsive or conditional recipe selection, `button({ size: { base: 'sm', md: 'lg' } })`, fails the build,
  saying to write the condition inside the variant's styles. It compiled into the selection lookup, where the object
  matched no variant, so the element rendered without one and nothing reported it.
  - A config recipe's variant props no longer take a conditional value, which the generated types allowed for a recipe
    without compound variants.

- d4229cc: Find a module the bundler names by a spelling of its own where it really is, and tell the generated runtime
  from the project's source whatever case a Windows drive letter is in.
  - Vite 8 names a module a Windows junction reaches by the target the junction stores, which can spell a folder short
    (`RUNNER~1`) or in a case the disk does not. The inventory holds the file as it really is, and the build refused the
    classes compiled for it as outside the CSS extraction graph. A module the build does not find is looked up once more
    as it really is.
  - A project started from a shell that spells the drive letter in lower case, `d:\app`, compiled its generated
    `styled-system` runtime as its own source.

- Updated dependencies [cd1fdd2]
- Updated dependencies [4224373]
- Updated dependencies [43123c5]
  - @bamboocss/core@1.58.0
  - @bamboocss/node@1.58.0
  - @bamboocss/types@1.58.0
  - @bamboocss/config@1.58.0
  - @bamboocss/logger@1.58.0
  - @bamboocss/shared@1.58.0

## 1.57.6

### Patch Changes

- Updated dependencies [4f49c5f]
  - @bamboocss/types@1.57.6
  - @bamboocss/node@1.57.6
  - @bamboocss/core@1.57.6
  - @bamboocss/config@1.57.6
  - @bamboocss/logger@1.57.6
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
  - @bamboocss/node@1.57.5
  - @bamboocss/config@1.57.5
  - @bamboocss/core@1.57.5
  - @bamboocss/logger@1.57.5
  - @bamboocss/shared@1.57.5
  - @bamboocss/types@1.57.5

## 1.57.4

### Patch Changes

- c1e56af: Name a server environment's copy of the stylesheet after the sheet an environment writing its assets wrote,
  so a server bundle linking it through `virtual:bamboo.css?url` links a file that exists. Vite discards the server's
  copy, and it was named after its own pruned bytes: built before the client, the server pruned against itself alone,
  and every server-rendered page linked a stylesheet no environment wrote.
  - The copy takes the name and bytes of the sheet last written under the same original name, a browser environment's
    first. A sheet counts once its output is written: one another plugin rejected names nothing.
  - When the server's output is written first, its links to the copy move to the sheet the client writes after it, and
    in a watch they move again each time that sheet is written under a new name. A link the process never could move is
    named in a warning as it exits; a copy imported only for its effect, which nothing links, is not.
  - The copy is no longer split per chunk or held for the run to finish, and nothing written changes otherwise.

- 062c63a: Read which classes a stylesheet pruned off the outputs on disk whenever the check for them runs, so a rebuild
  is no longer refused for a class the sheet holds. When the environment completing a run finalized the sheet in its
  output and another plugin then rejected that output, the record the check read still held the sheet's provisional
  losses — only that output being written rebuilt it — and the environment's next rebuild failed naming a class the
  finalized sheet on disk holds. The rebuild after that passed.
- 6ba3c85: Fail a server environment that emits a stylesheet of its own when it newly uses a class the browser's
  stylesheet pruned, as one emitting none fails. Its own sheet keeps the rule, but its pages link the browser
  environment's, so an in-memory run, a run that builds environments one at a time without announcing them, or a watch
  rebuild of that environment passed with the page unstyled until the browser's environment built again. A browser
  environment is still not refused for what its own last sheet pruned, and neither is a server environment linking its
  own copy through `virtual:bamboo.css?url`. The guard reads each environment's `consumer`, so a second environment
  serving a sheet of its own to the browser sets `consumer: 'client'`.
- 6dec6e2: In a watch, prune a stylesheet written while another environment is replacing its output again from source
  once that output is written, so a rebuild of several environments writes what a full build of the same sources would.
  An edit to a module only the server imports rebuilds the client too, and the client's sheet was pruned against the
  server's previous output and written as final: a class new to the extraction shipped with no rule, usually with no
  error, and one extracted before and pruned failed the server's rebuild though the client's could keep it.
  - A sheet is pruned again as each environment it waits for settles — its output written, or its replacement failed —
    so an output another plugin rejects, which no hook reports, holds nothing back.
  - Where the guard stands aside for a sheet about to be pruned again, it has that sheet pruned again with its own
    environment's output once that is written, whatever becomes of the sibling's. A sheet whose output pass pruned it
    with no sibling replacing is final, and the guard reads what it lost, in place of what the sheet before it lost.
  - A full build, and the first build of a watch, are unchanged.
  - @bamboocss/config@1.57.4
  - @bamboocss/core@1.57.4
  - @bamboocss/logger@1.57.4
  - @bamboocss/node@1.57.4
  - @bamboocss/shared@1.57.4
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

- e44039d: On Vite 6, a build that sets `rollupOptions.output` finalizes the stylesheet it deferred. Vite 6 builds the
  outputs it writes from `rollupOptions.output` before Bamboo's `options` hook runs, so the finalizer installed there
  was never on the output written: in a run that builds the client before SSR, the client's sheet, deferred until SSR
  completed, was never finalized, and a class only the server reaches shipped with no rule while the build passed, with
  only a warning at exit. An environment whose output carries no finalizer now completes as one with no
  `rollupOptions.output` does. 1.56.7 had the same gap.
- Updated dependencies [b96f112]
- Updated dependencies [280c7e0]
  - @bamboocss/node@1.57.3
  - @bamboocss/config@1.57.3
  - @bamboocss/core@1.57.3
  - @bamboocss/logger@1.57.3
  - @bamboocss/shared@1.57.3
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
- Updated dependencies [8174af9]
  - @bamboocss/config@1.57.2
  - @bamboocss/node@1.57.2
  - @bamboocss/core@1.57.2
  - @bamboocss/logger@1.57.2
  - @bamboocss/shared@1.57.2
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

- Updated dependencies [7c4cce6]
  - @bamboocss/node@1.57.1
  - @bamboocss/config@1.57.1
  - @bamboocss/core@1.57.1
  - @bamboocss/logger@1.57.1
  - @bamboocss/shared@1.57.1
  - @bamboocss/types@1.57.1

## 1.57.0

### Patch Changes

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

- dd6c070: Read an important mark the way the stylesheet ends up holding it.
  - Any whitespace inside a mark counts, not only CSS's: the build writes each run of it as one space, so `!` and
    `important` with a no-break space between them reach the browser as an important declaration. Read as no mark, a
    value from the config — which reaches the class name sanitized and the stylesheet as written — named a class for an
    ordinary rule while the rule was written as an important one, and the element matched nothing. The class is now
    named from the same value the mark is read from. NUL beside the mark, which the build removes from a value, counts
    as whitespace too.
  - A comment around the mark is not read, as it was not before, though CSS reads one as whitespace: telling a comment's
    `/*` from one in a string or a `url()` is the tokenizer's job. Write the mark last: `red !important /* c */` is
    written as an ordinary declaration, and `no-important` does not report it. A value holding a comment it never closes
    is no CSS at all, and its rule is dropped whatever follows the `/*`.
  - An escape hatch is only brackets that are the whole value: `[a] 1fr [b!]` is two line names around a track, and its
    `!` is no mark. A fallback candidate that is an escape hatch holding the mark, `fallback([a!], b)`, marks the
    declaration, as `[a!]` alone does.
  - `no-important` reads a template literal as it cooks, as the build does, so `` `red\!` `` is reported and
    `` `foo\\!` `` is not. Its suggested fix is written back escaped the way the literal reads: `"\"hi\" !"` became
    `""hi""`, which does not parse, and `'a\\! !'` became `'a\!'`, a mark again. A carriage return in a template, a
    control character and half a surrogate pair are written back as escapes.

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

- 34be068: What pruning a stylesheet removes in an environment whose assets Vite discards — SSR's, unless
  `ssrEmitAssets` is set — is no longer taken for lost: the sheet is never written. It is still pruned and renamed, as
  its name is how a server bundle links the client's sheet. A watch rebuild of such an environment that started using a
  class its first build did not failed with "already pruned out of a stylesheet", naming a class no written sheet had
  ever been without, and so did an SSR rebuild after a client-only edit in a run that announces its environments, where
  the environment completing the run had also taken the others' losses for its own and kept them past the rebuild that
  restored the class. Before Vite 7.1.10, an SSR build with `cssCodeSplit` off, a library's default, writes its sheet
  all the same, and such a rebuild failed there too, though it writes that sheet again with the class's rule: what that
  sheet pruned no longer counts against it, while what the client's pruned still does. And where Vite hands the plugin
  no output to observe — Vite 6 outside a watch — what a build pruned is no longer forgotten once the next environment
  finishes, so the guard answers for a sheet pruned two builds earlier, where it let the build through.

  The error that guard raises now says the classes are in use as an environment finishes, rather than compiled in it,
  names a rebuild of every environment at once in a watch among its causes, and offers writing the build's output,
  announcing the run's environments, restarting the watch, or `pruneCss: false`. The warning a run that never completes
  gives as the process exits now says the rules it lacks are those only an environment compiling after the sheet was
  written reaches.

- fb53ae5: On Vite 8, a watching build no longer reports a class a client rebuild restored as already pruned out of a
  stylesheet. Rolldown hands a watch build one output-options object generation after generation, and the record of what
  a sheet had pruned was found by it, so a class the first sheet pruned and the next restored stayed lost: an SSR
  rebuild that compiled it, of unchanged source included, failed naming it.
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

- 3f5e955: On Windows, an edit to a file only the extractor reads — a JSON theme, a module nothing imports — repaints
  the dev stylesheet.
  - Vite's watcher reports `C:\app\src\theme.json`, and the set of extracted files held `C:/app/src/theme.json`, so the
    edit was taken for one to a file the sheet does not depend on, and dropped. Both are now held and looked up under
    one spelling, separators and the drive letter's case included.
  - The same key is used where a build checks that every statically compiled module is one the extraction read.

- Updated dependencies [96d1679]
- Updated dependencies [f55d8e7]
- Updated dependencies [382e9d1]
- Updated dependencies [fce5d3a]
- Updated dependencies [4c0c5af]
- Updated dependencies [4ea912c]
- Updated dependencies [f184b7b]
- Updated dependencies [14569ac]
- Updated dependencies [faf921e]
- Updated dependencies [fc73dfd]
- Updated dependencies [dd6c070]
- Updated dependencies [0cb809f]
- Updated dependencies [960ca70]
- Updated dependencies [61b3394]
- Updated dependencies [611d1bc]
- Updated dependencies [04f8720]
- Updated dependencies [5730bb3]
- Updated dependencies [a055085]
- Updated dependencies [49c7a7c]
- Updated dependencies [63336e0]
- Updated dependencies [697185e]
- Updated dependencies [e8cca66]
- Updated dependencies [f46e9f6]
- Updated dependencies [00076f6]
- Updated dependencies [77a276d]
- Updated dependencies [c58eea4]
- Updated dependencies [b38a97a]
- Updated dependencies [34c29c4]
- Updated dependencies [cab6edf]
- Updated dependencies [f9dbab9]
  - @bamboocss/node@1.57.0
  - @bamboocss/shared@1.57.0
  - @bamboocss/config@1.57.0
  - @bamboocss/types@1.57.0
  - @bamboocss/core@1.57.0
  - @bamboocss/logger@1.57.0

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
- Updated dependencies [7c4bfbc]
- Updated dependencies [3f084fb]
  - @bamboocss/node@1.56.7
  - @bamboocss/config@1.56.7
  - @bamboocss/core@1.56.7
  - @bamboocss/logger@1.56.7
  - @bamboocss/shared@1.56.7
  - @bamboocss/types@1.56.7

## 1.56.6

### Patch Changes

- 6e442c6: Keep every utility above preflight and global styles when a per-route stylesheet loads before the entry
  stylesheet.
  - Layers rank by when the document first declares them. A route sheet held only the `utilities` layer, so when a
    server rendered its link first, or a cache delivered it first, `utilities` was declared before `reset`, `base` and
    `tokens` and ranked below them: the global `* { margin: 0 }` beat every margin utility on the page.
  - Each route sheet now opens with the entry sheet's layer order, `@layer reset,base,tokens,utilities;` (35 bytes),
    rebuilt from the order of the blocks where LightningCSS, Vite 8's default CSS minifier, folded the statement away.
    The entry sheet is unchanged.

- 3a4df49: Fail the build on a nested key that is neither a property nor a condition, instead of compiling it to a class
  no rule matches.
  - `css({ _hovr: { color: 'red.300' } })` compiled to `_hovr:c_red.300`, while the stylesheet dropped the key and wrote
    the `color` with no condition at all, so the element went unstyled and nothing said so. The call is now reported
    where it is written, with what the key was probably meant to be:
    ``css() — unknown-condition: `_hovr` is not a condition; did you mean `_hover`?``.
  - A selector written without `&` is reported the same way, with the key it needs: `svg` → `'& svg'`, `has: { svg: … }`
    → `'&:has(svg)'`, `:hover` → `'&:hover'`.
  - In a recipe, the declaration holding the key reports it, and so does any call compiling the variant it is in.
  - @bamboocss/config@1.56.6
  - @bamboocss/core@1.56.6
  - @bamboocss/logger@1.56.6
  - @bamboocss/node@1.56.6
  - @bamboocss/shared@1.56.6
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

- Updated dependencies [8bd9524]
- Updated dependencies [79d72d0]
- Updated dependencies [1fef999]
  - @bamboocss/node@1.56.5
  - @bamboocss/core@1.56.5
  - @bamboocss/config@1.56.5
  - @bamboocss/logger@1.56.5
  - @bamboocss/shared@1.56.5
  - @bamboocss/types@1.56.5

## 1.56.4

### Patch Changes

- 1f6508e: Keep breakpoint precedence in per-route stylesheets when the CSS minifier removes the sublayer order
  statement.
  - LightningCSS, which is Vite 8's default CSS minifier and what `pluginLightningcss()` runs, folds the `@layer` order
    statement into the order of the blocks. `splitCss` relied on that statement to keep the utility sublayers in order
    across the entry sheet and each route's sheet, so a lower breakpoint used only by a lazily loaded route could beat a
    higher one kept in the entry, in production builds only.
  - The split now rebuilds the statement from the order of the blocks and writes it into the entry sheet as well as
    every route sheet. Sheets whose statement survived (esbuild, or no minification) are emitted byte-for-byte as
    before.
  - @bamboocss/config@1.56.4
  - @bamboocss/core@1.56.4
  - @bamboocss/logger@1.56.4
  - @bamboocss/node@1.56.4
  - @bamboocss/shared@1.56.4
  - @bamboocss/types@1.56.4

## 1.56.3

### Patch Changes

- 3d27178: Recognize `.tsrx` modules in the Vite compiler and parse them with TSX syntax.
  - @bamboocss/config@1.56.3
  - @bamboocss/core@1.56.3
  - @bamboocss/logger@1.56.3
  - @bamboocss/node@1.56.3
  - @bamboocss/shared@1.56.3
  - @bamboocss/types@1.56.3

## 1.56.2

### Patch Changes

- Updated dependencies [dfea0e6]
  - @bamboocss/node@1.56.2
  - @bamboocss/config@1.56.2
  - @bamboocss/core@1.56.2
  - @bamboocss/logger@1.56.2
  - @bamboocss/shared@1.56.2
  - @bamboocss/types@1.56.2

## 1.56.1

### Patch Changes

- Updated dependencies [2a070c4]
  - @bamboocss/core@1.56.1
  - @bamboocss/node@1.56.1
  - @bamboocss/config@1.56.1
  - @bamboocss/logger@1.56.1
  - @bamboocss/shared@1.56.1
  - @bamboocss/types@1.56.1

## 1.56.0

### Minor Changes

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

### Patch Changes

- dc21744: Fix Astro and Qwik builds.
  - **Astro:** `.astro` components failed extraction with `Unexpected token`, which failed every Astro build. They are
    now converted to TSX with Astro's own compiler before extraction. This is built into `@bamboocss/node`, so there is
    no plugin to install. `@astrojs/compiler` is an optional peer dependency, and `astro` already installs it.
  - **Astro:** the prerender build keeps the stylesheet module in a chunk and inlines it into each page, so it emits no
    CSS asset. This no longer fails as a missing stylesheet. A client bundle must still emit the stylesheet as an asset.
  - **Qwik:** the client build failed with "an output plugin changed or removed the generated stylesheet" because Qwik
    writes a `q-manifest.json` that quotes each stylesheet's text. Only CSS assets are compared now, so a new asset
    quoting the sheet is not mistaken for a rewrite of it.

- 4884586: Cache cross-file values between Vite transforms.

  Each transform used to re-read and re-parse every module a value or recipe was resolved through. A module importing
  from a 50-module barrel took 11.7 ms per transform, and it paid that again on every re-transform after an edit.
  Resolved exports and imported recipes are now remembered across transforms. An entry is used only while every file it
  read still has the same content, including files that did not exist yet. On that barrel a transform now takes 0.5 ms.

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

- Updated dependencies [48ae5d6]
- Updated dependencies [dc21744]
- Updated dependencies [c359c59]
- Updated dependencies [3040ccf]
- Updated dependencies [9a2a35e]
- Updated dependencies [5624173]
- Updated dependencies [4884586]
- Updated dependencies [5cd72d9]
- Updated dependencies [c1b2e5b]
- Updated dependencies [603d580]
- Updated dependencies [6f122c5]
- Updated dependencies [298b0ea]
- Updated dependencies [88e5481]
- Updated dependencies [e2b4a27]
  - @bamboocss/node@1.56.0
  - @bamboocss/core@1.56.0
  - @bamboocss/config@1.56.0
  - @bamboocss/shared@1.56.0
  - @bamboocss/types@1.56.0
  - @bamboocss/logger@1.56.0

## 1.55.8

### Patch Changes

- 8097840: Stop Rolldown logging a bundle-assignment warning on every build.

  After pruning renames the stylesheet, the asset is also re-keyed in the bundle so a plugin that looks it up by its new
  name finds it — `@vitejs/plugin-rsc` does exactly that. Rolldown does not support the assignment: it ignores it and
  logs `[plugin bamboocss:css-early] Error: This plugin assigns to bundle variable … This will be ignored` once per
  build. The message says `Error`, names Bamboo, and describes a write that was already being discarded, so it read as a
  Bamboo failure in the build output of every Vite 8 project.

  It cannot be caught — the bundler logs it rather than throwing — so the assignment is now skipped on a bundler that
  would refuse it. Nothing is lost: the rename still reaches disk through the asset's `fileName`, and every recorded
  reference was already carried across separately.

  Detected from `build.rolldownOptions` on the resolved config rather than from `rolldownVersion` on an imported `vite`.
  This package declares `vite` as a peer, so importing it resolves to Bamboo's own copy — which in a pnpm project is a
  different Vite from the one running the build, and answered the question wrongly.

- Updated dependencies [8097840]
  - @bamboocss/core@1.55.8
  - @bamboocss/node@1.55.8
  - @bamboocss/config@1.55.8
  - @bamboocss/extractor@1.55.8
  - @bamboocss/logger@1.55.8
  - @bamboocss/shared@1.55.8
  - @bamboocss/ts-ast@1.55.8
  - @bamboocss/types@1.55.8

## 1.55.7

### Patch Changes

- Updated dependencies [7e366cb]
  - @bamboocss/core@1.55.7
  - @bamboocss/node@1.55.7
  - @bamboocss/config@1.55.7
  - @bamboocss/extractor@1.55.7
  - @bamboocss/logger@1.55.7
  - @bamboocss/shared@1.55.7
  - @bamboocss/ts-ast@1.55.7
  - @bamboocss/types@1.55.7

## 1.55.6

### Patch Changes

- 235afe9: Decide atom order by the source inventory rather than by the order modules are transformed in, and keep two
  atoms that can compete in the same stylesheet.

  Utilities are written into cascade sublayers keyed by specificity, condition and property priority, so rules that
  differ in any of those resolve by their sublayer. Rules that agree on all three share one sublayer, and inside a
  sublayer the winner is still the later rule — `cx(css({ color }), css({ color }))` is exactly that shape. Two things
  could therefore change which declaration won:
  - **Transform order.** File owners took their order from a counter bumped on arrival. The extraction lane is
    reconciled against a deterministic inventory, but a bundler transform is not: it arrives in module-graph order,
    which differs between a client and an SSR environment of one app. The two environments emitted the same atoms in
    different orders, so a variant that won in the server's sheet lost in the client's and rendered unstyled before
    hydration. Owner rank is now a property of the file, shared by both lanes that read it, and
    `reconcileFileOwnerOrder` applies an inventory's order to every lane rather than to the one reporting it.
  - **The per-chunk split.** An atom exclusive to a lazily loaded chunk moves into that chunk's stylesheet. The entry
    and chunk sheets have no defined order relative to each other, so moving one member of a same-sublayer pair left the
    winner to whichever sheet the browser parsed first, which varies with caching and preload. The split now holds back
    an atom when some element carries it together with another atom in the same sublayer that would not travel with it.
    Atoms that never co-occur, and co-occurring atoms whose sublayers already order them, still split as before.

  Nothing about the precedence contract changes: the cascade-oracle snapshot is untouched, and the emitted sheet is
  byte-identical for any single-environment build. What changes is that two builds of one project now agree.

- Updated dependencies [235afe9]
  - @bamboocss/core@1.55.6
  - @bamboocss/node@1.55.6
  - @bamboocss/config@1.55.6
  - @bamboocss/extractor@1.55.6
  - @bamboocss/logger@1.55.6
  - @bamboocss/shared@1.55.6
  - @bamboocss/ts-ast@1.55.6
  - @bamboocss/types@1.55.6

## 1.55.5

### Patch Changes

- 8284292: Merge a top-level `base` into the rest of a `css()` call instead of letting it replace the blocks they share.
  `css({ _hover: { color: 'red.300' } }, { base: { _hover: { bg: 'blue.500' } } })` compiled to `hover:bg_blue.500`
  alone: the `_hover` block in `base` replaced the one beside it, so the red declaration's class was never put on the
  element, although its rule was still emitted into the stylesheet. Both classes are now named, and a declaration
  repeated in `base` still wins.
- Updated dependencies [8284292]
- Updated dependencies [8284292]
  - @bamboocss/shared@1.55.5
  - @bamboocss/config@1.55.5
  - @bamboocss/core@1.55.5
  - @bamboocss/extractor@1.55.5
  - @bamboocss/node@1.55.5
  - @bamboocss/types@1.55.5
  - @bamboocss/logger@1.55.5
  - @bamboocss/ts-ast@1.55.5

## 1.55.4

### Patch Changes

- Updated dependencies [100becd]
  - @bamboocss/types@1.55.4
  - @bamboocss/config@1.55.4
  - @bamboocss/core@1.55.4
  - @bamboocss/logger@1.55.4
  - @bamboocss/node@1.55.4
  - @bamboocss/extractor@1.55.4
  - @bamboocss/shared@1.55.4
  - @bamboocss/ts-ast@1.55.4

## 1.55.3

### Patch Changes

- 7b0168a: Serve `virtual:bamboo.css?url` on the dev server. TanStack Start's template links its stylesheet through a
  `?url` import, and linking Bamboo's stylesheet the same way failed the first server render.

  A build already handled `?url`: Vite's CSS plugin emits the stylesheet as an asset and exports that asset's name. A
  dev server leaves `?url` to Vite's asset plugin, which skips a module with no file behind it, so the stylesheet's CSS
  came back as the module itself — a parse failure in the SSR runner, and a syntax error in the browser.

  The dev server now exports the URL a `<link>` fetches the stylesheet from, behind the server's `origin` and `base`.
  That request is served as CSS, and an edit reaches it the way it reaches an imported stylesheet.
  - @bamboocss/config@1.55.3
  - @bamboocss/core@1.55.3
  - @bamboocss/extractor@1.55.3
  - @bamboocss/logger@1.55.3
  - @bamboocss/node@1.55.3
  - @bamboocss/shared@1.55.3
  - @bamboocss/ts-ast@1.55.3
  - @bamboocss/types@1.55.3

## 1.55.2

### Patch Changes

- 5586ec9: Keep the stylesheet hot-updating when something requests it before anything imports it, which TanStack Start
  does whenever `__root.tsx` imports `virtual:bamboo.css` (#114).

  An edit that added a style repainted the component with its new class, but the rule never arrived: the dev server kept
  serving the previous stylesheet until a restart. Importing the stylesheet from `router.tsx` avoided it, at the cost of
  server-rendered pages arriving unstyled in development.

  The plugin registered every extracted file as a dependency of the stylesheet from `load`. Vite attaches those
  registrations to the module's node in its graph, and a request for a module the graph has no node for yet runs `load`
  first and creates the node afterwards, so the registrations were dropped and no edit propagated to the stylesheet in
  that environment. A browser's own import never meets this, because the importer creates the node first. TanStack
  Start's dev-only SSR style collection does: it requests the stylesheet from the client environment on the server,
  before the browser has asked for it.

  A dev server now registers the files from `transform`, where the node always exists. A build still registers them from
  `load`, so `vite build --watch` is unchanged.

  TanStack Start also has an installation guide now, covering where to import the stylesheet and why.
  - @bamboocss/config@1.55.2
  - @bamboocss/core@1.55.2
  - @bamboocss/extractor@1.55.2
  - @bamboocss/logger@1.55.2
  - @bamboocss/node@1.55.2
  - @bamboocss/shared@1.55.2
  - @bamboocss/ts-ast@1.55.2
  - @bamboocss/types@1.55.2

## 1.55.1

### Patch Changes

- 24c933a: Report a `cx()` that joins compiled atoms with an opaque class under its own diagnostic reason.

  Such a call was counted as a plain `dynamic` skip, which is also what an unanalyzable `css()` argument produces — so
  `reportSkipped` and the build summary could not tell the two apart. They are now separated as `opaque-composition`.

  This does not change what compiles. The call still passes the build, for the reason it always has: forwarding a
  `className` prop is how components are written, and there is usually no other shape available. Only calls that mix
  both halves are classified this way; a `cx()` whose arguments are all opaque stays `dynamic`.
  - @bamboocss/config@1.55.1
  - @bamboocss/core@1.55.1
  - @bamboocss/extractor@1.55.1
  - @bamboocss/logger@1.55.1
  - @bamboocss/node@1.55.1
  - @bamboocss/shared@1.55.1
  - @bamboocss/ts-ast@1.55.1
  - @bamboocss/types@1.55.1

## 1.55.0

### Patch Changes

- Updated dependencies [cdfe42c]
  - @bamboocss/node@1.55.0
  - @bamboocss/config@1.55.0
  - @bamboocss/core@1.55.0
  - @bamboocss/extractor@1.55.0
  - @bamboocss/logger@1.55.0
  - @bamboocss/shared@1.55.0
  - @bamboocss/ts-ast@1.55.0
  - @bamboocss/types@1.55.0

## 1.54.2

### Patch Changes

- Updated dependencies [1f4ec2e]
  - @bamboocss/node@1.54.2
  - @bamboocss/config@1.54.2
  - @bamboocss/core@1.54.2
  - @bamboocss/extractor@1.54.2
  - @bamboocss/logger@1.54.2
  - @bamboocss/shared@1.54.2
  - @bamboocss/ts-ast@1.54.2
  - @bamboocss/types@1.54.2

## 1.54.1

### Patch Changes

- Updated dependencies [b541413]
  - @bamboocss/types@1.54.1
  - @bamboocss/config@1.54.1
  - @bamboocss/core@1.54.1
  - @bamboocss/logger@1.54.1
  - @bamboocss/node@1.54.1
  - @bamboocss/extractor@1.54.1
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

- 52e847c: Give each lazily loaded chunk a stylesheet of the utilities only it uses.
  - An atom only one lazily loaded chunk's modules emit is moved out of the entry sheet into a sheet of that chunk's
    own, attached where Vite's own plumbing reads it: the manifest lists it under the chunk, the preload helper fetches
    it before the chunk runs, and a framework that copies a build's stylesheets by the names its chunks recorded copies
    it too. An atom two chunks share, one the entry reaches, or one `staticCss` asked for stays in the entry sheet, so
    nothing is downloaded twice.
  - Precedence is unaffected: it lives in the cascade sublayers, and every chunk sheet repeats the sublayer order
    statement. Builds only, and only where Vite's `build.cssCodeSplit` is on. `splitCss: false` keeps one sheet.

- 7161a9f: Prune the stylesheet against every build environment, not only the one that emits it.
  - A run that announces its environments — `builder` in the Vite config, which every framework building more than one
    sets — now prunes the stylesheet against what it knows when it is emitted, and prunes it again from source once the
    last environment has written its output. When that restores a rule, the final bytes go under a new name and every
    written reference moves with them, across environments, along with any copy of the sheet another output carries.
  - A class only the server graph reaches keeps its rule, so a styled component that renders only on the server, or a
    React Server Component, no longer fails the build or needs `pruneCss: false`.
  - The sheet is pruned in a `pre`-ordered `generateBundle` hook, before any other plugin reads its name. A framework
    that records asset names in its own hook records the final one; `@vitejs/plugin-rsc` did not, and every
    server-rendered page linked a stylesheet that no longer existed.
  - An in-memory build, and a run that builds environments one at a time without announcing them, prune as before; the
    guard that fails a later environment naming a pruned class now explains how to announce the run.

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
  - @bamboocss/node@1.54.0
  - @bamboocss/core@1.54.0
  - @bamboocss/ts-ast@1.54.0
  - @bamboocss/types@1.54.0
  - @bamboocss/shared@1.54.0
  - @bamboocss/extractor@1.54.0
  - @bamboocss/config@1.54.0
  - @bamboocss/logger@1.54.0

## 1.53.1

### Patch Changes

- @bamboocss/node@1.53.1
- @bamboocss/config@1.53.1
- @bamboocss/core@1.53.1
- @bamboocss/extractor@1.53.1
- @bamboocss/logger@1.53.1
- @bamboocss/shared@1.53.1
- @bamboocss/ts-ast@1.53.1
- @bamboocss/types@1.53.1

## 1.53.0

### Patch Changes

- Updated dependencies [1352cba]
- Updated dependencies [5ea4969]
  - @bamboocss/node@1.53.0
  - @bamboocss/config@1.53.0
  - @bamboocss/core@1.53.0
  - @bamboocss/extractor@1.53.0
  - @bamboocss/logger@1.53.0
  - @bamboocss/shared@1.53.0
  - @bamboocss/ts-ast@1.53.0
  - @bamboocss/types@1.53.0

## 1.52.0

### Patch Changes

- Updated dependencies [a019d80]
  - @bamboocss/node@1.52.0
  - @bamboocss/config@1.52.0
  - @bamboocss/core@1.52.0
  - @bamboocss/extractor@1.52.0
  - @bamboocss/logger@1.52.0
  - @bamboocss/shared@1.52.0
  - @bamboocss/ts-ast@1.52.0
  - @bamboocss/types@1.52.0

## 1.51.6

### Patch Changes

- Updated dependencies [f6c9f14]
  - @bamboocss/ts-ast@1.51.6
  - @bamboocss/extractor@1.51.6
  - @bamboocss/node@1.51.6
  - @bamboocss/types@1.51.6
  - @bamboocss/config@1.51.6
  - @bamboocss/core@1.51.6
  - @bamboocss/logger@1.51.6
  - @bamboocss/shared@1.51.6

## 1.51.5

### Patch Changes

- Updated dependencies [c34c5c6]
  - @bamboocss/ts-ast@1.51.5
  - @bamboocss/extractor@1.51.5
  - @bamboocss/node@1.51.5
  - @bamboocss/types@1.51.5
  - @bamboocss/config@1.51.5
  - @bamboocss/core@1.51.5
  - @bamboocss/logger@1.51.5
  - @bamboocss/shared@1.51.5

## 1.51.4

### Patch Changes

- Updated dependencies [8dd279f]
  - @bamboocss/ts-ast@1.51.4
  - @bamboocss/extractor@1.51.4
  - @bamboocss/node@1.51.4
  - @bamboocss/types@1.51.4
  - @bamboocss/config@1.51.4
  - @bamboocss/core@1.51.4
  - @bamboocss/logger@1.51.4
  - @bamboocss/shared@1.51.4

## 1.51.3

### Patch Changes

- @bamboocss/node@1.51.3
- @bamboocss/config@1.51.3
- @bamboocss/core@1.51.3
- @bamboocss/extractor@1.51.3
- @bamboocss/logger@1.51.3
- @bamboocss/shared@1.51.3
- @bamboocss/ts-ast@1.51.3
- @bamboocss/types@1.51.3

## 1.51.2

### Patch Changes

- Updated dependencies [b8236e1]
  - @bamboocss/ts-ast@1.51.2
  - @bamboocss/node@1.51.2
  - @bamboocss/extractor@1.51.2
  - @bamboocss/types@1.51.2
  - @bamboocss/config@1.51.2
  - @bamboocss/core@1.51.2
  - @bamboocss/logger@1.51.2
  - @bamboocss/shared@1.51.2

## 1.51.1

### Patch Changes

- Updated dependencies [52e0a17]
  - @bamboocss/ts-ast@1.51.1
  - @bamboocss/extractor@1.51.1
  - @bamboocss/node@1.51.1
  - @bamboocss/types@1.51.1
  - @bamboocss/config@1.51.1
  - @bamboocss/core@1.51.1
  - @bamboocss/logger@1.51.1
  - @bamboocss/shared@1.51.1

## 1.51.0

### Patch Changes

- Updated dependencies [11cb45f]
  - @bamboocss/extractor@1.51.0
  - @bamboocss/types@1.51.0
  - @bamboocss/node@1.51.0
  - @bamboocss/config@1.51.0
  - @bamboocss/core@1.51.0
  - @bamboocss/logger@1.51.0
  - @bamboocss/shared@1.51.0
  - @bamboocss/ts-ast@1.51.0

## 1.50.1

### Patch Changes

- Updated dependencies [01a6da7]
  - @bamboocss/core@1.50.1
  - @bamboocss/node@1.50.1
  - @bamboocss/config@1.50.1
  - @bamboocss/extractor@1.50.1
  - @bamboocss/logger@1.50.1
  - @bamboocss/shared@1.50.1
  - @bamboocss/ts-ast@1.50.1
  - @bamboocss/types@1.50.1

## 1.50.0

### Minor Changes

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

- Updated dependencies [f0a9265]
- Updated dependencies [950df68]
- Updated dependencies [0f13170]
- Updated dependencies [f0a9265]
- Updated dependencies [cc61685]
- Updated dependencies [c1870de]
- Updated dependencies [c1870de]
- Updated dependencies [0c1a53a]
- Updated dependencies [64a9b2f]
  - @bamboocss/core@1.50.0
  - @bamboocss/shared@1.50.0
  - @bamboocss/node@1.50.0
  - @bamboocss/ts-ast@1.50.0
  - @bamboocss/extractor@1.50.0
  - @bamboocss/config@1.50.0
  - @bamboocss/types@1.50.0
  - @bamboocss/logger@1.50.0

## 1.49.0

### Patch Changes

- Updated dependencies [0030767]
  - @bamboocss/node@1.49.0
  - @bamboocss/config@1.49.0
  - @bamboocss/core@1.49.0
  - @bamboocss/extractor@1.49.0
  - @bamboocss/logger@1.49.0
  - @bamboocss/shared@1.49.0
  - @bamboocss/types@1.49.0

## 1.48.5

### Patch Changes

- 86130d3: Stabilize Vite watch lifecycle regression coverage across filesystem notification backends.
  - @bamboocss/config@1.48.5
  - @bamboocss/core@1.48.5
  - @bamboocss/extractor@1.48.5
  - @bamboocss/logger@1.48.5
  - @bamboocss/node@1.48.5
  - @bamboocss/shared@1.48.5
  - @bamboocss/types@1.48.5

## 1.48.4

### Patch Changes

- ff87017: Maintain reference-counted transform reachability so output projections no longer rescan every module
  artifact.
  - @bamboocss/config@1.48.4
  - @bamboocss/core@1.48.4
  - @bamboocss/extractor@1.48.4
  - @bamboocss/logger@1.48.4
  - @bamboocss/node@1.48.4
  - @bamboocss/shared@1.48.4
  - @bamboocss/types@1.48.4

## 1.48.3

### Patch Changes

- 6fc2a51: Skip cached-metadata cloning and validation for fresh transform artifacts while retaining authenticated
  replay for cached metadata.
  - @bamboocss/config@1.48.3
  - @bamboocss/core@1.48.3
  - @bamboocss/extractor@1.48.3
  - @bamboocss/logger@1.48.3
  - @bamboocss/node@1.48.3
  - @bamboocss/shared@1.48.3
  - @bamboocss/types@1.48.3

## 1.48.2

### Patch Changes

- Updated dependencies [02c50be]
  - @bamboocss/node@1.48.2
  - @bamboocss/config@1.48.2
  - @bamboocss/core@1.48.2
  - @bamboocss/extractor@1.48.2
  - @bamboocss/logger@1.48.2
  - @bamboocss/shared@1.48.2
  - @bamboocss/types@1.48.2

## 1.48.1

### Patch Changes

- ae0a3f0: Make Vite development stylesheet rebuilds consume known dirty paths instead of globbing and statting every
  source on each edit. Additions and deletions still reconcile the complete inventory, while cached metadata and watcher
  coverage keep ordinary edits incremental.
- Updated dependencies [ae0a3f0]
  - @bamboocss/node@1.48.1
  - @bamboocss/config@1.48.1
  - @bamboocss/core@1.48.1
  - @bamboocss/extractor@1.48.1
  - @bamboocss/logger@1.48.1
  - @bamboocss/shared@1.48.1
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

- 235397c: Remove the incompatible cascade-layer `polyfill` configuration and CLI flags from the Vite-only styling
  integration.

### Patch Changes

- Updated dependencies [b961974]
- Updated dependencies [49839f1]
- Updated dependencies [235397c]
  - @bamboocss/node@1.48.0
  - @bamboocss/core@1.48.0
  - @bamboocss/shared@1.48.0
  - @bamboocss/types@1.48.0
  - @bamboocss/config@1.48.0
  - @bamboocss/extractor@1.48.0
  - @bamboocss/logger@1.48.0

## 1.47.0

### Minor Changes

- df4a653: Require Vite as the styling integration. Vue, Svelte and Astro compile after the framework plugin; the
  PostCSS package and CLI export are removed.

### Patch Changes

- Updated dependencies [74f06ce]
- Updated dependencies [df4a653]
  - @bamboocss/node@1.47.0
  - @bamboocss/config@1.47.0
  - @bamboocss/core@1.47.0
  - @bamboocss/extractor@1.47.0
  - @bamboocss/logger@1.47.0
  - @bamboocss/shared@1.47.0
  - @bamboocss/types@1.47.0

## 1.46.3

### Patch Changes

- 31207d3: Diagnose unresolved composition values instead of failing late with the wrong advice.

  A composition value spelled with a slash — `mixin: 'text-ol/regular'` — is a membership question against a closed
  vocabulary, but the unresolved-value warning's identifier gate rejected the slash before consulting the enumeration. A
  misspelled mixin therefore warned nowhere, produced no rule, and surfaced only at the end of a production build as a
  class the compiled output names with no rule behind it — reported, wrongly, as a stale-generation problem to file as a
  compiler bug.
  - The warning now fires for a missing member of any slashed vocabulary, exactly like a dotted token path, and stays
    silent where a vocabulary has no slashed members, since CSS spells real values that way.
  - The output guard's error now distinguishes its two situations. When every orphaned class was extracted, the guidance
    points at the value that generated no declarations and at `unresolvedToken: 'error'` for failing fast at the call;
    the rebuild-your-outputs and report-a-bug guidance is reserved for the mixed-generation case it was written for.

- Updated dependencies [31207d3]
  - @bamboocss/core@1.46.3
  - @bamboocss/node@1.46.3
  - @bamboocss/config@1.46.3
  - @bamboocss/extractor@1.46.3
  - @bamboocss/logger@1.46.3
  - @bamboocss/shared@1.46.3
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
  - @bamboocss/node@1.46.2
  - @bamboocss/extractor@1.46.2
  - @bamboocss/types@1.46.2
  - @bamboocss/config@1.46.2
  - @bamboocss/core@1.46.2
  - @bamboocss/logger@1.46.2
  - @bamboocss/shared@1.46.2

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

- Updated dependencies [ef618b8]
  - @bamboocss/node@1.46.1
  - @bamboocss/config@1.46.1
  - @bamboocss/core@1.46.1
  - @bamboocss/extractor@1.46.1
  - @bamboocss/logger@1.46.1
  - @bamboocss/shared@1.46.1
  - @bamboocss/types@1.46.1

## 1.46.0

### Minor Changes

- 0135182: Prune the stylesheet in SSR builds, where it never ran before.

  `pruneCss` removes rules for atoms no compiled module can emit. It held pruning back until every environment of the
  run had contributed, because the stylesheet is emitted and finalized by the environment that _imports_ it — the client
  — which finishes before the server environment has transformed a single module.

  That condition is never met under react-router, Remix, Nuxt, SvelteKit or Qwik: every one builds the client first. So
  the feature was inert in most production apps, and silently, because a build with nothing to prune looks exactly like
  one that skipped it. Measured on a react-router app, a component file imported by nothing still contributed its full
  7.2 kB of rules to the shipped sheet.

  It now prunes against what the emitting environment compiled. The case that made waiting look necessary — a class only
  the server graph reaches — is caught rather than shipped: `buildEnd` intersects every later environment's compiled
  classes against what was pruned and fails the build naming them, instead of leaving markup that references a class
  with no rule behind it.

  ```
  bamboocss: 2 class(es) compiled in the "ssr" environment were already pruned out of a
  stylesheet emitted by an earlier one. Elements carrying them would render unstyled.
  ```

  A styled component rendering only on the server is what trips this; anything the client also renders is compiled in
  both environments and never reaches it. `pruneCss: false` remains the escape hatch and still ships the whole extracted
  stylesheet.

  How the run is driven no longer changes the outcome — `vite build`, `builder.buildApp()` and a script calling
  `builder.build(environment)` itself all behave the same way, so the advice to configure `builder` for pruning's sake
  is withdrawn. The environment list is still read, now only to explain a later failure in debug output.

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
  - @bamboocss/node@1.46.0
  - @bamboocss/extractor@1.46.0
  - @bamboocss/core@1.46.0
  - @bamboocss/types@1.46.0
  - @bamboocss/config@1.46.0
  - @bamboocss/logger@1.46.0
  - @bamboocss/shared@1.46.0

## 1.45.5

### Patch Changes

- Updated dependencies [ba5a94a]
  - @bamboocss/core@1.45.5
  - @bamboocss/node@1.45.5
  - @bamboocss/config@1.45.5
  - @bamboocss/extractor@1.45.5
  - @bamboocss/logger@1.45.5
  - @bamboocss/shared@1.45.5
  - @bamboocss/types@1.45.5

## 1.45.4

### Patch Changes

- @bamboocss/node@1.45.4
- @bamboocss/config@1.45.4
- @bamboocss/core@1.45.4
- @bamboocss/extractor@1.45.4
- @bamboocss/logger@1.45.4
- @bamboocss/shared@1.45.4
- @bamboocss/types@1.45.4

## 1.45.3

### Patch Changes

- b749d37: Leave a folded consumer alone when the edit does not change the bytes it compiles to.

  Editing a shared style module re-transforms everything that folded a value out of it, and most of those re-transforms
  recompute the bytes they already had — an edit to one export moves the consumers reading _that_ export, not the ones
  reading something else from the same file. Each of those cost a full re-transform through every plugin in the chain,
  plus an HMR announcement for a module the browser already holds verbatim, plus whatever a framework does per announced
  module (react-router calls `reloadModule` once per entry, in both its client and its ssr pass).

  `hotUpdate` now re-folds each dependent and compares a digest of the result against what its last transform produced.
  A match means the module is neither announced nor invalidated; anything else — no recorded signature, a file that will
  not read, a fold that throws — is treated as changed, which is what this path did before.

  Safe by what "identical" means: the invalidation exists to drop a compiled class string that no longer matches its
  source, and when recompiling produces the same string there is nothing stale to drop. It also only ever withholds a
  name Bamboo added, never one of the modules Vite matched, so a consumer that imports the edited module for a runtime
  value is still reached by Vite's own propagation exactly as before.

  The check costs a re-fold per dependent on the awaited path, so it gives up after eight consecutive dependents come
  back changed — the signature of an edit that moved everything, where there is nothing to win. Giving up reports the
  rest as changed, which is the pre-existing behaviour, and a single unchanged dependent resets the run.

  Measured on a fan-out of one shared module, per edit. At twenty consumers: editing a runtime value no fold reads went
  from 22 Bamboo transforms to 2 and refetch from 88 ms to 28 ms, editing one variant arm from 22 to 12, and editing the
  recipe base — where every consumer really does move — stayed at 22. At three hundred consumers the same runtime-value
  edit went from 715 ms to 183 ms, and the recipe-base edit costs 3.6 ms of checking rather than the 59 ms an unbounded
  check would.
  - @bamboocss/config@1.45.3
  - @bamboocss/core@1.45.3
  - @bamboocss/extractor@1.45.3
  - @bamboocss/logger@1.45.3
  - @bamboocss/node@1.45.3
  - @bamboocss/shared@1.45.3
  - @bamboocss/types@1.45.3

## 1.45.2

### Patch Changes

- 46013b7: Announce a folded consumer when the module it read from accepts itself, instead of invalidating it and
  telling nobody.

  The fold compiles a class into the module that _calls_ a recipe or shares a style object, so editing the module that
  value came from has to re-transform its consumers. Those consumers are hard-invalidated on the way out — Vite only
  _soft_-invalidates a static importer, which keeps the cached transform, and that cache is where the compiled class
  string lives.

  Naming them back to Vite was gated on `modules.length`, on the reasoning that `addWatchFile` has made each consumer a
  direct importer, so Vite's own pass walks to them and sends the same update. That is true right up until the changed
  module accepts itself: `propagateUpdate` stops at the first self-accepting module and never walks its importers, and
  React Fast Refresh makes every file exporting a component self-accepting. Editing a component that a sibling folds a
  class out of therefore invalidated the sibling and announced nothing, and the browser kept running the class compiled
  from the previous contents until a full reload — with Vite and Bamboo both logging as though the edit had landed. It
  also made the fan-out look cheap in React apps, when it was only deferred.

  The gate is now on whether Vite's walk will actually arrive rather than on whether it has anywhere to start: one
  non-self-accepting module is enough for it to reach the consumers, so the duplicate updates that gate was added for
  are still avoided. An empty list keeps its old meaning. The existing fixture could not catch this because its
  dependency is a plain module, which does propagate outward; the new test uses a self-accepting one.

- Updated dependencies [00e7af9]
  - @bamboocss/core@1.45.2
  - @bamboocss/node@1.45.2
  - @bamboocss/config@1.45.2
  - @bamboocss/extractor@1.45.2
  - @bamboocss/logger@1.45.2
  - @bamboocss/shared@1.45.2
  - @bamboocss/types@1.45.2

## 1.45.1

### Patch Changes

- Updated dependencies [2d97c50]
  - @bamboocss/node@1.45.1
  - @bamboocss/config@1.45.1
  - @bamboocss/core@1.45.1
  - @bamboocss/extractor@1.45.1
  - @bamboocss/logger@1.45.1
  - @bamboocss/shared@1.45.1
  - @bamboocss/types@1.45.1

## 1.45.0

### Patch Changes

- @bamboocss/config@1.45.0
- @bamboocss/core@1.45.0
- @bamboocss/extractor@1.45.0
- @bamboocss/logger@1.45.0
- @bamboocss/node@1.45.0
- @bamboocss/shared@1.45.0
- @bamboocss/types@1.45.0

## 1.44.1

### Patch Changes

- 2792174: The fold reads a module's AST as often as it has questions to answer, rather than once per question it could
  have been asked.

  Profiling a dev server over 24 real HMR edits put ts-morph at 87ms per edit against 2.4ms of extraction, with half the
  ts-morph time inside descendant iterators. Every `getDescendantsOfKind` and `forEachDescendant` visits each node in
  the file and wraps it, so the cost is whole-tree reads. There were five, and none of them was conditional on the
  module containing anything to find.
  - The `cx` walk is skipped when the module imports no `cx`. `cxBindings` is a strict precondition of the loop body's
    own test, so an empty set made the walk's predicate constant-false.
  - The `splitVariantProps` walk is skipped when the name cannot appear. It ran for _every_ styled module, because its
    `if (recipeSourceFile)` guard is true whenever the module holds any candidate at all.
  - The runtime-binding scan reads its two node kinds from one traversal instead of two.
  - `identifierIndex` walks compiler nodes and wraps only the buckets a caller reads. `SyntaxKind.Identifier` sorts
    below `SyntaxKind.FirstNode`, which is what ts-morph tests before it may search the parse tree — so for that kind it
    materialises the whole _token_ tree, every brace and comma, on the way to the identifiers. Parse plus index build
    measures 6.6x faster on 20KB of real tsx, and the deferral that used to protect most modules from it no longer does:
    `css` is not in `PERMITTED_BINDINGS`, so the index is built for every module importing `css`.

  A styled module now pays no whole-tree reads where it paid two, and one where it paid five.

  Output is unchanged, checked node-for-node rather than asserted: `identifier-index.test.ts` holds the index to the
  output of the walk it replaced across every sandbox source file, and `fold-traversal.test.ts` pins the read counts so
  they cannot drift back one walk at a time.

  Two guards are text scans, and both are necessary conditions rather than sufficient ones — the name inside a comment
  costs the walk it always cost. Both also have to allow a unicode escape through: `access.getName()` and
  `Identifier.getText()` return the name as the compiler resolves it, so `badge.splitVariantProps(p)` matches while the
  literal appears nowhere in the source. Guarding on the literal alone left that call unlowered against an erased
  binding, and dropping JSDoc from the identifier walk lost names mentioned only in a `@type` annotation. Both are fixed
  and pinned.

- Updated dependencies [632b75c]
  - @bamboocss/extractor@1.44.1
  - @bamboocss/types@1.44.1
  - @bamboocss/node@1.44.1
  - @bamboocss/config@1.44.1
  - @bamboocss/core@1.44.1
  - @bamboocss/logger@1.44.1
  - @bamboocss/shared@1.44.1

## 1.44.0

### Patch Changes

- Updated dependencies [78b4de5]
- Updated dependencies [f7a6d4c]
  - @bamboocss/types@1.44.0
  - @bamboocss/core@1.44.0
  - @bamboocss/config@1.44.0
  - @bamboocss/node@1.44.0
  - @bamboocss/logger@1.44.0
  - @bamboocss/extractor@1.44.0
  - @bamboocss/shared@1.44.0

## 1.43.1

### Patch Changes

- Updated dependencies [698bd49]
  - @bamboocss/core@1.43.1
  - @bamboocss/node@1.43.1
  - @bamboocss/config@1.43.1
  - @bamboocss/extractor@1.43.1
  - @bamboocss/logger@1.43.1
  - @bamboocss/shared@1.43.1
  - @bamboocss/types@1.43.1

## 1.43.0

### Patch Changes

- Updated dependencies [1cef86c]
  - @bamboocss/core@1.43.0
  - @bamboocss/types@1.43.0
  - @bamboocss/node@1.43.0
  - @bamboocss/config@1.43.0
  - @bamboocss/logger@1.43.0
  - @bamboocss/extractor@1.43.0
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
- Updated dependencies [5c33622]
- Updated dependencies [0ca4f32]
  - @bamboocss/core@1.42.0
  - @bamboocss/types@1.42.0
  - @bamboocss/node@1.42.0
  - @bamboocss/config@1.42.0
  - @bamboocss/shared@1.42.0
  - @bamboocss/logger@1.42.0
  - @bamboocss/extractor@1.42.0

## 1.41.1

### Patch Changes

- @bamboocss/node@1.41.1
- @bamboocss/config@1.41.1
- @bamboocss/core@1.41.1
- @bamboocss/extractor@1.41.1
- @bamboocss/logger@1.41.1
- @bamboocss/shared@1.41.1
- @bamboocss/types@1.41.1

## 1.41.0

### Patch Changes

- @bamboocss/node@1.41.0
- @bamboocss/config@1.41.0
- @bamboocss/core@1.41.0
- @bamboocss/extractor@1.41.0
- @bamboocss/logger@1.41.0
- @bamboocss/shared@1.41.0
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

- f481f05: Stop re-announcing HMR updates Vite is already sending.

  One `css()` edit to a module two routes share moved **554 kB** over the dev socket on a five-route react-router app.
  `root.tsx` and `dashboard.tsx` were each fetched five times, at ~46 kB a copy, and the stylesheet twice — 469 kB of
  the 554 was duplicates of the other 85. Extraction in the same log took 2.49 ms, so essentially none of the wall clock
  was Bamboo doing work. It is now **331 kB** and 9 responses instead of 14, with the same modules re-transformed and
  the edit applying in the same time.

  Two places announced something Vite had in hand:
  - `hotUpdate` returned the modules that folded a value out of the changed file, alongside invalidating them.
    Invalidating is the actual fix — Vite _soft_-invalidates a static importer, and a soft invalidation keeps the cached
    transform, which is where the compiled class string lives. Naming them as well is redundant, because `addWatchFile`
    already makes each one a direct importer, so `propagateUpdate` reaches all of them by itself. It is also not free: a
    framework plugin reading the result re-drives HMR _per entry_ — react-router's
    `react-router-server-change-trigger-client-hmr` calls `reloadModule` once per module, in both its client and its ssr
    pass — so every extra name was another full round trip. Eight `hmr update` messages for one edit; now three, of
    which two are react-router duplicating Vite.
  - The dev watcher forced a reload of the virtual stylesheet for every extracted file. `vite:css-analysis` turns the
    `addWatchFile` calls in `load` into real importer edges, so the sheet is already a direct importer of every file the
    extractor read and Vite propagates an edit to it unprompted. Forcing one as well is a second `updateModules`, which
    the browser answers by refetching the whole stylesheet again — 36 kB a copy, per keystroke.

  Both now defer when Vite has matched a module for the changed file, and both still fire when it has not: a dependency
  the fold read that never became a module of its own is the case they were written for, and nothing else would repaint
  at all.

- Updated dependencies [8985e58]
  - @bamboocss/node@1.40.1
  - @bamboocss/config@1.40.1
  - @bamboocss/core@1.40.1
  - @bamboocss/extractor@1.40.1
  - @bamboocss/logger@1.40.1
  - @bamboocss/shared@1.40.1
  - @bamboocss/types@1.40.1

## 1.40.0

### Patch Changes

- Updated dependencies [3151b14]
- Updated dependencies [21fdf4c]
  - @bamboocss/node@1.40.0
  - @bamboocss/config@1.40.0
  - @bamboocss/core@1.40.0
  - @bamboocss/extractor@1.40.0
  - @bamboocss/logger@1.40.0
  - @bamboocss/shared@1.40.0
  - @bamboocss/types@1.40.0

## 1.39.1

### Patch Changes

- 4734709: Stop failing an SSR build for not emitting a stylesheet it is not supposed to emit.

  `build.ssrEmitAssets` is off by default, so Vite discards CSS assets from an SSR build — the client build is what
  carries the sheet. A server bundle that imports `virtual:bamboo.css` from shared code, which a root component or a
  layout does, therefore asked this plugin to load the stylesheet and then emitted nothing, and the guard against a
  vanished stylesheet read that as the failure it exists to catch.

  It failed a build that was entirely correct. Qwik's `vite build --ssr` is the shape that showed it: every call
  compiled, the client bundle carrying the stylesheet, and the server bundle refusing to finish. React Router escapes it
  only because its plugin turns `ssrEmitAssets` on. The guard still applies wherever assets are emitted, including an
  SSR build that asks for them.

  Separately, `truncateList` reads `BAMBOO_DIAGNOSTIC_LIMIT` off `globalThis` rather than through a bare `process`. The
  value was already guarded, but the _name_ still had to exist: an app type-checking its own source without
  `@types/node` — every Vite template — failed on this file for naming a global it has never heard of, which is what a
  `tsc` step in two of this repo's own sandboxes was doing.

- Updated dependencies [4734709]
  - @bamboocss/shared@1.39.1
  - @bamboocss/config@1.39.1
  - @bamboocss/core@1.39.1
  - @bamboocss/extractor@1.39.1
  - @bamboocss/node@1.39.1
  - @bamboocss/types@1.39.1
  - @bamboocss/logger@1.39.1

## 1.39.0

### Minor Changes

- ae53479: Restart the dev server when `bamboo.config.ts` changes, the way Vite does for its own config.

  Nothing told Vite that file mattered. `watch` is the CLI's own watcher, and a project running `vite dev` never reaches
  it — so editing a token, which is the thing a designer iterates on most, did nothing until something else happened to
  touch a source file, and the instruction was to restart the server by hand.

  A restart rather than a re-emitted stylesheet, because the integration holds two contexts — the CSS plugin's
  `Builder`, which reloads its config, and the compiler's, which does not. A token _value_ edit therefore came out right
  on the next source change, while an edit that changes what compiles — adding a token, a condition, a utility — left
  the compiler naming classes from the old config against a sheet emitted from the new one. Half-updated is worse than
  stale.

  Declared through Vite's own config-file list rather than a watcher of Bamboo's. That list is what reaches a config
  _outside_ `root` — a monorepo with one config above `apps/web`, or a preset resolved into `node_modules`, neither of
  which the project watcher covers — and it makes the restart Vite's, with its concurrency guard and its error reporting
  rather than a second copy of both. The config's import graph is included, so editing a preset restarts too.

### Patch Changes

- 72abce3: Apply an edit to a recipe, or to any module a compiled call reads from, without restarting the dev server.

  The compiler erases an inline `cva`/`sva` declaration and compiles each **call site** into a literal class string, so
  the class for a recipe lives in the module that calls it. Vite's dev server only _soft_-invalidates a module that
  statically imports the changed one — it keeps that module's cached transform result and rewrites nothing but the
  timestamps on its import specifiers — and the class string is inside that cached result. Editing a recipe therefore
  updated the stylesheet and never the markup: Vite logged its update, Bamboo logged a fresh extraction, the new rule
  was emitted, and every element kept the class it had before. Only restarting the server applied the edit.

  `css(sharedObject)` across modules failed the same way. It surfaced less often because a consumer that compiles
  _nothing but_ recipe calls has its import erased, and an erased import is not a static one, so Vite hard-invalidated
  it and the staleness disappeared — which is also why the smallest reproduction of the bug does not reproduce it.

  The Vite plugin now tracks which modules compiled a value out of which other module, and invalidates those consumers
  itself when the dependency changes. Builds are unaffected: Rollup already discards a module whose watched dependency
  changed.

- 2b6a58b: Say what to do with a value that has no finite set of possibilities, and stop describing extraction-only
  fallbacks as if they applied to the compiler.

  A progress bar's width or a dragged element's offset has no rule a build could emit for it, so it belongs in the
  `style` attribute — which is smaller than any alternative and needs nothing from Bamboo. Every styling system hands
  that back to the author eventually; Bamboo's docs did not say so, which left it reading as a gap the reader had missed
  rather than as the answer.

  The CSS-variable pattern is for the one thing the `style` attribute cannot do, since it sits outside the cascade: a
  value that has to vary by condition — a dragged width that still collapses on a small screen — or stay overridable by
  a consumer, which is the one place "a consumer's `css()` wins" otherwise does not hold. The guide now says that, in
  that order, rather than listing five techniques and leaving the choice to the reader.

  The dynamic-styling guide now opens with which option applies to which kind of value, and the two sections that
  describe a fallback — `staticCss` pre-generation and "a runtime condition generates the CSS for every branch" — say
  that they describe the CLI and PostCSS path. Under the Vite compiler both of those calls fail the build instead, which
  is verified rather than assumed: `css({ color: on ? 'red600' : 'blue600' })` is rejected as `dynamic`, and a recipe
  variant compiles to a lookup over precompiled class strings.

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

- Updated dependencies [4c66fdb]
- Updated dependencies [4d27ba4]
  - @bamboocss/node@1.39.0
  - @bamboocss/types@1.39.0
  - @bamboocss/core@1.39.0
  - @bamboocss/config@1.39.0
  - @bamboocss/logger@1.39.0
  - @bamboocss/extractor@1.39.0
  - @bamboocss/shared@1.39.0

## 1.38.0

### Minor Changes

- ad375b2: Stop compiling a destructuring default as if it were the value.

  A component taking a `css` prop with a default returned the default's classes no matter what its caller passed:

  ```tsx
  const A = ({ css: cssProp = { color: 'red.300' } }) => css(cssProp)

  A({ css: { color: 'blue.500' } }) // → "c_red.300". Not blue.
  ```

  Not missing styles — _wrong_ styles, silently. The build was green, the class names in the markup were real, and no
  skip was recorded, so the survivor check that exists to catch uncompilable calls never saw it. The empty spelling,
  `({ css: cssProp = {} }) => css(cssProp)`, folded to `""`, which reads like "nothing to do here" rather than like a
  caller's styles being discarded.

  It is not limited to parameters. The default wins over a source object that plainly carries the key:

  ```ts
  const source = { tone: 'blue.500' }
  const { tone = 'red.300' } = source
  css({ color: tone }) // → c_red.300
  ```

  The extractor resolves a binding element's default without consulting what is being destructured: its
  `maybeDefinitionValue` tests for an initializer first and returns the boxed default, never reaching the branch that
  would read the source object.

  Extraction is left alone, and not only because emitted CSS is sacred — the rule is _wanted_ there. A CLI or PostCSS
  build ships a runtime `css()`, where the default genuinely does apply when a caller omits the key, so it needs CSS
  behind it. Being optimistic costs extraction one rule; it costs compilation the right answer, because compilation
  _replaces_ the call. So the fix is in the compiler's `isStaticBox`, and emitted CSS is unchanged.

  **A call whose value comes from a destructuring default is now declined**, which under mandatory compilation is a
  build error naming the call. That is the intended outcome: there is no runtime styling fallback to degrade to, so the
  alternatives are a failed build or wrong styles in production. Move the variation into declared recipe variants, pass
  a finite set of values, or safelist with `staticCss`.

  Note the direction this had been pointing: `const { tone } = source` was already declined, and adding a default to
  that same line made it start folding — to the default. More information made the compiler more confident and less
  correct.

  Two things this does not reach. A call _written inside_ a default — `({ cls = css({ color: 'red.300' }) }) => cls` —
  still folds, correctly, since its argument is written right there; but a later read of `cls` is not refused, and a
  caller can still have replaced it. And a default destructured in one module and consumed in another still folds, as
  the no-default spelling there always did. Both are narrower than what this closes, and neither is new.

  `sandbox/vite-ts/src/Button.tsx` still ships the broken pattern — it is why those call sites were not among the ones
  that sandbox already failed to build on, and it now declines two more. Fixing the example is separate.

  Measured by counting the work rather than timing it, since this sits on the dev server's per-transform path and
  wall-clock could not resolve it against a loaded machine: the guard's parent walks over `sandbox/vite-ts/src/App.tsx`
  are **281**, against 8,416 for a first cut that walked to the root from every stack entry. The walk stops at the first
  parent that computes rather than composes a value, which is also what keeps a call inside a default foldable.

- 21d1559: Replace `renameCssAsset` with `pruneCss`. **Breaking:** `renameCssAsset` is removed;
  `bamboocss({ renameCssAsset: false })` becomes `bamboocss({ pruneCss: false })`.

  The option never controlled what its name said. Since 1.37.1, `renameCssAsset: false` skipped the _pruning_ as well —
  because prune-without-rename is the stale-CDN failure the rename exists to prevent — so the flag's larger effect was
  the one it did not mention. That mismatch had a cost: a project losing rules to the cross-environment pruning bug
  fixed in 1.37.13 reached for a rename flag to fix it, which worked, and left the real bug undiagnosed for eleven
  releases.

  The two operations were never independently meaningful in either direction. Prune-without-rename is unsafe. And
  rename-without-prune was already a no-op: `optimizeStaticCssAssets` returns early on `optimized === source`, so a
  sheet nothing was removed from keeps its name because its bytes are unchanged. Renaming is a consequence of having
  changed the bytes, not a feature. So the `rename` argument is gone from `optimizeStaticCssAssets` too, and the unsafe
  combination is now unrepresentable rather than merely unreachable.

  Setting the old name now throws instead of being ignored. Vite loads `vite.config.ts` through esbuild, which strips
  types without checking them, so a removed option is not a type error to anyone who does not separately run `tsc` over
  their config — it is a key that quietly stops doing anything. A project that set `renameCssAsset: false` because a
  renamed asset breaks something downstream would otherwise have had both halves switched back on by upgrading, which is
  the same class of silent reversal this whole change is about.

  Pruning also no longer goes off in silence. A build with `pruneCss: false` prints one line saying so, matching the
  line 1.37.13 added for an environment that has not compiled yet, and the user's own setting is the one reported when
  both apply. Four tests cover those branches; before this, deleting either line broke nothing.

  `pruneCss: false` also declines more than `renameCssAsset: false` did, and this is a fix rather than a side effect.
  The old flag ran the prune pass and then put the original bytes back, so the pass's assertion — every compiled class
  has a rule in the sheet — still ran and could still fail the build. That made the escape hatch not an escape:
  1.37.13's advice to reach for it when reachability accounting goes wrong did not actually work. The whole pass is now
  skipped, so the setting cannot fail a build over reachability. The cost is that a project running with it off forfeits
  that assertion, which is the right trade for a switch whose purpose is to take this machinery out of the picture.

  The documented reason to reach for it is narrower and more honest than "something cannot follow a renamed asset": what
  pruning breaks is anything deriving an artifact from the stylesheet's _content_ during `generateBundle` before Bamboo
  runs. Subresource integrity is the clear case — `integrity` is a digest of the bytes rather than a filename, so the
  reference rewriting cannot carry it across, and a browser handed a stale digest refuses the stylesheet outright.
  Renaming is irrelevant there; only declining to prune helps. Where such a consumer can be moved after Bamboo instead
  (`order: 'post'`, `writeBundle`, `closeBundle`), the docs now say to do that and keep the pruning.

  Emitted CSS is unchanged at the default, and `pruneCss: false` emits what `renameCssAsset: false` emitted.

### Patch Changes

- bb267fd: Count a module once in the compiler's coverage summary, and print the summary once.

  1.37.13 gave both plugins `sharedDuringBuild: true`, so one instance now serves every environment of a build rather
  than one instance per environment. The summary's totals were accumulated as the transforms arrived, which was correct
  when each environment had its own counters and is not correct now: both environments transform the modules they have
  in common, which in a real app is most of them, and each of those was counted once per environment.

  A fixture of one shared module and one entry each — three files, one `css()` call — reported:

  ```
  Compiled 1/1 (100%) across 1/2 files      <- client, partial
  Compiled 2/2 (100%) across 2/4 files      <- both, double-counted
  ```

  It now reports `Compiled 1/1 (100%) across 1/3 files`, once. Coverage describes the source rather than how many times
  a bundler handed the same file over, so results are kept per file and summed at the end, and the line waits for the
  last environment the way the reachability judgements beside it already do.

  Two things follow from keeping results per file rather than summing as they arrive.

  **Dev stops inflating too.** Every HMR re-transform of a file counted as another file, so a long session's totals grew
  without bound. They now describe the modules, however many times each was handed over.

  **Waiting for the last environment is a build-only rule.** Dev satisfies its premise in name only: a resolved config
  always lists both `client` and `ssr`, so a project configuring `builder` announces two environments — while the dev
  server only ever starts the client one, since `perEnvironmentStartEndDuringDev` is off by default. Deferring to an
  environment that was never going to start suppressed the summary outright, for exactly the framework projects that
  configure `builder`. The gate is scoped to `command === 'build'`, and a test pins it.

  Nothing about compilation changes — this is only what gets printed. The regression was cosmetic but misleading in the
  one direction that matters for this number: a project reading the summary to find out how much of its source compiles
  would have seen inflated file counts, and a partial line for the client scrolling past before the real one.

  The summary is still skipped for a build that declares an environment it never builds, which is the same gap the
  reachability judgements beside it have.

- 5f85489: Stop a `?raw` import of a `.tsx` file from overwriting that file in the compiler.

  Importing a module both normally and as text — `import text from './theme.tsx?raw'` beside
  `import { shared } from './theme'` — could fail the build with a diagnostic that could not be acted on:

  ```
  bamboocss: 1 call(s) could not be compiled.
    src/consumer.tsx
      3: css() — dynamic
  Make the values finite and statically analyzable …
  ```

  The value already was. `./theme.tsx?raw` is a module whose text is `export default "…"`, and the transform's id filter
  strips the query before testing the extension — it has to, or nothing matches `.tsx` — which made the wrapper look
  like the file itself. Its text was then handed to ts-morph under the _real_ file's path, replacing the parsed module
  that every fold resolves against. The next module to fold `css(shared)` read `export default "…"`, found no `shared`,
  and declined.

  `?url`, `?worker` and `?sharedworker` are the same shape and are rejected too — Vite's own `SPECIAL_QUERY_RE`, and
  nothing beyond it. They have nothing to fold: they are wrappers Vite generates, not source.

  The list was drafted wider, with `?inline`, `?no-inline`, `?worklet` and `?init`, and all four were wrong. Vite has no
  `worklet` query; `?init` applies to `.wasm`, an extension already rejected; and `inline`/`no-inline` only pick
  base64-versus-file for something that already matched `raw`/`url`, so `./a.tsx?inline` is served as the module's own
  source. Rejecting an id that does carry source is the expensive direction — the transform declines, its atoms never
  reach the reachability set, pruning removes their rules, and the generated runtime still returns the class names, so
  elements render unstyled with nothing logged.

  Whether it bit depended on which of the two ids Rollup transformed last, so the same project could build, then stop
  building because an import moved — and a project that hit it had no way to reach the cause from the message, which
  names the consumer and blames its source.

  The filter is a deny list of those wrappers rather than an allow list of benign queries, because dev ids carry `?t=`
  after an edit and `?import` when a dynamic import is rewritten: rejecting an unrecognised query would silently stop
  folding the file someone just saved, by that same mechanism.

  Three benign ids are pinned by tests beside the rejected ones, `?worker_file` among them — that is how dev serves a
  worker's _real_ source, it contains "worker", and it is the obvious thing for someone to add to the list later.
  Removing the guard fails six tests. The real-build test imports a consumer on either side of the `?raw` line, since
  only a consumer folded after the wrapper lands is exposed and which that is depends on the order Rollup transforms in.
  - @bamboocss/config@1.38.0
  - @bamboocss/core@1.38.0
  - @bamboocss/extractor@1.38.0
  - @bamboocss/logger@1.38.0
  - @bamboocss/node@1.38.0
  - @bamboocss/shared@1.38.0
  - @bamboocss/types@1.38.0

## 1.37.13

### Patch Changes

- 2489e01: Stop pruning the stylesheet against half a build.

  A project on Vike reported rarely-used classes silently not applying — `md:{display:inline-block}` among them — with
  **39% of its atoms missing** from the stylesheet its pages link. The workaround was
  `bamboocss({ renameCssAsset: false })`, which disables pruning outright.

  **The sheet is pruned when the environment that imports it finishes, which is not when the build finishes.** An SSR
  framework builds a client bundle and a server bundle. The client imports `virtual:bamboo.css`, so the client's
  `generateBundle` is where the stylesheet is finalized — and the client builds _first_, before the server environment
  has transformed a single module. Reachability is therefore incomplete at exactly the moment it is used to delete
  rules, and every atom only the server graph reaches loses its rule from the one copy that ships. The sheet is emitted
  once, not twice.

  Pruning now waits until every environment of the run has been compiled. Being last is not the common case — frameworks
  build the client first — so those builds now ship the full extracted stylesheet, and print one line saying which
  environment they are still waiting on. That is the same output `renameCssAsset: false` produces, so the workaround can
  be dropped without the sheet changing size. A framework that builds its server bundle first does get pruned output.

  **A second cause, found while reproducing it: there was no shared session to accumulate into.** Vite re-reads the
  config file once per environment and calls the plugin factory again, so a project listing `bamboocss()` in
  `vite.config.ts` — every project — got a _fresh instance per environment_, each with its own compilation session,
  context and ts-morph project. Nothing an environment established could be seen by the next one. Both plugins now
  declare `sharedDuringBuild: true`, which is the premise the 1.37.2 fix was already written against. It also means the
  config load, extraction and parse happen once per build rather than once per environment.

  Verified by probing Vite directly: with the plugin coming from a config file, a plugin without the flag reported
  instance #3 for the client environment and #5 for ssr; with it, one instance served both.

  **Where the run does not say how many environments it has, the build fails rather than ships.** `vite build` announces
  them, and so does any config setting `builder`. A script calling `builder.build(environment)` itself announces
  nothing, and the first environment cannot know it is not the last — so it prunes, and the next environment throws when
  it finds a class it just compiled already pruned out of a finalized sheet. The message names the classes and the three
  ways to fix it. Green build, real class names in the markup, unstyled elements is the failure this whole change is
  about; it is not worth trading one path back into it.

  **A third, found by testing the order that now works.** The two strict-build guards — "compiled classes were produced
  but `virtual:bamboo.css` was not imported", and "compiled modules are outside the CSS extraction graph" — both read
  state that only the environment serving the stylesheet fills in, and both ran at every environment's `buildEnd`. Asked
  of an environment that builds before that one they are not early but wrong: a build with the server bundle first
  failed with "virtual:bamboo.css was not imported" for a client bundle importing it on the next line. They are
  statements about a finished run, and now wait for one.

  Also: `session.sourcemap` was written by every environment's `configResolved` and read at `generateBundle`, so with
  one shared instance a rename could rewrite chunk text against another environment's sourcemap mode. It is now read
  from the environment being generated.

  What this does not do is recover pruning for client-first SSR builds. Doing that needs per-file attribution of
  extracted atoms, so that atoms from modules outside the current environment's graph can be held back while everything
  else is still pruned — the recipe-variant explosion, which is the bulk of what pruning removes, is attributable to
  modules that _are_ in the graph. That is a change to the encoder and the extraction pass, and it is not this one.

  Emitted CSS is unchanged for a single-environment build, measured rather than reasoned: a real `vite build` of a
  fixture using `css()`, a recipe with a variant nothing selects, a condition and a pseudo-element, taken before and
  after on the same tree. The stylesheet is byte-identical (1,151 bytes, same SHA-1), the asset name — which carries a
  hash of the pruned bytes — is unchanged, and so is the emitted JS. The unselected variant is still pruned, so pruning
  is running, not merely producing the same output by being skipped.

  Nothing on a per-module path moved, so `fold.bench.ts` does not apply; the added work is one set difference per
  environment at `generateBundle`.
  - @bamboocss/config@1.37.13
  - @bamboocss/core@1.37.13
  - @bamboocss/extractor@1.37.13
  - @bamboocss/logger@1.37.13
  - @bamboocss/node@1.37.13
  - @bamboocss/shared@1.37.13
  - @bamboocss/types@1.37.13

## 1.37.12

### Patch Changes

- 6291021: Walk a module's identifiers at most once while reporting surviving runtime bindings, and not at all when
  there is nothing to look up.

  `reportRuntimeBindings` ran two full identifier traversals of every module it was given. The first built an index for
  the recipe-binding scan, above the loop that reads it — so a module declaring and importing no recipe, which is most
  of them, paid for an index nothing read. The second was a separate pass looking for reads of a watched import,
  wrapping every identifier in the file a second time to find at most a handful.

  The index is now built on first use and shared, and the watched-import scan reads the buckets it needs out of it
  rather than re-walking. A module with no recipe binding and no watched import now walks nothing; one with either walks
  once.

  Nothing changes about what is reported. Survivors from the watched-import scan are sorted back into document order
  before being recorded — grouping by name is an artefact of reading an index keyed on names, and these are read as a
  list of positions to go and fix.

  Measured on real Vite builds, three alternating A/B pairs each:

  | app                                      | before              | after               | ratio              |
  | ---------------------------------------- | ------------------- | ------------------- | ------------------ |
  | 6,307 files, every module imports bamboo | 29.3 / 28.9 / 28.9s | 27.3 / 27.5 / 27.7s | 0.93 / 0.95 / 0.96 |
  | 9,307 files, a third import nothing      | 33.7 / 34.1 / 34.3s | 30.6 / 31.3 / 31.3s | 0.91 / 0.92 / 0.91 |

  So **5% off a build where the deferral never fires, 9% where it does** — the two halves of the change, separated.
  Emitted CSS is byte-identical on both (3,611 bytes), asset names — which carry content hashes — unchanged, and the
  compile summary the same in every arm.

  `fold.bench.ts` moved within noise, controls included; it folds one module at a time, where a second identifier walk
  over a small file is not resolvable against a ±5% band.
  - @bamboocss/node@1.37.12
  - @bamboocss/config@1.37.12
  - @bamboocss/core@1.37.12
  - @bamboocss/extractor@1.37.12
  - @bamboocss/logger@1.37.12
  - @bamboocss/shared@1.37.12
  - @bamboocss/types@1.37.12

## 1.37.11

### Patch Changes

- c2f36fa: Stop caching ts-morph nodes across passes, which threw on a re-transformed module.

  1.37.10 indexed a module's identifiers once instead of walking the tree per recipe binding, and memoized that index
  against the source text — copying the cache beside it, which holds module-scope _names_. Strings outlive anything;
  nodes do not. `addSourceFile` overwrites, and overwriting forgets every node previously taken from that file, so the
  next read of a cached node threw `Attempted to get information from a node that was removed or forgotten`.

  Identical text is the dangerous case rather than changed text: a changed file misses the cache and rebuilds, so this
  only bit when nothing appeared to have happened — a watch rebuild, a second build environment, a re-request in dev.

  The index is now built once per pass and handed to each lookup, which keeps the walk-once win without holding nodes
  between passes. A test re-transforms byte-identical source three times and fails with that exact error when the cache
  is restored.
  - @bamboocss/config@1.37.11
  - @bamboocss/core@1.37.11
  - @bamboocss/extractor@1.37.11
  - @bamboocss/logger@1.37.11
  - @bamboocss/node@1.37.11
  - @bamboocss/shared@1.37.11
  - @bamboocss/types@1.37.11

## 1.37.10

### Patch Changes

- 74689fe: Remove two costs that grew with the size of the thing being compiled.
  - **Survivor bookkeeping was quadratic.** Every transform scanned the whole survivor list to forget its own file's
    entries, then rebuilt the dedupe key set from scratch — O(modules x survivors) across a build, and worst exactly
    when a build is already failing and someone is iterating on it. One project reported 736 survivors across 9,461
    modules, which is seven million string builds discarded immediately. They are now indexed by file, so forgetting one
    is a single map delete.
  - **The reference walk repeated per binding.** `localReferencesTo` walked every identifier in the module for each
    recipe binding, so a module declaring ten recipes walked its identifiers ten times. One walk now answers for all of
    them, and the index is cached against the source text like the module-scope names beside it, so re-transforming
    unchanged text reuses it.

  Neither changes what is emitted; both are the same answers computed once.

  Measured on a real Vite build with each plugin hook instrumented, at 100/200/400 generated component files: the
  per-module transform is the linear cost (~0.8ms/file), config and context setup a fixed ~100ms, and pruning and
  renaming together under 3ms. The largest remaining item is structural rather than algorithmic — the compiler and the
  stylesheet build separate contexts with separate ts-morph projects, so the same files are parsed twice.
  - @bamboocss/config@1.37.10
  - @bamboocss/core@1.37.10
  - @bamboocss/extractor@1.37.10
  - @bamboocss/logger@1.37.10
  - @bamboocss/node@1.37.10
  - @bamboocss/shared@1.37.10
  - @bamboocss/types@1.37.10

## 1.37.9

### Patch Changes

- ffcea2f: Prune a merged rule per selector instead of keeping it whole.

  The optimizer collapses rules sharing a body into one selector list, so an atom nothing can reach routinely ends up
  beside a reachable one — `content: ""` is written by every `_before` and `_after` in a project, and they merge into a
  single rule. Reachability judged the rule as a whole and skipped anything naming more than one class, so all of them
  survived. That is dead CSS pruning exists to remove, and it grows with exactly the declarations that repeat most.

  Each selector in the list is now judged on its own: unreachable ones are dropped and the rule is removed only when
  none survive. On a rule merging twenty pseudo-element atoms of which two are reachable, that is 648B to 152B.

  A selector naming more than one class is still left alone. A compound variant selects on classes the element already
  carries, so no single atom owns the rule and dropping it would take a style the element still needs.
  - @bamboocss/config@1.37.9
  - @bamboocss/core@1.37.9
  - @bamboocss/extractor@1.37.9
  - @bamboocss/logger@1.37.9
  - @bamboocss/node@1.37.9
  - @bamboocss/shared@1.37.9
  - @bamboocss/types@1.37.9

## 1.37.8

### Patch Changes

- 1f28013: Assert the size and the duplication of the emitted stylesheet.

  Nothing measured CSS output. Every change to atomisation, pruning or naming moves it, and the only way anyone noticed
  was by grepping a shipped bundle — which is how a bug that removed every `::before` rule reached production.

  The fixture authors the same declarations five ways: a bare `css()` call, a recipe base, a recipe variant, a second
  recipe, and a condition. Two assertions with different jobs:
  - **Duplication counts**, which are the stable half. Global atom sharing means a declaration authored five ways
    reaches the stylesheet once, and that holds regardless of formatting, minifier or token values. It fails the moment
    sharing breaks.
  - **A byte ceiling**, deliberately loose at roughly double what the fixture emits. Its job is to catch a step change —
    sharing breaking, a layer emitted twice, pruning stopping — not to police ordinary drift. It prints the real figure,
    so raising it is a one-line decision rather than an investigation.

  Asserted rather than benchmarked because bytes are deterministic, so this runs in CI where a wall-clock measurement
  would only be flaky.
  - @bamboocss/config@1.37.8
  - @bamboocss/core@1.37.8
  - @bamboocss/extractor@1.37.8
  - @bamboocss/logger@1.37.8
  - @bamboocss/node@1.37.8
  - @bamboocss/shared@1.37.8
  - @bamboocss/types@1.37.8

## 1.37.7

### Patch Changes

- c19a89f: Resolve the query forms of `virtual:bamboo.css`, so `?url` works.

  `import href from 'virtual:bamboo.css?url'` — Vite's convention for asking any CSS module for its URL rather than its
  contents — did not resolve at all and failed as an unresolvable path. Neither did `?raw` or `?inline`.

  The query is now carried onto the resolved id and the stylesheet is served for whatever it is, letting Vite's CSS
  pipeline do what it already knows how to do rather than reimplementing it here. That also covers the `?transform-only`
  import Vite's own `?url` handling generates against the already-resolved id, which is what made the first attempt at
  this fail on an import nobody wrote.

  Worth knowing before reaching for it: `?url` makes the stylesheet an asset of its own rather than part of whatever
  stylesheet the importing module belongs to. That is what `?url` means rather than a shortcoming — but a project that
  concatenates Bamboo's CSS into one global stylesheet does not want it, because it splits that back apart. It is for a
  `<link>` you write yourself, a preload hint, or an href handed to something outside the bundler.
  - @bamboocss/config@1.37.7
  - @bamboocss/core@1.37.7
  - @bamboocss/extractor@1.37.7
  - @bamboocss/logger@1.37.7
  - @bamboocss/node@1.37.7
  - @bamboocss/shared@1.37.7
  - @bamboocss/types@1.37.7

## 1.37.6

### Patch Changes

- 4c4e364: Bring the documentation back in line with what the compiler now does.
  - **Class names in every example were the compact format that no longer exists.** Six pages showed `'_4p9d _7bc2'` as
    what a compiled call emits. Since `denseClassNames` was removed, a compiled call emits the semantic atom names, or
    hashed ones when `hash` is on.
  - **`renameCssAsset` and `BAMBOO_DIAGNOSTIC_LIMIT` were undocumented**, both added recently. The first now explains
    why it exists — `[hash]` is expanded before pruning, so the name describes the stylesheet as it was beforehand — and
    that turning it off skips the pruning too, rather than only the rename.
  - **Pre-rendering guidance described a setting that is gone.** It said to use stable compact names when server and
    client are built separately. Names are now derived from the declarations themselves, so the two agree without
    coordination.
  - **`hash` was described as extraction-only** in two places, written while a second Vite-only shortening layer
    existed. It is now the only thing that shortens names, and it applies to every build path.
  - @bamboocss/config@1.37.6
  - @bamboocss/core@1.37.6
  - @bamboocss/extractor@1.37.6
  - @bamboocss/logger@1.37.6
  - @bamboocss/node@1.37.6
  - @bamboocss/shared@1.37.6
  - @bamboocss/types@1.37.6

## 1.37.5

### Patch Changes

- 4cb392e: Match a class by its name rather than by how it happens to be spelled, so custom properties keep their rules.

  The same class reaches the stylesheet either escaped or not. `--bottom-mask-size_16px` is a valid selector exactly as
  written — a CSS ident may begin with `--` — while `esc` produces the escaped `\--…` form that reachability keys are
  stored in. Every comparison in the reachability pass was on the raw spelling, so a key written one way missed a rule
  written the other, and pruning removed the atom with its rule sitting in the stylesheet all along.

  It could only affect names that need an escape — custom properties, vendor-prefixed properties, anything with a
  leading dash — which is why it presented as every `--*` and `-webkit-*` declaration losing its rule at once while flat
  ones were untouched, and why it appeared only under `hash: false`, where names are semantic rather than opaque.

  Pruning, the retained-class check and the compact-name pass now all compare on the escape-free name. Stripping
  backslashes is unambiguous, because a semantic atom name never contains a literal one.

  Found from a user's build output rather than from a reproduction: the diagnostic added in 1.37.3 reported
  `a rule exists under "--bottom-mask-size_16px"` against an escaped key, which named the mismatch exactly.
  - @bamboocss/config@1.37.5
  - @bamboocss/core@1.37.5
  - @bamboocss/extractor@1.37.5
  - @bamboocss/logger@1.37.5
  - @bamboocss/node@1.37.5
  - @bamboocss/shared@1.37.5
  - @bamboocss/types@1.37.5

## 1.37.4

### Patch Changes

- 9fbd7c4: Escape a reachability key at most once, so custom properties keep their rules.

  `esc` is idempotent for a name that needs no escaping and not otherwise. `d_flex` survives any number of passes;
  `--scrollbar-width_10px` becomes `\--scrollbar-width_10px` and then `\\--scrollbar-width_10px`. A key escaped twice
  matches no rule in the emitted sheet, so reachability pruning removes the atom and the elements carrying it render
  unstyled.

  It affects only names that need escaping — custom properties, vendor-prefixed properties, anything with a leading dash
  or a condition prefix — which is why it presented as every `--*` and `-webkit-*` declaration losing its rule while
  flat ones were untouched, with the rule plainly present in the stylesheet the whole time.

  A semantic atom name never contains a literal backslash, so one is an unambiguous signal that a name is already in
  selector form. `markClassUsed` now leaves those alone rather than escaping them again.
  - @bamboocss/config@1.37.4
  - @bamboocss/core@1.37.4
  - @bamboocss/extractor@1.37.4
  - @bamboocss/logger@1.37.4
  - @bamboocss/node@1.37.4
  - @bamboocss/shared@1.37.4
  - @bamboocss/types@1.37.4

## 1.37.3

### Patch Changes

- 90f6bc6: Make the orphaned-class error say enough to diagnose without a second build.

  A report of twelve orphaned classes — every one a CSS custom property or a vendor-prefixed name, so every one a class
  whose leading dash needs escaping — could not be reproduced from the names alone, because the names looked identical
  on both sides of the comparison. The error printed what was missing and nothing about why.

  Each entry now says where it is missing from, which is what separates the two possible causes:
  - `NOT extracted` — the atom was never emitted, so the mismatch is in what the compiler marked used;
  - `in the extracted atoms; no rule in the sheet` — it was extracted but no rule survived, so the mismatch is in
    emission or pruning;
  - `a rule exists under "…"` — a rule is present under a spelling this did not recognise, which points at escaping
    rather than at either of the above, and is invisible when only the missing name is printed.

  The last one is the case that matters most and was the hardest to see: two names differing only in escaping look the
  same in a list.
  - @bamboocss/config@1.37.3
  - @bamboocss/core@1.37.3
  - @bamboocss/extractor@1.37.3
  - @bamboocss/logger@1.37.3
  - @bamboocss/node@1.37.3
  - @bamboocss/shared@1.37.3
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
  - @bamboocss/node@1.37.2
  - @bamboocss/config@1.37.2
  - @bamboocss/core@1.37.2
  - @bamboocss/extractor@1.37.2
  - @bamboocss/logger@1.37.2
  - @bamboocss/shared@1.37.2
  - @bamboocss/types@1.37.2

## 1.37.1

### Patch Changes

- ad937fb: Rename the pruned stylesheet on Rolldown too, and never prune without renaming.

  `[hash]` is expanded before `generateBundle`, so pruning after it leaves the name describing the unpruned bytes. A
  change to _reachability alone_ — which is what a Bamboo upgrade is — then leaves identical source CSS under an
  identical name with different content, and a CDN holding that key serves the old stylesheet past the deploy. One
  project hit that twice and worked around it by versioning the filename itself.

  1.35.4 disabled the rename under Rolldown because renaming dropped the asset there. That was the wrong half to keep:
  the build still pruned, so Rolldown — which is every Vite 8 build — got exactly the unsafe combination.

  Two changes:
  - **The rename works on Rolldown.** Dropping the asset was caused by re-keying the `bundle` object, not by the rename.
    `fileName` is now mutated in place; Rollup and Rolldown both write an asset to its `fileName`, and the recorded
    references are carried across as before. Verified against real builds on both.
  - **`renameCssAsset: false` now skips pruning as well.** The two are one operation. Shipping a larger stylesheet is a
    better failure than shipping a stale one, so where the name cannot move, the bytes do not either.

  A project working around this by putting a release segment in the CSS filename no longer needs to.
  - @bamboocss/config@1.37.1
  - @bamboocss/core@1.37.1
  - @bamboocss/extractor@1.37.1
  - @bamboocss/logger@1.37.1
  - @bamboocss/node@1.37.1
  - @bamboocss/shared@1.37.1
  - @bamboocss/types@1.37.1

## 1.37.0

### Minor Changes

- ba244f7: Remove `denseClassNames`. Class-name compaction is the core `hash` option's job.

  Two independent mechanisms shortened class names at different layers: core `hash`, which applies to every build path,
  and this Vite-only rename applied after pruning. The overlap was never documented, and the second one contributed to
  three separate defects — the reachability key that lost every `::before` rule went through its semantic lookup, its
  `local` mode allocates names from a counter and so produced different names per build environment, and because compact
  names contain no characters needing CSS escaping, every configuration using it left the escaping paths untested.

  That last point was load-bearing in a way that was invisible: an existing assertion checked that each class a compiled
  recipe returns has a rule, by looking for `.${token} {` in the sheet. The sheet spells a class escaped. Compact names
  had nothing to escape, so the comparison passed without ever exercising the transform it depends on. With semantic
  names it fails until the check goes through `esc`, which is now what it does.

  Projects wanting short class names should set `hash: true` in `bamboo.config.ts`, which covers CLI and PostCSS output
  too. Removing the option is a behaviour change for every Vite build: class names in the emitted CSS and JavaScript are
  now the semantic ones unless `hash` says otherwise.

### Patch Changes

- @bamboocss/config@1.37.0
- @bamboocss/core@1.37.0
- @bamboocss/extractor@1.37.0
- @bamboocss/logger@1.37.0
- @bamboocss/node@1.37.0
- @bamboocss/shared@1.37.0
- @bamboocss/types@1.37.0

## 1.36.5

### Patch Changes

- f553264: Correct the `runtime-binding` guidance, which described a constraint 1.36.0 removed.

  Until 1.36.0 the declaring module answered for references it found anywhere in the project, so an exported inline
  recipe failed even when every consumer compiled cleanly. The message and the recipes page both told people the fix was
  to move the recipe into `theme.extend.recipes` — and at least one team migrated every shared recipe in their
  application on that advice.

  Since 1.36.0 each module answers only for its own text. Calling an inline recipe from another module compiles like any
  other call; what fails is _reading the binding_ rather than calling it — `const alias = badge`, `badge.raw(...)`, a
  bare re-export — because the declaration is erased and the value is `undefined`. The message now says that, and names
  the read as the thing to change.

  The recipes page carried a section asserting the old constraint outright, and its comparison table said an inline
  recipe could not be imported by another module. Both are corrected, and two rows of that table that a previous edit
  had absorbed into the surrounding prose are restored.
  - @bamboocss/config@1.36.5
  - @bamboocss/core@1.36.5
  - @bamboocss/extractor@1.36.5
  - @bamboocss/logger@1.36.5
  - @bamboocss/node@1.36.5
  - @bamboocss/shared@1.36.5
  - @bamboocss/types@1.36.5

## 1.36.4

### Patch Changes

- 89196e5: Normalize what config loading throws, in both hooks that reach it during dev.

  `ensureContext` loads and evaluates the user's config file and its hooks, so what it throws is outside this plugin's
  control — and `buildStart` and `transform` both awaited it unguarded. A primitive from there still reached Vite's dev
  error middleware, which puts what it is handed into a `WeakSet` and throws `TypeError: Invalid value used in weak set`
  on anything that is not an object, replacing the real failure.

  This is the last serve-path entry point that was not going through `asError`; `transform`'s fold and the virtual
  stylesheet's `load` were covered in 1.36.2 and 1.36.3.

  Worth knowing when a weak-set error persists after this: the value can also arrive from a middleware that is not
  Bamboo's. A stack whose frames pass through another plugin's request handler before `viteErrorMiddleware` means that
  handler forwarded a non-object to `next()`, and no amount of normalizing here can reach it.
  - @bamboocss/config@1.36.4
  - @bamboocss/core@1.36.4
  - @bamboocss/extractor@1.36.4
  - @bamboocss/logger@1.36.4
  - @bamboocss/node@1.36.4
  - @bamboocss/shared@1.36.4
  - @bamboocss/types@1.36.4

## 1.36.3

### Patch Changes

- 0d67416: Normalize thrown values in the virtual stylesheet's `load`, not only in `transform`.

  1.36.2 wrapped non-`Error` throws from the module transform, but a request for the stylesheet reaches `load` instead,
  which awaited generation unguarded. Anything under it that threw a primitive — a dependency, a config hook — still
  reached Vite's dev error middleware, which puts what it is handed into a `WeakSet` to deduplicate it and throws
  `TypeError: Invalid value used in weak set` on anything that is not an object. The real failure was replaced by a
  stack trace about weak sets, and the request that revealed it was a stylesheet fetch rather than a module load.

  Both hooks now share one `asError` helper, so they cannot drift again, and the original value is kept as `cause`. A
  test pins the invariant directly: every shape a hook may throw is normalized into something `WeakSet.add` accepts.
  - @bamboocss/config@1.36.3
  - @bamboocss/core@1.36.3
  - @bamboocss/extractor@1.36.3
  - @bamboocss/logger@1.36.3
  - @bamboocss/node@1.36.3
  - @bamboocss/shared@1.36.3
  - @bamboocss/types@1.36.3

## 1.36.2

### Patch Changes

- 41d67a1: Stop a compile failure in dev from being replaced by an error about weak sets.

  The transform rethrew what it caught, and `catch` binds `unknown` — anything under the fold, including a dependency or
  a config hook, may throw a primitive rather than an `Error`. Vite's dev error middleware puts what it is handed into a
  `WeakSet` to deduplicate it, which throws `TypeError: Invalid value used in weak set` for anything that is not an
  object. The real failure was then lost behind a stack trace about weak sets, in the one mode where the terminal is the
  only place it would have been seen.

  Non-`Error` throws are now wrapped, keeping the original message in the text and the original value as `cause`. Build
  mode was never affected: it returns rather than rethrowing, which is why this only appeared locally.
  - @bamboocss/config@1.36.2
  - @bamboocss/core@1.36.2
  - @bamboocss/extractor@1.36.2
  - @bamboocss/logger@1.36.2
  - @bamboocss/node@1.36.2
  - @bamboocss/shared@1.36.2
  - @bamboocss/types@1.36.2

## 1.36.1

### Patch Changes

- fba77e0: Stop reachability pruning from deleting the rules behind multi-declaration conditional styles.

  A folded call reports one entry per call site, and a call producing several atoms reports them **space-joined**.
  `markClassUsed` escaped that whole string as a single key, so it matched no class, every atom in it stayed unmarked,
  and reachability pruning removed their rules. The class names still reached the JS and the markup, the stylesheet was
  still emitted and still carried its marker, and the build exited 0 — the elements simply rendered unstyled. It was
  found by grepping a shipped bundle.

  The damage followed declaration count rather than condition type, which is what made it look categorical:
  - `content` almost always travels with another property, so **every** `::before` and `::after` rule disappeared from
    one application's stylesheet.
  - A single-declaration `_hover`, `md:` or `[data-…]` is one atom and survived; the multi-declaration ones did not.
  - An atom that PostCSS had merged into a multi-class selector escaped the prune by accident, because a rule carrying
    more than one class is skipped — which left some rules standing and others gone under the same condition.

  `allocateClassString`, in the same object, already split on spaces. `markClassUsed` now does too.

  Two things now make this class of bug loud rather than silent:
  - **The pruned sheet is verified against what the compiler emitted.** Any compiled class left without a rule fails the
    build and names the classes. It also rejects a malformed reachability key outright — a class name cannot contain
    whitespace, and an entry that does stands for atoms that are about to be pruned. That second check exists because
    the first one alone did not catch this bug: the malformed key matched nothing in the prunable set and was skipped.
  - **Conditional atoms are covered by a real Vite build.** The existing assertions matched `` `.${token} {` ``, which
    only ever matches a flat rule, so no conditional atom was checked by anything. The new test asserts both directions:
    every condition has a rule, and every class emitted into the JS has a selector.
  - @bamboocss/config@1.36.1
  - @bamboocss/core@1.36.1
  - @bamboocss/extractor@1.36.1
  - @bamboocss/logger@1.36.1
  - @bamboocss/node@1.36.1
  - @bamboocss/shared@1.36.1
  - @bamboocss/types@1.36.1

## 1.36.0

### Patch Changes

- 8a64ed1: Stop the compiler issuing TypeScript language-service queries, which bound the whole project into the
  bundler's heap.

  The survivor scan resolved a recipe binding's references with `findReferencesAsNodes()`. That is a language-service
  query, and the first one forces `synchronizeHostData` -> `createProgram`, which resolves, parses and binds the entire
  transitive `.d.ts` closure of the project. `createTsProject` sets `skipAddingFilesFromTsConfig`,
  `skipFileDependencyResolution` and `skipLoadingLibFiles` precisely to avoid that cost, and none of them govern
  `createProgram` — so one query undid all three.

  On a 2,278-file application that meant **24,081 `SourceFileObject` instances and 4.4 GB of AST and symbols, 80% of the
  heap**, and the build OOMed at a 6 GB cap. The largest retained strings were `googleapis`, `typescript` and
  `@vue/compiler-sfc`, none of which can contain a reference to a recipe binding. The note on `resolveDeclaration` in
  `@bamboocss/extractor` had already documented this exact failure and predicted its shape: "a slow build and then an
  OOM".

  A recipe binding is module-scoped or imported, so every read of it is in one file. The scan is now a syntactic walk of
  that file. Measured against project size, the scan cost went from 4ms over 200 files and 24ms over 3,200 — linear in
  project size, paid once per module, so quadratic overall — to **0ms at every size**.

  Two behavioural consequences, both improvements:
  - **An inline recipe consumed from another module compiles.** The declaring module used to search the whole project
    and report any reference it found outside its own rewritten ranges, so an exported recipe failed even when every
    consumer compiled cleanly. Each module now answers only about its own text: a consumer that reads the binding
    unsafely — `export const alias = badge`, `badge.raw(...)` — reports itself, and one whose calls all compiled reports
    nothing.
  - **Diagnostics always index the file they name.** Offsets from another module used to be reported against the module
    being folded, yielding a line past its end.

  `no-language-service.test.ts` asserts the invariant directly, so any future `getDefinitions`, `getType` or
  `findReferences` in the compile path fails there rather than in a customer's heap.

  `@bamboocss/parser` gains `ParserResult.importedRecipes`: the inline recipe bindings a module imported, whether or not
  it calls one. A module that only reads an imported recipe produces no call, so nothing downstream could previously
  tell that the binding was a recipe at all.
  - @bamboocss/node@1.36.0
  - @bamboocss/config@1.36.0
  - @bamboocss/core@1.36.0
  - @bamboocss/extractor@1.36.0
  - @bamboocss/logger@1.36.0
  - @bamboocss/shared@1.36.0
  - @bamboocss/types@1.36.0

## 1.35.5

### Patch Changes

- e0ec396: Resolve a recipe binding's references once per module instead of once per declined call.

  `reportRuntimeBindings` called `findReferencesAsNodes()` inside a `some` over every call the module had already
  declined, and again afterwards for the survivor. The result cannot change between those calls, so the answer is now
  computed once and reused.

  This is strictly less work, but measuring it showed it is **not** where the time in a large build goes: ts-morph
  caches within a program generation, so the cost is the first search per module rather than the repeats. The real cost
  is that the search is project-wide at all — the transform adds each module to the ts-morph project, which invalidates
  the TypeScript program, so the next search re-binds everything. Isolated against project size, the scan costs 4ms over
  200 files and 24ms over 3,200 while the rest of the fold stays near zero, and it is paid once per module that declares
  a recipe. That is quadratic in project size and is still present.

  The fix for it is to avoid the project-wide search for a binding that is not exported, whose references can only be in
  its own module — 98% of recipes in the codebase this was measured against. That is not in this release.
  - @bamboocss/config@1.35.5
  - @bamboocss/core@1.35.5
  - @bamboocss/extractor@1.35.5
  - @bamboocss/logger@1.35.5
  - @bamboocss/node@1.35.5
  - @bamboocss/shared@1.35.5
  - @bamboocss/types@1.35.5

## 1.35.4

### Patch Changes

- 8f7721d: Stop scanning every emitted asset for the stylesheet marker.

  Both the prune pass and the lost-stylesheet guard added in 1.35.3 decoded **every** asset in the bundle to a UTF-8
  string in order to search it — fonts, images, wasm and sourcemaps included — so the cost scaled with total asset bytes
  rather than with CSS, and the guard paid it a second time. On a project with a large asset graph that is seconds of
  decode and a lot of garbage per build.

  The filename is now checked first. The marker is a CSS custom property, so it cannot occur in anything but CSS, and
  nothing about which assets are inspected changes.
  - @bamboocss/config@1.35.4
  - @bamboocss/core@1.35.4
  - @bamboocss/extractor@1.35.4
  - @bamboocss/logger@1.35.4
  - @bamboocss/node@1.35.4
  - @bamboocss/shared@1.35.4
  - @bamboocss/types@1.35.4

## 1.35.3

### Patch Changes

- 4902f2b: Stop losing the stylesheet under Rolldown, and compile recipes in files that import the generated helpers by
  subpath.
  - **A Rolldown build shipped no stylesheet and exited 0.** The late asset rename replaces an entry in `bundle`, which
    Rolldown does not support — it logs that the assignment is ignored and drops the asset, so `dist/` contained no
    generated CSS at all and the app rendered unstyled. The rename is now skipped when Rolldown is detected, keeping the
    pruned bytes under Vite's own content hash.
  - **A lost stylesheet is now a hard error rather than a green build.** If modules were compiled to Bamboo class values
    and no emitted asset carries the generated sheet, `generateBundle` fails — the same spirit as the existing
    unimported-`virtual:bamboo.css` check. Any other plugin that drops or replaces the CSS asset is caught by it too.
  - **`renameCssAsset: false`** opts out of the rename explicitly, for a framework that relocates assets itself and
    loses track of the new name — react-router's SSR build among them.
  - **Importing the generated helpers by subpath no longer fails every runtime recipe selection.**
    `import { cva } from 'styled-system/css/cva.js'` gave the compiler no import declaration to attach `cvaMap` to,
    since that module does not export it, so the calls declined under a reason that said nothing about imports. The
    helper is now imported from the sibling module that does export it, preserving the caller's spelling and extension.
  - **`runtime-binding` explains itself.** The message now says the value was read outside a compiled call, that an
    inline recipe imported by another module is the usual cause, that the fix is a config recipe, and that the location
    given is the reference rather than the declaration. Every diagnostic also points at `BAMBOO_DIAGNOSTIC_LIMIT=all`.
  - **Documented that an inline recipe cannot be shared across modules**, as its own section on the recipes page rather
    than a row reading "can be shared in a preset".
  - @bamboocss/config@1.35.3
  - @bamboocss/core@1.35.3
  - @bamboocss/extractor@1.35.3
  - @bamboocss/logger@1.35.3
  - @bamboocss/node@1.35.3
  - @bamboocss/shared@1.35.3
  - @bamboocss/types@1.35.3

## 1.35.2

### Patch Changes

- eb3025a: Report a surviving recipe reference where it actually is, and make diagnostic truncation raisable.
  - **`runtime-binding` pointed at the wrong file and an impossible line.** The surviving reference is found through the
    project-wide symbol graph, so it is usually in a module other than the one being folded. Its offsets index that file
    and were reported against the folded one, which produced a line number derived from text that does not contain it —
    `app/styles.ts:841` on a file with fewer lines than that. The reference's own file and line are now carried and
    reported, so the message names the call site that has to change rather than the declaration.
  - **`BAMBOO_DIAGNOSTIC_LIMIT` raises the findings cap**, or set it to `all` for every one. A capped list is right for
    reading one failure and wrong for scoping a migration: "… and 13 more files" left no way to drive the list to zero
    except by fixing what was shown and rebuilding to reveal the next batch. It overrides a caller's explicit limit too,
    and a malformed value falls back to the default rather than replacing the diagnostic with a complaint about the
    variable.
  - **The unimported-stylesheet error now says the import has to be JavaScript.** `@import 'virtual:bamboo.css'` from a
    stylesheet fails as an unresolvable path, because Vite resolves CSS `@import` before plugin resolution. The previous
    wording sent people to try it.
  - **Documented what actually decides whether an inline recipe compiles**: every reference to the binding has to be a
    compiled call. Neither the declaring module nor a runtime variant selection is what fails — reading the binding
    itself is, since the declaration is erased.

- Updated dependencies [eb3025a]
  - @bamboocss/shared@1.35.2
  - @bamboocss/config@1.35.2
  - @bamboocss/core@1.35.2
  - @bamboocss/extractor@1.35.2
  - @bamboocss/node@1.35.2
  - @bamboocss/types@1.35.2
  - @bamboocss/logger@1.35.2

## 1.35.1

### Patch Changes

- d787e82: Stop the late CSS asset rename from crashing on a bundle entry without `referencedFiles`.

  `optimizeStaticCssAssets` walks a bundle Vite hands the plugin, and rewrote `referencedFiles` on every chunk in it.
  Rollup's type declares that field as required, so this typechecked, but the peer range is `vite: ">=5"` — which covers
  a Rollup-compatible bundler — and any plugin can add a chunk-shaped entry to the bundle before the hook runs. Either
  one produced `TypeError: Cannot read properties of undefined (reading 'map')` at the end of a production build.
  - The list mirrors references the chunk's own code already carries, and those are rewritten separately, so an absent
    list means there is nothing further to update.
  - Covered by unit tests that drive the function over hand-built bundles, including shapes Rollup does not produce. The
    end-to-end rename was previously only exercised against real Rollup, which cannot express this case.

  Nothing else changes: the asset is still renamed to a hash of its pruned bytes, which is what keeps late reachability
  pruning safe to cache.
  - @bamboocss/config@1.35.1
  - @bamboocss/core@1.35.1
  - @bamboocss/extractor@1.35.1
  - @bamboocss/logger@1.35.1
  - @bamboocss/node@1.35.1
  - @bamboocss/shared@1.35.1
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
  - @bamboocss/node@1.35.0
  - @bamboocss/types@1.35.0
  - @bamboocss/config@1.35.0
  - @bamboocss/logger@1.35.0
  - @bamboocss/extractor@1.35.0
  - @bamboocss/shared@1.35.0

## 1.34.1

### Patch Changes

- Updated dependencies [e2ec2ae]
  - @bamboocss/core@1.34.1
  - @bamboocss/node@1.34.1
  - @bamboocss/config@1.34.1
  - @bamboocss/extractor@1.34.1
  - @bamboocss/logger@1.34.1
  - @bamboocss/shared@1.34.1
  - @bamboocss/types@1.34.1

## 1.34.0

### Minor Changes

- c49ab36: Add `leafFallback`, which is what makes zero runtime reachable for an app that has any dynamic styling.

  The fold's payoff is not the per-call CPU it saves — it is that a bundle where everything lowered stops importing
  `styled-system/css`, and the engine drops out. One reference keeps the whole thing, and there is exactly one:
  `cssLeaf` falls back to `css({ [prop]: value })` for a value that turns out to be a condition object or a responsive
  array, which no class-name concatenation describes.

  That fallback is reachable only for a value the fold could not see the shape of, and it costs everything. On
  `sandbox/runtime-perf`, one dynamic leaf:

  |                                | raw      | gzip    | top-level bindings |
  | ------------------------------ | -------- | ------- | ------------------ |
  | `leafFallback: true` (default) | 22,154 B | 7,542 B | 39                 |
  | `leafFallback: false`          | 2,094 B  | 1,077 B | 10                 |

  7.0x on gzip, because the reference pulls in `createCss`, the merge, the utility and shorthand tables and the
  conditions — for a branch that fires only when the value is not a scalar.

  Setting `leafFallback: false` removes it. The generated `cssLeaf` then throws for the two shapes `leafClass` declines,
  naming the property, rather than returning a class with no rule behind it. What you are asserting is that **a style
  value that varies at runtime is a scalar** — write conditions and responsive values as literals at the call site,
  where the fold reads them and resolves each branch.

  `failOnUnfolded` in `@bamboocss/vite` follows: a lowered leaf is reported as `lowered-leaf` because of that reference,
  so with the fallback off it is no longer a survivor. This is the part that matters — with the fallback on,
  `failOnUnfolded` can only pass an app with _no dynamic styling at all_, which is a far narrower target than it sounds.
  Together the two options move it to "an app whose dynamic values are scalars", which is most of them.

  The option narrows what counts as surviving; it does not weaken the guarantee. A spread the build cannot see is still
  a real `css()` in the output and still fails.

  Default unchanged, so nothing moves unless you ask for it.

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

- Updated dependencies [c49ab36]
- Updated dependencies [e66c5f8]
- Updated dependencies [c527ea7]
- Updated dependencies [10bf63d]
- Updated dependencies [c49ab36]
- Updated dependencies [09d4203]
- Updated dependencies [c49ab36]
- Updated dependencies [c527ea7]
  - @bamboocss/shared@1.34.0
  - @bamboocss/node@1.34.0
  - @bamboocss/types@1.34.0
  - @bamboocss/core@1.34.0
  - @bamboocss/config@1.34.0
  - @bamboocss/extractor@1.34.0
  - @bamboocss/logger@1.34.0

## 1.33.0

### Patch Changes

- Updated dependencies [f7bbc14]
- Updated dependencies [61561a0]
- Updated dependencies [ac54258]
- Updated dependencies [f640a68]
  - @bamboocss/types@1.33.0
  - @bamboocss/core@1.33.0
  - @bamboocss/config@1.33.0
  - @bamboocss/node@1.33.0
  - @bamboocss/logger@1.33.0
  - @bamboocss/extractor@1.33.0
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

- 8a66bb9: Remove the responsive array syntax, so a responsive value has one spelling.

  `fontWeight: ['medium', undefined, undefined, 'bold']` used to mean one value per breakpoint. Write the condition
  object instead:

  ```ts
  css({ fontWeight: { base: 'medium', lg: 'bold' } })
  ```

  The array form was the worse of the two on its own terms — positional, so skipping a breakpoint needed `undefined`
  padding, and inserting a breakpoint re-pointed every value after it. But the reason it had to go is that CSS already
  writes lists as arrays, so a font stack written the obvious way

  ```ts
  css({ fontFamily: ['Inter', 'sans-serif'] })
  ```

  compiled to `Inter` at base and `sans-serif` at `sm`, with no error and nothing in the type to suggest it.

  An array in a style value is now an error naming the property it was written on, rather than a silent
  reinterpretation. The type no longer admits one either: `ConditionalValue` drops its array member, and `CssProperties`
  is built from csstype's `Properties` rather than `PropertiesFallback` — that array meant repeated declarations, which
  `fallback()` already expresses and which the runtime never implemented.

  A pattern property takes the same conditional value, so `grid({ columns: [2, 3, 4] })` becomes
  `grid({ columns: { base: 2, sm: 3, md: 4 } })`.

  The generated runtime no longer carries the breakpoint key list into `css`, `cva` and `mergeCss` — it existed only to
  expand these arrays.

### Patch Changes

- Updated dependencies [c29044f]
- Updated dependencies [b0ed6dc]
- Updated dependencies [8a66bb9]
- Updated dependencies [2b84dfa]
- Updated dependencies [591a0f1]
- Updated dependencies [da792cc]
- Updated dependencies [1cc1860]
- Updated dependencies [c29044f]
- Updated dependencies [b2b4173]
- Updated dependencies [f3a8b0d]
- Updated dependencies [c29044f]
  - @bamboocss/node@1.32.0
  - @bamboocss/shared@1.32.0
  - @bamboocss/config@1.32.0
  - @bamboocss/types@1.32.0
  - @bamboocss/core@1.32.0
  - @bamboocss/extractor@1.32.0
  - @bamboocss/logger@1.32.0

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

### Patch Changes

- Updated dependencies [8fb87ac]
- Updated dependencies [8fb87ac]
- Updated dependencies [232a83a]
- Updated dependencies [8fb87ac]
- Updated dependencies [cd5954c]
- Updated dependencies [9c32b00]
- Updated dependencies [9fdce28]
- Updated dependencies [dd9d6dc]
- Updated dependencies [678bdee]
- Updated dependencies [a72eb09]
- Updated dependencies [774048b]
  - @bamboocss/types@1.31.0
  - @bamboocss/config@1.31.0
  - @bamboocss/core@1.31.0
  - @bamboocss/node@1.31.0
  - @bamboocss/logger@1.31.0
  - @bamboocss/shared@1.31.0
  - @bamboocss/extractor@1.31.0

## 1.30.1

### Patch Changes

- Updated dependencies [2634909]
  - @bamboocss/node@1.30.1
  - @bamboocss/config@1.30.1
  - @bamboocss/core@1.30.1
  - @bamboocss/extractor@1.30.1
  - @bamboocss/logger@1.30.1
  - @bamboocss/shared@1.30.1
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

### Patch Changes

- Updated dependencies
- Updated dependencies [009294f]
- Updated dependencies [242b24c]
  - @bamboocss/core@1.30.0
  - @bamboocss/extractor@1.30.0
  - @bamboocss/types@1.30.0
  - @bamboocss/node@1.30.0
  - @bamboocss/shared@1.30.0
  - @bamboocss/config@1.30.0
  - @bamboocss/logger@1.30.0

## 1.29.0

### Minor Changes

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

- Updated dependencies [5e6eafe]
- Updated dependencies [a137758]
- Updated dependencies [0dbe9c4]
- Updated dependencies [f2c61d7]
- Updated dependencies [6114f6e]
- Updated dependencies [38393c4]
  - @bamboocss/node@1.29.0
  - @bamboocss/types@1.29.0
  - @bamboocss/extractor@1.29.0
  - @bamboocss/core@1.29.0
  - @bamboocss/config@1.29.0
  - @bamboocss/logger@1.29.0
  - @bamboocss/shared@1.29.0

## 1.28.1

### Patch Changes

- be39dac: Fold `token.var()` at build time, and record it during extraction.

  `token.var('colors.red.300')` now folds to `"var(--colors-red-300)"`, the same way `token()` already folded to its
  resolved value. Previously it was left alone: the callee is a property access, so the name never matched `matchFn` and
  the extractor dropped the call before the fold could be offered it. A module whose only token use was `token.var()`
  therefore kept its import of the tokens artifact — the whole token map — to resolve a string lookup.

  It is the more foldable of the two. `token()` has to choose between a token's literal value and its variable reference
  depending on the token's condition; `.var` is the reference for every token, so there is no split to get wrong and no
  non-string case to decline.

  Extraction records it as its own kind rather than as a `token()` call, since inlining one as the other would swap a
  themeable reference for a fixed colour. That also means a path built from a constant — `token.var(KEY)` — now resolves
  through the extractor, so `pruneUnusedTokens` keeps that token by name instead of relying on the blanket exemption for
  tokens javascript can reach.

- Updated dependencies [31749e1]
- Updated dependencies [be39dac]
  - @bamboocss/types@1.28.1
  - @bamboocss/core@1.28.1
  - @bamboocss/config@1.28.1
  - @bamboocss/logger@1.28.1
  - @bamboocss/node@1.28.1
  - @bamboocss/extractor@1.28.1
  - @bamboocss/shared@1.28.1

## 1.28.0

### Minor Changes

- d7fc408: Fold calls of a recipe declared in another module.

  `const badge = cva(...)` was recognised by the name the _file_ bound, so a recipe declared in `app/styles.ts` and
  called anywhere else matched nothing. Those calls were not declined — they were invisible: the extractor never
  recorded them, the fold never saw them, and they appeared in neither the folded nor the skipped tally. A build could
  report no unfolded calls while shipping hundreds of them, which made `strict` untrustworthy rather than merely
  incomplete.

  The parser now also registers recipe bindings that arrive through an import, following `export { x } from './m'`,
  `export * from './m'`, `import { x } … export { x }`, and an alias at either end to the module that declares the
  recipe. A star export contributes only names nothing else exports, as the language does. It records that origin on the
  call, and the fold pulls the config from there — on demand rather than from a registry accumulated during the build,
  since a bundler transforms a consumer before the module it imports and a registry would make the result depend on
  discovery order. The class names are hashed from the config, so a recipe lowered in a consuming module produces
  exactly the string its own module produces.

  Not followed: a namespace import (`import * as s`, then `s.textInput(...)`), a default export, and a recipe declared
  outside the project's `include`. Each stays neither folded nor reported, as every cross-module call did before.

  Resolution is a syntax walk over already-loaded statements, using the caller's module resolver. Going through the
  symbol table instead — `getModuleSpecifierSourceFile`, or a symbol's aliases — forces `initializeTypeChecker` and
  measured 4.5x on `parse only`.

  `ensureRecipeHelperImport` now writes an import declaration when the file has none to extend, which is the ordinary
  case once a recipe can come from elsewhere: such a file imports the binding, not the factory, so it need not import
  the css module at all. The declaration goes after the last existing import, leaving a `'use client'` prologue first.

- 8a69586: Make `strict` answer the question it claims to.

  `strict` failed a build on entries in the skip ledger, and the ledger holds only calls something recognised — so the
  guarantee was worth exactly what the recogniser was, and said nothing about the rest. A shape nothing looked at
  appeared in neither the folded nor the skipped column, and the build passed while the module still imported the
  engine. That is how a project shipped ~380 runtime recipe calls under a clean `strict` run.

  Under `strict` the fold now also reports bindings the rewrite left behind: a value imported from a bamboo module that
  is still referenced once every replacement is applied, whatever the ledger says. It catches a binding passed on rather
  than called, one handed to a function the build cannot follow, and a module whose only bamboo usage produced no parser
  result at all — each of which used to be skipped before the fold saw it.

  It also covers `export { css } from 'styled-system/css'`, which keeps the engine without importing it — the shape a
  wrapper module takes.

  Reported as `runtime-binding`, and only where the ledger already fails on that binding: a call declined as `dynamic`
  needs no second complaint, while one declined as `not-imported` or `not-foldable` passes the build and so must not
  suppress anything. The helpers the fold itself writes (`cx`, `cvaPick`, `splitProps`, the leaf helper) are excluded,
  since they live in `cx` and pull no engine — as are `cva` and `sva`, whose definitions keep the recipe runtime rather
  than the css engine and which `strict` has always accepted.

  Only genuine value references count. A name is also an intrinsic JSX tag, an object key, a property, a method and a
  declaration, and `button`, `input`, `label`, `select`, `table`, `dialog` and `form` are all ordinary recipe names — so
  counting every identifier failed builds on modules that had folded completely, because of their markup. Type positions
  are excluded too: they are erased, and the import with them.

  A partial fold is covered too, and it needed saying separately: it writes its runtime half into the output through
  magic-string rather than into the module's AST, so the walk cannot see it — and the call produced no skip entry in the
  first place, because it _did_ fold. Splitting `css({ color: 'red.300', _hover: { color: tone } })` still leaves
  `css({ _hover: … })` in the bundle. The plan now reports that half. A split that leaves no call behind reports
  nothing.

  What is still not reported is a reference _inside_ a rewritten call — a partial fold copies its dynamic half and its
  ternary conditions across verbatim, so a bamboo binding mentioned there survives unreported. That is deliberate rather
  than pending: the check ignores everything inside a range it rewrote, and narrowing that to the text actually removed
  would report bindings the fold had resolved away, such as a `token(...)` folded into the static half. A false failure
  on a module that folded correctly is worse than a missed one, for a gate with no per-call override.

  Expect builds that used to pass to fail, in three shapes: a partial fold with a dynamic remainder (above); a module
  keeping any other value from the css module, such as `fallback(...)` inside a `cva` config or `recipe.variantKeys`;
  and a wrapper module re-exporting the css API. Each genuinely retains the engine — `strict` was wrong before, not now
  — but each is a green build turning red on upgrade. `strict` is off by default and this changes nothing for builds
  without it.

  Off unless `strict` is on. The walk measured ~5x on the per-module fold of a 400-line module that imports bamboo; a
  module that imports none of it costs nothing, since the check returns before walking. Default builds are unaffected.

### Patch Changes

- 750fff0: Fold partially-static calls in files that import the css module with an explicit extension.

  `outExtension: 'js'` under NodeNext resolution makes a file write `styled-system/css/index.js`, which the fold's
  module check compared against a bare `styled-system/css` by equality or tail — matching neither. Extraction was
  unaffected, since `ImportMap.match` is substring-based, so the call folded while the `cx` insert was refused and the
  result was reported as `dynamic`. A project spelling the import that way lost partial folding in every file at once,
  with nothing in the diagnostics to distinguish it from a genuinely dynamic call.

  The specifier is now reduced to the module it names before comparison, stripping a module extension and a trailing
  `/index`. The equality the check is built on is unchanged: a sibling module such as `styled-system/css/css` still
  matches nothing, so `cx` is still never added to a module that may not export it.

- Updated dependencies [d7fc408]
  - @bamboocss/types@1.28.0
  - @bamboocss/node@1.28.0
  - @bamboocss/config@1.28.0
  - @bamboocss/core@1.28.0
  - @bamboocss/logger@1.28.0
  - @bamboocss/extractor@1.28.0
  - @bamboocss/shared@1.28.0

## 1.27.0

### Minor Changes

- b975ba7: A config recipe no longer names a class for a variant its config does not declare.

  `createRecipe`'s transform was `${name}--${prop}_${value}` with no check that the variant exists, so any prop handed
  to a recipe became a class:

  ```ts
  button({ nope: 'x' }) // → "button button--nope_x"   ← no rule was ever emitted for it
  button({ visual: 'bogus' }) // → "button button--visual_bogus"
  ```

  The build emits rules only for values the config declares, so those classes styled nothing. `cva` already skipped them
  — `getRecipeClassNames` checks the declared values — which left the two recipe kinds returning different class strings
  for the same call.

  Both now agree, and **the stylesheet is unchanged**: nothing backed those classes, so removing them removes only dead
  markup.

  Scalars only. A conditional or responsive value is an object of leaves and the leaves are what name classes, so those
  pass through as before — including the case where a conditional variant on a recipe with compound variants throws,
  which still throws where the author put it.

  **This is what unblocks folding config recipes generally.** A lowering derived from the config can reproduce a class
  for a declared variant, never for a key it cannot enumerate — so while the two runtimes disagreed, the fold had to
  restrict itself to selections that provably held no undeclared key, meaning the output of `splitVariantProps`. With
  them in agreement that restriction is gone, and a config recipe call lowers on the same terms as an inline one:

  ```tsx
  const [variantProps, rest] = button.splitVariantProps(props)
  cx(button(variantProps), className) // ✅ lowered
  cx(button({ size })) // ✅ lowered — was declined before
  ```

  The build-side resolver the transform uses for static recipe calls applies the identical filter, so folded output and
  the browser continue to agree; a parity suite compares the two across defaults, multi-axis selections, compound
  variants and conditional values.

### Patch Changes

- 8f0cabc: Stop lowering config recipe calls whose selection is decided at runtime — it dropped responsive variants.

  `1.26.0` extended the wrapper lowering from inline `cva` recipes to `defineRecipe` ones. That was unsound, and the
  failure was silent:

  ```tsx
  button({ visual: { base: 'solid', md: 'outline' } })

  // runtime : "button button--visual_solid md:button--visual_outline"
  // folded  : "button"
  ```

  Both classes were lost, so a responsive variant rendered unstyled in a production build while working in dev.

  **Why it cannot be patched.** The two recipe kinds resolve a selection differently. `cva` reads a variant value as a
  key through `getRecipeClassNames`, so a conditional value finds no entry and names no class — which is exactly what
  the `cvaPick` helper does, and why lowering an inline recipe is sound. A config recipe routes its selection through
  `createCss`, which _expands_ a conditional into one class per condition. For a dynamic axis the build cannot know
  which kind of value will arrive, so a table lookup is wrong whenever the caller passes a conditional — and responsive
  variants are a documented, type-permitted feature of config recipes.

  Unaffected: statically resolvable config recipe calls still fold, `buttonStyle()` with no arguments still folds, and
  inline `cva` recipes — including the wrapper shape — still lower, because `cva` cannot take a conditional in the first
  place.

  The parity suite now evaluates the lowered expression against the recipe the codegen emitted for conditional and
  responsive values, not scalars alone, which is what would have caught this.
  - @bamboocss/node@1.27.0
  - @bamboocss/config@1.27.0
  - @bamboocss/core@1.27.0
  - @bamboocss/extractor@1.27.0
  - @bamboocss/logger@1.27.0
  - @bamboocss/shared@1.27.0
  - @bamboocss/types@1.27.0

## 1.26.0

### Minor Changes

- b3aecf7: Lower config recipe calls in wrapper components, not just inline ones.

  The previous release lowered `input(variantProps)` for recipes bound with `cva`. A recipe declared with `defineRecipe`
  and reached through the generated `recipes/` barrel did not lower, because the candidate map was built from the
  module's own `cva` definitions. That left the most common way to ship a design system — a vendored preset, wrapped by
  components — as the one shape that could not fold:

  ```tsx
  export const Input = ({ className, ...props }: InputProps) => {
    const [variantProps, rest] = input.splitVariantProps(props)
    return <ark.input className={cx(input(variantProps), className)} {...rest} />
  }
  ```

  Both halves now lower for config recipes exactly as they do for inline ones — the call to one `cvaPick` term per
  declared variant, and `splitVariantProps` to the `splitProps` it already called.

  **Restricted to a selection that provably holds declared variants only**, which in practice means the output of
  `<recipe>.splitVariantProps(...)` for that same recipe. This is not conservatism for its own sake: the generated
  `createRecipe` names a class for **any** prop it is handed —

  ```js
  return { className: `${name}--${prop}_${value}` } // no check that the variant is declared
  ```

  — where `cva` skips a value the config does not declare. The two runtimes therefore disagree about an undeclared key,
  and a lowering derived from the config cannot produce a class for a key it cannot enumerate. `splitVariantProps`
  filters to `Object.keys(variants)`, so its output cannot contain one. An arbitrary object, or a selection split from a
  _different_ recipe, still declines.

  A parity suite compares the lowered expression against the recipe the codegen actually emitted — `createRecipe`, not
  `cva` — across defaults, multi-axis selections and compound variants. Slot recipes still decline: they resolve to one
  class per slot rather than to a string.

### Patch Changes

- Updated dependencies [5e8814c]
  - @bamboocss/node@1.26.0
  - @bamboocss/config@1.26.0
  - @bamboocss/core@1.26.0
  - @bamboocss/extractor@1.26.0
  - @bamboocss/logger@1.26.0
  - @bamboocss/shared@1.26.0
  - @bamboocss/types@1.26.0

## 1.25.0

### Minor Changes

- 94991ea: Fold recipe calls in wrapper components, and fix recipe calls written with no arguments.

  **Wrapper components.** A component that forwards its own props to a recipe is the shape that kept the recipe alive:

  ```tsx
  export const Input = ({ className, ...props }: InputProps) => {
    const [variantProps, rest] = input.splitVariantProps(props)
    return <ark.input className={cx(input(variantProps), className)} {...rest} />
  }
  ```

  The build cannot see inside `variantProps` — the variants are the component's public API, so they can never be
  literals. It does not need to. A recipe emits one class per **declared** variant, so the call is one term per variant
  reading that binding:

  ```tsx
  className={cx(
    'cva_x' + cvaPick(variantProps.size, { sm: ' cva_x--size_sm', md: ' cva_x--size_md' }, ' cva_x--size_md'),
    className,
  )}
  ```

  `splitVariantProps` is lowered alongside it, to the `splitProps` it already called — the keys it splits on are
  `Object.keys(variants)`, known at build time. That matters because it is the last thing reading the binding; without
  it the recipe object stays referenced and its config cannot leave the bundle. `splitProps` is now re-exported from the
  generated `cx` module, so both lowerings reach for one place.

  **`Input` keeps taking variants at runtime.** Measured on a bundle of exactly this shape: **10,459 B → 3,558 B**,
  4,073 → **1,598 B gzipped**, with both the recipe config and the style engine dropping out.

  **Calls written with no arguments.** `buttonStyle()` declined while `buttonStyle({})` folded — the parser stores a
  fallback box for a call with no argument, and the fold required a static one. Nothing to account for is not the same
  as something unaccounted for. This affected config recipes, inline recipes and patterns alike:

  ```ts
  buttonStyle() // → "buttonStyle buttonStyle--size_md buttonStyle--variant_solid"
  stack() // → "d_flex flex-d_column gap_8px"
  ```

  Class names are still derived through `getRecipeIdentity` and `getRecipeClassNames` — the same functions the browser
  runs — and a parity suite compares the lowered expression against the real generated `cva` across every shape of
  props, including `{}`, `undefined`, `null`, an undeclared value, and keys the recipe does not declare.

### Patch Changes

- @bamboocss/node@1.25.0
- @bamboocss/config@1.25.0
- @bamboocss/core@1.25.0
- @bamboocss/extractor@1.25.0
- @bamboocss/logger@1.25.0
- @bamboocss/shared@1.25.0
- @bamboocss/types@1.25.0

## 1.24.0

### Minor Changes

- 10f811d: Lower inline recipe calls whose selection could run something, instead of declining them.

  `badge({ tone: getTone() })` used to keep the whole recipe. The reasoning was sound for folding to a literal — that
  deletes the argument, so `getTone()` would never run — but it was applied to the wrong path. Lowering does not delete
  the expression; it re-emits it as the helper's argument:

  ```ts
  const cls =
    'cva_1a2b3c' +
    cvaPick(getTone(), {
      info: ' cva_1a2b3c--tone_info',
      warn: ' cva_1a2b3c--tone_warn',
    })
  ```

  `getTone()` runs exactly once, where it did before. The call is preserved **and** the recipe config still leaves the
  bundle.

  Inertness is now decided per property rather than for the whole argument. A property whose expression could run
  something always takes the runtime path — never resolved to a literal, even when the build _can_ resolve it, and never
  dropped for naming no variant, since either would delete the call.

  Cases that still decline, so that nothing an expression would have run is lost:
  - More than one property could run something, and their relative order would change. `badge({ size: a(), tone: b() })`
    where the config declares `tone` first would evaluate `b()` before `a()`.
  - A property that could run something names no variant the config declares — there is no term to re-emit it into.
    Checked as an own key, so `badge({ __proto__: pick() })` and `badge({ toString: pick() })` decline rather than
    appearing to name a real variant and then being dropped.
  - The same key written twice. The value is last-wins, but an earlier expression still runs, so emitting only the
    winner would delete it. A type error in TypeScript, reachable in the `.js` and `.jsx` this transform also handles.

  Separately, the fold's copy of the runtime's variant-skip condition now makes the same own-key check, so
  `badge({ tone: 'toString' })` emits no class rather than one the runtime never produces and no rule backs.

  Measured across an application with 1,752 inline recipe invocations, against the previous release:

  |                          | before        | after             |
  | ------------------------ | ------------- | ----------------- |
  | invocations lowered      | 82.2%         | **99.7%**         |
  | bindings lowered in full | 1,024 / 1,271 | **1,266 / 1,271** |
  | recipe config freed      | 62.0 kB gzip  | **76.9 kB gzip**  |

  Of the 307 call sites the old rule blocked, 297 have a single effect-bearing property and the remaining 10 already
  agree with the config's order — so none are lost to the ordering rule.

### Patch Changes

- @bamboocss/config@1.24.0
- @bamboocss/core@1.24.0
- @bamboocss/extractor@1.24.0
- @bamboocss/logger@1.24.0
- @bamboocss/node@1.24.0
- @bamboocss/shared@1.24.0
- @bamboocss/types@1.24.0

## 1.23.0

### Minor Changes

- f4a2824: Fold calls of inline recipes into the class string they produce.

  ```ts
  const badge = cva({
    base: { rounded: 'full' },
    variants: { tone: { info: { bg: 'blue.100' } } },
  })

  // you write
  const cls = badge({ tone: 'info' })

  // the bundle gets
  const cls = 'cva_1a2b3c cva_1a2b3c--tone_info'
  ```

  **The prize is the config, not the runtime.** `cva({ base, variants })` ships the whole style object to the browser so
  that `cva` can hash it into a name and pick classes off it — but those styles are already in the stylesheet. Once
  every call of a binding folds, the binding is unreferenced and your bundler drops the config with it. Measured on an
  application with 1,271 inline recipe bindings: **173 of them fold completely, dropping 9.6 kB gzipped of config**,
  while the folded call sites are themselves slightly _smaller_ than the calls they replace. The `cva` runtime is 4.5 kB
  by comparison.

  **Correct by construction.** The class names come from `getRecipeIdentity` and `getRecipeClassNames` — the same
  functions the generated `cva` runs, not a reimplementation — and prefixing and hashing from `classFormatter`, which is
  what the encoder emitted the rules under. A parity suite compares the folded string against the real generated `cva`
  across defaults, multi-axis selections, values containing spaces, a declared `className`, compound variants and a
  default naming an undeclared value.

  **What still declines,** reported as `recipe-call` exactly as before:
  - Any selection with a property the build cannot resolve — `badge({ tone })` where `tone` is a prop or state. This is
    the common case in application code, and it is deliberately all-or-nothing: an unresolved variant does not merely
    omit a class, so a partially-known selection does not fold at all.
  - A ternary, which yields several candidate selections and no single literal.
  - **A selection that could _run_ something.** `badge({ tone: pick() })` has a knowable class and a call inside it;
    folding deletes the argument, so the call would never run. Same contract the `token()` fallback already keeps.
  - **A config the build could not read**, such as `cva(makeConfig())`, which the extractor resolves to `{}`. That is
    not an empty config, and folding against it would substitute the identity of `{}` for the call that produces the
    real classes, leaving the element permanently unstyled. (A config _imported from another module_ does resolve and
    does fold — an earlier draft of this note said otherwise, and was wrong.)
  - A slot recipe. `sva(...)` invocations return one class per slot rather than a string.
  - `.raw()`, `.merge()`, and anything else reaching the recipe object rather than calling it.

  **The value a call site was written with always comes from the source.** The extractor's resolved data is consulted
  only to supply a value for a property that is present in both — because that data is lossy in the one direction that
  matters: a property it could not resolve is _dropped_ rather than flagged, so `badge({ tone })` and `badge({})` are
  indistinguishable in it. Folding the first as the second would emit a class string missing a variant and render the
  element wrongly, with nothing to report it.

  Variant keys are read from the property's name node rather than by stripping quotes from its text, so
  `badge({ '\u0074one': 'info' })` selects `tone` as the runtime does instead of silently dropping the variant.

  `classFormatter` is now exported from `@bamboocss/core`, so the fold and the naming-agreement check derive names the
  same way.

- b041398: Report calls of inline recipes, which the build previously could not see at all.

  An inline recipe is one you bind yourself rather than declaring in the config:

  ```ts
  const badge = cva({
    base: { rounded: 'full' },
    variants: { tone: { info: { bg: 'blue.100' } } },
  })

  badge({ tone: 'info' }) // ← this call
  ```

  Bamboo recognises style calls by the name they were _imported_ as, and `badge` is not an import. So while the
  `cva(...)` definition was extracted normally — the CSS was always correct — the **invocations** were never looked at.
  They were absent from the transform's coverage summary and from `reportSkipped`, which meant a call the fold could not
  handle was indistinguishable from a call nothing had parsed, and the reported percentage read higher than a project's
  real coverage. They now appear as the skip reason `recipe-call`.

  The summary's denominator is `folded + declined`, so invisible calls inflated it directly. `sandbox/vite-ts` reported
  `Folded 33/41 (80%)` and now truthfully reports
  `Folded 33/43 (77%) — declined: dynamic=4 empty=2 not-foldable=2 recipe-call=2`. **Expect your coverage number to go
  down**; nothing about the build got worse.

  **Nothing changes for the ordinary case.** The rules already came from the definition; this records a call site, it
  does not encode one. Output differs only for a recipe whose name collides with another surface, tabulated below — and
  only by dropping rules nothing referenced.

  **Reported, not folded, and it does not fail `strict`** — an inline recipe keeps the recipe runtime rather than the
  `css()` engine, which is the thing `strict` exists to drive to zero.

  Only a **module-scope `const`** binding is registered, and only when its initializer resolves to the imported
  `cva`/`sva` — so a project's own `cva` helper is not picked up, and a `let` that could be reassigned to something else
  is not either. Module scope is the load-bearing part: a name is registered per file rather than per binding, so a
  nested `const css = cva({ … })` shadowing the `css` import would make the module's real `css()` calls look like recipe
  calls and emit no rules for them. A recipe declared inside a function rebuilds itself on every call anyway, and its
  rules come from the `cva(...)` definition regardless.

  **Where CSS output differs.** A module-scope recipe whose name is one the file already matched was previously routed
  to that other surface, and the variant selection at its call site read as props for that surface. Swept across every
  pattern key, every recipe key, and every bare-matched name, in each import context:

  | a module-scope `const N = cva(...)` where…        | what is no longer emitted                       |
  | ------------------------------------------------- | ----------------------------------------------- |
  | `N` is an ordinary name — the common case         | nothing; output is identical                    |
  | `N` is `sva`, `token`, `viewTransition`, `cx`     | nothing; those misroutes were never CSS-bearing |
  | `N` is `css`                                      | atomic rules built from the call's argument     |
  | `N` names a pattern, via a namespace import       | that pattern's full default output              |
  | `N` names a config recipe, via a namespace import | that recipe's whole rule set, base and variants |

  The `css` case is the reachable one — it needs no namespace import, because the name `css` is matched whatever a file
  imports. It is also the one whose removed rules look legitimate: `css({ color: 'blue.300' })` emitted `.c_blue\.300`
  before. Nothing rendered it. The call invokes a recipe, and a recipe names its classes from its config, so any rule
  derived from reading its argument as style props was unreferenced.

  **Rules are only ever removed — the swept "added" set is empty in every case** — and each removal is a correction.
  Regenerating every codegen scenario from a fresh build produces **zero artifact drift**, which also rules out a
  cascade through token and keyframe pruning.

  **One way you could notice a loss.** Mis-dispatching a call also marked that config recipe as _used_. A project that
  renders a config recipe through a path the parser cannot see — a runtime import, a computed `className` — and was
  accidentally kept alive by sharing its name with a local recipe will now lose those rules. Reach for
  [`staticCss`](https://bamboocss.com/docs/references/config#staticcss), which is the supported way to force emission.

  **Perf-neutral**, measured rather than assumed. The pass that finds these bindings has to run before extraction, since
  `matchFn` is memoized per name. Written as a recursive walk it cost **~10%** of extraction on every file, and 13% on
  files defining recipes. Restricting it to module scope makes it a walk of the top-level statement list rather than of
  the tree, gated on the file importing `cva`/`sva` at all — measured at parity on `extract-modes` (1.02x / 1.00x, in a
  back-to-back A/B whose control moved less than the effect).

- 087b884: Lower inline recipe calls the build cannot resolve, so the recipe config leaves the bundle.

  `badge({ tone })` where `tone` is a prop or state used to keep the whole recipe. Every class it can produce is
  knowable — only _which one_ applies is not — so what ships is the choice:

  ```ts
  // you write
  const badge = cva({ base: { rounded: 'full' }, variants: { tone: { info: {…}, warn: {…} } } })
  const cls = badge({ tone })

  // the bundle gets
  const cls = 'cva_1a2b3c' + cvaPick(tone, { info: ' cva_1a2b3c--tone_info', warn: ' cva_1a2b3c--tone_warn' })
  ```

  `cvaPick` is a new export of the generated `cx` module — chosen because it pulls no engine — and is about 45 bytes. A
  recipe's classes are **additive**, one per variant, so N runtime axes lower to N terms rather than to every
  combination of their values.

  **Measured end to end**, bundling a module with one dynamic recipe call:

  |        | minified  | gzipped   |
  | ------ | --------- | --------- |
  | before | 10,347 B  | 4,034 B   |
  | after  | **139 B** | **150 B** |

  **The saving is the config, and it needs `/*#__PURE__*/` to happen at all.** `cva({ base, variants })` ships the whole
  style object so the runtime can hash it into a name — but those styles are already in the stylesheet. Once every call
  of a binding lowers, nothing reads it; a bundler still will not drop `cva(…)`, because it cannot prove the call is
  side-effect free, so the build now annotates it. Without that annotation folding made modules **larger**: 10,347 →
  10,447 B, classes added and nothing removed. The annotation is only emitted when every call of that binding lowered —
  while one survives, the binding is still read.

  Across an application with 1,271 inline recipe bindings, **1,024 lower completely**, freeing 62 kB gzipped of config
  against 17 kB of added call sites.

  **What still declines,** reported as `recipe-call`: a spread or computed key, whose selection cannot be enumerated; a
  selection that could _run_ something, since folding deletes the argument; a config the build could not read; and slot
  recipes, which resolve to one class per slot rather than a string.

  **Classes are emitted in the config's variant order**, which is the order the runtime appends them — so a folded
  module and a dev build produce the same `class` attribute rather than the same set in a different order.

  `getRecipeClassNames` now looks variant values up as own keys. A value of `'toString'` or `'constructor'` previously
  found `Object.prototype`'s member, passed the null check and named a class no rule backs; both sides now agree it
  selects nothing.

### Patch Changes

- Updated dependencies [f4a2824]
- Updated dependencies [b041398]
- Updated dependencies [087b884]
  - @bamboocss/core@1.23.0
  - @bamboocss/types@1.23.0
  - @bamboocss/shared@1.23.0
  - @bamboocss/node@1.23.0
  - @bamboocss/config@1.23.0
  - @bamboocss/logger@1.23.0
  - @bamboocss/extractor@1.23.0

## 1.22.0

### Minor Changes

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

- 2b896a2: Add `strict` to `@bamboocss/vite`: fail the build when a `css()` call is left for the runtime.

  ```ts
  plugins: [bamboocss({ strict: true })]
  ```

  The fold's payoff was never the per-call CPU it saves. It is that a bundle where _every_ `css()` call folded stops
  importing `styled-system/css`, and the engine behind it drops out — on the `vite-ts` example that is 1.3 kB gzipped of
  `css.mjs`, plus whatever of `helpers` goes with it. One survivor keeps all of it, so 99% folded and 0% folded cost the
  same, and a coverage percentage cannot tell you which you have. This can.

  The error names every survivor with its file, line and reason:

  ```
  bamboocss: 2 call(s) could not be folded, and `strict` is on.

    /app/src/Card.tsx
      14: css() — dynamic
      31: cssLeaf — lowered-leaf
  ```

  **`cssLeaf` counts, and it is the one that matters.** `css({ color: tone })` _folds_ — to
  `cssLeaf("c_", "color", tone)` — so it reports no skip at all. But `cssLeaf` falls back to `css({ [prop]: value })`
  for a value that is not a scalar, which the build cannot rule out, so the module still imports the engine. Without
  counting it, `strict` would pass on the most common dynamic shape while the thing it exists to guarantee quietly
  failed.

  **`cva`/`sva` do not count.** A `cva(...)` definition returns a function and can never collapse to a class string, so
  failing on it would make the option unusable for anyone writing recipes. Recipes keep their own runtime, which is a
  different and much smaller module than the css engine.

  Worth knowing before turning it on: a component that takes a style-bearing prop will trip it, because that is exactly
  the shape `cssLeaf` exists for. Reaching zero is realistic for an app whose variation lives in `cva` variants, and
  hard for a library whose components accept arbitrary values.

### Patch Changes

- Updated dependencies [39c699f]
- Updated dependencies [edb97e2]
- Updated dependencies [fe62614]
- Updated dependencies [1036258]
- Updated dependencies [41d9052]
- Updated dependencies [a1062c9]
- Updated dependencies [43ae8a7]
- Updated dependencies [0e6a4ee]
  - @bamboocss/core@1.22.0
  - @bamboocss/node@1.22.0
  - @bamboocss/types@1.22.0
  - @bamboocss/shared@1.22.0
  - @bamboocss/config@1.22.0
  - @bamboocss/logger@1.22.0
  - @bamboocss/extractor@1.22.0

## 1.21.0

### Minor Changes

- 766aa64: Turn the build-time fold on by default.

  `transform` now defaults to `true`. Statically-resolvable `css()` and pattern calls are rewritten into literal class
  strings, so they cost nothing at runtime. Set `transform: false` to restore the previous behaviour.

  ```js
  bamboocss({ transform: false })
  ```

  Still build-only — the plugin declares `apply: 'build'` and never runs in `vite dev`, where the re-parse would land on
  every hot update and a dev bundle gains nothing from pre-resolved calls.

  **What the trade actually is**

  This buys per-call CPU, not bytes, and it is worth being explicit that bundle size moves slightly the wrong way:
  measured on `sandbox/runtime-perf`, **-0.8% raw and +1.0% gzipped**. Class literals are all distinct where the
  repeated `css({ … })` calls they replace compressed almost to nothing. The runtime still ships either way — dropping
  it would need every call site in the module graph to fold, which does not happen in an app with dynamic components.

  Builds get slower by the cost of re-parsing each module with `ts-morph`: roughly 0.3ms for a small component and 3ms
  for a 147-line file with 24 call sites, so somewhere under a second and a half for a 500-module app.

  Turning it off costs nothing: with `transform: false` the plugin resolves no config and rewrites nothing, which is
  covered by its own test rather than assumed.

  **Correctness**

  The folded string is computed through the same runtime `css` your app would have called, rebuilt in-process from your
  resolved config, so the substitution is behaviour-preserving by construction rather than by a reimplementation that
  could drift. `pnpm test:browser` builds the sandbox twice — folded and unfolded — and compares what Chromium computed,
  which is the only check that shows a folded class actually resolves.

### Patch Changes

- Updated dependencies [81f8789]
  - @bamboocss/shared@1.21.0
  - @bamboocss/config@1.21.0
  - @bamboocss/core@1.21.0
  - @bamboocss/extractor@1.21.0
  - @bamboocss/node@1.21.0
  - @bamboocss/types@1.21.0
  - @bamboocss/logger@1.21.0

## 1.20.4

### Patch Changes

- @bamboocss/node@1.20.4
- @bamboocss/config@1.20.4
- @bamboocss/core@1.20.4
- @bamboocss/extractor@1.20.4
- @bamboocss/logger@1.20.4
- @bamboocss/shared@1.20.4
- @bamboocss/types@1.20.4

## 1.20.3

### Patch Changes

- Updated dependencies [fa63a80]
  - @bamboocss/core@1.20.3
  - @bamboocss/node@1.20.3
  - @bamboocss/config@1.20.3
  - @bamboocss/extractor@1.20.3
  - @bamboocss/logger@1.20.3
  - @bamboocss/shared@1.20.3
  - @bamboocss/types@1.20.3

## 1.20.2

### Patch Changes

- Updated dependencies [8a73d2a]
  - @bamboocss/node@1.20.2
  - @bamboocss/config@1.20.2
  - @bamboocss/core@1.20.2
  - @bamboocss/extractor@1.20.2
  - @bamboocss/logger@1.20.2
  - @bamboocss/shared@1.20.2
  - @bamboocss/types@1.20.2

## 1.20.1

### Patch Changes

- Updated dependencies [559924f]
  - @bamboocss/node@1.20.1
  - @bamboocss/config@1.20.1
  - @bamboocss/core@1.20.1
  - @bamboocss/extractor@1.20.1
  - @bamboocss/logger@1.20.1
  - @bamboocss/shared@1.20.1
  - @bamboocss/types@1.20.1

## 1.20.0

### Patch Changes

- Updated dependencies [15e2d53]
- Updated dependencies [045ab1e]
- Updated dependencies [6512d6b]
- Updated dependencies [5d2c91c]
- Updated dependencies [10d7c9b]
- Updated dependencies [aa0f641]
- Updated dependencies [0441724]
- Updated dependencies [0e2cb31]
  - @bamboocss/core@1.20.0
  - @bamboocss/node@1.20.0
  - @bamboocss/types@1.20.0
  - @bamboocss/shared@1.20.0
  - @bamboocss/extractor@1.20.0
  - @bamboocss/config@1.20.0
  - @bamboocss/logger@1.20.0

## 1.19.0

### Patch Changes

- Updated dependencies [510cdd3]
  - @bamboocss/core@1.19.0
  - @bamboocss/node@1.19.0
  - @bamboocss/config@1.19.0
  - @bamboocss/extractor@1.19.0
  - @bamboocss/logger@1.19.0
  - @bamboocss/shared@1.19.0
  - @bamboocss/types@1.19.0

## 1.18.0

### Patch Changes

- 21c6daa: Drop the class-name cache under `css()`'s own memo.

  `createCss` returned `memo(...)`, so the generated `css()` carried two caches in a row:

  ```js
  css = memo((...styles) => cssFn(mergeCssUncached(...styles)))
  ```

  `cssFn` is reached only when the outer memo missed, and the merged object it receives is a deterministic function of
  the same arguments — so the second cache cannot hit. Instrumented over 25k calls it served zero hits in every
  workload, including working sets past `MAX_ENTRIES`, where both caches rotate in lockstep rather than one rescuing the
  other. This is the same redundancy already removed for the merge, one layer down.

  A new `createCssUncached` export carries the uncached form, and `createCss` keeps the cache. That split matters: the
  vite fold reaches `createCss` directly with no memo above it, and the merge feeding it is many-to-one there, so it
  hits 2-35% across real projects — removing its cache outright measured +187% on the fold. The generated `css()` and
  the generated recipe runtime both take the uncached form, the latter because it constructs one _inside_ a memoized
  function, where the cache is built per call and used once.

  Measured on the generated runtime, isolated against the merge change that preceded it:

  | shape            | before | after  | delta  |
  | ---------------- | ------ | ------ | ------ |
  | flat miss        | 1425ns | 1113ns | −21.9% |
  | conditional miss | 1956ns | 1601ns | −18.1% |
  | realistic miss   | 2706ns | 2371ns | −12.4% |
  | hit (control)    | 85ns   | 88ns   | noise  |

  Class names are unchanged; the hit path is untouched. `packages/shared/__tests__/memo.test.ts` counts the reads rather
  than timing them, so the guard holds on any machine.

  `createRuntimeCss` in `@bamboocss/vite` now genuinely mirrors the shape its own comment described — one memo on the
  argument list, neither inner cache — which is 37-51% faster on every fold workload measured.

- Updated dependencies [21c6daa]
- Updated dependencies [070f9da]
  - @bamboocss/shared@1.18.0
  - @bamboocss/core@1.18.0
  - @bamboocss/node@1.18.0
  - @bamboocss/config@1.18.0
  - @bamboocss/extractor@1.18.0
  - @bamboocss/types@1.18.0
  - @bamboocss/logger@1.18.0

## 1.17.3

### Patch Changes

- Updated dependencies [a1df32d]
  - @bamboocss/extractor@1.17.3
  - @bamboocss/types@1.17.3
  - @bamboocss/node@1.17.3
  - @bamboocss/config@1.17.3
  - @bamboocss/core@1.17.3
  - @bamboocss/logger@1.17.3
  - @bamboocss/shared@1.17.3

## 1.17.2

### Patch Changes

- @bamboocss/config@1.17.2
- @bamboocss/node@1.17.2
- @bamboocss/core@1.17.2
- @bamboocss/extractor@1.17.2
- @bamboocss/logger@1.17.2
- @bamboocss/shared@1.17.2
- @bamboocss/types@1.17.2

## 1.17.1

### Patch Changes

- Updated dependencies [a1c3990]
- Updated dependencies [fc381ca]
  - @bamboocss/core@1.17.1
  - @bamboocss/shared@1.17.1
  - @bamboocss/node@1.17.1
  - @bamboocss/config@1.17.1
  - @bamboocss/extractor@1.17.1
  - @bamboocss/types@1.17.1
  - @bamboocss/logger@1.17.1

## 1.17.0

### Minor Changes

- a30a279: Fold `recipe(props).slot` for slot recipes, including when the variant props are dynamic.

  A slot recipe call returns one class per slot rather than a string, so the fold declined it outright. What resolves to
  a string is the property access, and that is now what gets replaced:

  ```tsx
  // you write
  <div className={checkbox({ size: 'sm' }).root} />

  // the bundle gets
  <div className="checkbox__root checkbox__root--size_sm" />
  ```

  The case worth the machinery is a **scoped recipe's non-anchor slot**. Its variant styles arrive through an `@scope`
  rule anchored on an enclosing slot, so its own class is a constant — the same string whatever the props are — and it
  folds even when the variant is fully dynamic:

  ```tsx
  checkbox({ size: runtimeValue }).control // → "checkbox__control"
  ```

  That is new. Before variant scoping every slot carried a variant class, so nothing about a slot recipe was resolvable
  without static props. It matters most where it fires: the parts of a compound component, which are the hot render
  paths.

  Three cases are deliberately left alone, because their classes are not constant:
  - an anchor slot with a dynamic variant — its class _is_ the variant
  - any slot of an unscoped recipe (`scopeRoots: []`, or sibling slots with no anchor), where every slot takes variants
  - the whole `recipe(props)` call, which resolves to an object rather than a string

  The folded class is built through the same `createCss` the runtime uses rather than by concatenating the slot name, so
  `hash.className` and `prefix` reach it — reconstructing that string is exactly how the runtime and the stylesheet
  drifted apart once already.

  Measured on `fold.bench.ts`: every case within the control's own drift, so no measurable cost to the fold itself.

### Patch Changes

- 28463ce: Five fixes from an adversarial review of the previous batch. Four are in code that batch introduced.

  **The fold declined where the runtime throws — but only for scoped recipes.** A slot recipe call runs a `recipeFn` per
  slot, each calling `assertCompoundVariant`. Which slots get one depends on scoping: with anchors only they do, without
  them every slot does. The guard read the anchors alone, and `[].some()` is false — so an _unscoped_ recipe with
  compound variants folded a class where the call throws.

  **`cva().merge()` was not associative.** `a.merge(b).merge(c)` dropped `b` entirely, because the merged object
  re-exposed the left parent's `merge` closure and recomposed `a` with `c`. It now composes the _result_, so `merge` is
  associative and `variantKeys` keeps every parent's.

  **A merged recipe applied each parent's own defaults** while publishing merged ones, so `m()` and
  `m(m.getVariantProps())` disagreed. The selection is now resolved once and handed to both parents.

  **The fold rejected ordinary TypeScript.** `dyn as Size`, `dyn!`, `(dyn)` and `dyn ?? 'sm'` are erased before anything
  runs, so they cannot add an effect — but the new inertness check rejected them, losing folds that landed before it
  existed. It now sees through the erased wrappers, while still declining template substitutions and arithmetic, which
  coerce and can reach a getter.

  **A scoped compound variant lost its precedence, and a stale one could survive a rebuild.** Moving a compound into an
  `@scope` rule made its inner selector one class — the same specificity and the same scoping root as every
  single-variant scope — so the winner fell to stylesheet order, which for compounds is decided by whichever call site
  the build walked first. The compound's inner selector is now `:scope .slot`, restoring `(0,2,0)` against a variant's
  `(0,1,0)` without changing what it matches.

  Separately, `slotScopes` was cleared for variants but not for compounds, both being module-global. A recipe that
  stopped being scoped kept emitting the previous build's rule — naming an anchor nothing renders — and lost its own
  compound entirely. Both maps are now cleared before either is written.

- d5347ab: Four fixes found by auditing the recipe work for edge cases. Three are silent failures of the same shape: a
  class name derived one way for the stylesheet and another way for the browser.

  **The fold emitted broken JavaScript for a property access on `css()` or a pattern.** Folding a slot access widened
  the replaced range to cover the member expression — but the widening applied to every foldable call, so the property
  read was deleted:

  ```js
  css({ color: 'red' }).trim() // → "c_red"()          TypeError
  flex({ direction: 'row' }).split(' ') // → "d_flex flex-d_row"(' ')
  ```

  It now fires only for a recipe whose accessed property names a slot the recipe declares.

  **Every compound variant was dead under `hash: true` or `prefix`.** A compound's selector is assembled from class
  names, and it was assembled from raw ones while the element carried prefixed or hashed ones — so
  `.btn--size_sm.btn--tone_a` selected nothing while the element carried `bam-btn--size_sm bam-btn--tone_a`. The
  selector is now built through the same `formatSelector` as every other class.

  **A compound variant on a scoped slot recipe matched nothing at all.** A scoped slot carries only its constant class,
  so a compound selecting on that slot's variant classes can never apply. It is now scoped by the anchor, like the
  variants it refines:

  ```css
  @scope (.cmp__root--size_lg.cmp__root--tone_a) to (.cmp__root) { .cmp__item { … } }
  ```

  **Two slot recipes differing only in `slots` or `scopeRoots` collided.** `getRecipeIdentity` hashed only the style
  fields, so "same styles, different DOM topology" — exactly what `scopeRoots` exists for — produced one name. An inline
  recipe is registered once, so whichever was extracted first decided the emission for both and the other rendered
  unstyled. Both fields now count toward the identity, which changes the generated name of every anonymous `sva`.

  **An `sva` that omits `slots` rendered unstyled.** The build infers slots and the runtime does not, so once `slots`
  counted toward the identity the two sides derived different names. The identity is now hashed from the config as
  written — what both sides actually see — and `checkNamingAgreement` gained a canary that leaves `slots` out, so it
  cannot recur.

  **`auditSlotScopes` was a no-op under `hash` or `prefix`.** It builds its selectors from `classNameMap`, and an inline
  `sva` populated that map with raw names while returning formatted ones — so the diagnostic went silent in precisely
  the configs where a naming bug is likeliest. Config slot recipes were already correct; the two now agree.

- Updated dependencies [049a382]
- Updated dependencies [57b2e66]
- Updated dependencies [3cdd0d1]
- Updated dependencies [29f9bbe]
- Updated dependencies [66cb96c]
- Updated dependencies [28463ce]
- Updated dependencies [6577023]
- Updated dependencies [d5347ab]
- Updated dependencies [c6154dc]
- Updated dependencies [7251bf8]
- Updated dependencies [355e573]
  - @bamboocss/node@1.17.0
  - @bamboocss/extractor@1.17.0
  - @bamboocss/shared@1.17.0
  - @bamboocss/core@1.17.0
  - @bamboocss/types@1.17.0
  - @bamboocss/config@1.17.0
  - @bamboocss/logger@1.17.0

## 1.16.1

### Patch Changes

- Updated dependencies [c9b6bc7]
  - @bamboocss/extractor@1.16.1
  - @bamboocss/types@1.16.1
  - @bamboocss/node@1.16.1
  - @bamboocss/config@1.16.1
  - @bamboocss/core@1.16.1
  - @bamboocss/logger@1.16.1
  - @bamboocss/shared@1.16.1

## 1.16.0

### Minor Changes

- f798d1c: Fold a spread the extractor could account for, instead of declining every spread.

  The rule was "an inline object literal, or nothing". Not caution for its own sake — the extractor records what a
  spread _contributed_, so one it flattened and one it silently skipped were indistinguishable in the result. Both
  simply add keys, or fail to. Folding the second would have dropped styles with no error.

  `BoxNodeMap` now carries `resolvedSpreads`: the spreads the extractor walked structurally, recorded as their own
  expression nodes. That makes the two cases separable, so only the second declines:

  ```tsx
  const known = { padding: '4' }
  css({ color: 'red.300', ...known }) // → "c_red.300 p_4"

  // styles.ts
  export const shared = { padding: '4' }
  // use.tsx
  css({ color: 'red.300', ...shared }) // → "c_red.300 p_4", with styles.ts registered as a watch dependency
  ```

  Source order is preserved, so a spread still overrides what it lands on.

  Three decisions worth stating, because each is the difference between this being safe and not:

  **The list is of successes, not failures.** A consumer asks "may I trust this spread", and a list of what went wrong
  answers that only while it is exhaustive — an omission there is a wrong fold. A list of what went right is safe to be
  incomplete, because an omission costs a fold that does not happen.

  **Being walked is not being complete.** The extractor builds a map whenever it walked the object literal, however many
  of that object's properties it dropped along the way, and once they are flattened the loss is unrecoverable. So the
  record carries the map itself and the spread object gets the same audit the call does. Without that, these fold while
  silently losing styles:

  ```tsx
  const partial = { padding: '4', ...rest } // rest is unknown
  css({ color: 'red.300', ...partial }) // would have folded to "c_red.300 p_4"

  const computed = { padding: '4', [key]: '2' } // key is unknown
  const branching = {
    padding: '4',
    get mm() {
      return x ? '1' : '2'
    },
  }
  ```

  All of them now decline.

  **An _evaluated_ spread is not recorded, only a _walked_ one.** When the extractor runs an expression and gets a plain
  value back, the keys are re-boxed against the spread site and the file they came from is no longer recoverable from
  the tree. Folding that would produce a literal depending on a module the build cannot name — and so cannot watch. That
  is why an imported `css.raw()` value spread inside a nested selector still declines, while an imported plain object
  folds and reports its module.

  `resolvedSpreads` is kept off the map's `value` and is therefore invisible to `unbox`, so nothing that generates CSS
  sees it. No CSS output changes.

- 8fa12a2: Fold static `token()` calls into their values during the source transform.

  `token()` is what you reach for when a design token is needed somewhere Bamboo emits no CSS — an inline style, a
  canvas, a chart config. It was previously declined outright as `not-foldable`, on the grounds that it resolves to no
  class. It resolves to a literal, though, and that is enough to inline:

  ```tsx
  // you write
  const chart = { grid: token('colors.red.300') }

  // the bundle gets
  const chart = { grid: '#fca5a5' }
  ```

  What it folds to is exactly what the runtime would have returned, which for a conditional or semantic token is the
  variable reference rather than either branch:

  ```tsx
  token('colors.primary') // → 'var(--colors-primary)', still themeable
  ```

  That split is the one mistake here no class-name check would catch — inlining a base colour where the runtime emits a
  variable produces source that looks right and stops responding to themes — so the resolver mirrors `generateTokenJs`
  rather than reimplementing the choice.

  When every `token()` call in a module folds, its import of the generated token map — every token in the project — is
  left unused and the bundler drops it.

  Aliased and namespaced imports fold. What declines, all of it to preserve behaviour rather than out of caution:
  - A path that is not **one resolved string literal**, as `dynamic`. A conditional is not one even when every branch is
    a real token: `token(dark ? 'colors.a' : 'colors.b')` boxes both branches, so folding either would pick a value and
    delete the condition that chose it.
  - A path resolving to no usable string, as the new `unresolved-token` — the path names no token, the value is empty,
    or the value is not a string (a numeric `fontWeights` token stays a number, and no string literal stands in for
    that). For the first two the runtime's `tokens[path]?.value || fallback` hands the result to the fallback, which is
    what declining preserves.
  - A second argument that could _run_ something (`token('colors.red.300', compute())`), as `dynamic`. Both arguments
    evaluate before the call, so folding it away would delete the call too. An inert fallback — a string, number,
    boolean, `null`, `undefined` — is provably dead and gets dropped.

  `token.var()` is left alone; it returns the variable reference where `token()` returns the resolved value.

  `FoldedCall` gains a `kind` field (`'class' | 'value'`) and an optional `value`. A token fold reports no class, so a
  consumer checking folded classes against the emitted stylesheet does not go looking for a rule behind a `var()`
  reference.

  The lookup table is built once per context and shared across the build, so a module that calls `token()` zero times
  pays nothing for this — asserted by counting table construction rather than by timing it.

  No CSS output changes.

- 091f2e1: **Breaking:** an inline `cva()`/`sva()` now emits the same kind of CSS as a recipe declared in
  `theme.recipes` — one class per variant, in the `recipes` cascade layer — instead of atomic classes in `utilities`.

  An inline recipe and a config recipe were the same declaration, evaluated by the same code, that produced different
  naming, a different layer and different override behaviour. Nothing about the two justified that: a config recipe is
  an inline one that happens to be declared somewhere with a name.

  ```js
  cva({
    base: { padding: '4' },
    variants: { size: { sm: { fontSize: 'sm' } } },
  })
  // before: 'p_4'                    in @layer utilities
  // now:    'cva_a1b2c3'             in @layer recipes
  //         'cva_a1b2c3--size_sm'    when size="sm"
  ```

  Three things follow.

  **A component written with `cva` is now reliably overridable.** Its classes are in `recipes`, so a consumer's `css()`
  in `utilities` wins by cascade layer in every build, without the consumer knowing how the component was declared. That
  was previously true only if you hoisted the styles into `theme.recipes`.

  **`cssMode: 'grouped'` no longer has an exception.** Recipes were extracted atomically whatever `cssMode` said,
  because a group class names a whole call and which variant combination a caller selects is not knowable at build time.
  That forced a second `css` instance — the internal `__atomicCss` — purely so their runtime could name classes the way
  the stylesheet did. Naming from the config is knowable in every mode, so `__atomicCss` is gone and `cva` no longer
  sprays atomic classes into grouped markup.

  **Compound variants are a compound selector.** `.btn--size_sm.btn--tone_a` rather than atomic classes joined at
  runtime, which puts them in the same layer as the rest of the recipe and leaves the runtime nothing to compute — the
  rule matches because both variant classes are already on the element.

  ### Naming

  The class prefix is derived from the config: `className` when you set one, otherwise a hash of the recipe's styles.

  ```js
  cva({ className: 'button', base: { padding: '4' } }) // .button, .button--size_sm
  cva({ base: { padding: '4' } }) //                      .cva_a1b2c3, .cva_a1b2c3--size_sm
  ```

  It has to come from the config because the build and the browser each derive it independently and never meet. Deriving
  it from the binding — `const button = cva(...)` — would need the build to rewrite the call, and a pipeline without
  that transform would then name classes differently from one with it.

  ### Faster at runtime

  Naming from the config means the runtime no longer resolves a style object to produce a class string. `cva()` used to
  run `mergeCss` per active variant and then name a class per property; it now walks the variant keys and concatenates.

  Measured with both shapes in one process, so the comparison cannot drift
  (`packages/generator/__tests__/cva.bench.ts`):

  ```
  cva() all-miss x10000   173.72 hz ±2.23%   (semantic)
                           33.38 hz ±0.91%   (the atomic shape this replaced)   → 5.2x
  cva() warm x10000      1,678    hz ±0.60%  (semantic)
                         1,720    hz ±0.51%  (atomic)                           → within noise
  ```

  All-miss is every call selecting a distinct variant combination, so nothing is reusable. Warm, both return from the
  memo without doing the work that distinguishes them, which is why they match. `raw()` is unchanged — it still resolves
  styles, because that is what it returns.

  ### The trade

  CSS grows. Two recipes that both set `padding: 4` no longer share one atomic rule, and a variant that repeats a
  declaration repeats it in each rule. In exchange the markup shrinks — a component carrying a recipe goes from a class
  per property to its base class plus one per active variant, which in this repo's own fixtures is 23 classes down to 2.

  ### Also fixed

  Two naming bugs that predate this change and affected config recipes too, both found by extending
  `checkNamingAgreement` to cover recipes:
  - A variant value containing a space named `--size-x\ large` in the stylesheet and `--size-x_large` in the browser.
    The build now applies `withoutSpace`, as the runtime always has.
  - Under `hash: true` the build reported a recipe's **base** class unhashed while emitting the rule under the hashed
    name, so `@bamboocss/vite` could fold a class literal no rule existed for.

  ### Upgrading

  Class names change for every `cva`/`sva` call site, so DOM snapshots and any CSS that targeted the generated atomic
  classes will need updating. Styles themselves are unchanged. If you were relying on a `cva` losing to a `css()` by
  stylesheet order, it now wins or loses by layer instead — which is the point, but it is a change in behaviour.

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

- c31e5f7: Fix a stale folded class after a cross-file edit under `vite build --watch`.

  The fold reports the modules it resolved through and the plugin registers them as watch files, so editing one
  re-transforms its consumers. That was only half the mechanism. A consumer is transformed _before_ the module it
  imports — that is how a bundler discovers imports — so the re-transform ran while the parser still held the previous
  contents, and folded the same stale class again:

  ```tsx
  // styles.ts — edited from red.300 to blue.500
  export const shared = { color: 'blue.500' }

  // consumer.tsx — rebuilt, and still folded to the old value
  export const cls = 'c_red.300'
  ```

  The class was correct for source the user no longer had, and nothing in the build said so. `addWatchFile` was doing
  its job; the rebuild was simply reading a cache nothing had invalidated.

  Two things made it worse than a single stale rebuild. The staleness was **permanent for the life of the watch
  session** — touching the consumer did not clear it, so the only recovery was restarting the build. And _deleting_ a
  folded dependency left the build **succeeding**: the fold had removed the last use of the import, so the bundler never
  saw an unresolved module and never reported one.

  The plugin now implements `watchChange`, which the bundler calls before the rebuild — the only point early enough. An
  edited module is re-read from disk and a deleted one is dropped, both of which also clear the resolutions memoized
  against the old contents. A deleted dependency now fails the build the way it should, and a recreated one recovers.

  A created file takes the same path as an edit. That matters for an editor's atomic save, which arrives as a delete
  followed by a create while the parser still holds the file.

  The hook is inert when `transform` is off, so a project using the plugin for nothing else does not pay for it. It is
  also purely additive — the bundler only registers it when a watcher exists, so a plain `vite build` never calls it,
  and nothing on the fold's own path changed.

  This does not reach `vite dev`: the plugin is `apply: 'build'`, so the fold never runs there and there is nothing to
  keep fresh. Editing `bamboo.config.ts` during a watch session is still not picked up, which is a separate gap.

- 645bb09: Stop the fold splitting one `css()` call, or one styled element, across several class names under
  `cssMode: 'grouped'`.

  A grouped class names a whole call, so a split hashes a fragment on each side, and the build emitted no rule for the
  fragment — leaving the element with **no** styles at all:
  - `css({ margin: '2', color: c ? 'red.300' : 'green.300' })` folded to three class names with a rule behind none.
  - Two ternaries in one call folded to four, while the build emits the four _combinations_ — a different set entirely.
  - `<styled.div margin="2" _hover={{ color: 'red.300', background: tone }} />` hoisted a `margin`-only literal, where
    the build hashes `margin` together with the resolved part of `_hover`.

  The fold now declines a split under `grouped` unless a single piece carries the whole object. A fully static call or
  element still folds, and so does a lone ternary, whose two arms the build emits as two complete groups. Everything
  else keeps its runtime call.

  `cssMode: 'atomic'`, the default, is unaffected.

- 41ea189: Fix four of the ways `cssMode: 'grouped'` returned class names the build emitted no rule for.

  A grouped class names a whole `css()` call, so the build and the runtime have to agree on which object that call
  resolves to. Where they disagreed the failure was silent and total — the element rendered with no styles at all, not
  merely the wrong ones. Now fixed:
  - **Patterns** (`stack({ gap: '4' })`) and their JSX form were extracted one class per property while the runtime
    hashed the transformed object as a group. They now group, matching `css(stackStyleFn(styles))`.
  - **The `css` prop on a `styled` element** was hashed apart from the style props beside it, though the factory merges
    both into a single `css(propStyles, cssStyles)` call. It now merges the way `mergeCss` does — normalizing each
    operand and then deep-merging, so a shorthand and its longhand collide as they will at runtime and a shared key
    holding a condition object keeps every branch. A `*Css` prop belongs to another slot and still gets its own call.
  - **`cva()` and `sva()` called directly**, and **config recipe compound variants**, asked for a group while the build
    hashed each variant's styles on its own — the only thing possible while their classes were named by property.
    Recipes are now named from their config instead, in the `recipes` layer, which `cssMode` does not reach at all.

  `@bamboocss/vite` folds the recipe half the same way, so a folded call agrees with both.

  What is still broken under `grouped` is now documented in the `cssMode` reference: JSX factories that merge several
  extracted objects into one grouped call, conditional values outside `css()`, and style objects the build cannot fully
  resolve.

  `cssMode: 'atomic'`, the default, is unchanged.

- Updated dependencies [f798d1c]
- Updated dependencies [bb6d999]
- Updated dependencies [4877a67]
- Updated dependencies [645bb09]
- Updated dependencies [645bb09]
- Updated dependencies [645bb09]
- Updated dependencies [41ea189]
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
- Updated dependencies [645bb09]
  - @bamboocss/extractor@1.16.0
  - @bamboocss/core@1.16.0
  - @bamboocss/node@1.16.0
  - @bamboocss/shared@1.16.0
  - @bamboocss/types@1.16.0
  - @bamboocss/config@1.16.0
  - @bamboocss/logger@1.16.0

## 1.15.0

### Patch Changes

- Updated dependencies [3014989]
  - @bamboocss/shared@1.15.0
  - @bamboocss/types@1.15.0
  - @bamboocss/core@1.15.0
  - @bamboocss/node@1.15.0
  - @bamboocss/config@1.15.0
  - @bamboocss/extractor@1.15.0
  - @bamboocss/logger@1.15.0

## 1.14.0

### Patch Changes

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
  - @bamboocss/types@1.14.0
  - @bamboocss/core@1.14.0
  - @bamboocss/node@1.14.0
  - @bamboocss/shared@1.14.0
  - @bamboocss/config@1.14.0
  - @bamboocss/logger@1.14.0
  - @bamboocss/extractor@1.14.0

## 1.13.2

### Patch Changes

- Updated dependencies [79c9872]
- Updated dependencies [61fe88c]
- Updated dependencies [be3764d]
- Updated dependencies [7a63215]
- Updated dependencies [2130606]
  - @bamboocss/shared@1.13.2
  - @bamboocss/config@1.13.2
  - @bamboocss/core@1.13.2
  - @bamboocss/extractor@1.13.2
  - @bamboocss/node@1.13.2
  - @bamboocss/types@1.13.2
  - @bamboocss/logger@1.13.2

## 1.13.1

### Patch Changes

- @bamboocss/config@1.13.1
- @bamboocss/core@1.13.1
- @bamboocss/extractor@1.13.1
- @bamboocss/logger@1.13.1
- @bamboocss/node@1.13.1
- @bamboocss/shared@1.13.1
- @bamboocss/types@1.13.1

## 1.13.0

### Minor Changes

- 7bf6798: Lower a single dynamic style value to a class the runtime builds by concatenation, instead of leaving a
  `css()` call behind.

  `css({ margin: '2', color: tone })` folded to `cx("m_2", css({ color: tone }))`. It now folds to
  `cx("m_2", cssLeaf("c_", "color", tone))`, where `c_` is resolved at build time and the runtime only appends the
  value. Measured against the `css()` call it replaces: 2.2x when the memo would have hit, 43x when it would have missed
  — which is every SSR render, and any value that cycles past the memo's 1000-entry ceiling.

  This is sound because `css()` already builds the class from the value alone. `utility.transform` is string
  construction over a table fixed at build time and nothing consults which rules were emitted, so `css({ color: tone })`
  already returns `c_<tone>` for a value the extractor never saw, with no CSS behind it. The lowered form produces the
  same string in the same cases.

  Three shapes do not reduce to one class and fall back to `css()` at runtime, so nothing is lost: a responsive array, a
  condition object, and any non-scalar. `null` and `undefined` produce no class, as before. A value carrying whitespace
  or `!important` still resolves correctly but takes a regex path that is slower than a memo hit, so a call whose value
  always has one is better left alone.

  It applies to a top-level property of a single-argument `css()` call, with `hash` and `cssMode: 'grouped'` declining
  automatically — neither produces a class the value is merely appended to. Condition keys are declined too, since their
  value is an object in every real use. Turn it off with `partial: false`, alongside the rest of the splitting.

  Two notes for upgrades. `cssLeaf` is emitted by the generator, so a project whose `styled-system/` was generated
  before this release must be regenerated — the transform emits an import of it, and a stale runtime has no such export.
  And `sanitize` is now exported from `@bamboocss/shared`, so the class-name pipeline has one implementation rather than
  a copy in `leafClass`.

- 6fccbd9: Lower a ternary style value to a ternary between two class literals, instead of leaving the property to the
  runtime.
  - `css({ margin: '2', color: isError ? 'red.500' : 'green.500' })` now folds to
    `cx('m_2', isError ? 'c_red.500' : 'c_green.500')`, removing the `css()` call entirely when nothing else is dynamic.
  - Independent conditionals stay linear: two of them emit two ternaries, not four combinations.
  - Declined when a branch does not resolve, when two ternaries would emit a class for the same property, when the
    conditional was written somewhere other than the call site, and when hoisting the condition would reorder it against
    a dynamic value beside it. A declined lowering sends its property back to the runtime call rather than giving up the
    split, so the static half is still hoisted.
  - `FoldedCall` gains `classNames`, listing every class literal the rewrite emits including both arms of each ternary.
    `className` continues to hold only the part resolved outright, which is empty when a call lowered entirely.

- 2dda723: Fold a `styled.*` element that carries a runtime `className`.

  `<styled.div color="red.300" className={cn} />` kept its factory because a dynamic class could not be concatenated
  into a literal. The split already emits a `cx` call, so it becomes `<div className={cx("c_red.300", cn)} />` — with
  `cn` last, which is where the factory's own `cx(styles, props.className)` put it, so a class it carries still wins the
  way it did before.

  This is the most common reason a reusable component declined, since forwarding `className` is how one is usually made
  composable. Rendering fifty trees of such elements: 4.45x.

  It has to be emitted last for the cascade and first for evaluation order, so a `className` declines when something
  written after it survives the fold and could observe the swap. The test is two-sided, because `A;B` becoming `B;A`
  shows as soon as `A` writes what `B` reads: a constant commutes with anything, while an expression that only reads
  commutes only while the `className` cannot write. So `className={cn} onClick={h}` folds, `className={cn} id="x"`
  folds, and `className={assigns()} bg={tone}` does not. A static style prop is exempt either way, being resolved rather
  than emitted. A `className` written twice declines unless both are static, where the later simply overwrites as it
  does at runtime.

  An element with no style props at all now folds to `cx(cn)` rather than keeping a factory that had nothing to do.

  Build time is unchanged on modules where nothing folds. Two per-file scans the helper resolution runs — the module
  specifiers and the module-scope names — are now memoized against the file's text rather than repeated per element,
  which removes a superlinear term predating this change: folding 600 elements went from 317ms to 39ms. A residual term
  remains, since the declarations themselves are still walked per element.

- e7aeced: Lower a runtime-valued style prop on a `styled.*` element, instead of sending it to a `css()` call.

  `<styled.div color="red.300" backgroundColor={tone} />` folded to `cx("c_red.300", css({ backgroundColor: tone }))`.
  It now folds to `cx("c_red.300", cssLeaf("bg-c_", "backgroundColor", tone))`, the same lowering the call-site split
  already did.

  An element whose props are _all_ runtime-valued now folds too, where it previously kept its factory for want of a
  static half to hoist. That is the case where the factory was pure overhead, since no static class amortised it.

  Rendering fifty trees of runtime-valued props goes from 1.58x to 2.86x against the unfolded source, and the fixture's
  `styled.*` elements drop from 6 to 1 with its `css()` calls from 1 to 0. A mixed tree is unchanged at 3.2x, since
  little of it reaches this path.

  Two rules narrow it, both about a `css()` object being last-wins where separate classes are not. Two props claiming
  one property — `mx` and `marginInline` — are never lowered apart. And lowered props may sit before or after what stays
  behind, but not interleave with it, since splitting the residue into two calls would turn one merge into two.

- e98339a: Fold a `styled.*` or pattern element that carries `ref`, `key` or an explicit `children` prop, under React.

  All three were declined alongside `unstyled` and `css`, but unlike those two they change nothing about how the element
  is styled — so the fold was refusing them for the company they kept.

  `<styled.div ref={r} color="red.300" />` becomes `<div ref={r} className={"c_red.300"} />`. React's factory forwards
  the ref to the element it renders, so moving it onto that element changes nothing — verified against a real DOM for
  object refs, callback refs, React 19 cleanup functions, detach on unmount, and `as` naming a component that does and
  does not forward.

  React only, and measured rather than reasoned about. Preact was included at first because its factory wraps in
  `forwardRef` too, and that inference was wrong: an unfolded `ref` there binds the component instance while a folded
  one binds the DOM node. Vue diverges for the plain reason — a ref on a component is the instance, on an element it is
  the node. Every other framework keeps the behaviour it had.

  `key` never reaches the component, React consuming it for reconciliation. An explicit `children` prop declines when
  the target is not an intrinsic tag: the factory's `children ?? combinedProps.children` collapses `null` to
  `undefined`, so a destructuring default fires where the folded `children={null}` would not.

  Each travels as a passthrough, so the ordering rules already in place apply — `className={writes()} ref={r}` declines,
  because the ref read would move behind the write.

  Two things this also closes on the pattern path. A `jsxElement` that is not an intrinsic tag now declines rather than
  folding: the runtime hands it to `createElement` as a string, so `jsxElement: 'Section'` folded to `<Section />`,
  which is a variable reference and threw at render. And `foo.bar` folded to a member expression naming something in
  scope.

  `unstyled` and a `css` prop still decline. Those two do change the styling: one skips the recipe, the other merges
  above the style props.

  No build-time cost either way. The per-element check is the same set lookup; elements that previously bailed at it now
  run the rest of the loop and fold, which is the point.

- a24d37a: Add `@bamboocss/vite`, with opt-in build-time source transformation.

  During a production build the plugin rewrites statically-resolvable `css()` and pattern calls into the class string
  they would have returned, so those calls cost nothing at runtime:

  ```tsx
  // you write
  export const title = css({ fontSize: 'lg', fontWeight: 'bold' })

  // the bundle gets
  export const title = 'fs_lg fw_bold'
  ```

  CSS output is unchanged — only the JavaScript changes. It is **off by default** and build-only:

  ```ts
  // vite.config.ts
  import bamboocss from '@bamboocss/vite'

  export default defineConfig({
    plugins: [bamboocss({ transform: true })],
  })
  ```

  The plugin does not emit CSS. Keep your existing PostCSS setup for that.

  `styled.*` elements collapse to the intrinsic tag they render, which is where most style resolution happens at runtime
  — the factory runs `splitProps`, `css()` and `cx` per element per render inside a `forwardRef`:

  ```tsx
  <styled.div color="red.300" onClick={fn}>hi</styled.div>
  <div onClick={fn} className={"c_red.300"}>hi</div>
  ```

  Props follow the factory's own rule: with no recipe attached, css properties are consumed and everything else reaches
  the DOM unchanged. Elements carrying `as`, `unstyled`, `css`, `ref`, a spread, a dynamic prop or an `html*` prop are
  left alone. Pass `jsx: false` for call-site folding only.

  A `styled.*` element with a static `as` folds to that tag, pattern elements (`<Stack>`) collapse the pattern and the
  factory together, and a call or element that is only _partly_ static splits — the resolvable half becomes a literal
  and the rest keeps its runtime call, joined with `cx`. Splitting is refused wherever the two halves could produce a
  class for the same property. Pass `partial: false` to disable it.

  Values composed across files fold too, since the extractor already resolves them — an imported `css.raw()` value, a
  plain exported object, an aliased import, or a pure local helper including an IIFE. When a fold reads from another
  module the plugin registers it as a watch dependency, so editing that module re-transforms its consumers instead of
  leaving a stale literal behind.

  Only fully static call sites fold. Anything else is left byte-identical: runtime values, ternaries, computed keys,
  spreads of anything but an inline object literal, and calls where any one argument is dynamic. `css.raw()` and the
  other `.raw()` variants never fold because they must keep returning a style object; `cva()`, `sva()`, and `token()`
  never fold because they do not evaluate to a class string. Set `reportSkipped: true` to have every declined call
  reported with a reason.

  Folded strings are computed through the same runtime `css` the app would have called, rebuilt in-process from the
  resolved config, so the substitution is behaviour-preserving by construction. Every folded class is separately
  asserted to be backed by a rule in the emitted CSS.

  Where this pays off: a cache miss costs ~3.1µs against ~66ns warm, and nested styles never reach the fast memoization
  path — a component with a condition and a responsive value costs ~437ns per call even fully cached. Folding removes
  that work rather than caching it. The runtime itself still ships, since dropping it would require every call site in
  the module graph to fold.

  Build only. Folding re-parses each module with `ts-morph` — measured at ~0.3ms for a small component and ~3ms for a
  147-line file with 24 call sites on `sandbox/vite-ts`, with the parse dominating and the fold adding ~10% on top. That
  amortizes across a build; on every hot update it would not, and a dev bundle gains nothing from pre-resolved style
  calls.

  Also scopes `RuleProcessor`'s `css`/`grouped`/`cva`/`sva`/`recipe` results to the call that produced them. They
  previously reported every class name the decoder had accumulated, which is correct for a processor used once and wrong
  for one shared across call sites. No change to CSS output or to any single-call result.

### Patch Changes

- d6e55ed: Decide whether the fold can add its `cx` import without binding the whole program.

  The check went through `sourceFile.getLocals()`, which reaches the compiler's symbol table and binds every `.d.ts` the
  module's imports touch. A syntactic walk of the module's statements answers the same question. Fold-only cost for a
  module that splits, A/B on an idle machine:

  | project size | before  | after  |
  | ------------ | ------- | ------ |
  | ~500 files   | 5.28ms  | 0.06ms |
  | ~2500 files  | 11.57ms | 0.07ms |

  85x at 500 files and 178x at 2500, and flat in project size where it previously grew linearly.

  The walk follows statements but not function or class bodies, since those open a new variable scope — so a hoisted
  `var` in any top-level block still blocks the insert, while one inside a function does not.

- 7a9413f: Stop folding a choice the extractor could not decide.

  The extractor answers "what styles could this produce", so when one arm of `a ? b : c`, `a || b` or `a && b` does not
  evaluate it returns the other rather than refusing. That is right for generating CSS and wrong for rewriting source,
  where the arm it kept becomes the only one that runs.
  - `css({ color: e ? 'red.300' : fn() })` folded to `c_red.300`, silently choosing a branch. Same for
    `fn() || 'blue.500'`, `fn() && 'blue.500'`, `on && fn()` with a truthy `on`, and `empty || 'blue.500'` with a falsy
    `empty`.
  - A choice with two resolvable arms still folds, including through named values and comparison conditions.
  - A nested object reached by name — `css({ _hover: base })` or the `css({ _hover })` shorthand — is now checked where
    it was written, so a spread or computed key inside the declaration is no longer invisible. An object passed as the
    whole argument, `css(base)`, is not yet: the extractor rebuilds that map against the call itself, leaving no
    declaration to follow.
  - A chain of short-circuits is judged all the way down, within the expression written at the call site.
    `fn() || 'red.300' || 'blue.500'` parses as `(fn() || 'red.300') || 'blue.500'`, so the outer operator was handed an
    arm the extractor had invented and read it as an ordinary literal. A choice reached through a _binding_ is still not
    judged — `const c = fn() || 'red.300'` followed by `css({ color: c })` folds to `c_red.300`.
  - A comparison is no longer folded to one of its operands. `css({ color: fn() === 'red.300' })` gave `c_red.300` and
    `css({ truncate: false === false })` gave `trunc_false`, where the value is `true`. The extractor collapses `===`,
    `in`, `instanceof` and the ordering operators the same way it collapses a choice, and never computes the comparison,
    so no answer it can give is the result.
  - A short-circuit folds only when its left operand is written at the call site. A box reached through a name records
    the declaration the extractor resolved through — `let m = '1'; m = undefined` still boxes as `'1'`, and a parameter
    default still boxes as its default for a caller that passed something else — and truthiness is exactly what that
    changes. So `const c = 'red.300'; css({ color: c || 'blue.500' })` no longer folds, while writing the value inline
    still does.

- Updated dependencies [9ffb84f]
- Updated dependencies [e482ab3]
- Updated dependencies [5b881ee]
- Updated dependencies [7bf6798]
- Updated dependencies [328a926]
- Updated dependencies [11c9409]
- Updated dependencies [9ffb84f]
- Updated dependencies [a07286f]
- Updated dependencies [a5cb5a8]
- Updated dependencies [9ffb84f]
- Updated dependencies [d7825f6]
- Updated dependencies [a966bae]
- Updated dependencies [5b16a67]
- Updated dependencies [a24d37a]
- Updated dependencies [5b881ee]
- Updated dependencies [5b881ee]
- Updated dependencies [5b881ee]
- Updated dependencies [5b881ee]
  - @bamboocss/shared@1.13.0
  - @bamboocss/extractor@1.13.0
  - @bamboocss/types@1.13.0
  - @bamboocss/core@1.13.0
  - @bamboocss/node@1.13.0
  - @bamboocss/config@1.13.0
  - @bamboocss/logger@1.13.0
