---
'@bamboocss/core': patch
---

`flexLineCount: 2` writes `flex-line-count: 2` instead of `2px`. The property takes an integer and pairs with
`flex-wrap: balance`; suffixed, the browser dropped it, and nothing warned, since the grammar values are validated
against does not know the property yet.
