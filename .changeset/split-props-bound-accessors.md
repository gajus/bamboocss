---
'@bamboocss/shared': patch
'@bamboocss/generator': patch
'@bamboocss/vite': patch
---

Read a prop `splitVariantProps` copies as reading it on the props would. Solid 2 compiles a component's props to an
object whose getters read the caller's scope off `this`, so a getter copied onto the variants or the rest and called
there found nothing and threw: a Solid 2 recipe component written as the documentation shows one, given a prop that
reads a signal, failed to render, in the dev server and in builds. Each getter and setter is now bound to the props it
was copied from. A split of props holding accessors costs about 16 ns more for each, 3% to 8% of the split; one of plain
values, which is every React component's, costs what it did.
