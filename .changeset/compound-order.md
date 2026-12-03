---
'@bamboocss/vite': patch
---

Write the same stylesheet from the same sources. A build gave a compound class its rules in the order modules finished
compiling, which changed from one build to the next, so each build wrote its compounds' selectors in a different order
and the stylesheet's file name changed with every deploy, though nothing in it had. They are now written in name order:
three builds of the documentation site write one stylesheet, where two had written two. Only the order of selectors
within a rule changes, which the cascade does not read.
