---
'@bamboocss/vite': patch
---

A build compiles a recipe lookup that nothing is composed with once per module, where it compiled it again for every
element written out from the same component. A page of 36 recipe components written out, 12 of them choosing a variant
at runtime, compiles 12% to 15% faster, and 12% to 16% faster where the components split their props with
`splitVariantProps`. The dev server writes no component out, so it compiles as it did, and what a build writes is
unchanged.
