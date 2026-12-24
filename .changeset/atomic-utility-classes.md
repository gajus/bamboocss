---
'@bamboocss/vite': patch
'@bamboocss/generator': patch
'@bamboocss/node': patch
'@bamboocss/native-extractor': patch
---

Production builds now write atomic utility classes directly. This removes duplicate selectors and the runtime class
registry. HTML and JavaScript class strings can grow. Recipe `compoundVariants` continue to work.

Remove `compoundClasses` from Vite and compiler options. Regenerate the styled system and rebuild libraries, client
assets and server bundles together so that rendered classes match the stylesheet and `cx()` runtime. Native analysis no
longer returns `styleBindings` or `styleExports`.
