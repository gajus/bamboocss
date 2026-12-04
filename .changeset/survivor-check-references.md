---
'@bamboocss/vite': patch
---

Check what a compiled module still reads of Bamboo against the calls it leaves as written gathered once, where each
recipe the module declared or imported gathered them again and looked for each of its references in every one. A design
system's module of thirty recipes, each the class of a component, is checked in about 21 µs where it took 32, of about
1.25 ms the compiler spends on it; a module of a few recipes takes what it did. The check runs on every module the
compiler reads, in the dev server and in builds.
