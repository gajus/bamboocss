---
'@bamboocss/vite': patch
---

A `vite build` of one environment now prunes the stylesheet against what the bundle kept, not only against what each
module's transform wrote. A class keeps its rules only where the emitted JavaScript still writes it, so the rules of a
component written out at every element using it, of a style whose registration went with its initializer, and of a
branch a constant decides go with that code. The React app of css-in-js-bench, built with `vite build`, ships a sheet of
2,641 B gzipped instead of 3,445 B, and the Solid app one of 3,244 B instead of 3,352 B. Their JavaScript is unchanged.

A registration still in the bundle keeps the rules of its atoms, since a `cx` from another build on the page may read
it. A build writing an SSR manifest keeps every rule its modules wrote, as a server built in a run of its own can render
code the client bundle dropped, and so do a watch and a run building several environments or outputs.

Every pruning build also leaves an atom no element carries out of the `:is()` its compound class is named in, where a
selector names the atom twice. The prune keeps a selector naming several classes whole, so the atom stayed there before.
