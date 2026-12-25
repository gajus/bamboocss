---
'@bamboocss/core': patch
'@bamboocss/generator': patch
'@bamboocss/vite': patch
---

Make recipe output smaller and quicker to use.

- Recipe class names end in 6 characters rather than 11. The build fails if two recipe styles ever get the same name.
- A production build's `cx()` no longer looks for recipe classes at runtime. TypeScript, the compiler and the dev server
  still reject them.
- Selector lists such as `& > :is(td, th)` in a recipe are written out as one selector each, as they are in `css()`, so
  a browser can find the rules by the element they style.
