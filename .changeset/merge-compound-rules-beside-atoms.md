---
'@bamboocss/vite': patch
---

A production build's stylesheet is smaller where compound classes share rules with atoms that elements carry on their
own. A compound now leaves such a rule, into its own merged rule for that sublayer, wherever that writes fewer bytes
than it frees: its selectors there, against the atom's declaration written a second time. A selector repeating a
condition, as `_dark` writes `.dark &` and `[data-theme=dark] &`, frees the most, as does a merged rule several
compounds share. Replayed through a production app's 2.3 MB sheet, this took it down 12%, 15% gzipped and 7% under
brotli, with 23% fewer selectors; a documentation site's came out 0.3% smaller, where moving every compound out of such
rules had grown it 3.5%. An element carrying a compound still matches what its atoms gave it, in the same cascade order,
and a sheet pruned a second time, as a framework copying it into another output does, still comes out the same.
