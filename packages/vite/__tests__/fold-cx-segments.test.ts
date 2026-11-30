import { describe, expect, test } from 'vitest'
import { MAX_CX_COMBINATIONS } from '../src/fold'
import { compiledRuntime, createFoldFixture, selectorsFor } from './fixture'

/**
 * `cx()` compiled in segments.
 *
 * A call written out whole is one class string per combination of answers, which doubles with every
 * condition, and past 32 the call was left to the runtime join. Conditions that set properties no
 * other condition sets are independent: past 32 the call is the classes no condition changes, then
 * per group of conditions the classes its answers give, joined at runtime by `cxJoin` from a table
 * the module declares once.
 */

const head = `import { css, cx } from 'styled-system/css'\n`

/**
 * A folded module's exports, evaluated with its imports dropped. A call compiled in segments reads
 * the `cxJoin` the plugin serves, and one left standing the runtime `cx`, as they would.
 */
const evaluate = (code: string, names: string[]) =>
  new Function(
    'cxJoin',
    'cx',
    `${code.replace(/^import .*$/gm, '').replaceAll('export const ', 'const ')}\nreturn { ${names.join(', ')} }`,
  )(compiledRuntime.cxJoin, compiledRuntime.cx) as Record<string, (...args: unknown[]) => string>

/** A class string's classes, in an order that does not depend on how it was joined. */
const classesOf = (className: string) => className.split(' ').filter(Boolean).sort()

/** The ternaries a compiled call asks: one per condition written into it. */
const asked = (code: string) => (code.match(/ \? /g) ?? []).length

const FLAGS = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
const PROPERTIES = ['width', 'height', 'margin', 'padding', 'opacity', 'gap', 'zIndex']

/** Flags each setting a property of its own, and a base none of them sets. */
const independent = (flags: number) => `${head}
const base = css({ display: 'flex', color: 'red.300' })
${PROPERTIES.slice(0, flags)
  .map((property, index) => `const s${index} = css({ ${property}: '${index + 1}' })`)
  .join('\n')}
export const pick = (${FLAGS.slice(0, flags).join(', ')}) => cx(base, ${FLAGS.slice(0, flags)
  .map((flag, index) => `${flag} && s${index}`)
  .join(', ')})
`

/** Where a call is left the runtime join: it stands, and says why. */
const leftToRuntime = (result: ReturnType<ReturnType<typeof createFoldFixture>['foldStrict']>) => {
  expect(result.code).not.toContain('cxJoin(')
  expect(result.code).toMatch(/\bcx\(/)
  expect(result.skipped).toContainEqual(expect.objectContaining({ name: 'cx', reason: 'dynamic' }))
}

describe('cx() in segments', () => {
  test('compiles independent conditions past the combinations a call writes out whole', () => {
    // Six flags are sixty-four combinations, twice the limit: the runtime join before.
    const fixture = createFoldFixture()
    const result = fixture.foldStrict(independent(6))

    expect(result.skipped).toEqual([])
    expect(result.code).not.toMatch(/\bcx\(/)
    expect(result.code).toContain(`import { cxJoin, cx } from 'virtual:bamboo/compiled'`)
    // Each flag is asked once, in a group of its own.
    expect(asked(result.code)).toBe(6)

    const { pick } = evaluate(result.code, ['pick'])
    for (let selection = 0; selection < 64; selection++) {
      const flags = FLAGS.slice(0, 6).map((_, index) => Boolean(selection & (1 << index)))
      const expected: Record<string, string> = { display: 'flex', color: 'red.300' }
      for (const [index, on] of flags.entries()) if (on) expected[PROPERTIES[index]!] = String(index + 1)
      expect(classesOf(pick!(...flags))).toEqual(classesOf(fixture.runtimeCss(expected)))
    }

    const css = fixture.getStyleSetCss()
    const [folded] = result.folded.filter((entry) => entry.name === 'cx')
    for (const className of folded!.classNames) {
      for (const selector of selectorsFor(className)) expect(css).toContain(selector)
    }
  })

  /**
   * Smaller from four independent conditions on, but gzip takes the strings written out whole down
   * to about what segments are, and `cxJoin` is more on the page and slower to call than a ternary.
   */
  test(`writes ${MAX_CX_COMBINATIONS} combinations out whole, and splits only past them`, () => {
    const five = createFoldFixture().foldStrict(independent(5))
    expect(five.code).not.toContain('cxJoin')
    expect(asked(five.code)).toBe(MAX_CX_COMBINATIONS - 1)

    const six = createFoldFixture().foldStrict(independent(6))
    expect(six.code).toContain('cxJoin(')
    expect(asked(six.code)).toBe(6)
  })

  /**
   * A state and two variants all set the background and color, and flags the width, the gap and the
   * opacity: forty-eight combinations a value reaches, two groups of four answers beside three of two.
   */
  test("groups the conditions that set a property together, and the base's declarations with them", () => {
    const fixture = createFoldFixture()
    const result = fixture.foldStrict(`${head}
const base = css({ display: 'inline-flex', padding: '2', bg: 'blue.500', color: 'white' })
const inactive = css({ bg: 'gray.200', color: 'gray.700' })
const secondary = css({ bg: 'gray.100', color: 'gray.900' })
const ghost = css({ bg: 'transparent', color: 'blue.500' })
const full = css({ width: 'full' })
const roomy = css({ gap: '4' })
const faint = css({ opacity: '0.5' })
export const pick = (active, variant, wide, spaced, dim) => cx(base, !active && inactive, variant === 'secondary' && secondary, variant === 'ghost' && ghost, wide && full, spaced && roomy, dim && faint)
`)

    expect(result.skipped).toEqual([])
    expect(result.code).toContain('cxJoin(')
    const table = JSON.parse(/const __bambooLookup0 = (.*);/.exec(result.code)![1]!) as unknown[]
    expect(table.slice(2).map((group) => (group as string[]).length)).toEqual([4, 2, 2, 2])
    const { pick } = evaluate(result.code, ['pick'])
    const tones: Record<string, { bg: string; color: string }> = {
      secondary: { bg: 'gray.100', color: 'gray.900' },
      ghost: { bg: 'transparent', color: 'blue.500' },
    }
    for (const active of [true, false]) {
      for (const variant of ['primary', 'secondary', 'ghost']) {
        for (const wide of [true, false]) {
          for (const spaced of [true, false]) {
            for (const dim of [true, false]) {
              const tone =
                tones[variant] ?? (active ? { bg: 'blue.500', color: 'white' } : { bg: 'gray.200', color: 'gray.700' })
              const expected = {
                display: 'inline-flex',
                padding: '2',
                ...tone,
                ...(wide && { width: 'full' }),
                ...(spaced && { gap: '4' }),
                ...(dim && { opacity: '0.5' }),
              }
              expect(classesOf(pick!(active, variant, wide, spaced, dim))).toEqual(
                classesOf(fixture.runtimeCss(expected)),
              )
            }
          }
        }
      }
    }
  })

  test('declares one table for the module, which every call reading it shares', () => {
    const result = createFoldFixture().foldStrict(
      `${independent(6)}export const again = (a, b, c, d, e, f) => cx(base, a && s0, b && s1, c && s2, d && s3, e && s4, f && s5)\n`,
    )
    expect(result.code.match(/const __bambooLookup\d+ = /g)).toHaveLength(1)
    expect(result.code.match(/cxJoin\(__bambooLookup0, /g)).toHaveLength(2)
  })

  test('drops a condition whose answers give the same classes', () => {
    const result = createFoldFixture().foldStrict(`${head}
const base = css({ display: 'flex', color: 'red.300' })
const same = css({ color: 'red.300' })
${PROPERTIES.slice(0, 5)
  .map((property, index) => `const s${index} = css({ ${property}: '${index + 1}' })`)
  .join('\n')}
export const pick = (redundant, a, b, c, d, e) => cx(base, redundant && same, a && s0, b && s1, c && s2, d && s3, e && s4)
`)
    expect(result.code).toContain('cxJoin(')
    expect(result.code).not.toContain('redundant)')
    expect(asked(result.code)).toBe(5)
  })

  test('keeps the classes passed in beside the segments, joined by the runtime cx', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldStrict(
      `${independent(6).replace(/\) => cx\(base, (.*)\)\n$/, ', className) => cx(base, $1, className)\n')}`,
    )
    expect(result.code).toMatch(/cx\(cxJoin\(__bambooLookup0, .*\), className\)/)
    const { pick } = evaluate(result.code, ['pick'])
    const passed = fixture.runtimeCss({ color: 'blue.500' })
    expect(classesOf(pick!(true, false, false, false, false, false, passed))).toEqual(
      classesOf(fixture.runtimeCss({ display: 'flex', color: 'blue.500', width: '1' })),
    )
    expect(result.joinedClassNames).toEqual(expect.arrayContaining([fixture.runtimeCss({ width: '1' })]))
  })

  /**
   * Written out whole, each class string is what one element carries, which is what tells the
   * per-chunk split which atoms can compete. In segments no one string says it, so the call does:
   * the constant classes with every answer, and answers of different groups with each other. Two
   * answers of one group never meet, and are not said to.
   */
  test('says which of its classes reach one element together', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldStrict(`${head}
const base = css({ display: 'flex' })
const loud = css({ color: 'blue.500' })
const quiet = css({ color: 'gray.500' })
${PROPERTIES.slice(0, 5)
  .map((property, index) => `const s${index} = css({ ${property}: '${index + 1}' })`)
  .join('\n')}
export const pick = (tone, a, b, c, d, e) => cx(base, tone ? loud : quiet, a && s0, b && s1, c && s2, d && s3, e && s4)
`)
    expect(result.code).toContain('cxJoin(')
    const meets = (one: string, other: string) =>
      (result.joinGroups ?? []).some((group) => group.split(' ').includes(one) && group.split(' ').includes(other))
    const [flex, blue, gray, width] = [
      { display: 'flex' },
      { color: 'blue.500' },
      { color: 'gray.500' },
      { width: '1' },
    ].map((style) => fixture.runtimeCss(style))
    expect(meets(flex!, blue!)).toBe(true)
    expect(meets(blue!, width!)).toBe(true)
    expect(meets(blue!, gray!)).toBe(false)
  })

  describe('leaves the call the runtime join past the limit', () => {
    test('where a condition could run something, which asking it apart would run again', () => {
      leftToRuntime(createFoldFixture().foldStrict(independent(6).replace('cx(base, a && s0', 'cx(base, a() && s0')))
    })

    test('where a class is passed through as written', () => {
      leftToRuntime(createFoldFixture().foldStrict(independent(6).replace('cx(base,', "cx('external', base,")))
    })

    test('where the module binds cxJoin itself', () => {
      leftToRuntime(createFoldFixture().foldStrict(`${independent(6)}const cxJoin = 1\n`))
    })

    test('where one group has more combinations than a call writes out whole', () => {
      const colors = ['blue.500', 'gray.500', 'green.500', 'gray.700', 'red.500', 'orange.500']
      leftToRuntime(
        createFoldFixture().foldStrict(`${head}
const base = css({ display: 'flex', color: 'red.300' })
${colors.map((color, index) => `const s${index} = css({ color: '${color}' })`).join('\n')}
export const pick = (a, b, c, d, e, f) => cx(base, a && s0, b && s1, c && s2, d && s3, e && s4, f && s5)
`),
      )
    })
  })
})

/** A seeded generator, so a failing call can be found again. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/**
 * Styles setting properties apart and in common, under conditions and not, a shorthand and its
 * longhand, and two writing the same declaration, so the calls built from them group every way.
 */
const POOL = [
  `{ display: 'flex', color: 'red.300', padding: '2' }`,
  `{ color: 'blue.500' }`,
  `{ color: 'gray.700', _hover: { color: 'blue.500' } }`,
  `{ fontSize: 'sm' }`,
  `{ fontSize: 'lg', lineHeight: 'tight' }`,
  `{ _hover: { bg: 'gray.100' } }`,
  `{ bg: 'gray.200' }`,
  `{ md: { padding: '4' } }`,
  `{ padding: '3', margin: '1' }`,
  `{ width: 'full' }`,
  `{ opacity: '0.5', _focus: { opacity: '0.3' } }`,
  `{ paddingTop: '1' }`,
  `{ color: 'blue.500', width: '1/2' }`,
  `{ zIndex: '1' }`,
  `{ gap: '2' }`,
  `{ height: '4' }`,
]

/**
 * Against the runtime `cx`, which is what the compiled call has to agree with: every class each
 * argument compiles to on its own, joined and merged at runtime, the last of each property and
 * conditions winning. Every call is evaluated at every answer of its conditions, whichever way it
 * was compiled.
 */
describe('cx() in segments, against the runtime cx', () => {
  const next = random(20261130)
  const pickOf = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!

  const calls = Array.from({ length: 60 }, () => {
    const count = 6 + Math.floor(next() * 4)
    const args: string[] = []
    for (let index = 0; index < count; index++) {
      const style = Math.floor(next() * POOL.length)
      const shape = next()
      if (shape < 0.5) args.push(`${pickOf(FLAGS)} && s${style}`)
      else if (shape < 0.7) args.push(`${pickOf(FLAGS)} ? s${style} : s${Math.floor(next() * POOL.length)}`)
      else if (shape < 0.9) args.push(`v === '${pickOf(['x', 'y', 'z'])}' && s${style}`)
      else args.push(`s${style}`)
    }
    return `cx(s0, ${args.join(', ')})`
  })

  const source = `${head}${POOL.map((style, index) => `const s${index} = css(${style})`).join('\n')}
${calls.map((call, index) => `export const call${index} = (${FLAGS.join(', ')}, v) => ${call}`).join('\n')}
`

  test('every call composes what the runtime cx merges, at every answer', () => {
    const fixture = createFoldFixture()
    const result = fixture.fold(source)
    const names = calls.map((_, index) => `call${index}`)
    const compiled = evaluate(result.code, names)

    // The same calls with every style its class and nothing compiled: the runtime `cx` joins them.
    const classes = POOL.map((style) => fixture.runtimeCss(new Function(`return ${style}`)() as object))
    const runtime = new Function(
      'cx',
      `${classes.map((className, index) => `const s${index} = ${JSON.stringify(className)}`).join('\n')}\n` +
        `return { ${calls.map((call, index) => `call${index}: (${FLAGS.join(', ')}, v) => ${call}`).join(', ')} }`,
    )(compiledRuntime.cx) as Record<string, (...args: unknown[]) => string>

    let segmented = 0
    const answers = 2 ** FLAGS.length
    for (const name of names) {
      const written = result.code.slice(result.code.indexOf(`const ${name} =`)).split('\n')[0]!
      if (written.includes('cxJoin(')) segmented++
      for (let selection = 0; selection < answers * 4; selection++) {
        const flags = FLAGS.map((_, index) => Boolean(selection & (1 << index)))
        const v = ['x', 'y', 'z', 'w'][Math.floor(selection / answers)]
        expect(classesOf(compiled[name]!(...flags, v)), `${name} at ${selection}: ${written}`).toEqual(
          classesOf(runtime[name]!(...flags, v)),
        )
      }
    }
    // Enough of them took the path this is about to say something about it.
    expect(segmented).toBeGreaterThan(10)

    const css = fixture.getStyleSetCss()
    for (const entry of result.folded) {
      for (const className of entry.classNames) {
        for (const selector of selectorsFor(className)) expect(css).toContain(selector)
      }
    }
  })
})
