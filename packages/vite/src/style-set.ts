import { componentClass, type Context } from '@bamboocss/core'
import { atomKey, createMergeCss, filterBaseConditions, mergeProps, normalizeStyleObject } from '@bamboocss/shared'
import type { Dict } from '@bamboocss/types'
import { createCssContext, type RuntimeCss } from './runtime-css'
import { createConditionCheck } from './unknown-condition'

/** Recipe input shared by the fragment lookup compiler and its selection tests. */
export interface StyleSetRecipeConfig {
  base?: Dict
  variants?: Record<string, Record<string, unknown>>
  defaultVariants?: Record<string, unknown>
  compoundVariants?: Array<Record<string, unknown>>
  slots?: string[]
}

export interface StaticStyleSetCompiler {
  /** Merge style sets with the same left-to-right precedence as `css(a, b)`. */
  compose(...styles: Dict[]): Dict
  /**
   * Merge the style sets a `cx()` joins as the runtime `cx` merges the classes they compile to: of
   * the declarations that set one property under the same conditions, the last. @see composeCx
   */
  composeCx(...styles: Dict[]): Dict
  /**
   * `composeCx` of the declarations whose merge key is one of `keys`. Merging keeps the last of each
   * key, so composing a call's styles key by key, each set of keys from the styles that set them,
   * gives the declarations composing them all at once does.
   */
  composeCxKeys(keys: ReadonlySet<string>, ...styles: Dict[]): Dict
  componentClass(position: number, styles: Dict): string
  /** The merge key of each declaration a style set holds, property and conditions, as `composeCx` keys them. */
  mergeKeys(styles: Dict): string[]
  /** Allocate the ordinary globally shared utility atoms for a style set. */
  className(...styles: Dict[]): string
  /** Allocate a compact class for a non-atomic compiler surface such as `viewTransition()`. */
  allocateClassString(className: string): string
}

const isRecord = (value: unknown): value is Dict => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** One declaration of a style set: its merge key, where it is written with its conditions outermost, and its value. */
interface Declaration {
  key: string
  path: string[]
  value: unknown
}

export const createStaticStyleSetCompiler = (
  ctx: Context,
  runtimeCss: RuntimeCss,
  allocateClassString: (className: string) => string = (className) => className,
): StaticStyleSetCompiler => {
  const cssContext = createCssContext(ctx)
  const { mergeCssUncached } = createMergeCss(cssContext)
  const checkConditions = createConditionCheck(ctx)
  const { shift, finalize } = ctx.conditions
  const { resolveShorthand } = cssContext.utility

  /**
   * One style set's fragments, with every mixin written out, alone too: first in the fragment
   * applying it, the fragment's own declarations after it.
   *
   * A mixin kept as its own class is one opaque `mixin` key, and the class sits in the
   * `compositions` layer, below every other utility. Merged that way, a later fragment's mixin
   * replaced an earlier one outright. Ranked that way, it lost to every utility its declarations
   * would rank above written out: a variant's mixin lost to the base, its `_hover` to any `color`,
   * its `'& input'` to the input's own `fontSize`, and its `paddingTop` to another class's
   * `padding`, which a longhand outranks. Written out, its declarations merge like any others and
   * rank by their own selectors, conditions and properties. The stylesheet interns the same
   * declarations at every application, so these classes have rules. @see Mixins.expand
   */
  const prepare = (styles: Dict[]) => {
    if (!styles.some((style) => ctx.mixins.has(style))) return styles
    return styles.map((style) => (isRecord(style) ? ctx.mixins.expand(style) : style))
  }

  const compose = (...styles: Dict[]) => mergeCssUncached(...prepare(styles))

  /**
   * One style's declarations as `composeCx` merges them, read once per style set: a `cx()` with
   * four conditions composes the same five in sixteen combinations, and reading each again for
   * every one of them made the fold of six such calls half again as slow. Style sets are not
   * written to once composed.
   */
  const declarationCache = new WeakMap<Dict, Declaration[]>()

  /**
   * The leaves `walkObject` would hand `css()`, in its order, without the mapped copy it builds. A
   * property at the top, most of what a style holds, has no conditions to order or check.
   */
  const readDeclarations = (node: Dict, paths: string[], into: Declaration[]) => {
    for (const [key, value] of Object.entries(node)) {
      if (value == null) continue
      if (typeof value === 'object') {
        readDeclarations(value as Dict, [...paths, key], into)
        continue
      }
      if (paths.length === 0) {
        const property = key.trim()
        into.push({ key: atomKey([], resolveShorthand(property)), path: [property], value })
        continue
      }
      const at = [...paths, key]
      checkConditions(at)
      const [property, ...rawConditions] = shift(at)
      const conditions = filterBaseConditions(rawConditions)
      into.push({
        key: atomKey(finalize(conditions), resolveShorthand(property!)),
        path: [...conditions, property!],
        value,
      })
    }
  }

  const declarationsOf = (style: Dict) => {
    const cached = declarationCache.get(style)
    if (cached) return cached
    const declarations: Declaration[] = []
    const { base, ...rest } = style
    readDeclarations(
      normalizeStyleObject(base === undefined ? rest : mergeProps(rest, base as Dict), cssContext),
      [],
      declarations,
    )
    declarationCache.set(style, declarations)
    return declarations
  }

  /**
   * The style sets a `cx()` joins, merged by property and conditions as the runtime `cx` merges the
   * classes they compile to: each declaration keyed as its atom's merge code is, the last of each
   * key kept in the place the first stood.
   *
   * Merged as `css(a, b)` merges objects, a later `{ p: '3' }` replaced an earlier
   * `{ p: { base: '2', md: '4' } }` outright and dropped the `md` padding, which the runtime keeps
   * when the same class arrives as a `className` prop: one call meant two things, depending on
   * whether the compiler could see its arguments. `{ md: { p: '4' } }` and `{ p: { md: '5' } }`
   * merged into one object holding both, two classes for one key.
   *
   * Each style is read as `css()` reads it, a top-level `base` over the rest and shorthands
   * resolved, and every key is checked as written, as naming checks it. What comes out is written
   * with its conditions outermost, which names the same atoms however the source nested them.
   *
   * One style has nothing to merge with, and the runtime `cx` returns one class string as it came,
   * so it composes as it always has: a lone recipe lookup is written exactly as before.
   */
  const composeCx = (...styles: Dict[]) => {
    const prepared = prepare(styles)
    if (prepared.length < 2) return mergeCssUncached(...prepared)
    return composeDeclarations(prepared)
  }

  const composeDeclarations = (prepared: Dict[], keys?: ReadonlySet<string>) => {
    // A key set again keeps the place it was first set in, as `Map#set` does.
    const declarations = new Map<string, Declaration>()
    for (const style of prepared) {
      if (!isRecord(style)) continue
      for (const declaration of declarationsOf(style)) {
        if (keys && !keys.has(declaration.key)) continue
        declarations.set(declaration.key, declaration)
      }
    }
    const composed: Dict = {}
    for (const { path, value } of declarations.values()) {
      let target = composed
      for (const key of path.slice(0, -1)) target = (target[key] ??= {}) as Dict
      target[path.at(-1)!] = value
    }
    return composed
  }

  return {
    compose,
    composeCx,
    composeCxKeys: (keys, ...styles) => composeDeclarations(prepare(styles), keys),
    componentClass: (position, styles) => {
      // Validate selected fragments, including those imported from another module.
      runtimeCss(...prepare([styles]))
      return componentClass(ctx.utility.prefix, position, styles)
    },
    mergeKeys: (styles) => declarationsOf(prepare([styles])[0]!).map((declaration) => declaration.key),
    className: (...styles) => runtimeCss(...prepare(styles)),
    allocateClassString,
  }
}
