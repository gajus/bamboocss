# Require a `className` on a recipe, so its class names do not depend on what the build could read (`@bamboocss/require-recipe-class-name`)

⚠️ This rule _warns_ in the following configs: 🌐 `all`, ✅ `recommended`.

<!-- end auto-generated rule header -->

Reports a `cva` or `sva` whose config does not set `className` to a non-empty string literal. Without one, the build
identifies the recipe by a hash of its config:

```jsx
const button = cva({ base: { padding: '4' } })
// identified as 'cva_a1b2c3'
```

The name is metadata. A recipe's calls compile to the same shared utility atoms as `css()`, and `className` does not
enter their identity, so naming a recipe changes no class it renders; see
[Naming the recipe](https://bamboocss.com/docs/concepts/recipes#naming-the-recipe).

## How to fix it

Name the recipe:

```jsx
const button = cva({
  className: 'button',
  base: { padding: '4' },
})
```

## Options

### `mode`

- `'always'` (default) — every `cva`/`sva` needs a name.
- `'dynamic-only'` — only recipes whose config is not a plain static literal. This is what `recommended` enables.

```json
{
  "rules": {
    "@bamboocss/require-recipe-class-name": ["warn", { "mode": "dynamic-only" }]
  }
}
```

## When not to use it

A declaration the build cannot read in a recipe's config is lost on its own, and the build warns about it, as
[`no-unresolved-styles`](./no-unresolved-styles.md) does in the editor. Neither reports it for a recipe with a
`className`, so naming a recipe the build cannot fully read hides the loss rather than avoiding it. Turn the rule off if
you would rather keep those warnings.

A name has to be unique across the project: two recipes declaring one with different styles fail the build, and so does
one named after a config recipe.
