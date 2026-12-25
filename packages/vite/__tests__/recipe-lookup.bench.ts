import { bench, describe } from 'vitest'
import { generateCx } from '../../generator/src/artifacts/js/cx'
import { compiledRuntime, createFoldFixture } from './fixture'

/**
 * A recipe call whose selection the build cannot see, on the path it runs every render: folded by
 * the compiler into a `cvaMap` lookup and run against the `cvaMap` the plugin serves, so what is
 * measured is what ships, the table and the lookup both.
 *
 * The control answers the same selections from a nested object, as a map written by hand would,
 * which nothing the compiler or the lookup does can move. The selections cycle through every state
 * a variant can be in (declared, omitted, `null` and unknown), so no single edge of the table is
 * all that gets measured. `.root` is the table that leaves a decision out: `tone` styles only
 * the icon, so its root node decides `size`. `button` has three variants of three values, each
 * styling a property of its own. `cvaJoin` joins the segments. `composed` benchmarks
 * a component that also accepts an external class.
 *
 * `variant` is a button written as `cx()` over `css()` calls, a state and two variants setting the
 * background and color, and flags the width, the gap and the opacity: forty-eight combinations, past
 * the thirty-two a call is written out whole to, so it is compiled in segments, which `cxJoin` reads.
 * `forwarded` is it beside a class of the caller's. Each is read against the runtime join of the same
 * classes, which is what the call was before.
 */
const SOURCE = `import { css, cva, cx, sva } from 'styled-system/css'
const label = cva({
  base: { display: 'inline-flex' },
  variants: { tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' }, muted: { color: 'gray.300' } } },
  defaultVariants: { tone: 'quiet' },
})
export const open = tone => label({ tone })
export const closed = active => label({ tone: active ? 'loud' : 'quiet' })
const badge = cva({
  base: { display: 'inline-flex' },
  variants: {
    tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' }, muted: { color: 'gray.300' } },
    size: { sm: { fontSize: 'sm' }, md: { fontSize: 'md' }, lg: { fontSize: 'lg' } },
  },
  compoundVariants: [{ tone: 'loud', size: 'lg', css: { fontWeight: 'bold' } }],
  defaultVariants: { tone: 'quiet', size: 'md' },
})
const field = sva({
  slots: ['root', 'icon'],
  base: { root: { display: 'flex' }, icon: { color: 'gray.500' } },
  variants: {
    tone: { quiet: { icon: { color: 'gray.300' } }, loud: { icon: { color: 'red.500' } }, muted: {} },
    size: { sm: { root: { padding: '2' } }, md: {}, lg: { root: { padding: '4' } } },
  },
  defaultVariants: { tone: 'loud', size: 'lg' },
})
const button = cva({
  base: { display: 'inline-flex' },
  variants: {
    tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' }, muted: { color: 'gray.300' } },
    size: { sm: { padding: '2' }, md: { padding: '4' }, lg: { padding: '6' } },
    shape: { round: { borderRadius: 'full' }, square: { borderRadius: 'sm' }, soft: { borderRadius: 'md' } },
  },
})
const base = css({ display: 'inline-flex', padding: '2', bg: 'blue.500', color: 'white' })
const inactive = css({ bg: 'gray.200', color: 'gray.700' })
const secondary = css({ bg: 'gray.100', color: 'gray.900' })
const ghost = css({ bg: 'transparent', color: 'blue.500' })
const full = css({ width: 'full' })
const roomy = css({ gap: '4' })
const faint = css({ opacity: '0.5' })
export const variant = (active, kind, wide, spaced, dim) => cx(base, !active && inactive, kind === 'secondary' && secondary, kind === 'ghost' && ghost, wide && full, spaced && roomy, dim && faint)
export const forwarded = (active, kind, wide, spaced, dim, className) => cx(base, !active && inactive, kind === 'secondary' && secondary, kind === 'ghost' && ghost, wide && full, spaced && roomy, dim && faint, className)
export const className = (tone, size) => badge({ tone, size })
export const segmented = (tone, size, shape) => button({ tone, size, shape })
export const composed = (tone, size, shape, className) => [button({ tone, size, shape }), className].filter(Boolean).join(' ')
export const root = (tone, size) => field({ tone, size }).root
export const slots = (tone, size) => field({ tone, size })
`

type Variant = (active: boolean, kind: unknown, wide: boolean, spaced: boolean, dim: boolean) => string
type Forwarded = (
  active: boolean,
  kind: unknown,
  wide: boolean,
  spaced: boolean,
  dim: boolean,
  className: string,
) => string

const fixture = createFoldFixture()
const { code } = fixture.foldStrict(SOURCE)
const { js } = generateCx(fixture.ctx as never)
const helpers = new Function(js.replace(/export\s*\{[^}]*\}/, 'return { cx }'))()
const compiled = new Function(
  'cx',
  'cvaMap',
  'cvaJoin',
  'cvaPick',
  'cxJoin',
  `${code.replace(/^import .*$/gm, '').replaceAll('export const ', 'const ')}
const joined = (active, kind, wide, spaced, dim) => cx(base, !active && inactive, kind === 'secondary' && secondary, kind === 'ghost' && ghost, wide && full, spaced && roomy, dim && faint)
const joinedForwarded = (active, kind, wide, spaced, dim, className) => cx(base, !active && inactive, kind === 'secondary' && secondary, kind === 'ghost' && ghost, wide && full, spaced && roomy, dim && faint, className)
return { open, closed, className, root, slots, segmented, composed, variant, forwarded, joined, joinedForwarded }`,
)(
  helpers.cx,
  compiledRuntime.cvaMap,
  compiledRuntime.cvaJoin,
  compiledRuntime.cvaPick,
  compiledRuntime.cxJoin,
) as Record<'className' | 'root', (tone: unknown, size: unknown) => string> & {
  open: (tone: unknown) => string
  closed: (active: boolean) => string
  segmented: (tone: unknown, size: unknown, shape: unknown) => string
  composed: (tone: unknown, size: unknown, shape: unknown, className: string) => string
  slots: (tone: unknown, size: unknown) => Record<string, string>
  variant: Variant
  forwarded: Forwarded
  joined: Variant
  joinedForwarded: Forwarded
}
if (!code.includes('cvaPick(')) throw new Error('the label no longer uses a one-axis selector')
if (!code.includes('cxJoin(')) throw new Error('the variant button is no longer compiled in segments')

const TONES = ['quiet', 'loud', 'muted', undefined, null, 'unknown']
const SIZES = ['sm', 'md', 'lg', undefined, null, 'unknown']
const CALLS = 1000
const tones = Array.from({ length: CALLS }, (_, i) => TONES[i % TONES.length])
// Every tone beside every size: the size moves on once each tone has been through.
const sizes = Array.from({ length: CALLS }, (_, i) => SIZES[Math.floor(i / TONES.length) % SIZES.length])
const SHAPES = ['round', 'square', 'soft', undefined, null, 'unknown']
const shapes = Array.from({ length: CALLS }, (_, i) => SHAPES[Math.floor(i / 36) % SHAPES.length])
const actives = Array.from({ length: CALLS }, (_, i) => i % 4 !== 0)
const kinds = Array.from({ length: CALLS }, (_, i) => ['primary', 'secondary', 'ghost'][i % 3])
const wides = Array.from({ length: CALLS }, (_, i) => i % 5 === 0)
const spaceds = Array.from({ length: CALLS }, (_, i) => i % 7 < 3)
const dims = Array.from({ length: CALLS }, (_, i) => i % 11 === 0)

/** The control: the same kind of answer, read off a nested object. */
const table: Record<string, Record<string, string>> = Object.fromEntries(
  TONES.filter((tone): tone is string => typeof tone === 'string').map((tone) => [
    tone,
    Object.fromEntries(
      SIZES.filter((size): size is string => typeof size === 'string').map((size) => [size, `${tone} ${size}`]),
    ),
  ]),
)
const lookup = (tone: unknown, size: unknown) => table[String(tone)]?.[String(size)] ?? 'miss'

const options = { time: 1000, warmupIterations: 20 }
let sink = 0

describe(`compiled recipe lookup x${CALLS}`, () => {
  bench(
    'control: a nested object lookup',
    () => {
      for (let i = 0; i < CALLS; i++) sink += lookup(tones[i], sizes[i]).length
    },
    options,
  )

  bench(
    'label({ tone }), one open axis',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.open(tones[i]).length
    },
    options,
  )

  bench(
    'label({ tone: active ? loud : quiet }), two literal choices',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.closed(actives[i]!).length
    },
    options,
  )

  bench(
    'badge({ tone, size })',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.className(tones[i], sizes[i]).length
    },
    options,
  )

  bench(
    'field({ tone, size }).root, a decision left out',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.root(tones[i], sizes[i]).length
    },
    options,
  )

  bench(
    'button({ tone, size, shape }), in segments',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.segmented(tones[i], sizes[i], shapes[i]).length
    },
    options,
  )

  bench(
    'button({ tone, size, shape }) with an external class',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.composed(tones[i], sizes[i], shapes[i], 'card-action').length
    },
    options,
  )

  bench(
    'cx(base, …six conditions), in segments',
    () => {
      for (let i = 0; i < CALLS; i++) {
        sink += compiled.variant(actives[i]!, kinds[i], wides[i]!, spaceds[i]!, dims[i]!).length
      }
    },
    options,
  )

  bench(
    'cx(base, …six conditions), the runtime join',
    () => {
      for (let i = 0; i < CALLS; i++) {
        sink += compiled.joined(actives[i]!, kinds[i], wides[i]!, spaceds[i]!, dims[i]!).length
      }
    },
    options,
  )

  bench(
    'cx(base, …six conditions, className), in segments',
    () => {
      for (let i = 0; i < CALLS; i++) {
        sink += compiled.forwarded(actives[i]!, kinds[i], wides[i]!, spaceds[i]!, dims[i]!, 'card-action').length
      }
    },
    options,
  )

  bench(
    'cx(base, …six conditions, className), the runtime join',
    () => {
      for (let i = 0; i < CALLS; i++) {
        sink += compiled.joinedForwarded(actives[i]!, kinds[i], wides[i]!, spaceds[i]!, dims[i]!, 'card-action').length
      }
    },
    options,
  )

  bench(
    'field({ tone, size }), the slot object',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.slots(tones[i], sizes[i]).root.length
    },
    options,
  )

  // The first row again, once segments have run: rows run in order, and what V8 optimizes a table's
  // lookup to depends on what else the process has called. With segments memoized in a branch of
  // `cvaMap`, this row read 25% below what it reads with `cvaJoin`, and the first row did not move.
  bench(
    'badge({ tone, size }), once segments have run',
    () => {
      for (let i = 0; i < CALLS; i++) sink += compiled.className(tones[i], sizes[i]).length
    },
    options,
  )
})

if (sink < 0) console.log(sink)
