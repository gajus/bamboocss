---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

A pattern's `.raw()` read from another module fails the build instead of compiling to the wrong styles. The compiler
read `flex.raw({ direction: 'column' })` as its props rather than what the pattern makes of them, so
`css(layout, { color: 'red' })` with `layout` exported from another module shipped `direction: column` and no
`display: flex`, without an error: the module holding the call was never loaded, so its own `raw-call` never ran. The
call is now refused where it is read, and the error names it and says what to write instead: call the pattern for its
class and compose that with `cx()`.
