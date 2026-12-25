---
'@bamboocss/core': major
'@bamboocss/generator': major
'@bamboocss/node': major
'@bamboocss/types': major
'@bamboocss/vite': major
---

Recipes now emit component classes in the recipes layer. Each nonempty base, selected variant and matching compound
contributes one class per affected slot. Dynamic calls select fragments independently. Atomic utilities remain in the
utilities layer.

Remove recipe and slot results from `cx()`. Apply them directly or explicitly join an external class with the recipe
string, for example `[button(props), className].filter(Boolean).join(' ')`. Normal utility declarations override normal
recipe declarations regardless of class-string order. Prefer variants for overrides controlled by the component.
Regenerate the styled system and rebuild client, server and libraries together.
