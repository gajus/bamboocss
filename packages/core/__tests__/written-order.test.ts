import { createContext } from '@bamboocss/fixture'
import { logger } from '@bamboocss/logger'
import type { Dict } from '@bamboocss/types'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cascadeOrder } from './cascade-oracle'
import { sublayersOf } from './sublayer-keys'

/**
 * Conditions the sorter ranks alike — `_dark` and `&[data-active]`, neither requiring a state —
 * are ordered by the style objects that write both, each for the property it writes: the one
 * written later wins, as it would in a stylesheet written by hand.
 *
 * They used to be ordered by whichever the build met first, so a call anywhere writing both
 * decided for every other, whatever property it set.
 */

/** The sheet for these files' style objects, each read as its file, in this inventory order. */
const sheetOf = (files: Array<[path: string, styles: Dict[]]>, arrival = files.map(([path]) => path)) => {
  const ctx = createContext() as any
  ctx.encoder.reconcileFileOwnerOrder(
    'extract',
    files.map(([path]) => path),
  )
  for (const path of arrival) {
    const [, styles] = files.find(([file]) => file === path)!
    ctx.encoder.withOwner('extract', path, () => styles.forEach((style) => ctx.encoder.processAtomic(style)))
  }
  const sheet = ctx.createSheet()
  ctx.appendParserCss(sheet)
  return { ctx, css: ctx.getCss(sheet) as string }
}

/** Where every rule writing `property` applies, the one that wins. */
const winner = (css: string, property: string) => cascadeOrder(css)[property]!.at(-1)

const recipe = { _dark: { color: 'white' }, '&[data-active]': { color: 'red' } }
const other = { '&[data-active]': { fontWeight: 'bold' }, _dark: { fontWeight: 'normal' } }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('conditions that rank alike', () => {
  test('keep the order an object wrote them in, whatever another writes for another property', () => {
    for (const files of [
      [
        ['src/a.tsx', [other]],
        ['src/b.tsx', [recipe]],
      ],
      [
        ['src/a.tsx', [recipe]],
        ['src/b.tsx', [other]],
      ],
    ] as Array<Array<[string, Dict[]]>>) {
      const { css } = sheetOf(files)

      expect(winner(css, 'color')).toContain('c_red')
      expect(winner(css, 'font-weight')).toContain('fw_normal')
    }
  })

  test('and for the same property, when the values differ', () => {
    const blueFirst = { '&[data-active]': { color: 'blue' }, _dark: { color: 'gray' } }
    const { css } = sheetOf([
      ['src/a.tsx', [blueFirst]],
      ['src/b.tsx', [recipe]],
    ])
    const ranking = cascadeOrder(css).color!.map((selector) => selector.match(/c_(\w+)/)?.[1])

    // Each object's later declaration ranks above its earlier one.
    expect(ranking.lastIndexOf('gray')).toBeGreaterThan(ranking.indexOf('blue'))
    expect(ranking.lastIndexOf('red')).toBeGreaterThan(ranking.lastIndexOf('white'))
  })

  test('and between important declarations, which share one layer', () => {
    const files: Array<[string, Dict[]]> = [
      ['src/a.tsx', [{ '&[data-active]': { color: 'blue!' }, _dark: { color: 'gray!' } }]],
      ['src/b.tsx', [{ _dark: { color: 'gray!' }, '&[data-active]': { color: 'red!' } }]],
    ]
    for (const read of [files, files.toReversed()]) {
      const ranking = cascadeOrder(sheetOf(read).css).color!.map((selector) => selector.match(/c_(\w+)/)?.[1])

      expect([...new Set(ranking)]).toEqual(['blue', 'gray', 'red'])
    }
  })

  test('share one sublayer where objects order them both ways, and keep their own otherwise', () => {
    // `_dark` writes four selectors, and `&[data-active]` one.
    const alone = sublayersOf(() => sheetOf([['src/a.tsx', [recipe]]]))
    expect(alone.map(({ name, selectors }) => [name, selectors.length])).toEqual([
      ['s020-p3000', 4],
      ['s020-p3000', 1],
    ])

    const both = sublayersOf(() =>
      sheetOf([
        ['src/a.tsx', [other]],
        ['src/b.tsx', [recipe]],
      ]),
    )
    // Both objects' rules, a value each under each condition, in one.
    expect(both.map(({ name, selectors }) => [name, selectors.length])).toEqual([['s020-p3000', 10]])
  })

  test('the same two declarations written in both orders keep one order, the same in every build, said once', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const reversed = { '&[data-active]': { color: 'red' }, _dark: { color: 'white' } }
    const { ctx, css } = sheetOf([
      ['src/a.tsx', [recipe]],
      ['src/b.tsx', [reversed]],
    ])

    expect(winner(css, 'color')).toContain('c_red')
    expect(warn.mock.calls.filter(([scope]) => scope === 'sheet:order')).toMatchInlineSnapshot(`
      [
        [
          "sheet:order",
          "\`_gtEApe:dark:c_white\` and \`_1IuQAG:[&[data-active]]:c_red\` set one property under conditions that rank alike, and are written in both orders: \`src/a.tsx\` writes \`_gtEApe:dark:c_white\` first, \`src/b.tsx\` writes \`_1IuQAG:[&[data-active]]:c_red\` first. One stylesheet can keep only one order, so where both apply \`_1IuQAG:[&[data-active]]:c_red\` wins. To choose, nest one condition inside the other.",
        ],
      ]
    `)

    // A second sheet from the same context says nothing new.
    const sheet = ctx.createSheet()
    ctx.appendParserCss(sheet)
    ctx.getCss(sheet)
    expect(warn.mock.calls.filter(([scope]) => scope === 'sheet:order')).toHaveLength(1)
  })

  test('orders that contradict through a third declaration keep all but one, and say which', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const { css } = sheetOf([
      ['src/a.tsx', [{ _dark: { color: 'white' }, '&[data-active]': { color: 'red' } }]],
      ['src/b.tsx', [{ '&[data-active]': { color: 'red' }, '&[data-open]': { color: 'blue' } }]],
      ['src/c.tsx', [{ '&[data-open]': { color: 'blue' }, _dark: { color: 'white' } }]],
    ])
    const ranking = cascadeOrder(css).color!.map((selector) => selector.match(/c_(\w+)/)?.[1])

    // a and b keep theirs; c, closing the circle, cannot.
    expect(ranking.lastIndexOf('red')).toBeGreaterThan(ranking.lastIndexOf('white'))
    expect(ranking.lastIndexOf('blue')).toBeGreaterThan(ranking.lastIndexOf('red'))
    expect(warn.mock.calls.filter(([scope]) => scope === 'sheet:order').map(([, message]) => message))
      .toMatchInlineSnapshot(`
        [
          "\`_gtEApe:dark:c_white\` and \`_CMFrxa:[&[data-open]]:c_blue\` set one property under conditions that rank alike, and are written in both orders: the order others write puts \`_gtEApe:dark:c_white\` first, \`src/c.tsx\` writes \`_CMFrxa:[&[data-open]]:c_blue\` first. One stylesheet can keep only one order, so where both apply \`_CMFrxa:[&[data-open]]:c_blue\` wins. To choose, nest one condition inside the other.",
        ]
      `)
  })

  test('written in both orders with one value, there is nothing to choose and nothing said', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const same = { _dark: { color: 'white' }, '&[data-active]': { color: 'white' } }
    const reversed = { '&[data-active]': { color: 'white' }, _dark: { color: 'white' } }
    sheetOf([
      ['src/a.tsx', [same]],
      ['src/b.tsx', [reversed]],
    ])

    expect(warn.mock.calls.filter(([scope]) => scope === 'sheet:order')).toHaveLength(0)
  })

  test('a file read again without the object no longer orders the others', () => {
    const ctx = createContext() as any
    ctx.encoder.reconcileFileOwnerOrder('extract', ['src/a.tsx', 'src/b.tsx'])
    ctx.encoder.withOwner('extract', 'src/a.tsx', () => ctx.encoder.processAtomic(other))
    ctx.encoder.withOwner('extract', 'src/b.tsx', () => ctx.encoder.processAtomic(recipe))
    ctx.encoder.withOwner('extract', 'src/a.tsx', () => ctx.encoder.processAtomic({ fontWeight: 'bold' }))

    const sheet = ctx.createSheet()
    ctx.appendParserCss(sheet)
    let css = ''
    const sublayers = sublayersOf(() => (css = ctx.getCss(sheet) as string))

    // `other` is gone, so the two conditions keep a sublayer each.
    expect(sublayers.map(({ name }) => name)).toEqual(['s010-p3000', 's020-p3000', 's020-p3000'])
    expect(winner(css, 'color')).toContain('c_red')
  })

  test('is decided by the inventory, not by the order files arrive in', () => {
    const files: Array<[string, Dict[]]> = [
      ['src/a.tsx', [other]],
      ['src/b.tsx', [recipe]],
      ['src/c.tsx', [{ '&[data-active]': { color: 'blue' }, _dark: { color: 'gray' } }]],
    ]
    const expected = sheetOf(files).css
    for (const arrival of [
      ['src/c.tsx', 'src/b.tsx', 'src/a.tsx'],
      ['src/b.tsx', 'src/c.tsx', 'src/a.tsx'],
    ]) {
      expect(sheetOf(files, arrival).css, arrival.join(', ')).toBe(expected)
    }
  })
})

/**
 * A build info file, `bamboo ship`'s output, carries the orders its style objects wrote. It
 * carried only their atoms, so a build restoring it ordered the dump's tied conditions by
 * whichever it met first: a file of the consuming project writing both decided for the library.
 */
describe('a build info file', () => {
  const shipped = () => {
    const library = createContext() as any
    library.encoder.reconcileFileOwnerOrder('extract', ['lib/button.tsx'])
    library.encoder.withOwner('extract', 'lib/button.tsx', () => library.encoder.processAtomic(recipe))
    return JSON.parse(JSON.stringify(library.encoder.toJSON()))
  }

  test('keeps the order its style objects wrote, where it is restored', () => {
    const ctx = createContext() as any
    ctx.encoder.reconcileFileOwnerOrder('extract', ['src/a.tsx'])
    ctx.encoder.withOwner('extract', 'src/a.tsx', () => ctx.encoder.processAtomic(other))
    ctx.encoder.fromJSON(shipped())
    const sheet = ctx.createSheet()
    ctx.appendParserCss(sheet)
    const css = ctx.getCss(sheet) as string

    expect(winner(css, 'color')).toContain('c_red')
    expect(winner(css, 'font-weight')).toContain('fw_normal')
  })

  test('writes no orders where nothing wrote one', () => {
    const ctx = createContext() as any
    ctx.encoder.withOwner('extract', 'src/a.tsx', () =>
      ctx.encoder.processAtomic({ color: 'red', _dark: { bg: 'blue' } }),
    )

    expect(ctx.encoder.toJSON().styles).not.toHaveProperty('writtenOrders')
  })
})
