<p align="center">
  Type-safe CSS-in-JS compiled at build time with Rust, Oxc and Vite. Supports per-route CSS.
</p>

## Why Bamboo?

Bamboo compiles styles into CSS at build time. Use `css()` and patterns for layout and one-off styles. Use `cva()` for a
reusable component and `sva()` for one with several parts. Variants define the choices your design system supports.

```tsx
import { css, cva } from '../styled-system/css'

const button = cva({
  base: { borderRadius: 'md', px: '4', py: '2' },
  variants: {
    tone: {
      neutral: { bg: 'gray.100' },
      primary: { bg: 'blue.700', color: 'white' },
    },
  },
  defaultVariants: { tone: 'neutral' },
})

export function Actions() {
  return (
    <div className={css({ display: 'flex', gap: '2' })}>
      <button className={button()}>Cancel</button>
      <button className={button({ tone: 'primary' })}>Save</button>
    </div>
  )
}
```

The parent sets the spacing between buttons. The recipe controls their appearance. Apply each recipe or slot directly to
`className`. Use variants for customization and reserve `cx()` for merging atomic utilities.

[Vite](https://bamboocss.com/docs/guides/source-transformation) emits shared atomic utilities and grouped component
classes. The browser can select precompiled classes and merge utilities without generating CSS. See
[recipe classes and overrides](https://bamboocss.com/docs/concepts/merging-styles#recipe-classes-and-overrides) for the
Bamboo 2 migration.

Bamboo [fails](https://bamboocss.com/docs/concepts/build-diagnostics) the build when a call names a pattern or token
that does not exist:

```
ERR_BAMBOO_DEAD_IMPORT: 12 call(s) name a binding that does not exist:

`stack` is not a pattern — `../styled-system/patterns` does not export it.
  12 file(s): src/modal.tsx, src/drawer.tsx, src/sheet.tsx, … and 9 more
```

Bamboo [prunes](https://bamboocss.com/docs/references/config#prune) tokens, keyframes and reset rules that your
application does not use. On the example apps here that is 36–78% of the stylesheet — one goes from 18,032 bytes to
3,959.

Bamboo is used in production by [Contra](https://contra.com), whose UI has more than 20,000 `css()` call sites, and is
covered by more than 3,000 tests.

## Features

- 🎯 [Predictable composition](https://bamboocss.com/docs/concepts/cascade-layers) – component classes live in `recipes`
  and normal utility declarations override them in `utilities`
- 📦 [Per-route CSS](https://bamboocss.com/docs/installation/vite#per-route-stylesheets) – lazy routes can load their
  own utility and recipe rules
- 🔎 [Development source maps](https://bamboocss.com/docs/installation/vite#source-maps-in-development) – DevTools can
  point from a CSS rule to its first style call
- 🤖 [MCP server](https://bamboocss.com/docs/ai/mcp-server) – AI assistants read your tokens, recipes and usage

Plus design tokens with simultaneous themes, type-safe styles and autocomplete via codegen, recipes and variants
[inspired by Stitches](https://stitches.dev/),
[fallback values](https://bamboocss.com/docs/concepts/writing-styles#fallback-values),
[view transitions](https://bamboocss.com/docs/concepts/view-transitions), and support for most JavaScript frameworks.

---

## Install

Bamboo requires Vite and a supported build platform: macOS, Linux with glibc or musl, or Windows, each on arm64 or x64.
A bundled native binary extracts the styles, so you don't need Rust. See
[platform requirements](https://bamboocss.com/docs/installation/vite#build-platform-requirements).

Install the CLI and the Vite plugin, then scaffold the config:

```bash
npm i -D @bamboocss/dev @bamboocss/vite
npx bamboo init
```

Add the plugin. It emits the stylesheet and compiles your calls into class strings — without it you get neither:

```ts
// vite.config.ts
import bamboocss from '@bamboocss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [bamboocss()],
})
```

Import the virtual stylesheet. There is no `@layer` file to write — the virtual module emits its own:

```ts
// src/main.tsx
import 'virtual:bamboo.css'
```

Start using bamboo:

```jsx
import { css } from '../styled-system/css'
import { flex } from '../styled-system/patterns'

<div className={flex({ align: 'center', gap: '30px', color: 'pink.300' })}>Box 1</div>
<div className={css({ fontSize: 'lg', color: 'red.400' })}>Box 2</div>
```

## Directory Structure

Installed by you:

| Package                                             | Description                                                   |
| --------------------------------------------------- | ------------------------------------------------------------- |
| [cli](packages/cli)                                 | The `@bamboocss/dev` package and the `bamboo` command         |
| [vite](packages/vite)                               | Strict whole-program source and CSS compiler                  |
| [eslint-plugin](packages/eslint-plugin)             | Lint rules for token paths, escape hatches and recipe usage   |
| [mcp](packages/mcp)                                 | MCP server exposing tokens, recipes and usage to assistants   |
| [plugin-lightningcss](packages/plugin-lightningcss) | Opt-in LightningCSS optimizer, replacing the PostCSS pipeline |
| [preset-base](packages/preset-base)                 | The default utilities, patterns and conditions                |
| [preset-bamboo](packages/preset-bamboo)             | The default design tokens, keyframes and mixins               |
| [preset-atlaskit](packages/preset-atlaskit)         | Atlassian Design System tokens                                |
| [preset-open-props](packages/preset-open-props)     | Open Props tokens                                             |

Everything else under [`packages/`](packages/) is pulled in for you — the config loader, parser, extractor, generator
and the rest of the pipeline.

## Contributing

See the [contributing guide](https://github.com/gajus/bamboocss/blob/main/CONTRIBUTING.md). The docs site lives in
[`website/content/docs`](./website/content/docs/).
