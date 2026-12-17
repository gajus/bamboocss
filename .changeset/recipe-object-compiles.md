---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Recipes kept together in an object of their module, `const styles = { button: cva({ … }), card: sva({ … }) }`, compile:
`styles.button({ size })`, `styles['button']({ size })` and `styles.button.splitVariantProps(props)` become what the
same recipe bound by itself compiles to, and each recipe in the object is erased. The build used to fail with
`runtime-binding` on every such call.

This holds where nothing else can read a recipe once it is erased: the object is a module-scope `const` that is not
exported, aliased, spread, written to, passed along or read by a key known only at runtime, holds no spread, method or
accessor, and has no other property called as a method. Anything else leaves the object as written and fails as before.
