---
'@bamboocss/node': minor
'@bamboocss/vite': minor
---

Write a component that only styles an element out where it is used, in production builds.
`<GhostButton>{i}</GhostButton>`, whose component renders `<Button className={cx(ghost, className)}>`, whose component
renders `<button className={cx(base, className)}>`, compiles to `<button className="…">{i}</button>`: one element, one
compound class composed from every level, and no component left to call when it renders.

A component is written out when it is a function of its props returning one element whose attributes are literals,
props, conditions over props such as `tabIndex={isActive ? 0 : -1}`, and functions its module declares such as
`onKeyDown={handleKeyDown}`; whose class is composed as `cx()` composes one — styles the build knows exactly, literal
classes, props, conditions over them and recipes; and which holds text, props, conditions over them, the `children` prop
once, and intrinsic elements of the same kind. `<Tab>Specs</Tab>`, whose component renders
`<li><button>{children}</button></li>`, compiles to that `<li>` with `Specs` in its `<button>`, each element given its
own class. A function of the module is named only where the element is in that module, nothing shadows it, and it has
its value by the time the element is made. A recipe is a `cva()` of the component's module or one it imports, or a
recipe of the config, called with nothing or an object of literals and props: a variant the element passes a literal
for, or nothing, is decided, and one it passes an expression for is looked up, the lookup a `cvaMap` table as a recipe
call compiles to anywhere. A recipe component written as the documentation shows one is written out too:
`const [variantProps, rest] = button.splitVariantProps(props)` before it returns
`<button {...rest} className={cx(button(variantProps), props.className)} />`, where `button` is a `cva()` or a recipe of
the config, its variants selecting the class and every other prop the element passes an attribute, as the split gives
them. One reading `variantProps` or `rest` any other way keeps its component. That holds in the module and across
modules, through re-exports and default exports, for React's `className` and for Solid's `class` and `props.x`, and for
React's `memo()` and `forwardRef()` of a component, a `ref` going to the element `forwardRef()` gives it. A condition
over a prop is decided where the element passes a literal and asked where it passes an expression, and a class the build
cannot read is joined by `cx` at runtime. Anything else keeps the component: another component among what it writes
around its children, a hook or any other call, any other statement before the `return`, a `ref` a component does not
give on that way, a `memo()` with a comparison of its own, a spread of the element's props, or a component of a package
installed in `node_modules`. A workspace package linked there, as a design system imported as `@acme/ds` is, is read
where the link leads, and the module rendering its components depends on them there. An element is written out only
where it reaches the page itself: a child of an intrinsic element, or of one written out to one, or what a component
returns, through conditions, arrays, fragments and the callbacks of `.map()` and `Array.from()`. One handed to another
component, as a child, a prop, a variable or what a helper returns, keeps its component, which that component can tell
apart by `child.type` or clone with props of its own. The module rendering one depends on every module it was read from,
so editing a component rebuilds what wrote it out.

With Solid, where its plugin compiles every module's JSX, an element is written out wherever it is, as a child of
`<Show>` or in the callback of `<For>` too, since what it makes is DOM that no component can tell apart from the element
written out in its place; and a prop that calls anything, such as a signal, which Solid compiles to a getter calling it
at each read, is written out wherever the component reads it, and runs as often as it did. A component destructuring its
props reads each once, as it is made, so an element passing it one that Solid would read again as it changes keeps its
component. Where Solid's plugin shares the build with React's, React's rules hold, and that one too.

On the css-in-js benchmark's React lane, server rendering of `compose-6` went from 1.46 to 3.73 million renders a
second, of `compose-3` up 79% and of `button-variants-nested` up 68%, of `compose-1`, `button-variants` and
`btn-variant` up 16% to 22%, and of `tabs`, whose tab writes a `<li>` around a `<button>`, up 11%; the HTML of
`button-variants-nested` went from 55 KB to 37 KB and of `compose-3` and `compose-6` from 46 KB to 37 KB. On its Solid
lane, `compose-6` went from 1.16 to 10.56 million renders a second, `compose-3` from 2.19 to 10.47 million,
`button-variants-nested` from 2.46 to 10.12 million and `btn-variant`, whose variant is a signal read, from 2.76 to 7.14
million; `button-variants` and `compose-1` rose 54% and 56%, `tabs`, whose tabs read signals, 68%, and
`multifile-composition` 54%. Every case's screenshot, on either lane, is pixel-identical with it and without it, and to
the plain-CSS lane's, and its SSR, hydration, update and mount pass the benchmark's browser checks. A module whose
components are all written out where they are used is left out of the bundle, on Vite 7 and on Vite 8. A build pays
about 13 µs per element written out, between the native analysis and the fold, as much where its component writes
elements around its children, and about 20 µs for one whose class calls a recipe.

The dev server keeps every component, and so does a build with Vue's JSX plugin, whose components pass the attributes
they do not declare on to their root element. A build warns where Solid's plugin is listed before `bamboocss()`, since
Solid's compiler then replaces the JSX first and leaves none to write out. Set `inlineComponents: false` in the Vite
plugin options to keep them in builds too.
