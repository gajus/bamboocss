---
'@bamboocss/core': patch
---

`readingOrder: 2` writes `reading-order: 2` instead of `2px`. The property takes an integer and pairs with
`reading-flow`; suffixed, the browser dropped it, and the build reported it as an invalid declaration (an error under
`invalidDeclaration: 'error'`).
