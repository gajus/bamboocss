---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

A production build puts a utility in the stylesheet of every chunk using it, so a page no longer downloads the utilities
of pages it has nothing to do with.

- A utility two chunks used stayed in the one sheet every page loads. It is copied into each chunk's own sheet now. One
  that every page uses, or that most pages would download a copy of, stays where it was.
- A production app's entry sheet is 70.7 KB under brotli where it was 105.8 KB. The CSS of a page is 73.7 KB at the
  median where it was 107.7 KB, and 94.4 KB at the 90th percentile where it was 125.7 KB. The median page links 6 sheets
  where it linked 5.
- Over HTTP/2, Chrome first paints that median page in 930 ms where it took 1,110 ms, at 1.6 Mbps and 150 ms a round
  trip, and in 406 ms where it took 436 ms, at 9 Mbps and 70 ms. Over HTTP/1.1, where a browser loads about six files at
  a time, a page of dozens of chunks can paint later than before.
- Where a server renders the pages, a utility several chunks use goes only into sheets a page links with its markup, so
  no element loses a rule it had. An app only browsers render copies more, and loads less.
- Which rule wins stays the same. The few rules that source order ranks go together into every sheet that holds one of
  them, whichever sheet loads first.
- A script calling Vite's `build()` itself, or a client build writing an SSR manifest, copies nothing and builds as
  before.
- A Vike page loads the entry sheet once again. Since 1.67.10 it also linked the server's copy of the whole stylesheet,
  which held every rule the client's sheets had.
