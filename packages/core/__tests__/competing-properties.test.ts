import { createRuleProcessor } from '@bamboocss/fixture'
import { logger } from '@bamboocss/logger'
import { getPropertyPriority } from '@bamboocss/shared'
import type { Config, Dict } from '@bamboocss/types'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { propertiesCompete } from '../src/property-overlap'
import { ALIASES, LOGICAL_GROUPS, LONGHANDS, SHORTHANDS } from '../src/property-overlap-data'
import { cascadeEntries, cascadeOrder, compareCascade, type CascadeEntry } from './cascade-oracle'

/**
 * Two properties the sorter ranks alike can set one value: `borderColor` and `borderTop` both set the
 * top border's color. Which of them won used to be which of the two the project wrote later, in any
 * file. It is read off the two declarations now, so it is the same whatever else a project writes.
 */

/** Each side or corner a logical one is where text runs left to right and top to bottom. */
const PHYSICAL: Dict<string> = {
  'block-start': 'top',
  'block-end': 'bottom',
  'inline-start': 'left',
  'inline-end': 'right',
  'start-start': 'top-left',
  'start-end': 'top-right',
  'end-start': 'bottom-left',
  'end-end': 'bottom-right',
}
const LINE_STYLES = ['none', 'dotted', 'dashed', 'solid']
const BORDER = /^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|column-rule|row-rule|rule)$/

/** Each longhand a declaration sets, and what to: a border's parts it leaves out, to their initial values. */
const longhandsOf = (property: string, value: string): Array<[string, string]> => {
  const name = ALIASES[property] ?? property
  const longhands = SHORTHANDS[name]?.split(' ') ?? [name]
  const words = value.replace('var(--borders-none)', 'none').split(' ')
  const style = words.find((word) => LINE_STYLES.includes(word))
  const width = words.find((word) => /^\d/.test(word))
  const color = words.find((word) => word !== style && word !== width)
  const parts: Dict<string> = { width: width ?? 'medium', style: style ?? 'none', color: color ?? 'currentcolor' }
  return longhands.map((longhand) => [
    longhand.replace(/(?:block|inline|start|end)-(?:start|end)/, (side) => PHYSICAL[side]!),
    BORDER.test(name) ? (parts[/[a-z]+$/.exec(longhand)![0]] ?? 'initial') : value,
  ])
}

/** A class as markup holds it, less the mark an important one ends in, which `getClassNames` leaves off. */
const bare = (className: string) => className.replaceAll('\\', '').replace(/!$/, '')
const classOf = ({ selector }: CascadeEntry) => bare(/\.(_(?:\\.|[\w-])+)/.exec(selector)?.[1] ?? '')

/** The sheet of a project whose files write `styles`, in this order, and the classes of each. */
const project = (styles: Dict[], config?: Config) => {
  const processor = createRuleProcessor(config)
  const classNames = styles.map((style) => processor.css(style).getClassNames().map(bare))
  return { ...cascadeEntries(processor.toCss()), classNames }
}

/** What an element carrying `classNames` ends up with where every condition holds, by longhand. */
const applied = ({ entries, layers }: ReturnType<typeof project>, classNames: string[]) => {
  const result: Dict<string> = {}
  for (const { property, value, target } of entries
    .filter((entry) => classNames.includes(classOf(entry)))
    .sort((a, b) => compareCascade(a, b, layers))) {
    for (const [longhand, set] of longhandsOf(property, value)) result[`${longhand}${target}`] = set
  }
  return result
}

/** `sheet` with its rules the other way about, as a page's sheets can load, so that only layers decide. */
const loadedInReverse = (sheet: ReturnType<typeof project>) => {
  const latest = Math.max(...sheet.entries.map(({ order }) => order))
  return { ...sheet, entries: sheet.entries.map((entry) => ({ ...entry, order: latest - entry.order })) }
}

/** A style's declarations, one object each, under the conditions it has them in. */
const declarationsOf = (value: unknown, path: string[] = []): Dict[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inner]) => declarationsOf(inner, [...path, key]))
    : [path.reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Dict]

/**
 * What an element of `style` ends up with, having checked that it is the same in two projects: one
 * whose other files write its declarations in the order it does, and one where they do in reverse.
 */
const settled = (style: Dict, config?: Config) => {
  const others = declarationsOf(style)
  const [written, reversed] = [others, others.toReversed()].map((first) => {
    const sheet = project([...first, style], config)
    return applied(sheet, sheet.classNames.at(-1)!)
  })
  expect(reversed).toEqual(written)
  return written!
}

/** `1px solid red` as the three longhands of one side. */
const border = (side: string, value: string) => Object.fromEntries(longhandsOf(`border-${side}`, value))
const top = (style: Dict, config?: Config) => {
  const result = settled(style, config)
  return ['width', 'style', 'color'].map((part) => result[`border-top-${part}`]).join(' ')
}

type Case = [name: string, style: Dict, expected: Dict<string>]

const BORDERS: Case[] = [
  // What a side leaves out, the others set.
  ['a side naming no color', { borderTop: '1px solid', borderColor: 'red' }, border('top', '1px solid red')],
  ['a side naming no width', { borderTop: 'solid blue', borderWidth: '2px' }, border('top', '2px solid blue')],
  [
    'a side naming a width alone',
    { borderTop: '1px', borderStyle: 'solid', borderColor: 'red' },
    border('top', '1px solid red'),
  ],
  // What it names, it keeps, and the other sides have theirs.
  [
    'a side naming a color',
    { borderTop: '1px solid blue', borderColor: 'red' },
    { ...border('top', '1px solid blue'), 'border-left-color': 'red' },
  ],
  ['a side naming a width', { borderTop: '1px solid blue', borderWidth: '2px' }, border('top', '1px solid blue')],
  ['a side naming a style', { borderTop: '1px solid blue', borderStyle: 'dashed' }, border('top', '1px solid blue')],
  [
    'a side naming a width and a style, beside all three',
    { borderWidth: '2px', borderStyle: 'dashed', borderColor: 'red', borderTop: '1px solid' },
    { ...border('top', '1px solid red'), ...border('left', '2px dashed red') },
  ],
  [
    'the one side that has a border',
    { borderWidth: '0', borderBottom: '1px solid', borderColor: 'gray' },
    { ...border('bottom', '1px solid gray'), 'border-top-width': '0' },
  ],
  // Either of these says there is no border, so there is none for the others to be of.
  [
    'the one side that has none',
    { borderTop: 'none', borderWidth: '1px', borderStyle: 'solid', borderColor: 'red' },
    { ...border('top', 'none'), ...border('left', '1px solid red') },
  ],
  ['a side set to zero', { borderTop: '0', borderWidth: '1px', borderStyle: 'solid' }, border('top', '0')],
  // An axis is between the two.
  [
    'an axis over every side',
    { borderColor: 'red', borderBlockColor: 'blue' },
    { 'border-top-color': 'blue', 'border-left-color': 'red' },
  ],
  [
    'a side beside an axis',
    { borderBlockWidth: '2px', borderBlockColor: 'red', borderTop: '1px solid' },
    { ...border('top', '1px solid red'), 'border-bottom-width': '2px' },
  ],
  [
    'an axis over the border',
    { border: '1px solid red', borderBlock: '2px dashed blue' },
    { ...border('top', '2px dashed blue'), ...border('left', '1px solid red') },
  ],
  [
    'a physical side over a logical one',
    { borderLeft: '2px solid blue', borderInlineStart: '1px solid red' },
    border('left', '2px solid blue'),
  ],
  [
    'the rule between columns',
    { columnRule: '1px solid', ruleWidth: '2px', ruleColor: 'red' },
    { 'column-rule-width': '1px', 'column-rule-color': 'red', 'row-rule-width': '2px' },
  ],
]

const OTHERS: Case[] = [
  // A longhand over its shorthand.
  ['one gap over both', { gridRowGap: '2px', gap: '1px' }, { 'row-gap': '2px', 'column-gap': '1px' }],
  // A property over a utility setting it among others.
  ['position over srOnly', { position: 'relative', srOnly: true }, { position: 'relative' }],
  ['textOverflow over truncate', { textOverflow: 'clip', truncate: true }, { 'text-overflow': 'clip' }],
  // A physical property over a logical one that resolves to it.
  [
    'a physical corner over a logical one',
    { borderLeftRadius: '4px', borderStartRadius: '8px' },
    { 'border-top-left-radius': '4px', 'border-bottom-left-radius': '4px' },
  ],
  // A property over its legacy name.
  ['gap over gridGap', { gap: '1px', gridGap: '2px' }, { 'row-gap': '1px', 'column-gap': '1px' }],
  // `text-wrap` over `white-space` where it says whether text wraps.
  ['whiteSpace over a balance', { whiteSpace: 'nowrap', textWrap: 'balance' }, { 'text-wrap-mode': 'nowrap' }],
  ['a wrap over whiteSpace', { whiteSpace: 'nowrap', textWrap: 'wrap' }, { 'text-wrap-mode': 'wrap' }],
]

afterEach(() => {
  vi.restoreAllMocks()
})

describe('two properties that set one value and rank alike', () => {
  test.each([...BORDERS, ...OTHERS])('%s', (_, style, expected) => {
    expect(settled(style)).toMatchObject(expected)
  })

  test('under a condition, and against one', () => {
    for (const condition of ['_hover', 'md', '&[data-open]', '_before']) {
      expect(settled({ [condition]: { borderColor: 'red', borderTop: '1px solid' } })).toMatchObject(
        condition === '_before' ? { 'border-top-color::before': 'red' } : border('top', '1px solid red'),
      )
    }
    // A condition decides before the properties do.
    expect(top({ borderTop: '1px solid blue', _hover: { borderColor: 'red' } })).toBe('1px solid red')
  })

  test('through a utility that writes a condition of its own', () => {
    const config: Config = {
      utilities: {
        extend: {
          // Either name would decide the other way.
          tintOnHover: { transform: (value: string) => ({ _hover: { color: value } }) },
          accentFromLeft: { transform: (value: string) => ({ _ltr: { color: value } }) },
          glow: { transform: (value: string) => (value === 'on' ? { _hover: { color: 'gold' } } : { color: value }) },
        },
      },
    }
    const color = (style: Dict) => settled(style, config).color
    // A condition written beside the property over one its utility writes.
    expect(color({ _hover: { color: 'red' }, tintOnHover: 'blue' })).toBe('red')
    // Either over none.
    expect(color({ accentFromLeft: 'red', color: 'blue' })).toBe('red')
    expect(color({ accentFromLeft: 'red!', color: 'blue!' })).toBe('red')
    // One property, written under a condition and writing it.
    const twice = { glow: 'on', _hover: { glow: 'blue' } }
    expect(color(twice)).toBe('blue')
    const sheet = loadedInReverse(project([twice], config))
    expect(applied(sheet, sheet.classNames[0]!).color).toBe('blue')
  })

  test('over a utility that sets every property there is', () => {
    const config: Config = { utilities: { extend: { unstyled: { transform: () => ({ all: 'unset' }) } } } }
    const styles = [{ color: 'red' }, { unstyled: true }]
    for (const written of [styles, styles.toReversed()]) {
      const { entries, layers } = project(written, config)
      const [all, color] = ['all', 'color'].map((name) => entries.find(({ property }) => property === name)!.layer)
      expect(layers.compare(all!, color!)).toBeLessThan(0)
    }
  })

  test('as important declarations, which share one layer', () => {
    expect(top({ borderTop: '1px solid!', borderColor: 'red!' })).toBe('1px solid red')
    expect(top({ borderTop: '1px solid blue!', borderColor: 'red!' })).toBe('1px solid blue')
    expect(top({ borderTop: '1px solid blue', borderColor: 'red!' })).toBe('1px solid red')
    expect(top({ md: { borderTop: '1px solid blue!', borderColor: 'red!' } })).toBe('1px solid blue')
    // The condition comes first here too, and then the property's priority.
    expect(top({ _ltr: { borderTop: '1px solid blue!' }, borderTopColor: 'red!' })).toBe('1px solid blue')
    expect(settled({ display: 'flex!', lineClamp: '2!' })).toMatchObject({ display: '-webkit-box' })
    // Whether or not the project sets the same properties without it.
    const sheet = project([
      { padding: '4px', paddingTop: '3px' },
      { padding: '2px!', paddingTop: '1px!' },
    ])
    expect(applied(sheet, sheet.classNames[1]!)).toMatchObject({ 'padding-top': '1px', 'padding-left': '2px' })
  })

  test('as tokens, read for what they hold', () => {
    const config: Config = {
      theme: {
        extend: {
          tokens: {
            borders: {
              thin: { value: '1px solid' },
              brand: { value: '1px solid blue' },
              off: { value: 'none' },
              composite: { value: { width: '1px', style: 'solid', color: 'blue' } },
            },
          },
          semanticTokens: {
            borders: {
              card: { value: 'token(borders.thin)' },
              themed: { value: { base: 'token(borders.brand)', _dark: 'token(borders.thin)' } },
            },
          },
        },
      },
    }
    /** Whether the top border's color is the token's to set, or `borderColor`'s. */
    const colored = (borderTop: string) => {
      const result = settled({ borderTop, borderColor: 'red' }, config)
      return result['border-top-color'] !== 'red'
    }
    expect(['thin', 'card'].map(colored)).toEqual([false, false])
    expect(['brand', 'off', 'composite', 'themed'].map(colored)).toEqual([true, true, true, true])
  })

  test('as variables, taken for what stands where they do', () => {
    const colored = (borderTop: string) => settled({ borderTop, borderColor: 'red' })['border-top-color'] !== 'red'
    expect(colored('var(--width) solid')).toBe(false)
    expect(colored('var(--width) solid var(--color)')).toBe(true)
    expect(colored('1px solid var(--color, blue)')).toBe(true)
    // What a fallback says, where the variable says nothing, and all of it where nothing does.
    expect(colored('var(--side, 1px solid)')).toBe(false)
    expect(colored('var(--side, 1px solid blue)')).toBe(true)
    expect(colored('var(--side)')).toBe(true)
  })
})

describe('what decides between them', () => {
  const cases = [...BORDERS, ...OTHERS]

  test('is nothing else a project writes', () => {
    for (const written of [cases, cases.toReversed()]) {
      const sheet = project(written.map(([, style]) => style))
      for (const [at, [name, , expected]] of written.entries()) {
        expect(applied(sheet, sheet.classNames[at]!), name).toMatchObject(expected)
      }
    }
  })

  test('is their layers, so that no two of a page’s sheets have to load in an order', () => {
    const sheet = loadedInReverse(project(cases.map(([, style]) => style)))
    for (const [at, [name, , expected]] of cases.entries()) {
      expect(applied(sheet, sheet.classNames[at]!), name).toMatchObject(expected)
    }
  })

  // An element's rules in one layer are one rule there, once a build has merged them.
  test('moves the rare rule out, and leaves the common ones with the rest', () => {
    const { entries } = project([
      { borderWidth: '1px', borderStyle: 'solid', borderColor: 'red', borderRadius: '4px' },
      { borderTop: '2px solid blue', srOnly: true },
      { position: 'relative', zIndex: '1' },
    ])
    const layersOf = (...declarations: string[]) =>
      declarations.map((each) =>
        entries.find(({ property, value }) => `${property}: ${value}` === each)!.layer.join('.'),
      )

    const [rest, ...parts] = layersOf(
      'border-radius: 4px',
      'border-width: 1px',
      'border-style: solid',
      'border-color: red',
    )
    expect(parts).toEqual([rest, rest, rest])
    expect(layersOf('border-top: 2px solid blue')).not.toEqual([rest])
    const [unrelated, position, hidden] = layersOf('z-index: 1', 'position: relative', 'position: absolute')
    expect(position).toBe(unrelated)
    expect(hidden).not.toBe(unrelated)
  })

  test('is settled for every two properties a browser knows', () => {
    const camel = (name: string) => name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase())
    const names = new Set([...Object.keys(SHORTHANDS), ...Object.keys(ALIASES), ...LONGHANDS.split(' ')])
    for (const { physical, logical } of Object.values(LOGICAL_GROUPS)) {
      for (const name of `${physical} ${logical}`.split(' ')) names.add(name)
    }
    const values = (name: string) =>
      BORDER.test(name) ? ['1px', '1px solid', '1px solid red', 'solid red', 'none'] : ['inherit']
    const declared = [...names].flatMap((name) => values(name).map((value) => ({ name, value })))

    const [written, reversed] = [declared, declared.toReversed()].map((order) => {
      const styles = order.map(({ name, value }) => ({ [camel(name)]: value }))
      const { entries, layers } = project(styles, { presets: [] } as Config)
      return { layers, entryOf: new Map(entries.map((entry) => [`${entry.property}:${entry.value}`, entry])) }
    })

    const pairs: string[] = []
    const byPriority = Map.groupBy(declared, ({ name }) => getPropertyPriority(camel(name)))
    for (const alike of byPriority.values()) {
      for (const [at, a] of alike.entries()) {
        for (const b of alike.slice(at + 1)) {
          if (a.name === b.name || !propertiesCompete(a.name, b.name)) continue
          const [first, second] = [written!, reversed!].map(({ entryOf, layers }) => {
            const [x, y] = [a, b].map(({ name, value }) => entryOf.get(`${name}:${value}`)!)
            return {
              winner: Math.sign(compareCascade(x!, y!, layers)),
              layer: Math.sign(layers.compare(x!.layer, y!.layer)),
            }
          })
          const pair = `${a.name}: ${a.value} | ${b.name}: ${b.value}`
          expect(second, pair).toEqual(first)
          expect(first!.layer, pair).toBe(first!.winner)
          pairs.push(pair)
        }
      }
    }
    expect(pairs.length).toBeGreaterThan(100)
  })

  describe('where conditions that rank alike are written in both orders, and their rules share a layer', () => {
    const [one, other] = ['_dark', '&[data-active]']
    // For a value each, so neither condition can have a layer before the other's.
    const both = [
      { [one!]: { borderRadius: '1px' }, [other!]: { borderRadius: '2px' } },
      { [other!]: { gap: '1px' }, [one!]: { gap: '2px' } },
    ]

    // Another file writing `borderTop` under `_dark` moves neither past the other.
    test.each(['', '!'])('is the order the style wrote them in, its values ending in "%s"', (mark) => {
      const under = (...values: string[]) => values.map((value) => ({ borderColor: `${value}${mark}` }))
      const [red, blue] = under('red', 'blue')
      const side = { borderTop: `1px solid${mark}` }
      expect(top({ [one!]: { ...red, ...side }, [other!]: blue })).toBe('1px solid blue')
      expect(top({ [other!]: blue, [one!]: { ...red, ...side } })).toBe('1px solid red')
    })

    test.each([one!, other!])('is the same under %s', (condition) => {
      for (const [side, expected] of [
        ['1px solid', '1px solid red'],
        ['1px solid blue', '1px solid blue'],
      ]) {
        const style = { [condition]: { borderColor: 'red', borderTop: side } }
        for (const others of [declarationsOf(style), declarationsOf(style).toReversed()]) {
          const sheet = project([...both, ...others, style])
          expect(applied(sheet, sheet.classNames.at(-1)!)).toMatchObject(border('top', expected!))
          // What the two objects wrote holds still.
          expect(applied(sheet, sheet.classNames[0]!)).toMatchObject({ 'border-top-left-radius': '2px' })
          expect(applied(sheet, sheet.classNames[1]!)).toMatchObject({ 'row-gap': '2px' })
        }
      }
    })

    test('is no conflict to warn of, as nobody wrote the two in either order', () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
      // Under one, the side wins over the color, and under the other the color over the side: with
      // the orders these are written in, that goes round in a circle.
      const circle = [
        { [one!]: { borderTop: '1px solid blue' }, [other!]: { borderTop: '1px solid' } },
        { [other!]: { borderColor: 'red' }, [one!]: { borderColor: 'green' } },
      ]
      for (const written of [circle, circle.toReversed()]) project(written)
      expect(warn).not.toHaveBeenCalled()
    })
  })

  // The sorter orders the rules of one decoder, and a sheet can be handed several.
  test('is the same for important declarations of two decoders', () => {
    const wins = (first: Dict[], second: Dict[], property: string) => {
      const sheet = createRuleProcessor().sheet
      for (const styles of [first, second]) {
        const { encoder, decoder } = createRuleProcessor()
        for (const style of styles) encoder.processAtomic(style)
        sheet.processDecoder(decoder.collect(encoder))
      }
      const { entries, layers } = cascadeEntries(sheet.toCss())
      const setting = entries.filter((entry) =>
        longhandsOf(entry.property, entry.value).some(([name]) => name === property),
      )
      return setting.sort((a, b) => compareCascade(a, b, layers)).at(-1)!.value
    }
    // Whether or not anything else there ties.
    for (const others of [[], [{ borderColor: 'red!', borderTop: '1px solid!' }]] as Dict[][]) {
      const longhand = [{ paddingTop: '1px!' }]
      const shorthand = [{ padding: '2px!' }, ...others]
      expect(wins(longhand, shorthand, 'padding-top')).toBe('1px')
      expect(wins(shorthand, longhand, 'padding-top')).toBe('1px')
      const conditional = [{ _ltr: { color: 'red!' } }]
      const bareRule = [{ color: 'blue!' }, ...others]
      expect(wins(conditional, bareRule, 'color')).toBe('red')
      expect(wins(bareRule, conditional, 'color')).toBe('red')
    }
  })

  test('is worked out anew for a rule written after the sheet was', () => {
    const styles = [{ borderColor: 'red', borderTop: '1px solid blue' }, { borderTop: '1px solid' }]
    const [once, twice] = [createRuleProcessor(), createRuleProcessor()]
    for (const style of styles) {
      once.css(style)
      twice.css(style)
      twice.toCss()
    }
    expect(cascadeOrder(twice.toCss())).toEqual(cascadeOrder(once.toCss()))
  })
})
