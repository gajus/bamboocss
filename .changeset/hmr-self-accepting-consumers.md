---
'@bamboocss/vite': patch
---

The dev server updates the modules that compiled a style out of a module that accepts its own hot updates, such as a
component a framework's plugin writes `import.meta.hot.accept()` into, when that module is edited. They were invalidated
but never sent to the browser, which kept the class compiled from the previous contents until a full reload. For any
file the stylesheet extracts, Vite also matches the id-less node the stylesheet watches it through, and the plugin took
that node, or a module the browser never loaded, for one whose own update would reach them.
