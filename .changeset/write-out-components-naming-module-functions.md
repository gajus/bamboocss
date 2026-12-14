---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

A production build of an app writes out a component imported from another module even when it hands one of its module's
functions to the element it renders, `<div onKeyDown={handleKeyDown}>`. Such a component used to be kept wherever
another module used it, so its runtime `cx()` stayed in the bundle. Now the module declaring the function exports it
under a reserved name, `__bambooFn_handleKeyDown`, and the module writing the component out imports it from that module
directly. Library builds keep these components, since a library's exports are its API, and so do the dev server and
builds with `inlineComponents: false`.

The function has to be a function declaration with a body that nothing reassigns, in a script that imports from the
`styled-system` and has no `'use client'` or `'use server'` directive. Story and fixture files never export one:
Storybook and Cosmos render each of their exports. A module exports every such function that a component its exports
reach hands an element, read off its own source, whether or not another module writes that component out, so code
listing a module's exports at runtime can see these names; the bundle drops the ones nothing imports.
