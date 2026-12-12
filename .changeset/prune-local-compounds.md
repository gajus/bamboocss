---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Production builds skip runtime class registrations for unread local styles and for local components whose uses the
compiler has fully inlined. Styles and components that can still reach a runtime `cx()` keep their registrations.

Stylesheet pruning now checks required classes using the selectors it already parsed, saving a second pass.
