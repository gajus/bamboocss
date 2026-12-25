---
'@bamboocss/core': patch
'@bamboocss/generator': patch
'@bamboocss/types': patch
---

Leave out the variables of a `colorPalette` that nothing reads, and the tokens only they used. Setting a palette used to
define one for every shade in the theme. `prune: { tokens: false }` keeps them all, and `prune.keepTokens` keeps those
it names, as `colors.colorPalette.*`.
