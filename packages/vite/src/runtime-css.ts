import type { Context } from '@bamboocss/core'
import {
  ATOM_KEY_LENGTH,
  atomKey,
  atomKeyCode,
  createCssUncached,
  createMergeCss,
  filterBaseConditions,
  memo,
} from '@bamboocss/shared'
import type { Dict } from '@bamboocss/types'
import { conditionStylesAnotherElement } from './compound-class'
import { checkValue } from './empty-value'
import { createConditionCheck } from './unknown-condition'

/**
 * The generated runtime's `css`, rebuilt in-process from a resolved context.
 *
 * A fold replaces a call with the string the runtime would have returned, so it has
 * to compute that string the same way the runtime does — not the way the stylesheet
 * does. The two differ in one respect that matters here: `StyleDecoder` escapes class
 * names for use in a CSS selector (`.c_red\.300`), while the runtime emits the raw
 * value that belongs in a `class` attribute (`c_red.300`). Folding the decoder's form
 * would put a stray backslash in the DOM.
 *
 * Matching the runtime this way makes the substitution behaviour-preserving by
 * construction. What still needs asserting — and is asserted in `__tests__` — is that
 * these class names correspond to rules the build actually emits.
 *
 * Mirrors `generateCssFn` in `@bamboocss/generator`: `css = memo((...styles) =>
 * cssFn(mergeCssUncached(...styles)))`, with the memo on the argument list and neither
 * inner cache. Unlike the generated runtime this one is built once per build and shared
 * across every module, so the outer cache is what carries the repeats.
 *
 * It departs from the runtime in two places, both a class the stylesheet has no rule for: a key
 * that is neither a property nor a condition throws `UnknownConditionError` instead of being
 * named, where the runtime returns `_hovr:c_red.300`, and an empty value throws `EmptyValueError`,
 * where the runtime returns `content_`.
 */
export interface RuntimeCss {
  (...styles: Dict[]): string
  /**
   * Whether `atom`, a mergeable atom this function named, is written under a condition styling an
   * element other than the one carrying it, `& > *`, which a compound class leaves out. An atom it
   * did not name reads as styling its own. @see conditionStylesAnotherElement
   */
  stylesAnotherElement(atom: string): boolean
}

/** The shape `createCss` and `createMergeCss` both take, derived from a resolved context. */
export const createCssContext = (ctx: Context) => ({
  hash: Boolean(ctx.hash.className),
  conditions: {
    shift: ctx.conditions.shift,
    finalize: ctx.conditions.finalize,
  },
  utility: {
    prefix: ctx.utility.prefix,
    hasShorthand: ctx.utility.hasShorthand,
    resolveShorthand: ctx.utility.resolveShorthand.bind(ctx.utility),
    transform: ctx.utility.transform.bind(ctx.utility),
    mergeDeclarationValue: ctx.utility.mergeDeclarationValue,
  },
})

export const createRuntimeCss = (ctx: Context): RuntimeCss => {
  const cssContext = createCssContext(ctx)
  const checkConditions = createConditionCheck(ctx)
  const { shift, finalize } = cssContext.conditions
  const { transform, resolveShorthand, prefix } = cssContext.utility

  /**
   * The merge codes of the atoms named under a condition styling another element: a code stands for
   * the conditions and property every atom carrying it sets, and an atom's name holds it, where the
   * conditions it was coded from are lost. Noted as each declaration is named, coded as `hashFn` in
   * `@bamboocss/shared` codes it. @see conditionStylesAnotherElement
   */
  const elsewhere = new Set<string>()
  const conditionsElsewhere = new Map<string, boolean>()
  const isElsewhere = (condition: string) => {
    let known = conditionsElsewhere.get(condition)
    if (known === undefined) {
      const details = ctx.conditions.getRaw(condition)
      known = details !== undefined && conditionStylesAnotherElement(details)
      conditionsElsewhere.set(condition, known)
    }
    return known
  }
  /** One declaration as `shift` orders its path: the property, then its conditions. */
  const note = (shifted: string[]) => {
    for (let index = 1; index < shifted.length; index++) {
      if (!isElsewhere(shifted[index]!)) continue
      const [property, ...conditions] = shifted
      elsewhere.add(atomKeyCode(atomKey(finalize(filterBaseConditions(conditions)), resolveShorthand(property!))))
      return
    }
  }

  // What this does that the runtime does not: refuse what the runtime names a class for that no
  // rule can match — a key that is neither a property nor a condition, and an empty value.
  // @see UnknownConditionError
  // @see EmptyValueError
  const cssFn = createCssUncached({
    ...cssContext,
    conditions: {
      ...cssContext.conditions,
      shift: (paths) => {
        checkConditions(paths)
        const shifted = shift(paths)
        if (shifted.length > 1) note(shifted)
        return shifted
      },
    },
    utility: {
      ...cssContext.utility,
      transform: (property, value) => {
        checkValue(property, value)
        return transform(property, value)
      },
    },
  })
  const { mergeCssUncached } = createMergeCss(cssContext)

  // The merge code follows the prefix and `_`. @see mergeableAtomName
  const code = prefix ? prefix.length + 2 : 1
  return Object.assign(
    memo((...styles: Dict[]) => cssFn(mergeCssUncached(...styles))),
    { stylesAnotherElement: (atom: string) => elsewhere.has(atom.slice(code, code + ATOM_KEY_LENGTH)) },
  )
}

/** The generated runtime's `token()`: see `createRuntimeToken`. */
export interface RuntimeToken {
  (path: string): string | undefined
}

/**
 * The generated runtime's `token.value`, rebuilt in-process from a resolved context.
 *
 * Mirrors `generateTokenJs` in `@bamboocss/generator`, down to which of a token's two
 * values it resolves to: a virtual or conditional token resolves to its `var()` reference,
 * everything else to its literal value. Getting that split wrong would inline a raw colour
 * where the runtime emits a variable, and the two would stop agreeing the moment a theme
 * switched — the one difference a fold can make that no class-name check would catch.
 *
 * Built once per context rather than per call site. It is every token in the project, and
 * the fold asks it one question per `token()` call.
 */
export interface RuntimeTokenValue {
  (path: string): string | number | undefined
}

/**
 * The map is every token in the project, so it is built once per context and shared by
 * every module in the build — not once per `foldSource`, which would price a whole token
 * table into each of the overwhelming majority of modules that call `token()` zero times.
 * Keyed weakly so a context that goes out of scope takes its table with it.
 *
 * Both halves of the generated entry are stored, because `token()` and `token.value()` read
 * different ones and building a second table would pay the same per-project cost twice.
 */
const tokenValues = new WeakMap<Context, Map<string, { value: unknown; variable: string }>>()

const tokenValuesFor = (ctx: Context) => {
  let values = tokenValues.get(ctx)
  if (values) return values

  values = new Map<string, { value: unknown; variable: string }>()
  for (const token of ctx.tokens.allTokens) {
    const { varRef, isVirtual, condition } = token.extensions
    // Both halves through the view, for the reason `generateTokenJs` does it: a negative
    // token's `varRef` names its *positive* counterpart, so reading it would flip the sign.
    values.set(token.name, {
      value: ctx.tokens.view.get(token.name) ?? (isVirtual || condition !== 'base' ? varRef : token.value),
      variable: ctx.tokens.view.getVar(token.name) ?? varRef,
    })
  }
  tokenValues.set(ctx, values)

  return values
}

export const createRuntimeTokenValue =
  (ctx: Context): RuntimeTokenValue =>
  (path) => {
    const value = tokenValuesFor(ctx).get(path)?.value
    // What a literal can stand in for: a string, or a number, written as one — `zIndex.modal` is
    // the number 1400 to the runtime too, not the string. One that is not finite the generated
    // module holds as `null`, its JSON; that, and anything else, is declined.
    return typeof value === 'string' || Number.isFinite(value) ? (value as string | number) : undefined
  }

/**
 * The generated runtime's `token()`, rebuilt in-process.
 *
 * Reads the `variable` half of the same entry `token.value()` reads the `value` half of.
 * That half is `varRef` for every token regardless of condition, so unlike
 * `createRuntimeTokenValue` there is no split to get wrong and no non-string case to
 * decline: a `var()` reference is a string or the token does not exist. Which is what makes
 * the default form the trivially foldable one.
 */
export const createRuntimeToken =
  (ctx: Context): RuntimeToken =>
  (path) =>
    tokenValuesFor(ctx).get(path)?.variable || undefined
