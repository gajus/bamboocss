---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Fix four ways a production build could compile a module wrongly.

- `cx.bind(…)`, `cx.call(…)` and `cx.apply(…)` are left as written. Their arguments were composed as a `cx()` join's,
  though the first is `this` and `bind` returns a function.
- The import of the compiler's runtime ends its statement, so a module with code after its last import on the same line,
  minified or written as one line, still parses.
- An import whose last value read was composed into a class, or whose component was written out where it is used, keeps
  a bare import beside it. A TypeScript transform elided the whole import, and with it its module's side effects, such
  as a stylesheet it imports.
- Under Vue's JSX, a style a custom element such as `<ds-button>` reads keeps its runtime registration: Vue resolves a
  tag it does not know as HTML or SVG to a component, which may merge the class with `cx`.
