---
'@bamboocss/vite': patch
---

A production build now merges the rules a compound class is given in each cascade sublayer into one, so an element
carrying it matches a rule for each sublayer and condition rather than one for each declaration. In css-in-js-bench's
tabs case, built with `vite build`, an element matched 4.5 rules on average instead of 10.7 in the React app and 7.5
instead of 10.7 in the Solid app, and Chromium's style recalculation took 11% less time on a tab switch in React and 8%
less in Solid, and 13–15% less on the React app's buttons. The sheets come out smaller too: 2,509 B gzipped instead of
2,641 B for React and 3,196 B instead of 3,244 B for Solid. A documentation site's sheet, styled mostly by base and
prose rules, shrank 0.5%, and a trial merging its rules this way changed its style recalculation by no measurable
amount.

A rule that also names an atom stays as it is, since an element may carry the atom, and so does one holding an
`!important` declaration or setting a property that its sublayer also sets under another condition, where the order of
the two rules decides which applies. A sheet pruned a second time, as a framework copying it into another output does,
comes out the same.
