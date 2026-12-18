import { describe, expect, test } from 'vitest'
import { parseCompoundEntry } from '../src/compound-class'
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
  const result = fixture.foldCompound(head + source)
  const atoms = new Map(
    result.compounds?.map((entry) => {
      const parsed = parseCompoundEntry(entry)
      return [parsed.name, parsed.atoms]
    }),
  )
  const expand = (value: string) =>
    value
      .split(' ')
      .filter(Boolean)
      .flatMap((name) => atoms.get(name) ?? [name])
      .sort()
  const pick = new Function(
    'cvaMap',
    'cx',
    '__bambooCompound',
    result.code.replace(/^import .*$/gm, '').replaceAll('export const ', 'const ') + '\nreturn pick',
  )(runtime.cvaMap, runtime.cx, runtime.cxCompound) as (...args: unknown[]) => string
  return { ...result, pick, expand, runtime, css: fixture.runtimeCss }
}

describe('cx over finite lookups', () => {
  test('two recipes keep defaults, misses and later overrides', () => {
    const { code, pick, expand, runtime, css } = compile(
      recipes + `export const pick = (tone, size) => cx(badge({ tone }), chip({ size }))`,
      'demo',
    )
    expect(code).not.toContain('cx(')
    for (const tone of [undefined, null, 'quiet', 'loud', 'unknown']) {
      for (const size of [undefined, null, 'sm', 'md', 'unknown']) {
        const color = tone === 'loud' ? 'red.500' : tone === undefined || tone === 'quiet' ? 'gray.500' : 'gray.700'
        const a = css({ display: 'flex', color })
        const b = size === 'sm' ? css({ padding: '2' }) : size === 'md' ? css({ padding: '4', color: 'blue.500' }) : ''
        expect(expand(pick(tone, size))).toEqual(expand(runtime.cx(a, b)))
      }
    }
  })
  test('computed style access reads the key once, with a missing-key fallback', () => {
    const { code, pick, expand, runtime, css } = compile(
      dictionary + `export const pick = (key) => cx(base, tones[key])`,
    )
    expect(code).not.toContain('cx(')
    let reads = 0
    const base = css({ display: 'flex', color: 'gray.700' })
    const loud = css({ color: 'red.500', gap: '4' })
    expect(
      expand(
        pick({
          toString() {
            reads++
            return 'loud'
          },
        }),
      ),
    ).toEqual(expand(runtime.cx(base, loud)))
    expect(reads).toBe(1)
    for (const key of ['missing', undefined, null, 'constructor', 'toString', '__proto__', Symbol()])
      expect(expand(pick(key))).toEqual(expand(base))
  })
  test('evaluates each recipe and coerces its selector before evaluating the next one', () => {
    const { pick, code } = compile(
      recipes +
        `
      export const pick = read => cx(badge({ tone: read('tone') }), chip({ size: read('size') }))
    `,
    )
    expect(code).not.toContain('cx(')
    const seen: string[] = []
    pick((key: string) => {
      seen.push(key)
      return {
        toString() {
          seen.push('coerce ' + key)
          return key === 'tone' ? 'quiet' : 'sm'
        },
      }
    })
    expect(seen).toEqual(['tone', 'coerce tone', 'size', 'coerce size'])
  })

  test('combines a recipe, a computed property and a static override in order', () => {
    const { pick, code, expand, runtime, css } = compile(
      recipes +
        dictionary +
        `
      export const pick = (tone, size) => cx(chip({ size }), tones[tone], css({ padding: '1' }))
    `,
    )
    expect(code).not.toContain('cx(')
    expect(expand(pick('quiet', 'md'))).toEqual(
      expand(
        runtime.cx(
          css({ padding: '4', color: 'blue.500' }),
          css({ color: 'gray.500', gap: '2' }),
          css({ padding: '1' }),
        ),
      ),
    )
    expect(expand(pick('unknown', 'md'))).toEqual(expand(css({ padding: '1', color: 'blue.500' })))
  })

  test('computed keys retain JavaScript property semantics and later keys override earlier ones', () => {
    const { pick, code, expand, css } = compile(`
      const choices = { undefined: css({ color: 'red.500' }), null: css({ color: 'gray.500' }), 1: css({ color: 'blue.500' }) }
      export const pick = (a, b) => cx(choices[a], choices[b])
    `)
    expect(code).not.toContain('cx(')
    expect(expand(pick(null, undefined))).toEqual(expand(css({ color: 'red.500' })))
    expect(expand(pick(1, 'unknown'))).toEqual(expand(css({ color: 'blue.500' })))
    expect(pick('missing', 'missing')).toBe('')
  })

  test('element-only selections do not register the inputs or outputs', () => {
    const { code, mergeable, skipped } = createFoldFixture().foldCompound(
      head +
        recipes +
        dictionary +
        `
      export const A = ({ tone, size }) => <div className={cx(badge({tone}), chip({size}))}>
        <b className={cx(base, tones[tone])} />
      </div>
    `,
    )
    expect(skipped).toEqual([])
    expect(code).not.toContain('cx(')
    expect(mergeable).toBeUndefined()
  })

  test('keeps a runtime join above the combination limit, including the rules for its inputs', () => {
    const result = createFoldFixture().foldCompound(
      head +
        recipes +
        `
      export const A = (a,b,c,d) => <div className={cx(badge({ tone:a }),chip({size:b}),badge({tone:c}),chip({size:d}))} />
    `,
    )
    expect(result.code).toContain('cx(cvaMap(')
    expect(result.joinGroups?.length).toBeGreaterThan(0)
    expect(result.mergeable?.length).toBeGreaterThan(0)
  })

  test.each(['tones.quiet = other', 'use(tones)', 'const alias = tones', 'use(tones[key])'])(
    'declines a dictionary with an unproven use: %s',
    (extra) => {
      const result = createFoldFixture().foldCompound(
        head +
          dictionary +
          extra +
          `
        export const A = key => <div className={cx(base, tones[key])} />`,
      )
      expect(result.code).toContain('cx(base, tones[key])')
      expect(result.mergeable).toHaveLength(3)
    },
  )

  test('a forwarded class keeps every possible selection mergeable', () => {
    const { pick, expand, code, css, mergeable } = compile(
      dictionary +
        `
      export const pick = (key, extra) => cx(base, tones[key], extra)
    `,
    )
    expect(code).toContain('cx(base, tones[key], extra)')
    expect(mergeable).toHaveLength(3)
    expect(expand(pick('loud', css({ color: 'blue.500' })))).toEqual(
      expand(css({ display: 'flex', gap: '4', color: 'blue.500' })),
    )
  })

  test('a conditional second recipe only evaluates its selector on the chosen branch', () => {
    const { code, pick } = compile(
      recipes +
        `
      export const pick = (on, read) => cx(badge({ tone: 'quiet' }), on && chip({ size: read() }))
    `,
    )
    expect(code).toContain('cx(')
    let reads = 0
    const read = () => {
      reads++
      return 'md'
    }
    pick(false, read)
    expect(reads).toBe(0)
    pick(true, read)
    expect(reads).toBe(1)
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
    const { code, mergeable } = createFoldFixture().foldCompound(
      head +
        `
      const tones = { ${keys.join(',')} }
      export const A = key => <div className={cx(css({ padding: '4' }), tones[key])} />
    `,
    )
    expect(code).toContain('cx(')
    expect(mergeable).toHaveLength(1)
  })
})

describe('a lookup no product composes', () => {
  test('is composed around, as an argument the fold cannot read', () => {
    const { code, pick, expand, runtime, css } = compile(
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
        expect(expand(pick(open, key))).toEqual(expand(expected))
      }
    }
  })

  test('reports an entry it cannot write once, at the entry', () => {
    const result = createFoldFixture().foldCompound(
      head +
        `
      const base = css({ display: 'flex' })
      const tones = { quiet: css({ color: 'gray.500' }), loud: css({ color: '' }) }
      export const A = key => <div className={cx(base, tones[key])} />`,
    )
    expect(result.skipped.map(({ name, reason }) => `${name}: ${reason}`)).toEqual(['css: empty-value'])
  })

  test('reports an entry written in a retired form at the entry, with its fix', () => {
    const result = createFoldFixture().foldCompound(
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
    const { code } = createFoldFixture().foldCompound(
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
    const { pick, expand, runtime, css } = compile(`
      const tones = { 1e21: css({ color: 'red.500' }), 2: css({ color: 'blue.500' }) }
      export const pick = (key) => cx(css({ padding: '4' }), tones[key], tones['1e+21'])
    `)
    const red = css({ color: 'red.500' })
    expect(expand(pick('2'))).toEqual(expand(runtime.cx(css({ padding: '4' }), css({ color: 'blue.500' }), red)))
    expect(expand(pick('1e+21'))).toEqual(expand(runtime.cx(css({ padding: '4' }), red, red)))
  })

  test('gives an entry only a composed lookup reads no class of its own', () => {
    const { code, compounds, classNames } = (() => {
      const result = createFoldFixture().foldCompound(
        head +
          dictionary +
          `
        export const A = key => <div className={cx(base, tones[key])} />`,
      )
      return { ...result, classNames: result.folded.flatMap((entry) => entry.classNames) }
    })()
    const entries = [...code.matchAll(/(?:base = |quiet: |loud: )"([^"]+)"/g)].map(([, name]) => name!)
    expect(entries).toHaveLength(3)
    // Its class is reported only where a combination writes it, as a tone's compound, which the
    // strings holding that tone share; the base's is written by none.
    const strings = [...code.matchAll(/const __bambooLookup\d+ = (\[.*\]);/g)].map(([, table]) => JSON.parse(table!))
    const written = new Set(strings.at(-1)!.flatMap((leaf: string) => leaf.split(' ')))
    expect(written.has(entries[0]!)).toBe(false)
    for (const name of entries) {
      expect(classNames.includes(name), name).toBe(written.has(name))
      expect(compounds?.map((entry) => parseCompoundEntry(entry).name).includes(name), name).toBe(written.has(name))
    }
  })
})
