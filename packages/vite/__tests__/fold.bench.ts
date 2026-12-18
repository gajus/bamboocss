import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createContext } from '@bamboocss/fixture'
import { bench, describe } from 'vitest'
import { foldSource } from '../src/fold'
import { createRuntimeCss } from '../src/runtime-css'
import { createStaticStyleSetCompiler } from '../src/style-set'

/**
 * What a build pays per module to fold it.
 *
 * This is the number that decides whether the transform can run in dev. In a bundler
 * `transform` hook it lands on every module, and again on every HMR update.
 *
 * `analyze only` is the control: the one native pass that parses the module and answers every
 * question the fold asks. `analyze + fold` adds the JavaScript half — class allocation, recipe
 * tables, `cx` composition and the rewrite — so the gap between the two is what the fold costs.
 *
 * Reported, not asserted, like the rest of the benches here: wall-clock is
 * machine-dependent, and a threshold would fail on a busy runner rather than on a
 * regression.
 */
const here = dirname(fileURLToPath(import.meta.url))
const sandbox = join(here, '../../../sandbox/vite-ts/src')

const readSandbox = (file: string) => {
  try {
    return readFileSync(join(sandbox, file), 'utf8')
  } catch {
    return null
  }
}

const SANDBOX_FILES = ['App.tsx', 'Card.tsx', 'Badge.tsx', 'Button.tsx']
  .map((file) => ({ file, code: readSandbox(file) }))
  .filter((entry): entry is { file: string; code: string } => entry.code != null)

const SYNTHETIC = `
import { css } from 'styled-system/css'
import { stack } from 'styled-system/patterns'

export const a = css({ color: 'red.300', padding: '4' })
export const b = css({ display: 'flex', _hover: { color: 'blue.500' } })
export const c = css({ fontSize: { base: 'sm', md: 'lg' } })
export const d = stack({ gap: '4', align: 'center' })
export function dynamic(tone: string) {
  return css({ color: tone })
}
`

/**
 * A module saturated with choices, which nothing else here is — between the synthetic
 * module and the four sandbox files there are two lines holding a `?` or a `||`.
 *
 * Auditing a choice means re-boxing both of its arms, which is the one place this
 * transform does work proportional to something other than the number of call sites. A
 * module of nothing but conditionals is not realistic; it is the upper bound, which is
 * what makes a regression visible here before it is visible anywhere else.
 */
const CONDITIONAL_MODULE = `
import { css } from 'styled-system/css'

const on = true
const tint = 'red.300'

${Array.from(
  { length: 8 },
  (_, index) => `
export const lowered${index} = (e: boolean) => css({ margin: '${index % 8}', color: e ? 'red.300' : 'blue.500' })
export const decided${index} = css({ padding: '${index % 8}', color: on ? tint : 'blue.500' })
export const guessed${index} = (e: boolean) => css({ padding: '${index % 8}', color: e ? 'red.300' : fn() })
`,
).join('')}
`

/**
 * A module of `css()` calls holding several choices: three side by side, and one inside another's
 * answer, which compile to a ternary per test choosing one class string per combination.
 */
const CHOICES_MODULE = `
import { css } from 'styled-system/css'

${Array.from(
  { length: 8 },
  (_, index) => `
export const tab${index} = (active: boolean, loud: boolean, compact: boolean) =>
  css({ margin: '${index % 8}', color: active ? 'white' : 'gray.700', bg: loud ? 'red.500' : 'transparent', padding: compact ? '2' : '4' })
export const tone${index} = (on: boolean, strong: boolean) =>
  css({ color: on ? (strong ? 'red.500' : 'red.300') : 'gray.500', fontWeight: on ? 'bold' : 'normal' })
`,
).join('')}
`

/**
 * A call-heavy module, which the sandbox files above barely are — between them they hold
 * only a handful of call sites.
 *
 * A component file is where `css()` calls come in bulk, so this is the shape that shows
 * what folding one costs when there are many.
 */
const JSX_MODULE = `
import { css } from 'styled-system/css'
import { center, hstack, stack } from 'styled-system/patterns'

export const View = ({ tone, rest }) => (
  <div className={css({ padding: '4', backgroundColor: 'gray.100' })}>
    ${Array.from(
      { length: 12 },
      (_, i) => `<span className={css({ color: 'blue.500', fontWeight: 'bold' })} id="s${i}">plain ${i}</span>`,
    ).join('\n    ')}
    <div className={css({ color: 'gray.800', _hover: { color: 'red.300' }, fontSize: { base: 'sm', md: 'lg' } })}>conditions</div>
    <section className={css({ color: 'red.300' })}>as</section>
    <div className={css({ color: tone })}>dynamic</div>
    <div className={css({ color: 'green.300', ...rest })}>spread</div>
    <div className={stack({ gap: '4' })}>
      <div className={center({ padding: '2', backgroundColor: 'white' })}>center</div>
      <div className={hstack({ gap: '1', color: 'gray.700' })}>hstack</div>
    </div>
  </div>
)
`

/**
 * A module of inline recipes, which nothing else here has.
 *
 * This is the one shape whose cost is not proportional to call sites alone: the fold builds a
 * binding→config map once per module, then derives class names per call — hashing the recipe's
 * identity once per recipe and walking its variants once per dynamic axis. A component file
 * that declares a recipe and calls it a few times is the realistic shape; the definitions are
 * what make it different from `JSX_MODULE`.
 */
const RECIPE_MODULE = `
import { cva } from 'styled-system/css'

${Array.from(
  { length: 6 },
  (_, index) => `
const recipe${index} = cva({
  base: { display: 'flex', padding: '${index % 4}' },
  variants: {
    tone: { info: { color: 'blue.500' }, warn: { color: 'red.300' }, muted: { color: 'gray.500' } },
    size: { sm: { fontSize: 'sm' }, md: { fontSize: 'md' }, lg: { fontSize: 'lg' } },
  },
  defaultVariants: { size: 'md' },
})
export const static${index} = recipe${index}({ tone: 'info', size: 'sm' })
export const dynamic${index} = (tone) => recipe${index}({ tone })
export const mixed${index} = (tone) => recipe${index}({ tone, size: 'lg' })
`,
).join('')}
`

/**
 * A module of wide inline recipes: five variants of two values, each styling a property of its own.
 *
 * One table over a call's variants would inspect all 1,024 of its selections; decided apart, the
 * call is five segments of four. This is the shape whose build cost the split exists to cut.
 */
const WIDE_RECIPE_MODULE = `
import { cva } from 'styled-system/css'

${Array.from(
  { length: 4 },
  (_, index) => `
const wide${index} = cva({
  base: { display: 'flex' },
  variants: {
    tone: { info: { color: 'blue.500' }, warn: { color: 'red.300' } },
    size: { sm: { padding: '${(index % 3) + 1}' }, lg: { padding: '4' } },
    shape: { round: { borderRadius: 'full' }, square: { borderRadius: 'sm' } },
    weight: { light: { fontWeight: 'light' }, bold: { fontWeight: 'bold' } },
    align: { start: { textAlign: 'start' }, end: { textAlign: 'end' } },
  },
})
export const wideCall${index} = (p) => wide${index}({ tone: p.tone, size: p.size, shape: p.shape, weight: p.weight, align: p.align })
`,
).join('')}
`

/**
 * A design system's components module: thirty recipes, each the class of a component that splits
 * its variants from its props, as `sandbox/vite-ts` Badge.tsx does. What the survivor check reads
 * grows with its recipes and their references together.
 */
const DESIGN_SYSTEM_MODULE = `
import { cva, cx } from 'styled-system/css'
${Array.from(
  { length: 30 },
  (_, index) => `
export const recipe${index} = cva({
  base: { display: 'inline-flex', px: '${index % 4}', borderRadius: 'md' },
  variants: {
    tone: { neutral: { color: 'gray.800' }, danger: { color: 'red.800' } },
    size: { sm: { fontSize: 'xs' }, md: { fontSize: 'sm' } },
  },
  defaultVariants: { tone: 'neutral', size: 'sm' },
})
export const Component${index} = (props) => {
  const [variantProps, rest] = recipe${index}.splitVariantProps(props)
  return <span {...rest} className={cx(recipe${index}(variantProps), props.className)} />
}
`,
).join('')}
`

/**
 * The design system's components, their values sharing styles as a design system's do: two tones
 * one color, two sizes one font size. A production build writes each recipe's table as a compound
 * per value, a style two values share in the compound of each, which no other module here makes the
 * fold work out.
 */
const SHARED_VALUES_MODULE = `
import { cva, cx } from 'styled-system/css'
${Array.from(
  { length: 30 },
  (_, index) => `
export const recipe${index} = cva({
  base: { display: 'inline-flex', px: '${index % 4}', borderRadius: 'md' },
  variants: {
    tone: {
      neutral: { color: 'gray.800', bg: 'gray.100' },
      danger: { color: 'red.800', bg: 'red.100' },
      brand: { color: 'white', bg: 'blue.500' },
      ghost: { color: 'gray.800', bg: 'transparent' },
    },
    size: { sm: { fontSize: 'xs', h: '6' }, md: { fontSize: 'sm', h: '8' }, lg: { fontSize: 'sm', h: '10' } },
  },
  defaultVariants: { tone: 'neutral', size: 'sm' },
})
export const Component${index} = (props) => {
  const [variantProps, rest] = recipe${index}.splitVariantProps(props)
  return <span {...rest} className={cx(recipe${index}(variantProps), props.className)} />
}
`,
).join('')}
`

/**
 * A module whose styles come from helpers the evaluator has to call, which nothing else here
 * does — the others call only `css` and patterns, which are not run — and the same styles
 * written out, as its control.
 *
 * Every helper call goes through the guard that refuses a recursion the build cannot see the end
 * of: it compares the call with those of the same helper already running before following it. So
 * it costs per call, and more the deeper a recursion runs. `layer` passes a theme down sixteen
 * levels, and only the arguments' fingerprint keeps that theme from being compared in full at
 * every level, against every level above it. The gap between the two is what calling the helpers
 * costs, the guard included.
 */
const TONES = ['red.300', 'blue.500', 'gray.700']
const LAYERS = 16

const HELPER_MODULE = `
import { css } from 'styled-system/css'

const theme = { space: { sm: '1', md: '2', lg: '4' }, tone: { info: 'blue.500', warn: 'red.300' } }
const space = (step) => ({ padding: step, margin: step })
const tone = (color, strong) => ({ color, fontWeight: strong ? 'bold' : 'normal' })
const card = (color, step) => ({ ...space(step), ...tone(color, true), borderRadius: 'md' })
const layer = (t, depth) => (depth > 0 ? { '& > div': layer(t, depth - 1), padding: t.space.md } : { color: t.tone.info })

${Array.from(
  { length: 12 },
  (_, index) => `
export const card${index} = css(card('${TONES[index % 3]}', '${index % 4}'))
export const layered${index} = css(layer(theme, ${LAYERS}))
`,
).join('')}
`

/**
 * Helpers given their arguments by a spread, which nothing else here is: of an array the build knows,
 * passed element by element, of a rest parameter passed on, and of a value it does not know, padded
 * so no parameter after it is taken for `undefined`.
 */
const SPREAD_MODULE = `
import { css } from 'styled-system/css'

const box = (padding, margin, color) => ({ padding, margin, color })
const merge = (...styles) => Object.assign({}, ...styles)
const steps = ['1', '2', 'red.300']

${Array.from(
  { length: 12 },
  (_, index) => `
export const known${index} = css(box(...steps))
export const merged${index} = css(merge({ padding: '${index % 4}' }, { color: '${TONES[index % 3]}' }))
export const open${index} = (props) => css(box(...props.steps))
`,
).join('')}
`

/**
 * `token()` calls, which nothing else here holds: in a style and standing alone, by reference and
 * by value. Each is a lookup in the build's table, and folds to what it finds.
 */
const TOKEN_MODULE = `
import { css } from 'styled-system/css'
import { token } from 'styled-system/tokens'

${Array.from(
  { length: 12 },
  (_, index) => `
export const styled${index} = css({ color: token('colors.${TONES[index % 3]}'), padding: '${index % 4}' })
export const reference${index} = token('colors.${TONES[index % 3]}')
export const value${index} = token.value('colors.${TONES[index % 3]}')
`,
).join('')}
`

/**
 * The same calls with their result defaulted, `token(path) ?? '#fff'` — the way a path that may
 * name nothing is written — half of them naming a token and half naming none. A choice decided by
 * a call, and a call compiled to the `undefined` it returns, are what this has that the module
 * above does not.
 */
const GUARDED_TOKEN_MODULE = `
import { css } from 'styled-system/css'
import { token } from 'styled-system/tokens'

${Array.from(
  { length: 12 },
  (_, index) => `
export const styled${index} = css({ color: token('colors.${index % 2 ? TONES[index % 3] : 'brand'}') ?? '#fff', padding: '${index % 4}' })
export const standing${index} = token('colors.${index % 2 ? TONES[index % 3] : 'brand'}') ?? '#fff'
`,
).join('')}
`

/**
 * `token.value()` of a number, the default preset's `zIndex`: in a style, standing alone, and with a
 * method called on it, negative ones included. Each standing alone is written as the number,
 * parenthesized where it is negative.
 */
const NUMERIC_TOKEN_MODULE = `
import { css } from 'styled-system/css'
import { token } from 'styled-system/tokens'

${Array.from({ length: 12 }, (_, index) => {
  const layer = ['modal', 'hide', 'base'][index % 3]
  return `
export const styled${index} = css({ zIndex: token.value('zIndex.${layer}'), padding: '${index % 4}' })
export const standing${index} = token.value('zIndex.${layer}')
export const fixed${index} = token.value('zIndex.${layer}').toFixed()
`
}).join('')}
`

/**
 * `cx()` over module-scope `css()` bindings, picked by conditions — `cx(base, active && on)`, the
 * way a component chooses a variant — which nothing else here writes: the other modules pass `cx`
 * nothing, or `css()` calls written in place. Each call composes every combination its conditions
 * can produce, so this is the shape whose fold cost grows with something other than call sites.
 * `forwarded` adds the `className` a component passes on, which stays a runtime argument.
 */
const cxStyles = (index: number) => `
const base${index} = css({ display: 'flex', padding: '${index % 4}', color: 'gray.700' })
const on${index} = css({ color: '${TONES[index % 3]}' })
const small${index} = css({ fontSize: 'sm' })
const large${index} = css({ fontSize: 'lg' })`

const CX_MODULE = `
import { css, cx } from 'styled-system/css'

${Array.from(
  { length: 6 },
  (_, index) => `${cxStyles(index)}
export const plain${index} = cx(base${index}, small${index})
export const picked${index} = (active, size) => cx(base${index}, active && on${index}, size === 'sm' ? small${index} : large${index})
export const forwarded${index} = (active, className) => cx(base${index}, active && on${index}, className)
`,
).join('')}
`

// A pair of independent recipes and a style dictionary, both overriding earlier declarations.
const RECIPE_JOIN = `
import { cva, cx } from 'styled-system/css'
const badge = cva({ base: { color: 'gray.700' }, variants: { tone: {
  quiet: { color: 'gray.500' }, loud: { color: 'red.500' }
} } })
const chip = cva({ variants: { size: { sm: { padding: '2' }, md: { padding: '4', color: 'blue.500' } } } })
export const Badge = ({ tone, size }) => <div className={cx(badge({ tone }), chip({ size }))} />
`
const OBJECT_JOIN = `
import { css, cx } from 'styled-system/css'
const base = css({ display: 'flex', padding: '4', color: 'gray.700' })
const tones = { quiet: css({ color: 'gray.500', gap: '2' }), loud: css({ color: 'red.500', gap: '4' }) }
export const Badge = ({ tone }) => <div className={cx(base, tones[tone])} />
`

// Six local style objects, each with a direct element read and a conditional join.
const STYLE_OBJECTS = `
import { css, cx } from 'styled-system/css'
${Array.from(
  { length: 6 },
  (_, i) => `
const styles${i} = {
  root: css({ display: 'flex', padding: '${i % 4}' }),
  label: css({ color: 'gray.700', fontSize: 'sm' }),
  active: css({ color: '${TONES[i % 3]}', fontWeight: 'bold' }),
} as const
export const Item${i} = ({ on }) => <div className={styles${i}.root}>
  <span className={cx(styles${i}.label, on && styles${i}.active)} />
</div>
`,
).join('')}
`

/** The bindings of `CX_MODULE` declared in another module, which the analysis follows the import to. */
const CX_STYLES_MODULE = `
import { css } from 'styled-system/css'
${Array.from({ length: 6 }, (_, index) => cxStyles(index).replaceAll('\nconst ', '\nexport const ')).join('\n')}
`

const ELEMENT_IMPORTS = `
import { ${Array.from({ length: 6 }, (_, i) => `base${i}`).join(', ')} } from './bench-cx-styles'
export const Page = () => <main>${Array.from({ length: 36 }, (_, i) => `<div className={base${i % 6}}/>`).join('')}</main>
`

const CX_IMPORTED_MODULE = `
import { cx } from 'styled-system/css'
import { ${Array.from({ length: 6 }, (_, index) => `base${index}, on${index}, small${index}, large${index}`).join(', ')} } from './bench-cx-styles'

${Array.from(
  { length: 6 },
  (_, index) => `
export const plain${index} = cx(base${index}, small${index})
export const picked${index} = (active, size) => cx(base${index}, active && on${index}, size === 'sm' ? small${index} : large${index})
export const forwarded${index} = (active, className) => cx(base${index}, active && on${index}, className)
`,
).join('')}
`

/**
 * `cx()` with four conditions — a button's state, two exclusive variants and a flag — which is sixteen
 * combinations of answers, twelve of which a value reaches, each composed and written out whole. While
 * the limit was eight the fold declined the call and left it the runtime join, which cost it nothing,
 * so this reads what compiling one costs.
 */
const cxVariantStyles = (index: number) => `
const base${index} = css({ display: 'inline-flex', padding: '${index % 4}', bg: 'blue.500', color: 'white', borderRadius: 'md' })
const muted${index} = css({ bg: 'gray.200', color: 'gray.700' })
const secondary${index} = css({ bg: 'gray.100', color: '${TONES[index % 3]}' })
const ghost${index} = css({ bg: 'transparent', color: 'blue.500', _hover: { bg: 'gray.100' } })
const wide${index} = css({ width: 'full' })`

const CX_VARIANT_MODULE = `
import { css, cx } from 'styled-system/css'

${Array.from(
  { length: 6 },
  (_, index) => `${cxVariantStyles(index)}
export const button${index} = (active, variant, full) => cx(base${index}, !active && muted${index}, variant === 'secondary' && secondary${index}, variant === 'ghost' && ghost${index}, full && wide${index})
`,
).join('')}
`

/**
 * `cx()` with six flags, each setting a property of its own: sixty-four combinations, past the
 * thirty-two a call is written out whole to, which left it the runtime join and cost the fold nothing.
 * Compiled in segments, it is six groups of two answers.
 */
const CX_INDEPENDENT_MODULE = `
import { css, cx } from 'styled-system/css'

${Array.from(
  { length: 6 },
  (_, index) => `
const plain${index} = css({ display: 'flex', color: '${TONES[index % 3]}' })
${['width', 'height', 'margin', 'padding', 'opacity', 'gap'].map((property, flag) => `const flag${index}x${flag} = css({ ${property}: '${(index + flag) % 4}' })`).join('\n')}
export const flags${index} = (a, b, c, d, e, f) => cx(plain${index}, ${['a', 'b', 'c', 'd', 'e', 'f'].map((flag, at) => `${flag} && flag${index}x${at}`).join(', ')})
`,
).join('')}
`

const layered = (depth: number): string =>
  depth > 0 ? `{ '& > div': ${layered(depth - 1)}, padding: '2' }` : `{ color: 'blue.500' }`

const WRITTEN_OUT_MODULE = `
import { css } from 'styled-system/css'

${Array.from(
  { length: 12 },
  (_, index) => `
export const card${index} = css({ padding: '${index % 4}', margin: '${index % 4}', color: '${TONES[index % 3]}', fontWeight: 'bold', borderRadius: 'md' })
export const layered${index} = css(${layered(LAYERS)})
`,
).join('')}
`

/**
 * Mixins in each shape they are applied in — alone, alone setting something under a condition
 * itself, beside a property, and alone under a selector or a condition — each written out into the
 * declarations it applies. Folded with a context of its own, since the fixture's theme has no
 * mixins.
 */
const MIXIN_MODULE = `
import { css } from 'styled-system/css'

${Array.from(
  { length: 12 },
  (_, index) => `
export const alone${index} = css({ mixin: 'body' })
export const hovering${index} = css({ mixin: 'card' })
export const beside${index} = css({ mixin: 'body', color: '${TONES[index % 3]}' })
export const nested${index} = css({ '& input': { mixin: 'body' } })
export const hovered${index} = css({ _hover: { mixin: 'card' } })
`,
).join('')}
`

/**
 * Components that only style the element they render, in a module of their own, and a page rendering
 * a dozen of each: what a production build writes out where they are used (`FoldInline`). Each
 * element's component is read from the other module, and its class composed with the one the page
 * passes, which is work the dev server does not do; `analyze only` and `compound classes` of the
 * same page are the build without it.
 */
const WRAPPERS_MODULE = `
import { css, cx } from 'styled-system/css'

const base = css({ display: 'inline-flex', padding: '2', borderRadius: 'md' })
const solid = css({ bg: 'blue.500', color: 'white' })
const ghost = css({ bg: 'transparent', color: 'blue.500' })
const wide = css({ width: 'full' })
export const Button = ({ variant, full, className, children, ...rest }) => (
  <button className={cx(base, variant === 'ghost' ? ghost : solid, full && wide, className)} {...rest}>{children}</button>
)
const card = css({ padding: '4', borderRadius: 'lg', bg: 'white' })
export const Card = ({ className, children }) => <section className={cx(card, className)}>{children}</section>
export const Title = ({ children }) => <h2 className={css({ fontSize: 'lg', fontWeight: 'bold' })}>{children}</h2>
`

const PAGE_MODULE = `
import { css } from 'styled-system/css'
import { Button, Card, Title } from './bench-wrappers'

export const Page = ({ items, onPick }) => (
  <main>
    ${Array.from(
      { length: 12 },
      (_, index) => `<Card className={css({ margin: '${index % 4}' })}>
      <Title>Item ${index}</Title>
      <Button variant="${index % 2 ? 'ghost' : 'solid'}" full={items.length > ${index}} onClick={onPick} type="button">Pick</Button>
    </Card>`,
    ).join('\n    ')}
  </main>
)
`

/**
 * A tab list whose components name functions of their module, `onKeyDown={handleKeyDown}`: a page
 * in another module writes them out where a build lets this one export the functions for it to
 * import, and keeps them where not.
 */
const TABS_WRAPPERS_MODULE = `
import { css, cx } from 'styled-system/css'

function handleKeyDown(event) { event.currentTarget.focus() }
function select(event) { event.currentTarget.setAttribute('aria-selected', 'true') }
export const Tabs = ({ className, children }) => (
  <div role="tablist" onKeyDown={handleKeyDown} className={cx(css({ display: 'flex', gap: '2' }), className)}>{children}</div>
)
export const Tab = ({ className, children }) => (
  <button type="button" role="tab" onClick={select} className={cx(css({ padding: '2', borderRadius: 'md' }), className)}>{children}</button>
)
`

const TABS_PAGE_MODULE = `
import { css } from 'styled-system/css'
import { Tab, Tabs } from './bench-tabs'

export const Page = () => (
  <main>
    ${Array.from(
      { length: 12 },
      (_, index) => `<Tabs className={css({ margin: '${index % 4}' })}>
      <Tab>One ${index}</Tab>
      <Tab className={css({ color: 'blue.500' })}>Two ${index}</Tab>
    </Tabs>`,
    ).join('\n    ')}
  </main>
)
`

/**
 * The same, its components selecting a recipe's variants by what the page passes: a recipe of the
 * config and a `cva()` of the module. Literals select a class where the page is written; an
 * expression is looked up where it is read.
 */
const RECIPE_WRAPPERS_MODULE = `
import { cva, cx } from 'styled-system/css'
import { buttonStyle } from 'styled-system/recipes'

const badge = cva({
  base: { display: 'inline-flex', px: '2', borderRadius: 'full' },
  variants: {
    tone: { neutral: { bg: 'gray.100', color: 'gray.800' }, danger: { bg: 'red.100', color: 'red.800' } },
    size: { sm: { fontSize: 'xs' }, md: { fontSize: 'sm' } },
  },
  defaultVariants: { tone: 'neutral', size: 'sm' },
})
export const Badge = ({ tone, size, children }) => <span className={badge({ tone, size })}>{children}</span>
export const Action = ({ size, variant, className, children, ...rest }) => (
  <button className={cx(buttonStyle({ size, variant }), className)} {...rest}>{children}</button>
)
`

const RECIPE_PAGE_MODULE = `
import { css } from 'styled-system/css'
import { Action, Badge } from './bench-recipe-wrappers'

export const Page = ({ tone, onPick }) => (
  <main>
    ${Array.from(
      { length: 12 },
      (_, index) => `<div>
      <Badge tone="${index % 2 ? 'danger' : 'neutral'}" size="md">Item ${index}</Badge>
      <Badge tone={tone}>New</Badge>
      <Action size="${index % 2 ? 'sm' : 'md'}" variant="outline" className={css({ margin: '${index % 4}' })} onClick={onPick} type="button">Pick</Action>
    </div>`,
    ).join('\n    ')}
  </main>
)
`

/**
 * The same components, written as the documentation writes a recipe component: their props split by
 * the recipe's `splitVariantProps`, the variants selecting the class and the rest spread on the
 * element.
 */
const SPLIT_WRAPPERS_MODULE = `
import { cva, cx } from 'styled-system/css'
import { buttonStyle } from 'styled-system/recipes'

const badge = cva({
  base: { display: 'inline-flex', px: '2', borderRadius: 'full' },
  variants: {
    tone: { neutral: { bg: 'gray.100', color: 'gray.800' }, danger: { bg: 'red.100', color: 'red.800' } },
    size: { sm: { fontSize: 'xs' }, md: { fontSize: 'sm' } },
  },
  defaultVariants: { tone: 'neutral', size: 'sm' },
})
export const Badge = (props) => {
  const [variantProps, rest] = badge.splitVariantProps(props)
  return <span {...rest} className={badge(variantProps)} />
}
export const Action = (props) => {
  const [variantProps, rest] = buttonStyle.splitVariantProps(props)
  return <button {...rest} className={cx(buttonStyle(variantProps), props.className)} />
}
`

const SPLIT_PAGE_MODULE = RECIPE_PAGE_MODULE.replace(`'./bench-recipe-wrappers'`, `'./bench-split-wrappers'`)

/**
 * The same, its components writing elements around what they are given: a tab of a `<li>` and a
 * `<button>`, a field labelling its input, an icon, and a list of the page's own module, handling
 * keys by a function the module declares.
 */
const TEMPLATE_WRAPPERS_MODULE = `
import { css, cx } from 'styled-system/css'

const item = css({ display: 'block', margin: '0' })
const tab = css({ borderStyle: 'none', padding: '2' })
const active = css({ color: 'blue.500', fontWeight: 'bold' })
const idle = css({ color: 'gray.600' })
export const Tab = ({ isActive, disabled, children }) => (
  <li role="presentation" className={item}>
    <button type="button" role="tab" disabled={disabled} aria-selected={isActive} tabIndex={isActive ? 0 : -1} className={cx(tab, isActive ? active : idle)}>
      {children}
    </button>
  </li>
)
export const Field = ({ label, children }) => (
  <label className={css({ display: 'flex', gap: '2' })}>
    <span className={css({ fontWeight: 'medium' })}>{label}</span>
    {children}
  </label>
)
export const Icon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 0l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6z" fill="currentColor" />
  </svg>
)
`

// Class joins in the original local components can drop their registrations only
// after the last use of each wrapper has been written out.
const LOCAL_CHAIN_MODULE = `
import { css, cx } from 'styled-system/css'
const base = css({ display: 'flex', alignItems: 'center' })
const L0 = ({ className, children }) => <button className={cx(base, className)}>{children}</button>
${Array.from(
  { length: 5 },
  (_, i) =>
    `const L${i + 1} = ({ className, children }) => <L${i} className={cx(css({ p: '${i}', m: '${i}' }), className)}>{children}</L${i}>`,
).join('\n')}
export const Page = ({ label }) => <main><L5>{label}</L5></main>
`

const TEMPLATE_PAGE_MODULE = `
import { css } from 'styled-system/css'
import { Field, Icon, Tab } from './bench-template-wrappers'

function onKey() {}
const Tabs = ({ children }) => <ul role="tablist" onKeyDown={onKey} className={css({ display: 'flex', gap: '4' })}>{children}</ul>

export const Page = ({ active, value }) => (
  <main>
    ${Array.from(
      { length: 12 },
      (_, index) => `<Tabs>
      <Tab isActive={active === ${index}}>Item ${index}</Tab>
      <Tab isActive disabled>Fixed</Tab>
    </Tabs>
    <Field label="Name ${index}"><Icon />{value}</Field>`,
    ).join('\n    ')}
  </main>
)
`

/**
 * The same as Solid writes it: props read off the props object, given signal calls, which Solid
 * compiles to getters run where each read is, and badges handed to `<Show>` and `<For>`, where what
 * an element makes is DOM. Analyzed where Solid compiles every module.
 */
const SOLID_WRAPPERS_MODULE = `
import { css, cx } from 'styled-system/css'

export const Tab = (props) => (
  <li role="presentation" class={css({ display: 'block', margin: '0' })}>
    <button type="button" role="tab" disabled={props.disabled} aria-selected={props.isActive ? 'true' : 'false'} tabindex={props.isActive ? 0 : -1} class={cx(css({ borderStyle: 'none', padding: '2' }), props.isActive ? css({ color: 'blue.500' }) : css({ color: 'gray.600' }))}>
      {props.children}
    </button>
  </li>
)
export const Badge = (props) => <span class={css({ fontWeight: 'bold', px: '1' })}>{props.children}</span>
`

const SOLID_PAGE_MODULE = `
import { For, Show } from 'solid-js'
import { css } from 'styled-system/css'
import { Badge, Tab } from './bench-solid-wrappers'

const isDisabled = (g, t) => t === g.disabledIdx

export const Page = (props) => (
  <main>
    ${Array.from(
      { length: 12 },
      (_, index) => `<ul role="tablist" class={css({ display: 'flex', gap: '${index % 4}' })}>
      {Array.from({ length: props.group().count }, (_, t) => (
        <Tab isActive={t === props.group().activeIdx} disabled={isDisabled(props.group(), t)}>Item ${index}</Tab>
      ))}
    </ul>
    <Show when={props.on()} fallback={<Badge>none</Badge>}>
      <For each={props.items()}>{(item) => <Badge>{item}</Badge>}</For>
    </Show>`,
    ).join('\n    ')}
  </main>
)
`

const ctx = createContext()
const runtimeCss = createRuntimeCss(ctx)
const styleCompiler = createStaticStyleSetCompiler(ctx, runtimeCss)

const mixinCtx = createContext({
  theme: {
    extend: {
      mixins: {
        body: { value: { fontSize: '16px', lineHeight: '24px', letterSpacing: '0' } },
        card: { value: { color: 'gray.700', _hover: { color: 'blue.500' } } },
      },
    },
  },
})
const mixinCompiler = createStaticStyleSetCompiler(mixinCtx, createRuntimeCss(mixinCtx))

// Where `CX_IMPORTED_MODULE` finds its styles: an overlay, so nothing is written to disk.
ctx.project.overlaySource(join(ctx.config.cwd, 'app/src/bench-cx-styles.ts'), CX_STYLES_MODULE)
// And where `PAGE_MODULE` finds its components.
ctx.project.overlaySource(join(ctx.config.cwd, 'app/src/bench-wrappers.tsx'), WRAPPERS_MODULE)
// And `TABS_PAGE_MODULE` its tabs, under a path of their own, which their module is analyzed at.
const TABS_PATH = join(ctx.config.cwd, 'app/src/bench-tabs.tsx')
ctx.project.overlaySource(TABS_PATH, TABS_WRAPPERS_MODULE)
// And `RECIPE_PAGE_MODULE` its recipe wrappers.
ctx.project.overlaySource(join(ctx.config.cwd, 'app/src/bench-recipe-wrappers.tsx'), RECIPE_WRAPPERS_MODULE)
// And `SPLIT_PAGE_MODULE` the same, splitting their props.
ctx.project.overlaySource(join(ctx.config.cwd, 'app/src/bench-split-wrappers.tsx'), SPLIT_WRAPPERS_MODULE)
// And `TEMPLATE_PAGE_MODULE` the components writing elements around their children.
ctx.project.overlaySource(join(ctx.config.cwd, 'app/src/bench-template-wrappers.tsx'), TEMPLATE_WRAPPERS_MODULE)
// And `SOLID_PAGE_MODULE` its Solid components.
ctx.project.overlaySource(join(ctx.config.cwd, 'app/src/bench-solid-wrappers.tsx'), SOLID_WRAPPERS_MODULE)

let counter = 0
/** A fresh path per iteration, so nothing is served from a per-file cache. */
const nextPath = () => join(ctx.config.cwd, `app/src/bench-${counter++}.tsx`)

const analyze = (code: string, filePath = nextPath(), compoundClasses = false) =>
  ctx.compileModules([{ filename: filePath, source: code }], { references: true, compoundClasses })[0]!

const parseOnly = (code: string) => analyze(code)

/** The analysis a production build asks for: the control for a fold writing compound classes. */
const analyzeCompound = (code: string) => analyze(code, nextPath(), true)

/**
 * The analysis a production build of an app asks for, writing out components that only style an
 * element, and naming the functions of another module they name.
 */
const analyzeInline = (code: string, filePath = nextPath(), solid?: boolean) =>
  ctx.compileModules([{ filename: filePath, source: code }], {
    references: true,
    compoundClasses: true,
    inline: true,
    exportBindings: true,
    solid,
  })[0]!

/**
 * The fold of a production build: compound classes, and components written out where they are used,
 * as Solid's are where `solid` is.
 */
const parseAndFoldInline = (code: string, solid?: boolean) => {
  const filePath = nextPath()
  return foldSource({
    ctx,
    code,
    analysis: analyzeInline(code, filePath, solid),
    filePath,
    styleCompiler,
    reportSurvivors: true,
    compoundClasses: true,
  })
}

const parseAndFold = (code: string) => {
  const filePath = nextPath()
  return foldSource({ ctx, code, analysis: analyze(code, filePath), filePath, styleCompiler, reportSurvivors: true })
}

/**
 * The fold a production build runs, writing a compound class where only an element reads a string.
 * Read against `analyze + fold` of the same module, which is the dev server's.
 */
const parseAndFoldCompound = (code: string) => {
  const filePath = nextPath()
  return foldSource({
    ctx,
    code,
    analysis: analyze(code, filePath, true),
    filePath,
    styleCompiler,
    reportSurvivors: true,
    compoundClasses: true,
  })
}

/**
 * The fold with no class name cached: a fresh compiler for every module.
 *
 * Every other case shares one compiler across iterations, so after the first its names come out
 * of the memo — the warm path of a long dev session. A cold build, a dev server's first visit to
 * a module and a style just edited name from scratch, and that is where checking each
 * declaration's path for a key that is not a condition is paid.
 */
const parseAndFoldCold = (code: string) => {
  const filePath = nextPath()
  const cold = createStaticStyleSetCompiler(ctx, createRuntimeCss(ctx))
  return foldSource({
    ctx,
    code,
    analysis: analyze(code, filePath),
    filePath,
    styleCompiler: cold,
    reportSurvivors: true,
  })
}

const nextMixinPath = () => join(mixinCtx.config.cwd, `app/src/bench-mixin-${counter++}.tsx`)

const analyzeMixins = (code: string, filePath = nextMixinPath()) =>
  mixinCtx.compileModules([{ filename: filePath, source: code }], { references: true })[0]!

const parseAndFoldMixins = (code: string) => {
  const filePath = nextMixinPath()
  return foldSource({
    ctx: mixinCtx,
    code,
    analysis: analyzeMixins(code, filePath),
    filePath,
    styleCompiler: mixinCompiler,
    reportSurvivors: true,
  })
}

describe('per-module transform cost', () => {
  bench('analyze only (synthetic module)', () => {
    parseOnly(SYNTHETIC)
  })

  bench('analyze + fold (synthetic module)', () => {
    parseAndFold(SYNTHETIC)
  })

  bench('analyze only (conditional module)', () => {
    parseOnly(CONDITIONAL_MODULE)
  })

  // `time` raised past the 500ms default: at the default this reports a dozen samples,
  // and a dozen samples cannot resolve the effect sizes it exists to catch — two runs of
  // an unchanged tree disagreed by 7%.
  bench(
    'analyze + fold (conditional module)',
    () => {
      parseAndFold(CONDITIONAL_MODULE)
    },
    { warmupIterations: 3, time: 3000 },
  )

  // The control for the one below.
  bench('analyze only (choices module)', () => {
    parseOnly(CHOICES_MODULE)
  })

  bench('analyze + fold (choices module)', () => {
    parseAndFold(CHOICES_MODULE)
  })

  bench('analyze only (jsx module)', () => {
    parseOnly(JSX_MODULE)
  })

  bench('analyze + fold (jsx module)', () => {
    parseAndFold(JSX_MODULE)
  })

  bench('analyze + fold, names cold (jsx module)', () => {
    parseAndFoldCold(JSX_MODULE)
  })

  bench('analyze + fold, compound classes (jsx module)', () => {
    parseAndFoldCompound(JSX_MODULE)
  })

  // The control for the pair below: analysis dominates, so a change to the recipe path shows
  // up as the gap between these two rather than in either alone.
  bench('analyze only (recipe module)', () => {
    parseOnly(RECIPE_MODULE)
  })

  bench('analyze + fold (recipe module)', () => {
    parseAndFold(RECIPE_MODULE)
  })

  bench('analyze + fold, names cold (recipe module)', () => {
    parseAndFoldCold(RECIPE_MODULE)
  })

  // The control for the pair below.
  bench('analyze only (wide recipe module)', () => {
    parseOnly(WIDE_RECIPE_MODULE)
  })

  bench('analyze + fold (wide recipe module)', () => {
    parseAndFold(WIDE_RECIPE_MODULE)
  })

  // The control for the one below.
  bench('analyze only (design system module)', () => {
    parseOnly(DESIGN_SYSTEM_MODULE)
  })

  bench('analyze + fold (design system module)', () => {
    parseAndFold(DESIGN_SYSTEM_MODULE)
  })

  // The control for the one below.
  bench('analyze only, compound classes (design system module, values sharing styles)', () => {
    analyzeCompound(SHARED_VALUES_MODULE)
  })

  bench('analyze + fold, compound classes (design system module, values sharing styles)', () => {
    parseAndFoldCompound(SHARED_VALUES_MODULE)
  })

  // The control for the two below.
  bench('analyze only (cx module)', () => {
    parseOnly(CX_MODULE)
  })

  bench('analyze + fold (cx module)', () => {
    parseAndFold(CX_MODULE)
  })

  // The control for the one below: a production build's analysis also finds the sinks.
  bench('analyze only, compound classes (cx module)', () => {
    analyzeCompound(CX_MODULE)
  })

  bench('analyze + fold, compound classes (cx module)', () => {
    parseAndFoldCompound(CX_MODULE)
  })

  // Read against the pair above: the same calls, with every binding imported from another module.
  bench('analyze + fold (cx module, imported bindings)', () => {
    parseAndFold(CX_IMPORTED_MODULE)
  })

  bench('analyze only (recipe pair)', () => {
    analyzeCompound(RECIPE_JOIN)
  })

  bench('analyze + fold (recipe pair)', () => {
    parseAndFoldCompound(RECIPE_JOIN)
  })

  bench('analyze only (dynamic style key)', () => {
    analyzeCompound(OBJECT_JOIN)
  })

  bench('analyze + fold (dynamic style key)', () => {
    parseAndFoldCompound(OBJECT_JOIN)
  })

  bench('analyze only (six style objects)', () => {
    analyzeCompound(STYLE_OBJECTS)
  })

  bench('analyze + fold (six style objects)', () => {
    parseAndFoldCompound(STYLE_OBJECTS)
  })

  bench('analyze only (exported styles)', () => {
    analyzeCompound(CX_STYLES_MODULE)
  })

  bench('analyze + fold (exported styles)', () => {
    parseAndFoldCompound(CX_STYLES_MODULE)
  })

  bench('analyze only (36 elements reading imported styles)', () => {
    analyzeCompound(ELEMENT_IMPORTS)
  })

  bench('analyze + fold (36 elements reading imported styles)', () => {
    parseAndFoldCompound(ELEMENT_IMPORTS)
  })

  // The control for the one below.
  bench('analyze only (cx module, four conditions)', () => {
    parseOnly(CX_VARIANT_MODULE)
  })

  bench('analyze + fold (cx module, four conditions)', () => {
    parseAndFold(CX_VARIANT_MODULE)
  })

  // The control for the one below.
  bench('analyze only (cx module, six independent conditions)', () => {
    parseOnly(CX_INDEPENDENT_MODULE)
  })

  bench('analyze + fold (cx module, six independent conditions)', () => {
    parseAndFold(CX_INDEPENDENT_MODULE)
  })

  // The control for the two below.
  bench('analyze only (token module)', () => {
    parseOnly(TOKEN_MODULE)
  })

  bench('analyze + fold (token module)', () => {
    parseAndFold(TOKEN_MODULE)
  })

  bench('analyze + fold (guarded token module)', () => {
    parseAndFold(GUARDED_TOKEN_MODULE)
  })

  bench('analyze + fold (numeric token module)', () => {
    parseAndFold(NUMERIC_TOKEN_MODULE)
  })

  // The control for the one below: the same styles, with no helper to call.
  bench('analyze only (helper module, written out)', () => {
    parseOnly(WRITTEN_OUT_MODULE)
  })

  bench('analyze only (helper module)', () => {
    parseOnly(HELPER_MODULE)
  })

  // Read against the helper module above: helpers of the same kind, given their arguments by a
  // spread.
  bench('analyze only (spread arguments module)', () => {
    parseOnly(SPREAD_MODULE)
  })

  // The control for the one below.
  bench('analyze only (mixin module)', () => {
    analyzeMixins(MIXIN_MODULE)
  })

  bench('analyze + fold (mixin module)', () => {
    parseAndFoldMixins(MIXIN_MODULE)
  })

  bench('analyze only (page of wrappers)', () => {
    parseOnly(PAGE_MODULE)
  })

  bench('analyze, components written out (page of wrappers)', () => {
    analyzeInline(PAGE_MODULE)
  })

  bench('analyze + fold, compound classes (page of wrappers)', () => {
    parseAndFoldCompound(PAGE_MODULE)
  })

  bench('analyze + fold, components written out (page of wrappers)', () => {
    parseAndFoldInline(PAGE_MODULE)
  })

  bench('analyze only (page of tabs)', () => {
    parseOnly(TABS_PAGE_MODULE)
  })

  // Written out, each element importing the function its component names, where the build lets it.
  bench('analyze, components written out (page of tabs)', () => {
    analyzeInline(TABS_PAGE_MODULE)
  })

  bench('analyze + fold, components written out (page of tabs)', () => {
    parseAndFoldInline(TABS_PAGE_MODULE)
  })

  // The module exporting what the page imports, its components read once already, as the page
  // transformed before it in a build has.
  bench('analyze, components written out (module of tabs)', () => {
    analyzeInline(TABS_WRAPPERS_MODULE, TABS_PATH)
  })

  if (!parseAndFoldInline(LOCAL_CHAIN_MODULE).code.includes('<main><button')) {
    throw new Error('Expected the six local wrappers to inline into a button.')
  }

  bench('analyze only (six local wrappers)', () => {
    parseOnly(LOCAL_CHAIN_MODULE)
  })

  bench('analyze, six local wrappers written out', () => {
    analyzeInline(LOCAL_CHAIN_MODULE)
  })

  bench('analyze + fold, six local wrappers written out', () => {
    parseAndFoldInline(LOCAL_CHAIN_MODULE)
  })

  bench('analyze, components written out (page of recipe wrappers)', () => {
    analyzeInline(RECIPE_PAGE_MODULE)
  })

  bench('analyze + fold, compound classes (page of recipe wrappers)', () => {
    parseAndFoldCompound(RECIPE_PAGE_MODULE)
  })

  bench('analyze + fold, components written out (page of recipe wrappers)', () => {
    parseAndFoldInline(RECIPE_PAGE_MODULE)
  })

  bench('analyze, components written out (page of split recipe wrappers)', () => {
    analyzeInline(SPLIT_PAGE_MODULE)
  })

  bench('analyze + fold, compound classes (page of split recipe wrappers)', () => {
    parseAndFoldCompound(SPLIT_PAGE_MODULE)
  })

  bench('analyze + fold, components written out (page of split recipe wrappers)', () => {
    parseAndFoldInline(SPLIT_PAGE_MODULE)
  })

  bench('analyze, components written out (page of templates)', () => {
    analyzeInline(TEMPLATE_PAGE_MODULE)
  })

  bench('analyze + fold, compound classes (page of templates)', () => {
    parseAndFoldCompound(TEMPLATE_PAGE_MODULE)
  })

  bench('analyze + fold, components written out (page of templates)', () => {
    parseAndFoldInline(TEMPLATE_PAGE_MODULE)
  })

  bench('analyze, components written out (Solid page)', () => {
    analyzeInline(SOLID_PAGE_MODULE, nextPath(), true)
  })

  bench('analyze + fold, compound classes (Solid page)', () => {
    parseAndFoldCompound(SOLID_PAGE_MODULE)
  })

  bench('analyze + fold, components written out (Solid page)', () => {
    parseAndFoldInline(SOLID_PAGE_MODULE, true)
  })

  for (const { file, code } of SANDBOX_FILES) {
    bench(`analyze + fold (sandbox/vite-ts ${file})`, () => {
      parseAndFold(code)
    })
  }
})
