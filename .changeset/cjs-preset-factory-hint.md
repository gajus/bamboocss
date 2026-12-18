---
'@bamboocss/config': patch
---

A config that fails to load with `(0 , import_x.default) is not a function` in a `"type": "module"` project says why. A
default import of a CommonJS package is its whole `module.exports` there, as Node reads it, so the default export of a
package compiled from ES modules is `.default` on the import: `createPreset.default()`. The load still fails, as it does
in Node.
