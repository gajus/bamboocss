# Disallow nested selectors that style a different element than the class is applied to (`@bamboocss/no-descendant-selectors`)

⚠️ This rule _warns_ in the 🌐 `all` config.

<!-- end auto-generated rule header -->

A selector like `& p` can override a utility applied directly to the paragraph. Both are in `utilities`, where Bamboo
preserves the more specific selector’s priority.

```jsx
const prose = css({ '& p': { fontSize: '14.5px' } }) // (0,1,1)
const lede = css({ fontSize: '16px' }) //               (0,1,0)

// renders at 14.5px — the class is on the element and loses anyway
;<article className={prose}>
  <p className={lede}>…</p>
</article>
```

Nothing else reports this: the CSS is correct and the class is on the element, so it tends to be found by looking at the
page rather than at the code.

A nested selector also reaches further than it appears to. `'& a'` on an article underlines every anchor inside it,
including the ones in a navigation card that styles itself.

## How to fix it

**Style the element itself.** Apply `css()` directly or give each part of a component its own slot. See
[Style elements directly](https://bamboocss.com/docs/concepts/writing-styles#style-elements-directly) for an example
using `sva()`.

Changing `& p` to `& > p` narrows the match to direct children. Both selectors have specificity `(0,1,1)` and both style
a different element, so the rule reports either form.

## When not to use it

Content you do not write the markup for — rendered markdown, a CMS body, `dangerouslySetInnerHTML` — cannot carry
classes, and a descendant selector is the only way to style it. The same goes for a headless component that exposes its
internals as `[data-part]` attributes rather than as elements you render. Turn the rule off for those files, or disable
it per selector, which records where the boundary is.

A selector whose subject is `&` is never reported: `'.dark &'` and `'.group:hover &'` contain a combinator and still
style the element itself. Conditions compile to exactly that shape.
