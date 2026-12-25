---
'@bamboocss/node': patch
'@bamboocss/types': patch
---

Prune design tokens in projects where one unrelated value kept them all. In one production application, the page's
stylesheet went from 647 token declarations to 424.

- Bamboo no longer reads its own `outdir` as source when `include` covers it. The generated tokens module names the
  variable of every token.
- A value that is only called `token`, such as a credential or `session.token`, no longer counts as a token reference.
  It still does where it is called or comes from an import.
- An `import()` or `require()` of a path the build cannot read no longer keeps every token.
