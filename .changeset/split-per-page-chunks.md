---
'@bamboocss/vite': patch
---

The per-chunk stylesheet split now reaches the chunks of an app with an entry per page, and compound classes. In a
multi-page app or under Vike, every page downloaded every page's CSS, and in any app nearly every compound class stayed
in the entry sheet.

- A chunk counted as loaded up front if any entry imported it. In a multi-page app, or under Vike, which makes every
  page an entry, that is every chunk but a lazily imported one. Now a chunk counts as loaded up front only when every
  entry reaching the chunk that carries the sheet imports it, so a page's own chunks get sheets of their own, which
  Vite's HTML plugin, its manifest and Vike link on that page alone. A chunk that does not import the one carrying the
  sheet keeps its atoms where they were, since its sheet could be linked ahead of the entry sheet, which the order of an
  atom joined with a class passed in at runtime relies on. An app with one entry splits as before, and so does a server
  environment: Vike links a server page's sheet in the browser wherever the browser's page lacks one hashed the same.
- A compound class was noted as meeting its own atoms on an element, so one standing for an atom another chunk uses
  stayed in the entry sheet with it, and that is nearly every compound. A compound is named in its atoms' rules with
  their declarations, so it cannot compete with them; it now moves with its chunk while the atom stays. What it does
  meet on an element still keeps it in the entry sheet.
