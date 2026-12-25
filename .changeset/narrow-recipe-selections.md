---
'@bamboocss/vite': patch
'@bamboocss/node': patch
'@bamboocss/native-extractor': patch
'@bamboocss/shared': patch
---

Bamboo can discard unreachable variants and compounds for literal ternaries and boolean comparisons. Recipes with a base
and a single dynamic choice can reuse prepared class strings across renders. Route stylesheets can now load mutually
exclusive variants independently, even when they set the same property.
