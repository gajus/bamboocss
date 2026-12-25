# @bamboocss/preset-bamboo

## 2.0.3

### Patch Changes

- Updated dependencies [44e69f3]
  - @bamboocss/types@2.0.3

## 2.0.2

### Patch Changes

- Updated dependencies [8c4e975]
  - @bamboocss/types@2.0.2

## 2.0.1

### Patch Changes

- @bamboocss/types@2.0.1

## 2.0.0

### Patch Changes

- Updated dependencies [cc374c1]
  - @bamboocss/types@2.0.0

## 1.69.0

### Patch Changes

- @bamboocss/types@1.69.0

## 1.68.4

### Patch Changes

- @bamboocss/types@1.68.4

## 1.68.3

### Patch Changes

- @bamboocss/types@1.68.3

## 1.68.2

### Patch Changes

- @bamboocss/types@1.68.2

## 1.68.1

### Patch Changes

- @bamboocss/types@1.68.1

## 1.68.0

### Patch Changes

- @bamboocss/types@1.68.0

## 1.67.13

### Patch Changes

- @bamboocss/types@1.67.13

## 1.67.12

### Patch Changes

- @bamboocss/types@1.67.12

## 1.67.11

### Patch Changes

- @bamboocss/types@1.67.11

## 1.67.10

### Patch Changes

- @bamboocss/types@1.67.10

## 1.67.9

### Patch Changes

- @bamboocss/types@1.67.9

## 1.67.8

### Patch Changes

- @bamboocss/types@1.67.8

## 1.67.7

### Patch Changes

- @bamboocss/types@1.67.7

## 1.67.6

### Patch Changes

- @bamboocss/types@1.67.6

## 1.67.5

### Patch Changes

- @bamboocss/types@1.67.5

## 1.67.4

### Patch Changes

- @bamboocss/types@1.67.4

## 1.67.3

### Patch Changes

- @bamboocss/types@1.67.3

## 1.67.2

### Patch Changes

- @bamboocss/types@1.67.2

## 1.67.1

### Patch Changes

- @bamboocss/types@1.67.1

## 1.67.0

### Patch Changes

- @bamboocss/types@1.67.0

## 1.66.0

### Patch Changes

- @bamboocss/types@1.66.0

## 1.65.0

### Patch Changes

- @bamboocss/types@1.65.0

## 1.64.12

### Patch Changes

- @bamboocss/types@1.64.12

## 1.64.11

### Patch Changes

- Updated dependencies [67b63c3]
  - @bamboocss/types@1.64.11

## 1.64.10

### Patch Changes

- Updated dependencies [f25f83e]
  - @bamboocss/types@1.64.10

## 1.64.9

### Patch Changes

- @bamboocss/types@1.64.9

## 1.64.8

### Patch Changes

- @bamboocss/types@1.64.8

## 1.64.7

### Patch Changes

- @bamboocss/types@1.64.7

## 1.64.6

### Patch Changes

- @bamboocss/types@1.64.6

## 1.64.5

### Patch Changes

- fb17a9c: Give unstyled direct children in `prose()` the default block gap, with lower precedence than element and
  component styles. Keep `.lead` and first-child margins ahead of the default paragraph gap, and respect `notProse` on
  opted-out blocks.
- Updated dependencies [2dbbbc3]
  - @bamboocss/types@1.64.5

## 1.64.4

### Patch Changes

- @bamboocss/types@1.64.4

## 1.64.3

### Patch Changes

- @bamboocss/types@1.64.3

## 1.64.2

### Patch Changes

- @bamboocss/types@1.64.2

## 1.64.1

### Patch Changes

- @bamboocss/types@1.64.1

## 1.64.0

### Patch Changes

- Updated dependencies [f002504]
  - @bamboocss/types@1.64.0

## 1.63.0

### Patch Changes

- @bamboocss/types@1.63.0

## 1.62.1

### Patch Changes

- @bamboocss/types@1.62.1

## 1.62.0

### Patch Changes

- @bamboocss/types@1.62.0

## 1.61.0

### Patch Changes

- @bamboocss/types@1.61.0

## 1.60.3

### Patch Changes

- Updated dependencies [7174c56]
- Updated dependencies [dc52431]
- Updated dependencies [d3d84ac]
  - @bamboocss/types@1.60.3

## 1.60.2

### Patch Changes

- @bamboocss/types@1.60.2

## 1.60.1

### Patch Changes

- @bamboocss/types@1.60.1

## 1.60.0

### Patch Changes

- @bamboocss/types@1.60.0

## 1.59.0

### Patch Changes

- @bamboocss/types@1.59.0

## 1.58.4

### Patch Changes

- @bamboocss/types@1.58.4

## 1.58.3

### Patch Changes

- Updated dependencies [e15935b]
  - @bamboocss/types@1.58.3

## 1.58.2

### Patch Changes

- Updated dependencies [5a44371]
  - @bamboocss/types@1.58.2

## 1.58.1

### Patch Changes

- @bamboocss/types@1.58.1

## 1.58.0

### Minor Changes

- e16aa7d: Add `typographyPreset()`, an opt-in `prose` recipe for Markdown and CMS HTML, ported from Panda's typography
  preset. List it after the default presets: `presets: [...defaultPresets, typographyPreset()]`, both from
  `@bamboocss/dev/presets`. Nothing changes unless it is listed and `prose()` is called.
  - Five sizes, each one font size on the root with everything inside a ratio of it, and colors from `prose.*` semantic
    tokens built on the `neutral` palette, light and dark.
  - Each element is styled under a key of its own, so `cx(prose(), css({ '& h2': … }))` overrides that heading alone.
  - Every value outside the theme is written as `[value]`, so it builds under `strictValues`.
  - With `notProse`, the rule for the first child keeps its combinator outside `:where()`, where Panda's matched
    nothing.
  - `sizes.prose` stays 65 characters.

### Patch Changes

- Updated dependencies [cd1fdd2]
- Updated dependencies [4224373]
- Updated dependencies [43123c5]
  - @bamboocss/types@1.58.0

## 1.57.6

### Patch Changes

- Updated dependencies [4f49c5f]
  - @bamboocss/types@1.57.6

## 1.57.5

### Patch Changes

- @bamboocss/types@1.57.5

## 1.57.4

### Patch Changes

- @bamboocss/types@1.57.4

## 1.57.3

### Patch Changes

- @bamboocss/types@1.57.3

## 1.57.2

### Patch Changes

- @bamboocss/types@1.57.2

## 1.57.1

### Patch Changes

- @bamboocss/types@1.57.1

## 1.57.0

### Patch Changes

- 4ea912c: Every published package declares the Node.js it runs on, `engines: { node: ">=22.12.0" }`, so a package
  manager and tooling can see it.
  - No package said, and the floor was its dependencies': the PostCSS plugins the stylesheet is optimized with take no
    release before 22, and Vite none before 22.12. Node 20 reached its end of life in April 2026.
  - tsdown builds for the version `engines` names. Every package's `dist` is the same, byte for byte.

- Updated dependencies [382e9d1]
- Updated dependencies [4ea912c]
- Updated dependencies [14569ac]
- Updated dependencies [fc73dfd]
- Updated dependencies [04f8720]
- Updated dependencies [34c29c4]
  - @bamboocss/types@1.57.0

## 1.56.7

### Patch Changes

- @bamboocss/types@1.56.7

## 1.56.6

### Patch Changes

- @bamboocss/types@1.56.6

## 1.56.5

### Patch Changes

- @bamboocss/types@1.56.5

## 1.56.4

### Patch Changes

- @bamboocss/types@1.56.4

## 1.56.3

### Patch Changes

- @bamboocss/types@1.56.3

## 1.56.2

### Patch Changes

- @bamboocss/types@1.56.2

## 1.56.1

### Patch Changes

- @bamboocss/types@1.56.1

## 1.56.0

### Patch Changes

- Updated dependencies [603d580]
- Updated dependencies [6f122c5]
- Updated dependencies [298b0ea]
  - @bamboocss/types@1.56.0

## 1.55.8

### Patch Changes

- @bamboocss/types@1.55.8

## 1.55.7

### Patch Changes

- @bamboocss/types@1.55.7

## 1.55.6

### Patch Changes

- @bamboocss/types@1.55.6

## 1.55.5

### Patch Changes

- @bamboocss/types@1.55.5

## 1.55.4

### Patch Changes

- Updated dependencies [100becd]
  - @bamboocss/types@1.55.4

## 1.55.3

### Patch Changes

- @bamboocss/types@1.55.3

## 1.55.2

### Patch Changes

- @bamboocss/types@1.55.2

## 1.55.1

### Patch Changes

- @bamboocss/types@1.55.1

## 1.55.0

### Patch Changes

- @bamboocss/types@1.55.0

## 1.54.2

### Patch Changes

- @bamboocss/types@1.54.2

## 1.54.1

### Patch Changes

- Updated dependencies [b541413]
  - @bamboocss/types@1.54.1

## 1.54.0

### Patch Changes

- Updated dependencies [8ae0339]
  - @bamboocss/types@1.54.0

## 1.53.1

### Patch Changes

- @bamboocss/types@1.53.1

## 1.53.0

### Patch Changes

- @bamboocss/types@1.53.0

## 1.52.0

### Patch Changes

- @bamboocss/types@1.52.0

## 1.51.6

### Patch Changes

- @bamboocss/types@1.51.6

## 1.51.5

### Patch Changes

- @bamboocss/types@1.51.5

## 1.51.4

### Patch Changes

- @bamboocss/types@1.51.4

## 1.51.3

### Patch Changes

- @bamboocss/types@1.51.3

## 1.51.2

### Patch Changes

- @bamboocss/types@1.51.2

## 1.51.1

### Patch Changes

- @bamboocss/types@1.51.1

## 1.51.0

### Patch Changes

- @bamboocss/types@1.51.0

## 1.50.1

### Patch Changes

- @bamboocss/types@1.50.1

## 1.50.0

### Patch Changes

- @bamboocss/types@1.50.0

## 1.49.0

### Patch Changes

- @bamboocss/types@1.49.0

## 1.48.5

### Patch Changes

- @bamboocss/types@1.48.5

## 1.48.4

### Patch Changes

- @bamboocss/types@1.48.4

## 1.48.3

### Patch Changes

- @bamboocss/types@1.48.3

## 1.48.2

### Patch Changes

- @bamboocss/types@1.48.2

## 1.48.1

### Patch Changes

- @bamboocss/types@1.48.1

## 1.48.0

### Patch Changes

- Updated dependencies [235397c]
  - @bamboocss/types@1.48.0

## 1.47.0

### Patch Changes

- @bamboocss/types@1.47.0

## 1.46.3

### Patch Changes

- @bamboocss/types@1.46.3

## 1.46.2

### Patch Changes

- @bamboocss/types@1.46.2

## 1.46.1

### Patch Changes

- @bamboocss/types@1.46.1

## 1.46.0

### Patch Changes

- @bamboocss/types@1.46.0

## 1.45.5

### Patch Changes

- @bamboocss/types@1.45.5

## 1.45.4

### Patch Changes

- @bamboocss/types@1.45.4

## 1.45.3

### Patch Changes

- @bamboocss/types@1.45.3

## 1.45.2

### Patch Changes

- @bamboocss/types@1.45.2

## 1.45.1

### Patch Changes

- @bamboocss/types@1.45.1

## 1.45.0

### Patch Changes

- @bamboocss/types@1.45.0

## 1.44.1

### Patch Changes

- @bamboocss/types@1.44.1

## 1.44.0

### Patch Changes

- Updated dependencies [78b4de5]
  - @bamboocss/types@1.44.0

## 1.43.1

### Patch Changes

- @bamboocss/types@1.43.1

## 1.43.0

### Patch Changes

- Updated dependencies [1cef86c]
  - @bamboocss/types@1.43.0

## 1.42.0

### Minor Changes

- 4fcae37: A `zIndex` scale in the preset, and `hash: 'auto'`.

  **`zIndex` tokens.** There was no such category, so every project invented one — usually as raw numbers scattered
  across components, occasionally as semantic names copied from another design system. The second is the one that bites:
  `zIndex: 'overlay'` against a theme declaring nothing resolves to nothing and ships `z-index: overlay`, which parses,
  so no build objects, and which the browser discards — leaving the element with no stacking context at all. This repo's
  own documentation site shipped that, in a drawer copied from Chakra.

  `hide` `base` `docked` `dropdown` `sticky` `banner` `overlay` `modal` `popover` `skipNav` `toast` `tooltip`, spaced so
  a project can slot its own layer between two without renumbering. Additive: twelve custom properties, no existing rule
  changed.

  **`hash: 'auto'`** hashes class names in production and leaves them readable in development. The mode comes from the
  integration — the Vite plugin's dev server is development, everything else is production — and is resolved once at
  context creation, so the emitted CSS and the compiled class literals cannot disagree about a name.

  Measured on a five-page react-router app, `hash: { className: 'auto' }` against the default:

  |                    | readable  | hashed            |
  | ------------------ | --------- | ----------------- |
  | stylesheet, raw    | 37,527 B  | 32,429 B (−14%)   |
  | stylesheet, gzip   | 7,610 B   | 7,894 B (**+4%**) |
  | longest class name | 105 chars | 6 chars           |

  **The gzip column is why this is not the default.** Readable names repeat, so they compress almost to nothing; hashes
  are incompressible. The raw sheet shrinks and the compressed sheet grows. Where hashing does pay is the _markup_ — a
  105-character class serialising a whole `linear-gradient()` appears in every document that uses it, and each document
  is compressed on its own — which is where the 20%-of-class-attribute-bytes figure that prompted this came from.
  Whether that trade is worth it depends on how many documents a project ships and how many arbitrary values it writes,
  so it is a decision to make with your own numbers rather than one to inherit.

### Patch Changes

- Updated dependencies [4fcae37]
- Updated dependencies [6fa8d1a]
- Updated dependencies [5c33622]
  - @bamboocss/types@1.42.0

## 1.41.1

### Patch Changes

- @bamboocss/types@1.41.1

## 1.41.0

### Patch Changes

- @bamboocss/types@1.41.0

## 1.40.1

### Patch Changes

- @bamboocss/types@1.40.1

## 1.40.0

### Patch Changes

- @bamboocss/types@1.40.0

## 1.39.1

### Patch Changes

- @bamboocss/types@1.39.1

## 1.39.0

### Patch Changes

- Updated dependencies [4d27ba4]
  - @bamboocss/types@1.39.0

## 1.38.0

### Patch Changes

- @bamboocss/types@1.38.0

## 1.37.13

### Patch Changes

- @bamboocss/types@1.37.13

## 1.37.12

### Patch Changes

- @bamboocss/types@1.37.12

## 1.37.11

### Patch Changes

- @bamboocss/types@1.37.11

## 1.37.10

### Patch Changes

- @bamboocss/types@1.37.10

## 1.37.9

### Patch Changes

- @bamboocss/types@1.37.9

## 1.37.8

### Patch Changes

- @bamboocss/types@1.37.8

## 1.37.7

### Patch Changes

- @bamboocss/types@1.37.7

## 1.37.6

### Patch Changes

- @bamboocss/types@1.37.6

## 1.37.5

### Patch Changes

- @bamboocss/types@1.37.5

## 1.37.4

### Patch Changes

- @bamboocss/types@1.37.4

## 1.37.3

### Patch Changes

- @bamboocss/types@1.37.3

## 1.37.2

### Patch Changes

- @bamboocss/types@1.37.2

## 1.37.1

### Patch Changes

- @bamboocss/types@1.37.1

## 1.37.0

### Patch Changes

- @bamboocss/types@1.37.0

## 1.36.5

### Patch Changes

- @bamboocss/types@1.36.5

## 1.36.4

### Patch Changes

- @bamboocss/types@1.36.4

## 1.36.3

### Patch Changes

- @bamboocss/types@1.36.3

## 1.36.2

### Patch Changes

- @bamboocss/types@1.36.2

## 1.36.1

### Patch Changes

- @bamboocss/types@1.36.1

## 1.36.0

### Patch Changes

- @bamboocss/types@1.36.0

## 1.35.5

### Patch Changes

- @bamboocss/types@1.35.5

## 1.35.4

### Patch Changes

- @bamboocss/types@1.35.4

## 1.35.3

### Patch Changes

- @bamboocss/types@1.35.3

## 1.35.2

### Patch Changes

- @bamboocss/types@1.35.2

## 1.35.1

### Patch Changes

- @bamboocss/types@1.35.1

## 1.35.0

### Patch Changes

- Updated dependencies [9bfcf31]
  - @bamboocss/types@1.35.0

## 1.34.1

### Patch Changes

- @bamboocss/types@1.34.1

## 1.34.0

### Patch Changes

- Updated dependencies [e66c5f8]
- Updated dependencies [10bf63d]
- Updated dependencies [c49ab36]
- Updated dependencies [c527ea7]
  - @bamboocss/types@1.34.0

## 1.33.0

### Patch Changes

- Updated dependencies [f7bbc14]
  - @bamboocss/types@1.33.0

## 1.32.0

### Minor Changes

- da792cc: Replace `textStyles`, `layerStyles` and `animationStyles` with one `theme.mixins`.

  The three were one mechanism wearing three names: one registration, one cascade layer, and a `{ description?, value }`
  shape they all shared. They differed only in which css properties the value was allowed to set — a partition that was
  arbitrary at the edges (`color` was legal in a text style _and_ a layer style; `transform` in a layer style but
  `transformOrigin` only in an animation style) and costly in the middle, since a bundle wanting a font _and_ a border
  had to be split across two keys and applied twice.

  ```ts
  // before
  export default defineConfig({
    theme: { textStyles, layerStyles, animationStyles },
  })
  css({ textStyle: 'body' })
  css({ layerStyle: 'card' })

  // after
  export default defineConfig({ theme: { mixins } })
  css({ mixin: 'body' })
  css({ mixin: 'card' })
  ```

  - `defineTextStyles`, `defineLayerStyles` and `defineAnimationStyles` become `defineMixins`.
  - The `text-styles.json`, `layer-styles.json` and `animation-styles.json` specs become `mixins.json`, and the MCP
    tools `get_text_styles`, `get_layer_styles` and `get_animation_styles` become `get_mixins`.
  - Setting a property that does not exist is still an error. `Mixin` is built on the same property set `css()` uses
    rather than on `SystemStyleObject`, whose index signature would accept a typo — which is what the three allowlists
    were really protecting, and why one of them shipped `hypens` for as long as it did.
  - One namespace now holds every mixin, so prefix them by purpose — `text.body`, `layer.card` — if the flat list gets
    long. Nesting already supports this, and `DEFAULT` gives each group a bare name.

  A config still setting one of the three old keys fails with the replacement named, rather than reverting to the
  default in silence.

### Patch Changes

- Updated dependencies [b0ed6dc]
- Updated dependencies [8a66bb9]
- Updated dependencies [da792cc]
- Updated dependencies [1cc1860]
- Updated dependencies [c29044f]
- Updated dependencies [f3a8b0d]
- Updated dependencies [c29044f]
  - @bamboocss/types@1.32.0

## 1.31.0

### Patch Changes

- Updated dependencies [8fb87ac]
- Updated dependencies [8fb87ac]
- Updated dependencies [cd5954c]
- Updated dependencies [678bdee]
- Updated dependencies [774048b]
  - @bamboocss/types@1.31.0

## 1.30.1

### Patch Changes

- @bamboocss/types@1.30.1

## 1.30.0

### Patch Changes

- Updated dependencies
  - @bamboocss/types@1.30.0

## 1.29.0

### Patch Changes

- Updated dependencies [0dbe9c4]
- Updated dependencies [6114f6e]
- Updated dependencies [38393c4]
  - @bamboocss/types@1.29.0

## 1.28.1

### Patch Changes

- Updated dependencies [31749e1]
- Updated dependencies [be39dac]
  - @bamboocss/types@1.28.1

## 1.28.0

### Patch Changes

- Updated dependencies [d7fc408]
  - @bamboocss/types@1.28.0

## 1.27.0

### Patch Changes

- @bamboocss/types@1.27.0

## 1.26.0

### Patch Changes

- @bamboocss/types@1.26.0

## 1.25.0

### Patch Changes

- @bamboocss/types@1.25.0

## 1.24.0

### Patch Changes

- @bamboocss/types@1.24.0

## 1.23.0

### Patch Changes

- Updated dependencies [b041398]
  - @bamboocss/types@1.23.0

## 1.22.0

### Patch Changes

- Updated dependencies [fe62614]
- Updated dependencies [41d9052]
- Updated dependencies [a1062c9]
  - @bamboocss/types@1.22.0

## 1.21.0

### Patch Changes

- @bamboocss/types@1.21.0

## 1.20.4

### Patch Changes

- @bamboocss/types@1.20.4

## 1.20.3

### Patch Changes

- @bamboocss/types@1.20.3

## 1.20.2

### Patch Changes

- @bamboocss/types@1.20.2

## 1.20.1

### Patch Changes

- @bamboocss/types@1.20.1

## 1.20.0

### Patch Changes

- Updated dependencies [5d2c91c]
  - @bamboocss/types@1.20.0

## 1.19.0

### Patch Changes

- @bamboocss/types@1.19.0

## 1.18.0

### Patch Changes

- @bamboocss/types@1.18.0

## 1.17.3

### Patch Changes

- @bamboocss/types@1.17.3

## 1.17.2

### Patch Changes

- @bamboocss/types@1.17.2

## 1.17.1

### Patch Changes

- @bamboocss/types@1.17.1

## 1.17.0

### Patch Changes

- Updated dependencies [355e573]
  - @bamboocss/types@1.17.0

## 1.16.1

### Patch Changes

- @bamboocss/types@1.16.1

## 1.16.0

### Patch Changes

- Updated dependencies [091f2e1]
- Updated dependencies [f2d5df2]
- Updated dependencies [1dbeb84]
- Updated dependencies [d7226f0]
- Updated dependencies [31d8577]
- Updated dependencies [2ab7f19]
- Updated dependencies [ca558fb]
  - @bamboocss/types@1.16.0

## 1.15.0

### Patch Changes

- Updated dependencies [3014989]
  - @bamboocss/types@1.15.0

## 1.14.0

### Patch Changes

- Updated dependencies [b567114]
  - @bamboocss/types@1.14.0

## 1.13.2

### Patch Changes

- @bamboocss/types@1.13.2

## 1.13.1

### Patch Changes

- @bamboocss/types@1.13.1

## 1.13.0

### Patch Changes

- Updated dependencies [a07286f]
- Updated dependencies [a5cb5a8]
  - @bamboocss/types@1.13.0

## 1.12.3

### Patch Changes

- @bamboocss/types@1.12.3

## 1.12.2

### Patch Changes

- @bamboocss/types@1.12.2

## 1.12.1

### Patch Changes

- @bamboocss/types@1.12.1

## 1.12.0

### Patch Changes

- @bamboocss/types@1.12.0

## 1.11.5

### Patch Changes

- @bamboocss/types@1.11.5

## 1.11.4

### Patch Changes

- fix pre-commit hook leaving dirty state after commit
- Updated dependencies
  - @bamboocss/types@1.11.4

## 1.11.3

### Patch Changes

- fix shared package producing chunk files that break codegen output
- Updated dependencies
  - @bamboocss/types@1.11.3

## 1.11.2

### Patch Changes

- 0f49103: migrate build to tsdown
- migrate to tsdown
- Updated dependencies [0f49103]
- Updated dependencies
  - @bamboocss/types@1.11.2

## 1.11.1

### Patch Changes

- Updated dependencies [2ea9205]
  - @bamboocss/types@1.11.1

## 1.11.0

### Patch Changes

- Updated dependencies [78869ae]
  - @bamboocss/types@1.11.0

## 1.10.0

### Patch Changes

- Updated dependencies [c31f3a2]
- Updated dependencies [bbaa8b3]
- Updated dependencies [8d3b6f8]
- Updated dependencies [44457bb]
  - @bamboocss/types@1.10.0

## 1.9.1

### Patch Changes

- @bamboocss/types@1.9.1

## 1.9.0

### Patch Changes

- @bamboocss/types@1.9.0

## 1.8.2

### Patch Changes

- Updated dependencies [331d1a5]
  - @bamboocss/types@1.8.2

## 1.8.1

### Patch Changes

- Updated dependencies [3c86c29]
  - @bamboocss/types@1.8.1

## 1.8.0

### Patch Changes

- @bamboocss/types@1.8.0

## 1.7.3

### Patch Changes

- @bamboocss/types@1.7.3

## 1.7.2

### Patch Changes

- @bamboocss/types@1.7.2

## 1.7.1

### Patch Changes

- @bamboocss/types@1.7.1

## 1.7.0

### Patch Changes

- Updated dependencies [86b30b1]
  - @bamboocss/types@1.7.0

## 1.6.1

### Patch Changes

- @bamboocss/types@1.6.1

## 1.6.0

### Patch Changes

- @bamboocss/types@1.6.0

## 1.5.1

### Patch Changes

- @bamboocss/types@1.5.1

## 1.5.0

### Patch Changes

- Updated dependencies [91c65ff]
  - @bamboocss/types@1.5.0

## 1.4.3

### Patch Changes

- @bamboocss/types@1.4.3

## 1.4.2

### Patch Changes

- @bamboocss/types@1.4.2

## 1.4.1

### Patch Changes

- @bamboocss/types@1.4.1

## 1.4.0

### Minor Changes

- 29cf719: - **Preset Base**: Change default spacing from `10px` and `8px`
  - **Preset Bamboo**: Add `5.5` to spacing scale to cover more minor scales

### Patch Changes

- @bamboocss/types@1.4.0

## 1.3.1

### Patch Changes

- @bamboocss/types@1.3.1

## 1.3.0

### Patch Changes

- Updated dependencies [70efd73]
  - @bamboocss/types@1.3.0

## 1.2.0

### Patch Changes

- ae7cc8d: Add `4.5` to spacing and sizing scales which maps to `18px`
  - @bamboocss/types@1.2.0

## 1.1.0

### Patch Changes

- Updated dependencies [47a0011]
- Updated dependencies [e8ec0aa]
  - @bamboocss/types@1.1.0

## 1.0.1

### Patch Changes

- @bamboocss/types@1.0.1

## 1.0.0

### Major Changes

- a3bcbea: Stable release of BambooCSS

  ### Style Context

  Add `createStyleContext` function to framework artifacts for React, Preact, Solid, and Vue frameworks

  ```tsx
  import { sva } from 'styled-system/css'
  import { createStyleContext } from 'styled-system/jsx'

  const card = sva({
    slots: ['root', 'label'],
    base: {
      root: {
        color: 'red',
        bg: 'red.300',
      },
      label: {
        fontWeight: 'medium',
      },
    },
    variants: {
      size: {
        sm: {
          root: {
            padding: '10px',
          },
        },
        md: {
          root: {
            padding: '20px',
          },
        },
      },
    },
    defaultVariants: {
      size: 'sm',
    },
  })

  const { withProvider, withContext } = createStyleContext(card)

  const CardRoot = withProvider('div', 'root')
  const CardLabel = withContext('label', 'label')
  ```

  Then, use like this:

  ```tsx
  <CardRoot size="sm">
    <CardLabel>Hello</CardLabel>
  </CardRoot>
  ```

### Patch Changes

- Updated dependencies [a3bcbea]
  - @bamboocss/types@1.0.0

## 0.54.0

### Patch Changes

- @bamboocss/types@0.54.0

## 0.53.7

### Patch Changes

- @bamboocss/types@0.53.7

## 0.53.6

### Patch Changes

- @bamboocss/types@0.53.6

## 0.53.5

### Patch Changes

- @bamboocss/types@0.53.5

## 0.53.4

### Patch Changes

- @bamboocss/types@0.53.4

## 0.53.3

### Patch Changes

- @bamboocss/types@0.53.3

## 0.53.2

### Patch Changes

- @bamboocss/types@0.53.2

## 0.53.1

### Patch Changes

- @bamboocss/types@0.53.1

## 0.53.0

### Patch Changes

- Updated dependencies [5286731]
  - @bamboocss/types@0.53.0

## 0.52.0

### Patch Changes

- @bamboocss/types@0.52.0

## 0.51.1

### Patch Changes

- @bamboocss/types@0.51.1

## 0.51.0

### Patch Changes

- Updated dependencies [d68ad1f]
  - @bamboocss/types@0.51.0

## 0.50.0

### Patch Changes

- Updated dependencies [fea78c7]
- Updated dependencies [ad89b90]
  - @bamboocss/types@0.50.0

## 0.49.0

### Minor Changes

- 97a0e4d: Add support for animation styles. Animation styles focus solely on animations, allowing you to orchestrate
  animation properties.

  > Pairing animation styles with text styles and layer styles can make your styles a lot cleaner.

  Here's an example of this:

  ```jsx
  import { defineAnimationStyles } from '@bamboocss/dev'

  export const animationStyles = defineAnimationStyles({
    'slide-fade-in': {
      value: {
        transformOrigin: 'var(--transform-origin)',
        animationDuration: 'fast',
        '&[data-placement^=top]': {
          animationName: 'slide-from-top, fade-in',
        },
        '&[data-placement^=bottom]': {
          animationName: 'slide-from-bottom, fade-in',
        },
        '&[data-placement^=left]': {
          animationName: 'slide-from-left, fade-in',
        },
        '&[data-placement^=right]': {
          animationName: 'slide-from-right, fade-in',
        },
      },
    },
  })
  ```

  With that defined, I can use it in my recipe or css like so:

  ```js
  export const popoverSlotRecipe = defineSlotRecipe({
    slots: anatomy.keys(),
    base: {
      content: {
        _open: {
          animationStyle: 'scale-fade-in',
        },
        _closed: {
          animationStyle: 'scale-fade-out',
        },
      },
    },
  })
  ```

  This feature will drive consumers to lean in towards CSS for animations rather than JS. Composing animation names is a
  powerful feature we should encourage consumers to use.

### Patch Changes

- Updated dependencies [97a0e4d]
  - @bamboocss/types@0.49.0

## 0.48.1

### Patch Changes

- @bamboocss/types@0.48.1

## 0.48.0

### Patch Changes

- @bamboocss/types@0.48.0

## 0.47.1

### Patch Changes

- @bamboocss/types@0.47.1

## 0.47.0

### Patch Changes

- Updated dependencies [5e683ee]
  - @bamboocss/types@0.47.0

## 0.46.1

### Patch Changes

- @bamboocss/types@0.46.1

## 0.46.0

### Patch Changes

- @bamboocss/types@0.46.0

## 0.45.2

### Patch Changes

- @bamboocss/types@0.45.2

## 0.45.1

### Patch Changes

- @bamboocss/types@0.45.1

## 0.45.0

### Patch Changes

- Updated dependencies [dcc9053]
  - @bamboocss/types@0.45.0

## 0.44.0

### Patch Changes

- Updated dependencies [c99cb75]
  - @bamboocss/types@0.44.0

## 0.43.0

### Patch Changes

- Updated dependencies [e952f82]
  - @bamboocss/types@0.43.0

## 0.42.0

### Minor Changes

- e157dd1: - Ensure classnames are unique across utilities to prevent potential clash
  - Add support for `4xl` border radius token

### Patch Changes

- Updated dependencies [e157dd1]
- Updated dependencies [19c3a2c]
- Updated dependencies [f00ff88]
- Updated dependencies [17a1932]
  - @bamboocss/types@0.42.0

## 0.41.0

### Patch Changes

- @bamboocss/types@0.41.0

## 0.40.1

### Patch Changes

- @bamboocss/types@0.40.1

## 0.40.0

### Patch Changes

- @bamboocss/types@0.40.0

## 0.39.2

### Patch Changes

- @bamboocss/types@0.39.2

## 0.39.1

### Patch Changes

- @bamboocss/types@0.39.1

## 0.39.0

### Patch Changes

- Updated dependencies [221c9a2]
- Updated dependencies [c3e797e]
  - @bamboocss/types@0.39.0

## 0.38.0

### Patch Changes

- Updated dependencies [96b47b3]
- Updated dependencies [bc09d89]
  - @bamboocss/types@0.38.0

## 0.37.2

### Patch Changes

- Updated dependencies [74dfb3e]
  - @bamboocss/types@0.37.2

## 0.37.1

### Patch Changes

- Updated dependencies [885963c]
  - @bamboocss/types@0.37.1

## 0.37.0

### Patch Changes

- Updated dependencies [bcfb5c5]
- Updated dependencies [6247dfb]
  - @bamboocss/types@0.37.0

## 0.36.1

### Patch Changes

- Updated dependencies [bd0cb07]
  - @bamboocss/types@0.36.1

## 0.36.0

### Patch Changes

- Updated dependencies [861a280]
- Updated dependencies [2691f16]
- Updated dependencies [340f4f1]
- Updated dependencies [fabdabe]
  - @bamboocss/types@0.36.0

## 0.35.0

### Patch Changes

- Updated dependencies [50db354]
- Updated dependencies [f6befbf]
- Updated dependencies [a0c4d27]
  - @bamboocss/types@0.35.0

## 0.34.3

### Patch Changes

- @bamboocss/types@0.34.3

## 0.34.2

### Patch Changes

- @bamboocss/types@0.34.2

## 0.34.1

### Patch Changes

- @bamboocss/types@0.34.1

## 0.34.0

### Patch Changes

- Updated dependencies [d1516c8]
  - @bamboocss/types@0.34.0

## 0.33.0

### Patch Changes

- Updated dependencies [cca50d5]
- Updated dependencies [fde37d8]
  - @bamboocss/types@0.33.0

## 0.32.1

### Patch Changes

- Updated dependencies [a032375]
- Updated dependencies [89ffb6b]
  - @bamboocss/types@0.32.1

## 0.32.0

### Patch Changes

- Updated dependencies [60cace3]
- Updated dependencies [de4d9ef]
  - @bamboocss/types@0.32.0

## 0.31.0

### Patch Changes

- Updated dependencies [8f36f9af]
- Updated dependencies [a17fe387]
- Updated dependencies [2d69b340]
  - @bamboocss/types@0.31.0

## 0.30.2

### Patch Changes

- Updated dependencies [6b829cab]
  - @bamboocss/types@0.30.2

## 0.30.1

### Patch Changes

- @bamboocss/types@0.30.1

## 0.30.0

### Patch Changes

- Updated dependencies [74485ef1]
- Updated dependencies [ab32d1d7]
- Updated dependencies [d5977c24]
  - @bamboocss/types@0.30.0

## 0.29.1

### Patch Changes

- @bamboocss/types@0.29.1

## 0.29.0

### Patch Changes

- Updated dependencies [5fcdeb75]
- Updated dependencies [250b4d11]
- Updated dependencies [a2fb5cc6]
  - @bamboocss/types@0.29.0

## 0.28.0

### Patch Changes

- Updated dependencies [f58f6df2]
  - @bamboocss/types@0.28.0

## 0.27.3

### Patch Changes

- Updated dependencies [1ed4df77]
  - @bamboocss/types@0.27.3

## 0.27.2

### Patch Changes

- @bamboocss/types@0.27.2

## 0.27.1

### Patch Changes

- Updated dependencies [ee9341db]
  - @bamboocss/types@0.27.1

## 0.27.0

### Minor Changes

- 84304901: Improve performance, mostly for the CSS generation by removing a lot of `postcss` usage (and plugins).

  ## Public changes:
  - Introduce a new `config.lightningcss` option to use `lightningcss` (currently disabled by default) instead of
    `postcss`.
  - Add a new `config.browserslist` option to configure the browserslist used by `lightningcss`.
  - Add a `--lightningcss` flag to the `bamboo` and `bamboo cssgen` command to use `lightningcss` instead of `postcss`
    for this run.

  ## Internal changes:
  - `markImportant` fn from JS instead of walking through postcss AST nodes
  - use a fork of `stitches` `stringify` function instead of `postcss-css-in-js` to write the CSS string from a JS
    object
  - only compute once `TokenDictionary` properties
  - refactor `serializeStyle` to use the same code path as the rest of the pipeline with `StyleEncoder` / `StyleDecoder`
    and rename it to `transformStyles` to better convey what it does

- bee3ec85: Add support for aspect ratio tokens in the bamboo config or preset. Aspect ratio tokens are used to define
  the aspect ratio of an element.

  ```js
  export default defineConfig({
    // ...
    theme: {
      extend: {
        // add aspect ratio tokens
        tokens: {
          aspectRatios: {
            '1:1': '1',
            '16:9': '16/9',
          },
        },
      },
    },
  })
  ```

  Here's what the default aspect ratio tokens in the base preset looks like:

  ```json
  {
    "square": { "value": "1 / 1" },
    "landscape": { "value": "4 / 3" },
    "portrait": { "value": "3 / 4" },
    "wide": { "value": "16 / 9" },
    "ultrawide": { "value": "18 / 5" },
    "golden": { "value": "1.618 / 1" }
  }
  ```

  **Breaking Change**

  The built-in token values has been removed from the `aspectRatio` utility to the `@bamboocss/preset-base` as a token.

  For most users, this change should be a drop-in replacement. However, if you used a custom preset in the config, you
  might need to update it to include the new aspect ratio tokens.

### Patch Changes

- Updated dependencies [84304901]
  - @bamboocss/types@0.27.0

## 0.26.2

### Patch Changes

- @bamboocss/types@0.26.2

## 0.26.1

### Patch Changes

- @bamboocss/types@0.26.1

## 0.26.0

### Patch Changes

- Updated dependencies [b5cf6ee6]
- Updated dependencies [58df7d74]
  - @bamboocss/types@0.26.0

## 0.25.0

### Patch Changes

- Updated dependencies [59fd291c]
  - @bamboocss/types@0.25.0

## 0.24.2

### Patch Changes

- Updated dependencies [71e82a4e]
  - @bamboocss/types@0.24.2

## 0.24.1

### Patch Changes

- @bamboocss/types@0.24.1

## 0.24.0

### Patch Changes

- Updated dependencies [f6881022]
  - @bamboocss/types@0.24.0

## 0.23.0

### Patch Changes

- @bamboocss/types@0.23.0

## 0.22.1

### Patch Changes

- Updated dependencies [8f4ce97c]
  - @bamboocss/types@0.22.1

## 0.22.0

### Patch Changes

- Updated dependencies [526c6e34]
  - @bamboocss/types@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [5b061615]
- Updated dependencies [105f74ce]
  - @bamboocss/types@0.21.0

## 0.20.1

### Patch Changes

- @bamboocss/types@0.20.1

## 0.20.0

### Patch Changes

- Updated dependencies [24ee49a5]
- Updated dependencies [904aec7b]
  - @bamboocss/types@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [61831040]
- Updated dependencies [89f86923]
  - @bamboocss/types@0.19.0

## 0.18.3

### Patch Changes

- @bamboocss/types@0.18.3

## 0.18.2

### Patch Changes

- @bamboocss/types@0.18.2

## 0.18.1

### Patch Changes

- @bamboocss/types@0.18.1

## 0.18.0

### Patch Changes

- @bamboocss/types@0.18.0

## 0.17.5

### Patch Changes

- @bamboocss/types@0.17.5

## 0.17.4

### Patch Changes

- Updated dependencies [fa77080a]
  - @bamboocss/types@0.17.4

## 0.17.3

### Patch Changes

- Updated dependencies [529a262e]
  - @bamboocss/types@0.17.3

## 0.17.2

### Patch Changes

- @bamboocss/types@0.17.2

## 0.17.1

### Patch Changes

- @bamboocss/types@0.17.1

## 0.17.0

### Patch Changes

- Updated dependencies [fc4688e6]
  - @bamboocss/types@0.17.0

## 0.16.0

### Patch Changes

- @bamboocss/types@0.16.0

## 0.15.5

### Patch Changes

- @bamboocss/types@0.15.5

## 0.15.4

### Patch Changes

- @bamboocss/types@0.15.4

## 0.15.3

### Patch Changes

- Updated dependencies [1ac2011b]
- Updated dependencies [58743bc4]
  - @bamboocss/types@0.15.3

## 0.15.2

### Patch Changes

- Updated dependencies [26a788c0]
  - @bamboocss/types@0.15.2

## 0.15.1

### Patch Changes

- @bamboocss/types@0.15.1

## 0.15.0

### Patch Changes

- Updated dependencies [4bc515ea]
- Updated dependencies [39298609]
  - @bamboocss/types@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [8106b411]
- Updated dependencies [e6459a59]
- Updated dependencies [6f7ee198]
  - @bamboocss/types@0.14.0

## 0.13.1

### Patch Changes

- @bamboocss/types@0.13.1

## 0.13.0

### Patch Changes

- @bamboocss/types@0.13.0

## 0.12.2

### Patch Changes

- @bamboocss/types@0.12.2

## 0.12.1

### Patch Changes

- @bamboocss/types@0.12.1

## 0.12.0

### Patch Changes

- @bamboocss/types@0.12.0

## 0.11.1

### Patch Changes

- Updated dependencies [23b516f4]
  - @bamboocss/types@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [5b95caf5]
  - @bamboocss/types@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [24e783b3]
- Updated dependencies [386e5098]
- Updated dependencies [a669f4d5]
  - @bamboocss/types@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [c08de87f]
  - @bamboocss/types@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [be0ad578]
  - @bamboocss/types@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [a9c189b7]
  - @bamboocss/types@0.7.0

## 0.6.0

### Patch Changes

- @bamboocss/types@0.6.0

## 0.5.1

### Patch Changes

- Updated dependencies [8c670d60]
- Updated dependencies [1ed239cd]
- Updated dependencies [78ed6ed4]
  - @bamboocss/types@0.5.1

## 0.5.0

### Patch Changes

- 3a87cff8: Update the color palette to match Tailwind's new palette.
- Updated dependencies [ead9eaa3]
  - @bamboocss/types@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [c7b42325]
- Updated dependencies [5b344b9c]
  - @bamboocss/types@0.4.0

## 0.3.2

### Patch Changes

- @bamboocss/types@0.3.2

## 0.3.1

### Patch Changes

- efd79d83: Baseline release for the launch
- Updated dependencies [efd79d83]
  - @bamboocss/types@0.3.1

## 0.3.0

### Patch Changes

- bd5c049b: Initial release
- Updated dependencies [6d81ee9e]
  - @bamboocss/types@0.3.0
