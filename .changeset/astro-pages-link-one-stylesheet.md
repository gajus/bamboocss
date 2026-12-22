---
'@bamboocss/node': patch
'@bamboocss/vite': patch
---

Every page of an Astro site gets the styles it uses again.

- In Astro 6 and 7, a production build left out the styles only one page used. Bamboo put them in a stylesheet of that
  page's own, which Astro does not link.
- Styles only the browser's code uses, in a `client:only` component, a page's `<script>` or an event handler of a Vue
  component, had no rules in Astro 6 and 7. In Astro 5, one such style left every page linking a stylesheet that did not
  exist.
- An Astro site has one stylesheet now, with all of these in it, whether `splitCss` is on or off.
- An Astro 6 or 7 build now stops over a style it has no rule for, as other builds do, and says what to do: for a file
  outside `include`, a site that never imports `virtual:bamboo.css`, or a script an integration injects.
