---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Production builds skip runtime class registrations for unread local styles and for local components whose uses the
compiler has fully inlined. Exported styles and components keep their registrations so other modules can still merge
their classes with `cx()`.

Stylesheet pruning now checks required classes using the selectors it already parsed, saving a second pass.
