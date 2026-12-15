import { createContext } from '@bamboocss/fixture'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
// Source rather than the package entry, which does not export it: see token-runtime-parity.test.ts.
import { generateTokenJs } from '../../generator/src/artifacts/js/token'
import { foldSource } from '../src/fold'
import { createRuntimeCss } from '../src/runtime-css'
import { createStaticStyleSetCompiler } from '../src/style-set'
import { createFoldFixture, FILE_PATH } from './fixture'

/**
 * `token()` is the one fold that does not produce a class.
 *
 * It resolves to a CSS *value* — the token's variable reference, for every token. That is
 * what makes it trivially foldable: there is no condition to read and no non-string case,
 * so the only risk left is confusing it with `token.value()`, which is covered below.
 */
describe('fold: token()', () => {
  test('a base token folds to its variable reference', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const red = token('colors.red.300')
    `)

    expect(result.code).toContain('export const red = "var(--colors-red-300)"')
    expect(result.folded).toHaveLength(1)
    expect(result.folded[0]!.kind).toBe('value')
    expect(result.folded[0]!.value).toBe('var(--colors-red-300)')
    // The literal `token.value()` would give for the same path.
    expect(result.code).not.toContain('#fca5a5')
  })

  /**
   * A negative token has no variable of its own — its `varRef` names the *positive*
   * counterpart, and the negation survives only in the value. Folding the bare `varRef` here
   * would turn a negative margin into a positive one, in source that still reads correctly.
   */
  test('a negative token keeps its sign', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const gutter = token('spacing.-4')
    `)

    expect(result.folded[0]!.value).toBe('calc(var(--spacing-4) * -1)')
    expect(result.code).toContain('calc(var(--spacing-4) * -1)')
  })

  test('a semantic token folds to its variable reference, not to either branch', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const brand = token('colors.primary')
    `)

    // `colors.primary` is `{ base: 'token(colors.red.500)', _dark: 'token(colors.red.400)' }`. Both
    // branch values would be wrong here: the token has to stay a variable so the cascade
    // keeps choosing between them.
    expect(result.folded).toHaveLength(1)
    expect(result.folded[0]!.value).toMatch(/^var\(--/)
    expect(result.code).not.toContain('#ef4444')
  })

  test('a token fold reports no class, so nothing looks for a rule behind it', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const red = token('colors.red.300')
    `)

    expect(result.folded[0]!.className).toBe('')
    expect(result.folded[0]!.classNames).toEqual([])
  })

  test('a resolving token drops an inert extra argument', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const red = token('colors.red.300', 'rebeccapurple')
    `)

    expect(result.code).toContain('export const red = "var(--colors-red-300)"')
    expect(result.code).not.toContain('rebeccapurple')
  })

  test('an aliased import folds under the name the file gave it', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token as t } from 'styled-system/tokens'
      export const red = t('colors.red.300')
    `)

    // Which binding the call reaches is `calleeRootName`'s question, and the import scan
    // has already answered it. Asking the *callee* to spell `token` as well would decline
    // every aliased import, which is a rename away from any project that has one.
    expect(result.code).toContain('export const red = "var(--colors-red-300)"')
    expect(result.folded).toHaveLength(1)
  })

  test('a namespace import folds', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import * as tokens from 'styled-system/tokens'
      export const red = tokens.token('colors.red.300')
    `)

    expect(result.folded[0]?.value).toBe('var(--colors-red-300)')
  })

  /**
   * `token.var` was an alias of `token()` and is gone. Nothing may fold it — the property does
   * not exist at runtime, so a fold would put a value in the bundle for a call that throws.
   */
  test.each([
    ['a bare call', `import { token } from 'styled-system/tokens'\nexport const a = token.var('colors.red.300')`],
    [
      'an aliased import',
      `import { token as t } from 'styled-system/tokens'\nexport const a = t.var('colors.red.300')`,
    ],
    [
      'a namespace import',
      `import * as ds from 'styled-system/tokens'\nexport const a = ds.token.var('colors.red.300')`,
    ],
  ])('the removed .var alias folds nothing — %s', (_label, code) => {
    const { fold } = createFoldFixture()
    const result = fold(code)

    expect(result.code).toBe(code)
    expect(result.folded).toHaveLength(0)
  })

  // Through `.value`, which is the only side that can now produce a quote: a variable
  // reference never contains one.
  test('a value containing quotes survives as a string literal', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const mono = token.value('fonts.mono')
    `)

    // The font stack quotes its multi-word families. Splicing it in unescaped would end
    // the string literal early and produce source that does not parse.
    const [call] = result.folded
    expect(call!.value).toContain('"Courier New"')
    expect(result.code).toContain(JSON.stringify(call!.value))

    const reparsed = createFoldFixture().fold(result.code)
    expect(reparsed.code).toBe(result.code)
  })

  // The stylesheet reads the value out of the config, so the call goes with the declaration the
  // fold erases. Rewritten in place, it was an edit the erasure collided with, and the
  // declaration stayed behind, reported as `cva — runtime-binding`.
  test('a call inside a recipe config is erased with the declaration', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldStrict(`
      import { cva } from 'styled-system/css'
      import { token } from 'styled-system/tokens'
      const badge = cva({ base: { outline: \`2px solid \${token('colors.blue.300')}\` } })
      export const cls = badge()
    `)

    expect(result.code).toContain('const badge = undefined')
    expect(result.skipped).toEqual([expect.objectContaining({ name: 'token', reason: 'overlapping' })])
    expect(fixture.getStyleSetCss()).toContain('outline: 2px solid var(--colors-blue-300)')
  })
})

/**
 * Every shape that must come back untouched. A `token()` that folds when it should not is
 * worse than one that never folds: it bakes a value into source that the runtime would
 * have resolved differently, or never resolved at all.
 */
describe('fold: token() declines', () => {
  const cases: Array<{ name: string; reason: string; code: string }> = [
    {
      name: 'a path that is not a literal',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const pick = (name) => token(name)
      `,
    },
    {
      // The dangerous shape, and the reason the path is required to be one *resolved*
      // literal rather than merely a string somewhere in `data`. A conditional argument
      // boxes every branch, so reading the first would pick one and delete the condition
      // that chose between them — a wrong value with nothing left to show it was wrong.
      name: 'a ternary path, where every branch is resolvable',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const pick = (dark) => token(dark ? 'colors.red.300' : 'colors.red.400')
      `,
    },
    {
      name: 'a defaulted path, where the left side decides',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const pick = (chosen) => token(chosen || 'colors.red.300')
      `,
    },
    {
      name: 'a guarded path, which is falsy when the guard fails',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const pick = (flag) => token(flag && 'colors.red.300')
      `,
    },
    {
      name: 'a path naming no token',
      reason: 'unresolved-token',
      code: `
        import { token } from 'styled-system/tokens'
        export const nope = token('colors.does.not.exist', 'rebeccapurple')
      `,
    },
    {
      // `token(path, compute())` evaluates `compute()` before the call, so folding the
      // call away also deletes whatever that did.
      name: 'a fallback that could run something',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const red = token('colors.red.300', compute())
      `,
    },
    {
      name: 'a fallback that reads a property',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const red = token('colors.red.300', theme.fallback)
      `,
    },
    {
      name: 'a local binding shadowing the import',
      reason: 'not-imported',
      code: `
        import { token } from 'styled-system/tokens'
        export const make = (token) => token('colors.red.300')
      `,
    },
    {
      name: 'a same-named function from somewhere else',
      reason: 'not-imported',
      code: `
        import { token } from '@acme/design'
        export const red = token('colors.red.300')
      `,
    },
  ]

  for (const { name, reason, code } of cases) {
    test(name, () => {
      const { fold } = createFoldFixture()
      const result = fold(code)

      expect(result.code, name).toBe(code)
      expect(result.folded, name).toHaveLength(0)

      // `not-imported` for a foreign module is reached only when the parser recorded the
      // call at all; a module bamboo does not own may produce no entry to decline.
      if (result.skipped.length) {
        expect(
          result.skipped.map((entry) => entry.reason),
          name,
        ).toContain(reason)
      }
    })
  }
})

/**
 * A call the fold declines for naming no token fails a build, and the failure said only
 * `token() — unresolved-token`. It says what the build says of it now, path suggested and all.
 */
describe('fold: a path naming no token', () => {
  test('is declined with the build’s own sentence for it', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const nope = token('red.300')
    `)

    expect(result.skipped).toContainEqual(
      expect.objectContaining({
        reason: 'unresolved-token',
        detail: expect.stringMatching(
          /^`token\('red\.300'\)` names no token\. .*Did you mean `token\('colors\.red\.300'\)`\?$/,
        ),
      }),
    )
  })
})

/**
 * A `token.value()` of a number returns the number, and compiles to it. Standing alone it failed the
 * compile as `token() — unresolved-token`, a token that exists, with nothing said: the compiler
 * wrote string literals only. The default preset's `zIndex` tokens are numbers, and `token.value()`
 * is how one reaches what takes a number, a dialog's `zIndex` prop.
 */
describe('fold: a token.value() of a number', () => {
  const config = {
    theme: { extend: { tokens: { zIndex: { half: { value: 0.5 }, deep: { value: -2.5 }, huge: { value: 1e21 } } } } },
  }
  const fixture = createFoldFixture(config)
  const head = `import { token } from 'styled-system/tokens'\n`

  /** The generated runtime's `token`, as the module would have called it. */
  const generated = JSON.parse(generateTokenJs(fixture.ctx).js.match(/const tokens = (\{[\s\S]*?\n\})/)![1]!) as Record<
    string,
    { value: unknown; variable: string }
  >
  const runtime = Object.assign((path: string) => generated[path]?.variable, {
    value: (path: string) => generated[path]?.value,
  })
  /** What a compiled module is run with: nothing may be left to call it. */
  const gone = Object.assign(
    () => {
      throw new Error('token() was called')
    },
    {
      value: () => {
        throw new Error('token.value() was called')
      },
    },
  )
  const run = (body: string, token: unknown) => new Function('token', `${body}\nreturn result`)(token)

  /** Each place a call may stand, as a module setting `result`; `PATH` is the path. */
  const shapes: Array<[string, string]> = [
    ['alone', `const result = token.value(PATH)`],
    ['a method called on it', `const result = token.value(PATH).toFixed(1)`],
    ['an optional call on it', `const result = token.value(PATH)?.toString()`],
    ['a member read on the next line', `const result = token.value(PATH)\n  .toString()`],
    ['the base of `**`', `const result = token.value(PATH) ** 2`],
    ['negated', `const result = -token.value(PATH)`],
    ['after a minus, unspaced', `const result = 1-token.value(PATH)`],
    ['before `in`, unspaced', `const result = token.value(PATH)in [0]`],
    ['`typeof`', `const result = typeof token.value(PATH)`],
    ['a template', 'const result = `${token.value(PATH)}px`'],
    ['an arrow body', `const result = (() => token.value(PATH))()`],
    ['defaulted', `const result = token.value(PATH) ?? 5`],
    // `(` or `-` opening the statement would call `record` on the line before.
    [
      'first in a statement after a line with no semicolon',
      [
        `const calls = []`,
        `const record = (value) => (calls.push(value), 0)`,
        `const unused = record`,
        `token.value(PATH).toFixed()`,
        `token.value(PATH) && record(1)`,
        `const result = calls`,
      ].join('\n'),
    ],
    // A `;` before it would be the body, and the rest run whatever the test.
    ['first in an `if` body', `let result = 0\nif (result !== 0) token.value(PATH) < 1 && (result = 1)`],
  ]
  const paths = ['zIndex.modal', 'zIndex.hide', 'zIndex.base', 'zIndex.half', 'zIndex.deep', 'zIndex.huge']

  test.each(shapes.flatMap(([label, body]) => paths.map((path) => [label, path, body] as const)))(
    'compiles to what the runtime returns: %s, %s',
    (_label, path, body) => {
      const source = body.replaceAll('PATH', `'${path}'`)
      const result = fixture.foldStrict(`${head}${source}`)

      expect(result.skipped).toEqual([])
      expect(run(result.code.slice(head.length), gone)).toEqual(run(source, runtime))
    },
  )

  test('writes the number, parenthesized where it is negative', () => {
    const result = fixture.foldStrict(`${head}
      export const modal = token.value('zIndex.modal')
      export const hidden = token.value('zIndex.hide')
      export const fixed = token.value('zIndex.modal').toFixed()
      const unused = 0
      token.value('zIndex.hide').toFixed()
    `)

    expect(result.code).toContain(`export const modal = 1400\n`)
    expect(result.code).toContain(`export const hidden = (-1)\n`)
    expect(result.code).toContain(`export const fixed = 1400 .toFixed()\n`)
    expect(result.code).toContain(`\n      void 0, (-1).toFixed()\n`)
    expect(result.folded.map((call) => [call.kind, call.value])).toEqual([
      ['value', 1400],
      ['value', -1],
      ['value', 1400],
      ['value', -1],
    ])
  })

  /** Inside a style that compiles it goes with the style, whose value the analysis read. */
  test('goes with the style compiled around it', () => {
    const result = fixture.foldStrict(`
      import { css } from 'styled-system/css'
      import { token } from 'styled-system/tokens'
      export const a = css({ zIndex: token.value('zIndex.modal') })
      export const b = css({ zIndex: token.value('zIndex.modal') ?? 1 })
    `)

    expect(result.skipped.map((entry) => entry.reason)).toEqual(['overlapping', 'overlapping'])
    const written = createFoldFixture(config).foldStrict(`
      import { css } from 'styled-system/css'
      export const a = css({ zIndex: 1400 })
    `)
    expect(result.folded.map((call) => call.className)).toEqual([
      written.folded[0]!.className,
      written.folded[0]!.className,
    ])
  })
})

/**
 * A call whose result is tested or defaulted, `token('colors.brand') ?? '#fff'`, is how a path that
 * may name nothing is written now the fallback argument is retired. It returns the token's
 * variable, or `undefined` for a path naming none, from the table the build holds, and the choice
 * goes the way that decides — as extraction already read it. The compiler refused it whatever
 * the token: a choice decided by a call was not one it accepted, and a call naming nothing failed
 * as `unresolved-token` though its author had handled that.
 */
describe('fold: a token() call whose result is tested or defaulted', () => {
  const head = `import { css } from 'styled-system/css'\nimport { token } from 'styled-system/tokens'\n`

  /** The class a style compiles to: what the call under test has to compile to as well. */
  const classOf = (style: string) => createFoldFixture().foldStrict(`${head}export const cls = ${style}`).folded[0]!

  test.each([
    ['a default, where the token exists', `token('colors.red.300') ?? '#fff'`, `token('colors.red.300')`],
    ['a default, where the path names none', `token('colors.brand') ?? '#fff'`, `'#fff'`],
    ['an `||` default', `token('colors.brand') || 'red'`, `'red'`],
    ['an `&&`, where the token exists', `token('colors.red.300') && 'red'`, `'red'`],
    ['a test', `token('colors.brand') ? 'red' : 'blue'`, `'blue'`],
    ['a value lookup', `token.value('colors.brand') ?? '#fff'`, `'#fff'`],
    // The call looks the whole path up; only a value reads an opacity.
    ['a path with an opacity', `token('colors.red.300/50') ?? '#fff'`, `'#fff'`],
  ])('compiles in a style: %s', (_label, color, written) => {
    const result = createFoldFixture().foldStrict(`${head}export const cls = css({ color: ${color} })`)

    expect(result.skipped).toEqual([expect.objectContaining({ name: 'token', reason: 'overlapping' })])
    expect(result.folded).toHaveLength(1)
    expect(result.folded[0]!.className).toBe(classOf(`css({ color: ${written} })`).className)
  })

  test('standing alone, a path naming none compiles to the undefined the call returns', () => {
    const result = createFoldFixture().foldStrict(`${head}
      export const a = token('colors.brand') ?? '#fff'
      export const b = typeof token.value('colors.brand') === 'string'
      export const c = !token('colors.brand')
      export const d = token('colors.brand') === undefined
      export const e = token('colors.red.300') ?? '#fff'
    `)

    expect(result.code).toContain(`export const a = undefined ?? '#fff'`)
    expect(result.code).toContain(`export const b = typeof undefined === 'string'`)
    expect(result.code).toContain(`export const c = !undefined`)
    expect(result.code).toContain(`export const d = undefined === undefined`)
    expect(result.code).toContain(`export const e = "var(--colors-red-300)" ?? '#fff'`)
    expect(result.skipped).toEqual([])
    expect(result.folded.map((call) => [call.kind, call.value])).toEqual([
      ['value', undefined],
      ['value', undefined],
      ['value', undefined],
      ['value', undefined],
      ['value', 'var(--colors-red-300)'],
    ])
  })

  test.each([
    // Used as it is, the call naming nothing is a mistake, and still fails, with its explanation.
    ['a call whose result is used as it is', `css({ color: token('colors.brand') })`, 'unresolved-token'],
    ['the default of another value', `css({ color: shade ?? token('colors.brand') })`, 'unresolved-token'],
    // The path the runtime looks up is the caller's.
    ['a path known only at runtime', `(p: string) => css({ color: token(p) ?? '#fff' })`, 'dynamic'],
    // Compiling the call away would delete what `compute()` does.
    [
      'a trailing argument that could run something',
      `css({ color: token('colors.brand', compute()) ?? '#fff' })`,
      'dynamic',
    ],
  ])('still declines %s', (_label, call, reason) => {
    const result = createFoldFixture().foldStrict(`${head}const shade = undefined\nexport const cls = ${call}`)

    expect(result.skipped).toContainEqual(expect.objectContaining({ name: 'token', reason }))
  })
})

/**
 * `token.value()` is the explicit opt-out — the resolved literal, for the cases where a css
 * variable cannot be resolved.
 *
 * It carries the risk `token()` used to: which of a token's two values it picks depends on
 * the token, since a conditional one has no single literal and still resolves to its `var()`.
 * Telling the two halves apart is what this pins — inlining one as the other swaps a
 * themeable reference for a fixed colour, and no class-name check would catch it.
 */
describe('fold: token.value()', () => {
  test('a base token folds to its literal, not to its reference', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const red = token.value('colors.red.300')
    `)

    expect(result.code).toContain('export const red = "#fca5a5"')
    expect(result.folded).toHaveLength(1)
    expect(result.folded[0]!.kind).toBe('value')
    expect(result.code).not.toContain('var(--colors-red-300)')
  })

  test('the two halves of one entry fold differently in the same module', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const ref = token('colors.red.300')
      export const value = token.value('colors.red.300')
    `)

    expect(result.code).toContain('export const ref = "var(--colors-red-300)"')
    expect(result.code).toContain('export const value = "#fca5a5"')
    expect(result.folded).toHaveLength(2)
  })

  test('a conditional token folds to a reference, having no single literal', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const brand = token.value('colors.primary')
    `)

    // The one case where `.value` agrees with `token()`: neither branch of a conditional
    // token is a truthful answer, so both hand back the variable.
    expect(result.folded[0]!.value).toMatch(/^var\(--/)
    expect(result.code).not.toContain('#ef4444')
  })

  test('an aliased import folds', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token as t } from 'styled-system/tokens'
      export const red = t.value('colors.red.300')
    `)

    expect(result.code).toContain('export const red = "#fca5a5"')
    expect(result.folded).toHaveLength(1)
  })

  test('a namespace import folds', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import * as tokens from 'styled-system/tokens'
      export const red = tokens.token.value('colors.red.300')
    `)

    expect(result.folded[0]?.value).toBe('#fca5a5')
  })

  test('a fold reports no class, so nothing looks for a rule behind it', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { token } from 'styled-system/tokens'
      export const ref = token.value('colors.red.300')
    `)

    expect(result.folded[0]!.className).toBe('')
    expect(result.folded[0]!.classNames).toEqual([])
  })

  const declines: Array<{ name: string; reason: string; code: string }> = [
    {
      name: 'a path that is not a literal',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const pick = (name) => token.value(name)
      `,
    },
    {
      name: 'a ternary path, where every branch is resolvable',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const pick = (dark) => token.value(dark ? 'colors.red.300' : 'colors.red.400')
      `,
    },
    {
      name: 'a path naming no token',
      reason: 'unresolved-token',
      code: `
        import { token } from 'styled-system/tokens'
        export const nope = token.value('colors.does.not.exist', 'var(--fallback)')
      `,
    },
    {
      name: 'a fallback that could run something',
      reason: 'dynamic',
      code: `
        import { token } from 'styled-system/tokens'
        export const ref = token.value('colors.red.300', compute())
      `,
    },
    {
      name: 'a local binding shadowing the import',
      reason: 'not-imported',
      code: `
        import { token } from 'styled-system/tokens'
        export const make = (token) => token.value('colors.red.300')
      `,
    },
    {
      name: 'a same-named function from somewhere else',
      reason: 'not-imported',
      code: `
        import { token } from '@acme/design'
        export const ref = token.value('colors.red.300')
      `,
    },
    {
      // Not our half of the entry, and not a name the token runtime has at all.
      name: 'some other method on the token binding',
      reason: 'unsupported-kind',
      code: `
        import { token } from 'styled-system/tokens'
        export const ref = token.ref('colors.red.300')
      `,
    },
  ]

  for (const { name, reason, code } of declines) {
    test(`declines ${name}`, () => {
      const { fold } = createFoldFixture()
      const result = fold(code)

      expect(result.code, name).toBe(code)
      expect(result.folded, name).toHaveLength(0)

      if (result.skipped.length) {
        expect(
          result.skipped.map((entry) => entry.reason),
          name,
        ).toContain(reason)
      }
    })
  }
})

/**
 * What the token fold costs a module that does not use it.
 *
 * The lookup table is every token in the project, so building it per module would price a
 * whole token table into the overwhelming majority of files that call `token()` zero
 * times. Counted rather than timed, deliberately: a wall-clock threshold fails on a busy
 * machine rather than on a regression, where a count of "how many times was the table
 * built" is exact and runs in CI.
 */
describe('fold: token() table construction', () => {
  /** Wrap `allTokens` so each build of the table is observable. */
  const countingContext = () => {
    const ctx = createContext()
    const real = ctx.tokens.allTokens
    let reads = 0

    Object.defineProperty(ctx.tokens, 'allTokens', {
      configurable: true,
      get() {
        reads++
        return real
      },
    })

    return { ctx, reads: () => reads }
  }

  const foldWith = (ctx: ReturnType<typeof createContext>, code: string, path: string) => {
    const filePath = join(ctx.config.cwd, path)
    const [analysis] = ctx.compileModules([{ filename: filePath, source: code }], { references: false })
    const runtimeCss = createRuntimeCss(ctx)
    foldSource({
      ctx,
      code,
      analysis: analysis!,
      filePath,
      styleCompiler: createStaticStyleSetCompiler(ctx, runtimeCss),
    })
  }

  /**
   * Two tables read `allTokens`: the one the native evaluator resolves `token()` against, and
   * the one the fold writes a token's value from. Each is built once per context. The native
   * one is built on the first analysis whether or not that module calls `token()`, because a
   * value it imports may — so what is pinned is that neither grows with the module count.
   */
  test('modules with no token() call add nothing to the first build', () => {
    const { ctx, reads } = countingContext()
    const plain = (index: number) => `
        import { css } from 'styled-system/css'
        export const cls${index} = css({ color: 'red.300', padding: '4' })
      `

    foldWith(ctx, plain(0), FILE_PATH)
    const first = reads()
    expect(first).toBeLessThanOrEqual(1)

    for (const index of [1, 2, 3]) foldWith(ctx, plain(index), `app/src/plain-${index}.tsx`)
    expect(reads()).toBe(first)
  })

  test('the tables are built once and shared across modules', () => {
    const { ctx, reads } = countingContext()

    for (const index of [0, 1, 2]) {
      foldWith(
        ctx,
        `
          import { token } from 'styled-system/tokens'
          export const red${index} = token('colors.red.300')
        `,
        `app/src/tokens-${index}.tsx`,
      )
    }

    // One native table, one runtime table — for three modules, as for three hundred.
    expect(reads()).toBe(2)
  })
})

describe('fold: token() alongside styles', () => {
  test('a token inside a css() argument is subsumed by the outer fold', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { css } from 'styled-system/css'
      import { token } from 'styled-system/tokens'
      export const cls = css({ color: token('colors.red.300') })
    `)

    // The extractor resolves `token()` while evaluating the style object, so the whole
    // `css()` call already collapses to a class. The token sits inside that span and is
    // declined as overlapping rather than rewritten underneath it — folding both would
    // mean two overwrites of the same range, which magic-string rejects outright.
    expect(result.folded).toHaveLength(1)
    expect(result.folded[0]!.kind).toBe('class')
    expect(result.skipped).toContainEqual(expect.objectContaining({ name: 'token', reason: 'overlapping' }))
  })

  test('a token outside the style pipeline folds on its own', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { css } from 'styled-system/css'
      import { token } from 'styled-system/tokens'
      export const cls = css({ color: 'red.300' })
      export const chart = { grid: token.value('colors.red.300') }
    `)

    // The case `token.value()` exists for: a design token needed somewhere a css variable
    // will not resolve — a canvas, a chart config. Nothing claims that span, so the call
    // collapses to the literal on its own, alongside the class fold above it.
    const value = result.folded.find((entry) => entry.kind === 'value')
    expect(value?.value).toBe('#fca5a5')
    expect(result.code).toContain('{ grid: "#fca5a5" }')
    expect(result.folded.filter((entry) => entry.kind === 'class')).toHaveLength(1)
  })

  test('a token nested in a call that folds whole is left to the outer fold', () => {
    const { fold } = createFoldFixture()
    const result = fold(`
      import { css } from 'styled-system/css'
      import { token } from 'styled-system/tokens'
      export const cls = css({ color: 'red.300', background: token('colors.red.300') })
    `)

    // Whichever way the outer call resolves, the two rewrites must not both apply to
    // overlapping spans — magic-string rejects that outright.
    const overlaps = result.folded.some((a) => result.folded.some((b) => a !== b && a.start < b.end && b.start < a.end))
    expect(overlaps).toBe(false)
  })
})
