---
'@bamboocss/node': patch
---

Editing the config under the Vite dev server or `bamboo codegen --watch` now rewrites every `styled-system` file the
edit changes. The rebuild after an edit writes only the files the changed config paths reach, and that map had fallen
behind what the files read: an edit to tokens, semantic tokens, breakpoints, container names or sizes, keyframes,
mixins, `theme.colorPalette`, theme variants, utilities, `global.vars`, `global.fontface`, `global.positionTry` or
`strictPropertyValues` left `styled-system/types` as it was until a restart wrote it whole, and one to `prefix` or
`hash` left the token module and theme files naming the old variables. So did writing a config's first recipe, slot
recipe or theme variant where it had no `theme` yet, since that change names only `theme`. A save that added the first
recipe beside a pattern edit wrote no recipe, and one adding the first slot recipe beside a recipe edit wrote only the
recipe edited. `packages/node/__tests__/config-edit-rebuild.test.ts` checks each kind of edit against a full codegen.

The deprecated `no-overridden-by-mixin` ESLint rule, which reported nothing, is removed, as are the errors naming what
replaced `pruneUnusedTokens`, `pruneUnusedKeyframes`, `prunePreflight`, `prune.preflight`, `prune.unresolved` and a
strategy for `prune.tokens`. `@bamboocss/node` no longer installs `lodash.merge`, `pluralize`, `ts-pattern` or
`@bamboocss/token-dictionary`, nor `@bamboocss/core` `browserslist`, none of which they imported.
