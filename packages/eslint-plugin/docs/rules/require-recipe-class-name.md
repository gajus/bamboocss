# Require explicit `className` metadata on recipes (`@bamboocss/require-recipe-class-name`)

⚠️ This rule _warns_ in the following configs: 🌐 `all`, ✅ `recommended`.

<!-- end auto-generated rule header -->

This rule asks for a non-empty string literal in the `className` field of `cva()` and `sva()` configurations. The
recommended preset checks configurations that use expressions such as object spreads.

The name identifies the recipe during extraction. Bamboo generates component classes from the declaration block and its
position. Naming a recipe leaves those classes unchanged. See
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

Turn off this rule if your project does not require explicit recipe names. Giving a recipe a name cannot make a dynamic
style value compilable. Use [`no-unresolved-styles`](./no-unresolved-styles.md) to check for values the extractor cannot
read.
