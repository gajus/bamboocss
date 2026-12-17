---
'@bamboocss/core': patch
---

`revert-rule` builds, on any property. It is a CSS-wide keyword, in every engine as of 2026, and newer than the grammar
values are validated against, which read it as an unknown keyword: `color: 'revert-rule'` failed the build as a missing
`colors` token, as did any property drawing on tokens, and the rest warned that the browser would drop it. The
`[revert-rule]` escape that warning recommends was then reported by the stylesheet check.
