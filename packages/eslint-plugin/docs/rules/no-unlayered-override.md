# Disallow joining a class this file styled with a class it cannot see, by a join that does not decide which of them applies (`@bamboocss/no-unlayered-override`)

⚠️ This rule _warns_ in the following configs: 🌐 `all`, ✅ `recommended`.

<!-- end auto-generated rule header -->

Bamboo's runtime `cx` keeps the last class passed for each property and conditions, so a component that forwards the
`className` it was handed through `cx` lets the caller's class replace its own — see
[Merging styles](https://bamboocss.com/docs/concepts/merging-styles). Joined any other way, both classes end up on the
element, both in the `utilities` layer, and their order in the stylesheet decides which applies, not the order they were
written in. The caller has no way to influence it.

```jsx
// ⚠️ the caller's padding may or may not win
const Card = (props) => <div className={`${css({ padding: '4' })} ${props.className}`} />

// ✅ the caller's padding replaces the component's
const Card = (props) => <div className={cx(css({ padding: '4' }), props.className)} />
```

The rule checks utility joins outside `cx`, including `clsx`, `classnames` and a `cn` wrapper, a template literal, `+`
and an array's `join()`. The build cannot see them, which matters when the Vite plugin
[splits the stylesheet per route](https://bamboocss.com/docs/installation/vite#per-route-stylesheets): it keeps the
atoms a `cx()` joins with an outside class beside every rule only source order ranks against them, so the same one
applies whichever sheet loads last, but with any other join, which class applies can change with the route the visitor
opened first.

Only a `cx` imported from Bamboo is known to merge. A `cx` imported from `classnames`, or one the file defines, is a
join like any other and is reported.

## How to fix it

**Join through `cx`.** Pass the caller's class last:

```jsx
const Card = ({ className }) => <div className={cx(css({ padding: '4' }), className)} />
```

**Expose a variant for an override the caller chooses.** The selected variant adds a component class to the base.

```jsx
const card = cva({
  base: { padding: '4' },
  variants: { compact: { true: { padding: '2' } } },
})

const Card = ({ compact, ...rest }) => <div {...rest} className={card({ compact })} />
```

Accepting a style object instead of a class name, as in `css(base, props.css)`, does not help: the compiler cannot read
an arbitrary runtime object.

## When not to use it

The rule only fires when one part of the join is styles this file wrote — a `css()` call, or a `const` the file declares
holding one — and another is a value it cannot see. So `clsx(styles, props.className)` is reported wherever `styles` is
declared, but not where `styles` is a parameter, and a binding imported from another module is not followed. Joining two
of the file's own styles is not reported, nor is a static marker class such as `'group'`, written as a string or as the
text of a template literal, which carries no styles to conflict with.

The rule excludes recipe results. Apply them directly and use variants for supported choices. Avoid manual class joins.
Normal declarations in `utilities` override normal declarations in `recipes` in either class order. Bamboo rejects
recipe and slot classes passed to `cx()`.
