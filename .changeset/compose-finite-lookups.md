---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Production builds can precompute small `cx()` joins of multiple dynamic recipes and local style lookups such as
`cx(base, styles[variant])`. The generated code selects an already merged class for each combination. Larger
combinations and objects that might be mutated keep the runtime join.
