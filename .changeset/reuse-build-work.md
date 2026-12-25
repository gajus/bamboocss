---
'@bamboocss/vite': patch
---

Build React Router and other multi-environment apps faster.

- The dev server React Router starts inside a build, to read what routes export, no longer extracts the whole project.
- The server build reuses the analysis the client build made of each module.
