---
'@bamboocss/vite': patch
---

A React Router app that links the stylesheet by its URL builds again.

- With `import sheet from 'virtual:bamboo.css?url'`, Vite's manifest listed the sheet under the name it had before
  Bamboo pruned it, which no file was written by. React Router moves each asset a server's manifest lists to the
  client's output, and stopped the build over that one.
- The manifest now lists the name the sheet is written by, for any tool that reads it.
