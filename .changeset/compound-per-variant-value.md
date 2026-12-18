---
'@bamboocss/vite': patch
---

A production build writes the class strings of a recipe's lookup table, and of a `cx()` or `css()` written out per
combination of its conditions, as a compound per variant value rather than a compound per combination.

- The atoms the same combinations hold are one compound: the base every combination holds, and each value of a variant
  or each condition's answer. An atom two values share goes into the compound of each, so an element carries about one
  class per variant.
- A compound per combination named each value's rules in the stylesheet once for every combination holding it. On a
  production app the stylesheet is 5.1% smaller under brotli and 6.7% smaller gzipped, and its pages 0.06% larger under
  brotli. On a documentation site the stylesheet is 2.2% smaller and its pages 0.09% larger.
- An element gets the same rules as before: a compound matches the rules of the atoms it stands for.
