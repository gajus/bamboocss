---
'@bamboocss/generator': patch
---

Warn when a style reads a token's variable by its readable name while `hash` renames variables, as
`var(--colors-border-error)` does. The browser drops such a declaration, and under `hash: 'auto'` only in production.
