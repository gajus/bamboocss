---
'@bamboocss/generator': minor
'@bamboocss/node': minor
'@bamboocss/vite': minor
---

Write every compiled class string as a compound class in production builds, not only one an element alone reads, and let
the runtime `cx` merge them. A compound `cx` may meet — handed to a component, exported, joined with a class passed in —
is registered with it by the module writing it, and `cx` merges it as its atoms, writing it back whole where nothing
overrode one and as the atoms that are left where something did; those atoms keep rules of their own. A wrapper chain,
each level `cx(own, className)`, now puts one compound per contributing level on its element where it put every atom,
and `cx(styles, className)` is written as such rather than as `className ? cx(atoms, className) : compound`.

On the css-in-js benchmark's lane, the server-rendered HTML of `button-variants-nested` went from 308 KB to 55 KB, of
`compose-3` and `compose-6` from 140 KB to 46 KB and of `multifile-shop` from 490 KB to 251 KB, with server-rendered
requests per second 17% to 46% above atoms on those cases. The documentation site's prerendered pages went from 1,363 KB
to 1,277 KB gzipped (1,518 KB with atoms), and its stylesheet from 14,524 to 16,024 gzipped bytes. A cached `cx` costs
what it did, and one merging a pair for the first time about 9% more. Rendered in Chromium, every element had the same
computed style as with atoms.

A build with `pruneCss: false` writes atoms now: compounds are given their rules by the pass it turns off.
