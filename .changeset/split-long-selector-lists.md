---
'@bamboocss/vite': patch
---

A production build writes a rule listing more than 4,096 simple selectors as several in a row with the same
declarations. Chromium ignores every selector of a rule past its 8,192nd simple selector, without an error, and listing
each compound class beside each of its atoms had made a rule of 7,023 selectors in one production app's sheet, close
enough that its growth would have left elements unstyled in Chrome alone. WebKit splits such a rule itself, but only at
the top level of a sheet, and every utility is inside a layer.

The build also warns of a stylesheet holding more than 262,144 selectors, past which Chromium ignores every rule.
