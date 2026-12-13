---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Production builds drop the runtime registration of a module-scope style along with the last code reading it. A
`const base = css(…)` that a runtime `cx()` reads was registered in a statement at the top of its module, which the
bundler kept after removing every function that read the style, as it does for a component the compiler wrote out at
every call site. The registration now rides in the style's initializer, as an exported style's already did, so it goes
with the binding. The stylesheet keeps such a style's rules, since the bundler reports the removal of an export only. A
style written inline in a component, `cx(css({…}), className)`, still registers where its module starts.
