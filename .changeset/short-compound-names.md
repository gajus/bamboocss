---
'@bamboocss/vite': patch
---

Name each compound class in an application's production build with as few characters as tell it apart, rather than a
7-character hash.

- Before compiling, the build reads every module of the project once, in batches, and collects the compounds they write.
  Each goes by the fewest characters of its hash that no other compound's starts with.
- On a production app with 13,173 compounds, most names are three characters. Its stylesheet is 14.2% smaller under
  brotli and 29% smaller gzipped, with the same rules and selectors, its JavaScript 0.8% smaller and its pages 0.5%. A
  documentation site's stylesheet is 5.3% smaller under brotli and 5.5% gzipped, and its pages 1.9%.
- Each module's compile reuses what that read made of it, and a batch reads what its modules import once rather than
  once per module: compiling that app's 10,028 modules took 10.2 s, read and all, where it took 15.7 s.
- A server bundle built apart by `vite build --ssr` reads the same modules and names each compound alike. A module
  outside `include` writes the hash, as does a library build, whose classes meet other builds' on a page. The dev server
  and a build with `pruneCss: false` are unchanged.
- A name tells compounds apart only within its own build, so two applications built separately and loaded into the same
  page need different `prefix` values.
