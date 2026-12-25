import { describe, expect, test } from 'vitest'
import { compiledRuntimeFor, createFoldFixture } from './fixture'

const head = `import { css, cva, cx } from 'styled-system/css'\n`
const recipes = `
const badge = cva({
  base: { display: 'flex', color: 'gray.700' },
  variants: { tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' } } },
  defaultVariants: { tone: 'quiet' }
})
const chip = cva({ variants: { size: { sm: { padding: '2' }, md: { padding: '4', color: 'blue.500' } } } })
`
const dictionary = `
const base = css({ display: 'flex', color: 'gray.700' })
const tones = {
  quiet: css({ color: 'gray.500', gap: '2' }),
  loud: css({ color: 'red.500', gap: '4' })
}
`
const compile = (source: string, prefix = '') => {
  const fixture = createFoldFixture({ prefix })
  const runtime = compiledRuntimeFor(prefix)
  const result = fixture.foldInline(head + source)
  const sorted = (value: string) => value.split(' ').filter(Boolean).sort()
  const pick = new Function(
    'cvaMap',
    'cx',
    result.code.replace(/^import .*$/gm, '').replaceAll('export const ', 'const ') + '\nreturn pick',
  )(runtime.cvaMap, runtime.cx) as (...args: unknown[]) => string
  return { ...result, pick, sorted, runtime, css: fixture.runtimeCss }
}

describe('cx over finite lookups', () => {
  test.each([
    'cx(badge({tone}),chip({size}))',
    'cx(badge({tone}), tones[key], css({padding:"4"}))',
    'cx(tones[key], flag && chip({size}))',
    'cx([badge({tone}), [chip({size})]])',
    'cx(badge({tone}),chip({size}),badge({tone}),chip({size}))',
    'cx(flag ? badge({tone}) : chip({size}))',
  ])('rejects component composition in %s', (expression) => {
    const result = createFoldFixture().foldInline(
      head + recipes + dictionary + `export const pick = (tone, size, key, flag) => ${expression}`,
    )
    expect(result.skipped).toContainEqual(expect.objectContaining({ reason: 'recipe-composition' }))
  })

  test('computed style access reads the key once, with a missing-key fallback', () => {
    const { code, pick, sorted, runtime, css } = compile(
      dictionary + `export const pick = (key) => cx(base, tones[key])`,
    )
    expect(code).not.toContain('cx(')
    let reads = 0
    const base = css({ display: 'flex', color: 'gray.700' })
    const loud = css({ color: 'red.500', gap: '4' })
    expect(
      sorted(
        pick({
          toString() {
            reads++
            return 'loud'
          },
        }),
      ),
    ).toEqual(sorted(runtime.cx(base, loud)))
    expect(reads).toBe(1)
    for (const key of ['missing', undefined, null, 'constructor', 'toString', '__proto__', Symbol()])
      expect(sorted(pick(key))).toEqual(sorted(base))
  })
  test('computed keys retain JavaScript property semantics and later keys override earlier ones', () => {
    const { pick, code, sorted, css } = compile(`
      const choices = { undefined: css({ color: 'red.500' }), null: css({ color: 'gray.500' }), 1: css({ color: 'blue.500' }) }
      export const pick = (a, b) => cx(choices[a], choices[b])
    `)
    expect(code).not.toContain('cx(')
    expect(sorted(pick(null, undefined))).toEqual(sorted(css({ color: 'red.500' })))
    expect(sorted(pick(1, 'unknown'))).toEqual(sorted(css({ color: 'blue.500' })))
    expect(pick('missing', 'missing')).toBe('')
  })

  test.each(['tones.quiet = other', 'use(tones)', 'const alias = tones', 'use(tones[key])'])(
    'declines a dictionary with an unproven use: %s',
    (extra) => {
      const result = createFoldFixture().foldInline(
        head +
          dictionary +
          extra +
          `
        export const A = key => <div className={cx(base, tones[key])} />`,
      )
      expect(result.code).toContain('cx(base, tones[key])')
      expect(result.code).not.toContain('cxCompound')
    },
  )

  test('a forwarded class keeps every possible selection mergeable', () => {
    const { pick, sorted, code, css } = compile(
      dictionary +
        `
      export const pick = (key, extra) => cx(base, tones[key], extra)
    `,
    )
    expect(code).toContain('cx(base, tones[key], extra)')
    expect(sorted(pick('loud', css({ color: 'blue.500' })))).toEqual(
      sorted(css({ display: 'flex', gap: '4', color: 'blue.500' })),
    )
  })

  test('a dictionary with a non-style value is not a finite style selection', () => {
    const { code, pick } = compile(`
      const tones = { primary: css({ color: 'red.500', padding: '1' }), extra: 'external' }
      export const pick = key => cx(css({ padding: '4' }), tones[key])
    `)
    expect(code).toContain('cx(')
    expect(pick('extra')).toContain('external')
  })

  test('large dictionaries keep runtime composition', () => {
    const keys = Array.from({ length: 32 }, (_, i) => `v${i}: css({ padding: '1', color: 'red.500' })`)
    const { code } = createFoldFixture().foldInline(
      head +
        `
      const tones = { ${keys.join(',')} }
      export const A = key => <div className={cx(css({ padding: '4' }), tones[key])} />
    `,
    )
    expect(code).toContain('cx(')
  })
})

describe('a lookup no product composes', () => {
  test('is composed around, as an argument the fold cannot read', () => {
    const { code, pick, sorted, runtime, css } = compile(
      dictionary +
        `
      const other = css({ color: 'blue.500' })
      export const pick = (open, key) => cx(base, open && other, tones[key])
    `,
    )
    // As before a lookup composed: the others are written out, and the lookup joined at runtime.
    expect(code).toContain(', tones[key])')
    expect(code).not.toContain('cx(base,')
    for (const open of [false, true]) {
      for (const key of ['quiet', 'loud', 'missing']) {
        const tone =
          key === 'quiet'
            ? css({ color: 'gray.500', gap: '2' })
            : key === 'loud'
              ? css({ color: 'red.500', gap: '4' })
              : ''
        const expected = runtime.cx(
          css({ display: 'flex', color: 'gray.700' }),
          open && css({ color: 'blue.500' }),
          tone,
        )
        expect(sorted(pick(open, key))).toEqual(sorted(expected))
      }
    }
  })

  test('reports an entry it cannot write once, at the entry', () => {
    const result = createFoldFixture().foldInline(
      head +
        `
      const base = css({ display: 'flex' })
      const tones = { quiet: css({ color: 'gray.500' }), loud: css({ color: '' }) }
      export const A = key => <div className={cx(base, tones[key])} />`,
    )
    expect(result.skipped.map(({ name, reason }) => `${name}: ${reason}`)).toEqual(['css: empty-value'])
  })

  test('reports an entry written in a retired form at the entry, with its fix', () => {
    const result = createFoldFixture().foldInline(
      head +
        `
      const base = css({ display: 'flex' })
      const tones = { quiet: css({ color: '{colors.red.300}' }), loud: css({ color: 'red.500' }) }
      export const A = key => <div className={cx(base, tones[key])} />`,
    )
    expect(result.skipped.map(({ name, reason }) => `${name}: ${reason}`)).toEqual(['css: dynamic'])
    expect(result.skipped[0]!.detail).toContain('token(colors.red.300)')
  })

  test.each(['bind', 'call', 'apply'])('leaves cx.%s to the runtime', (method) => {
    const args = method === 'apply' ? `null, [base, tones[key]]` : `null, base, tones[key]`
    const { code } = createFoldFixture().foldInline(
      head +
        dictionary +
        `
      export const A = key => <div className={cx.${method}(${args})} />
      export const B = () => <div className={cx.${method}(${method === 'apply' ? 'null, [base]' : 'null, base'})} />`,
    )
    expect(code).toContain(`cx.${method}(${args})`)
    expect(code).toContain(`cx.${method}(${method === 'apply' ? 'null, [base]' : 'null, base'})`)
  })

  test('reads a numeric key as JavaScript names it', () => {
    const { pick, sorted, runtime, css } = compile(`
      const tones = { 1e21: css({ color: 'red.500' }), 2: css({ color: 'blue.500' }) }
      export const pick = (key) => cx(css({ padding: '4' }), tones[key], tones['1e+21'])
    `)
    const red = css({ color: 'red.500' })
    expect(sorted(pick('2'))).toEqual(sorted(runtime.cx(css({ padding: '4' }), css({ color: 'blue.500' }), red)))
    expect(sorted(pick('1e+21'))).toEqual(sorted(runtime.cx(css({ padding: '4' }), red, red)))
  })

  test('reports only the atoms a composed lookup can put on an element', () => {
    const result = createFoldFixture().foldInline(
      head + dictionary + `export const A = key => <div className={cx(base, tones[key])} />`,
    )
    const inputs = result.folded.filter((entry) => entry.name === 'css')
    expect(inputs).toHaveLength(3)
    for (const input of inputs) {
      expect(input.className.split(' ')).toHaveLength(2)
      expect(input.classNames).toEqual([])
    }
    expect(result.folded.find((entry) => entry.name === 'cx')?.classNames).toHaveLength(6)
  })
})
