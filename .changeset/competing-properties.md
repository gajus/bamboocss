---
'@bamboocss/core': patch
---

Two properties that set one value no longer resolve by which of them the project wrote later. In
`css({ borderColor: 'red', borderTop: '1px solid blue' })` the top border was red or blue by which of the two
declarations some other file had written first. It is blue now, in every build.

- One side's border wins for what its value names, and takes what it leaves out from `borderWidth`, `borderStyle` and
  `borderColor`. Beside `borderColor: 'red'`, `1px solid` is red, `1px solid blue` is blue, and `none` is no border.
  `columnRule` and `rowRule` do the same beside `ruleWidth`, `ruleStyle` and `ruleColor`.
- The parts count in the order width, style, color, so a side that names no width, `solid blue`, gives way to
  `borderStyle` and `borderColor` too.
- Of two others that tied, the one that sets less wins, as `position` does over `srOnly`, and a property wins over its
  legacy name, as `gap` does over `gridGap`.
- `!important` declarations go by all of this, and by what already ordered the others: of two under conditions that rank
  alike, as `_dark` and `&[data-active]` do, the one a style writes later wins, whatever another file writes.
- An element whose declarations tie this way can render differently than it did. Of a production app's 21,982 class
  strings two do: they write `borderTop: 'none'` beside `borderWidth: '1px'`, and had a top border.
- Cascade layers carry the order, so it is the same whichever of a page's sheets loads first. That app's sheet has 554
  layers where it had 540, and the CSS of a page is 0.1% larger at the median and 0.4% at the 90th percentile under
  brotli.
