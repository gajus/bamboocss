import type { BambooHooks } from '@bamboocss/types'
import postcss, { type Document, type Root } from 'postcss'
import nested from 'postcss-nested'
import { optimizePostCss } from './plugins/optimize-postcss'
import prettify from './plugins/prettify'

interface OptimizeOptions {
  minify?: boolean
  browserslist?: string[]
  hooks?: Partial<BambooHooks>
}

/**
 * `css` is a thunk because the hook is the only thing that needs the text. A caller holding a
 * tree pays to serialize it only when a `css:optimize` hook is actually registered.
 */
function runOptimize(code: string | Root | Document, css: () => string, options: OptimizeOptions) {
  const { hooks } = options

  if (hooks?.['css:optimize']) {
    const result = hooks['css:optimize']({
      css: css(),
      minify: options.minify,
      browserslist: options.browserslist,
    })
    // `undefined` means every registered implementation declined, which falls through to postcss.
    if (result !== undefined) {
      return result
    }
  }

  return optimizePostCss(code, options)
}

/**
 * Optimize a stylesheet the caller is finished with. **Consumes `root`** -- it comes back
 * merged, pruned and reformatted -- so it is deliberately not exported from the package index.
 *
 * `Stylesheet.toCss` is the caller it exists for. It builds a clone precisely so that the
 * pipeline has something of its own to rewrite, and serializing that clone only for postcss to
 * parse it straight back cost 13.0ms against the clone's 6.8ms on a 432 kB sheet.
 */
export function optimizeCssRoot(root: Root | Document, options: OptimizeOptions = {}) {
  return runOptimize(root, () => root.toString(), options)
}

export function expandNestedCss(code: string) {
  const { css } = postcss([nested(), prettify()]).process(code)
  return css
}
