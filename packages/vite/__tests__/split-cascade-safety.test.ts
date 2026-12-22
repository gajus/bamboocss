import { propertiesCompete } from '@bamboocss/core'
import { esc } from '@bamboocss/shared'
import postcss from 'postcss'
import { describe, expect, test } from 'vitest'
import { cascadeEntries, cascadeOrder, compareCascade, type CascadeEntry } from '../../core/__tests__/cascade-oracle'
import { pruneStaticCss, splitStaticCss } from '../src/css-output-module'
import { createStaticCompilationSession } from '../src/static-session'
import { movedClasses, permutations, planOf } from './split-fixture'

/**
 * Moving a rule to a chunk sheet must not change which declaration wins.
 *
 * Sublayers order rules that differ in specificity, condition or property priority, and that
 * is what makes the split safe for them: wherever the rule lands, its sublayer decides. Two
 * atoms that agree on all three share a sublayer, and inside one sublayer the winner is still
 * the later rule — so for those the sheet a rule sits in is the whole answer, and the entry
 * and chunk sheets have no defined order relative to each other. The browser's is decided by
 * caching and preload, not by the build. So such rules go to a sheet together or not at all:
 * whichever sheet holding them comes last holds them all, in their order.
 *
 * `cx(css({ color }), css({ color }))` is exactly that shape, and it is what a benchmark
 * caught: the variant rule moved into a route chunk and the base then won, un-styling the
 * variant before hydration.
 *
 * These assert on the oracle rather than on bytes: what must hold is the winner, in every
 * order the document can parse the sheets.
 */
const session = () => {
  const created = createStaticCompilationSession()
  created.utilityLayer = 'utilities'
  for (const name of ['c_#fff', 'c_#6b7280', 'w_1px', 'sm:w_2px', 'lg:w_4px', 'm_4px', 'c_red']) {
    created.prunableClasses.add(esc(name))
  }
  return created
}

/** Two `color` atoms in one sublayer — same specificity, no condition, same priority. */
const COMPETING =
  `@layer utilities{@layer s010-c0-p3000;` +
  `@layer s010-c0-p3000{.c_\\#fff{color:#fff}.c_\\#6b7280{color:#6b7280}}` +
  `}` +
  `:root{--made-with-bamboo:x}`

/** They reach one element together, which is what makes them able to compete. */
const TOGETHER = { together: ['c_#fff c_#6b7280'] }

const winner = (sheets: string[]) => cascadeOrder(sheets.join('')).color?.at(-1)

describe('the per-chunk split and the cascade', () => {
  test('keeps two competing atoms together where one of them stays, so no order can change the winner', () => {
    const { css, chunks } = splitStaticCss(COMPETING, session(), planOf([['c_#6b7280', 'assets/route.js']], TOGETHER))

    // Both stayed, so there is nothing to parse in the wrong order.
    expect(chunks.size).toBe(0)
    expect(winner([css])).toBe('.c_\\#6b7280')
  })

  test('sends a competing pair to every chunk either is for, in the order they were', () => {
    const owners = [
      ['c_#fff', 'assets/a.js'],
      ['c_#6b7280', 'assets/b.js'],
    ] as const
    const { css, chunks } = splitStaticCss(COMPETING, session(), planOf(owners, TOGETHER))

    expect([...chunks.keys()].sort()).toEqual(['assets/a.js', 'assets/b.js'])
    expect(css).not.toContain('color:')
    const authored = winner([COMPETING])
    expect(authored).toBe('.c_\\#6b7280')
    for (const loaded of [[...chunks.values()], [chunks.get('assets/a.js')!], [chunks.get('assets/b.js')!]]) {
      for (const sheets of permutations([css, ...loaded])) expect(winner(sheets)).toBe(authored)
    }
  })

  test('without the split guard the winner does depend on fetch order', () => {
    // The shape this exists to prevent, with co-occurrence withheld so the split proceeds.
    const { css, chunks } = splitStaticCss(COMPETING, session(), planOf([['c_#6b7280', 'assets/route.js']]))
    const chunk = chunks.get('assets/route.js')!

    expect(winner([css, chunk])).not.toBe(winner([chunk, css]))
  })

  test('still splits atoms that never meet on an element', () => {
    const split = splitStaticCss(COMPETING, session(), planOf([['c_#6b7280', 'assets/route.js']]))

    expect(movedClasses(split)).toEqual(new Set(['c_#6b7280']))
    expect(split.chunks.get('assets/route.js')).toContain('6b7280')
    expect(split.css).not.toContain('6b7280')
  })

  test('still splits co-occurring atoms whose sublayers already order them', () => {
    // A hover rule and a bare rule share an element but sit in different sublayers, so the
    // cascade decides between them wherever each one lands.
    const ordered =
      `@layer utilities{@layer s010-c0-p3000,s020-c1-p3000;` +
      `@layer s010-c0-p3000{.c_\\#fff{color:#fff}}` +
      `@layer s020-c1-p3000{.hover\\:c_\\#6b7280:hover{color:#6b7280}}` +
      `}` +
      `:root{--made-with-bamboo:x}`
    const plan = planOf([['hover:c_#6b7280', 'r.js']], { together: ['c_#fff hover:c_#6b7280'] })
    const split = splitStaticCss(ordered, session(), plan)

    expect(movedClasses(split)).toEqual(new Set(['hover:c_#6b7280']))
    expect(split.chunks.get('r.js')).toContain('6b7280')
  })

  /** `_color1:a` and `_color1:b` set one property under one condition, and `cx` keeps the last of them. */
  test('splits two atoms of one merge key, which no element carries together', () => {
    const css =
      `@layer utilities{@layer u0{._color1\\:a{color:red}._color1\\:b{color:blue}}}` + `:root{--made-with-bamboo:x}`
    const plan = planOf([['_color1:b', 'r.js']], { together: ['_color1:a _color1:b'], joined: ['_color1:a'] })

    expect(movedClasses(splitStaticCss(css, session(), plan))).toEqual(new Set(['_color1:b']))
  })

  /**
   * Only rules whose order decides something hold each other: the rest of a class leaves without them.
   * Important declarations share a layer, where one side's border comes after the color of all four.
   */
  test('holds back the rules in question, and not the rest of their class', () => {
    const css =
      `@layer utilities{@layer u0,important;` +
      `@layer u0{._sides1\\:a{margin:0}._sidetp\\:a{padding:0}}` +
      `@layer important{._sides1\\:a{border-color:red!important}._sidetp\\:a{border-top:1px solid blue!important}}` +
      `}:root{--made-with-bamboo:x}`
    const plan = planOf([['_sidetp:a', 'r.js']], { together: ['_sides1:a _sidetp:a'] })
    const split = splitStaticCss(css, session(), plan)

    expect(split.chunks.get('r.js')).toContain('._sidetp\\:a{padding:0}')
    expect(split.chunks.get('r.js')).not.toContain('border-top')
    expect(split.css).toContain(
      '@layer important{._sides1\\:a{border-color:red!important}._sidetp\\:a{border-top:1px solid blue!important}}',
    )
  })

  /** A class each of two ancestors carries: no element has both, and one inside both is styled by the two. */
  describe('of rules styling an element from one further up', () => {
    const inside = (first: string, second: string) =>
      `@layer utilities{@layer u0{.${esc('_icon01:a')} ${first}{fill:red}.${esc('_icon02:b')} ${second}{fill:blue}}}` +
      `:root{--made-with-bamboo:x}`
    const plan = planOf([
      ['_icon01:a', 'a.js'],
      ['_icon02:b', 'b.js'],
    ])

    test('keeps two together that can style one element, though no string holds both', () => {
      const { css, chunks } = splitStaticCss(inside('svg', 'svg'), session(), plan)

      expect(css).not.toContain('fill')
      for (const chunk of ['a.js', 'b.js']) {
        expect(chunks.get(chunk), chunk).toContain('._icon01\\:a svg{fill:red}._icon02\\:b svg{fill:blue}')
      }
    })

    test('splits two styling elements of different tags', () => {
      const { chunks } = splitStaticCss(inside('svg', ':is(path,circle)'), session(), plan)

      expect(chunks.get('a.js')).toContain('._icon01\\:a svg{fill:red}')
      expect(chunks.get('a.js')).not.toContain('blue')
      expect(chunks.get('b.js')).not.toContain('red')
    })

    test('splits two saying the same, whichever of them comes last', () => {
      const same = inside('svg', 'svg').replace('blue', 'red')
      const { chunks } = splitStaticCss(same, session(), plan)

      expect(chunks.get('a.js')).not.toContain('_icon02')
      expect(chunks.get('b.js')).not.toContain('_icon01')
    })
  })

  /** `cx(css({ … }), className)`: whatever is passed in is written by a module that knows nothing of the join. */
  describe('of a class joined with one passed in at runtime', () => {
    const css =
      `@layer utilities{@layer important{` +
      `.${esc('_bordrc:a')}{border-color:red!important}.${esc('_bordrt:b')}{border-top:1px solid blue!important}` +
      `._cmpnd01{border-left:0!important}}}:root{--made-with-bamboo:x}`
    const owners = [
      ['_bordrc:a', 'a.js'],
      ['_bordrt:b', 'b.js'],
      ['_cmpnd01', 'c.js'],
    ] as const
    const split = (registered: string[]) => {
      const active = session()
      active.compoundAtoms.set('_cmpnd01', ['_bordrl:c'])
      const { chunks } = splitStaticCss(css, active, planOf(owners, { joined: ['_bordrc:a'], registered }))
      return Object.fromEntries([...chunks].map(([chunk, text]) => [chunk, text.match(/_(?:bordr\w|cmpnd01)/g)]))
    }

    test('sends it with every rule its order against can decide something', () => {
      expect(split(['_cmpnd01'])).toEqual({
        'a.js': ['_bordrc', '_bordrt', '_cmpnd01'],
        'b.js': ['_bordrc', '_bordrt', '_cmpnd01'],
        'c.js': ['_bordrc', '_bordrt', '_cmpnd01'],
      })
    })

    test('and not with a compound no module registers, which is never passed to one', () => {
      expect(split([])).toEqual({
        'a.js': ['_bordrc', '_bordrt'],
        'b.js': ['_bordrc', '_bordrt'],
        'c.js': ['_cmpnd01'],
      })
    })
  })

  /** What a sheet written before a run's last environment compiles is still to be given. */
  test('holds a rule back for one the sheet does not have yet', () => {
    const [before, after] = [
      `@layer utilities{@layer important{.${esc('_bordrt:b')}{border-top:1px solid blue!important}}}`,
      `@layer utilities{@layer important{.${esc('_bordrc:a')}{border-color:red!important}` +
        `.${esc('_bordrt:b')}{border-top:1px solid blue!important}}}`,
    ].map((css) => `${css}:root{--made-with-bamboo:x}`)
    const plan = planOf([['_bordrt:b', 'b.js']], { together: ['_bordrc:a _bordrt:b'] })

    expect(splitStaticCss(before!, session(), plan).chunks.size).toBe(1)
    expect(splitStaticCss(before!, session(), plan, postcss.parse(after!)).chunks.size).toBe(0)
  })
})

/**
 * Three breakpoints of one property, as LightningCSS leaves the sheet — and LightningCSS is
 * Vite 8's default minifier. It folds the sublayer order statement into the order of the
 * blocks, which is the same order while the sheet is one and no order at all once it is split.
 */
const FOLDED =
  `@layer utilities{` +
  `@layer s010-c0-p4000{.w_1px{width:1px}}` +
  `@layer s010-c1-p4000{@media (width>=40rem){.sm\\:w_2px{width:2px}}}` +
  `@layer s010-c2-p4000{@media (width>=64rem){.lg\\:w_4px{width:4px}}}` +
  `}` +
  `:root{--made-with-bamboo:x}`

/** What LightningCSS keeps of a statement naming a sublayer with no block: that name, in place. */
const PARTIAL = FOLDED.replace('@layer s010-c1-p4000{', '@layer s010-c1-p3000;@layer s010-c1-p4000{')

describe('the per-chunk split of a sheet whose order statement a minifier removed', () => {
  test.each([
    ['folded into the blocks', FOLDED],
    ['folded, keeping a name with no block', PARTIAL],
  ])('a lower breakpoint moved out still loses to a higher one that stayed (%s)', (_, sheet) => {
    // The `sm` sublayer leaves the entry entirely, and the entry keeps `lg`.
    const { css, chunks } = splitStaticCss(sheet, session(), planOf([['sm:w_2px', 'assets/route.js']]))
    const chunk = chunks.get('assets/route.js')!

    const authored = cascadeOrder(sheet).width
    expect(authored?.at(-1)).toBe('@media (width>=64rem) .lg\\:w_4px')
    expect(cascadeOrder(css + chunk).width).toEqual(authored)
    expect(cascadeOrder(chunk + css).width).toEqual(authored)
  })
})

/**
 * The layers the utilities sit among. Preflight is in `reset` and global styles in `base`, both
 * declared before `utilities`, which is what lets every utility override them. Layers rank by when
 * the document first declares them, statement or block, so that holds only while the first sheet
 * the document parses declares them in that order.
 */
const LAYERED =
  `@layer reset,base,tokens,utilities;` +
  `@layer reset{*{margin:0}}` +
  `@layer base{body{color:#000}}` +
  `@layer utilities{@layer s010-c0-p4000;@layer s010-c0-p4000{.m_4px{margin:4px}.c_red{color:red}}}` +
  `:root{--made-with-bamboo:x}`

describe('the per-chunk split and the layers around the utilities', () => {
  test.each([
    ['declared by a statement', LAYERED],
    // What LightningCSS leaves: a statement only for a layer with no block, and the order of the blocks.
    ['folded into the blocks', LAYERED.replace('@layer reset,base,tokens,utilities;', '@layer reset;')],
  ])(
    'a utility moved to a route sheet still beats preflight and global styles, whichever sheet is parsed first (%s)',
    (_, sheet) => {
      const ownership = planOf([
        ['m_4px', 'assets/route.js'],
        ['c_red', 'assets/route.js'],
      ])
      const { css, chunks } = splitStaticCss(sheet, session(), ownership)
      const chunk = chunks.get('assets/route.js')!

      for (const sheets of [css + chunk, chunk + css]) {
        expect(cascadeOrder(sheets).margin?.at(-1), 'over preflight').toBe('.m_4px')
        expect(cascadeOrder(sheets).color?.at(-1), 'over global styles').toBe('.c_red')
      }
    },
  )
})

/**
 * Sheets, compounds, joins and chunks at random, against the oracle.
 *
 * A page loads the entry sheet and those of some chunks, in any order, and holds elements carrying
 * the classes its chunks write: a class string of the compiler's, one a runtime `cx` joined, or
 * nothing in common but an element inside two others. For every two declarations that can both apply to
 * one element, the page has to give the winner the one sheet gives.
 */
describe('the per-chunk split, at random', () => {
  /** What an atom sets: its merge key, the property, the condition, and the layer core writes it into. */
  const KINDS = [
    ['colour', 'color', '&', 'u0'],
    ['marker', 'color', '&::before', 'u0'],
    ['iconsv', 'color', '& svg', 'u0'],
    ['iconpt', 'color', '& :is(path,svg)', 'u0'],
    ['nested', 'color', '& > *', 'u0'],
    // Two conditions the sorter ranks alike, whose order style objects wrote both ways.
    ['hovers', 'color', '&:hover', 'u1'],
    ['active', 'color', '&[data-active]', 'u1'],
    ['hoverw', 'width', '&:hover', 'u1'],
    // Important declarations, of whatever condition and property, share a layer.
    ['impall', 'border', '&', 'important'],
    ['impcol', 'border-color', '&', 'important'],
    ['imptop', 'border-top', '&', 'important'],
    ['impwid', 'width', '&', 'important'],
    ['impchd', 'border-color', '& > *', 'important'],
    ['impinl', 'border-inline-color', '&:hover', 'important'],
  ] as const
  const VALUES: Record<string, string[]> = {
    color: ['red', 'blue', 'teal'],
    width: ['1px', '2px', '3px'],
    border: ['1px solid red', '2px solid blue', '3px dashed teal'],
    'border-top': ['1px solid gold', '2px solid blue', '3px dashed teal'],
    'border-color': ['red', 'blue', 'teal'],
    'border-inline-color': ['red', 'blue', 'teal'],
  }
  const ELSEWHERE = new Set(['iconsv', 'iconpt', 'nested', 'impchd'])
  const CHUNKS = ['a.js', 'b.js', 'c.js']

  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const keyOf = (atom: string) => atom.slice(1, 7)
  const kindOf = (atom: string) => KINDS.find(([key]) => key === keyOf(atom))!

  /** A sheet as the prune leaves it, the plan of its split, and the elements its classes can be on. */
  const make = (seed: number) => {
    const next = random(seed)
    const upTo = (count: number) => Math.floor(next() * count)
    const chance = (share: number) => next() < share
    const shuffled = <T>(items: readonly T[]) => {
      const mixed = [...items]
      for (let at = mixed.length - 1; at > 0; at--) {
        const other = upTo(at + 1)
        ;[mixed[at], mixed[other]] = [mixed[other]!, mixed[at]!]
      }
      return mixed
    }

    const atoms = KINDS.flatMap(([key, property]) =>
      VALUES[property]!.filter(() => chance(0.6)).map((value) => `_${key}:${VALUES[property]!.indexOf(value)}vvvv`),
    )
    const own = atoms.filter((atom) => !ELSEWHERE.has(keyOf(atom)))
    /** Some of `from`, no two of one merge key, as the compiler merges a string. */
    const someApart = (from: readonly string[], count: number, taken = new Set<string>()) =>
      shuffled(from).filter((atom) => taken.size < count && !taken.has(keyOf(atom)) && taken.add(keyOf(atom)))
    const compounds = new Map(Array.from({ length: 4 }, (_, at) => [`_cmpnd${at}`, someApart(own, 2 + upTo(2))]))
    const strings = Array.from({ length: 6 }, () => {
      const compound = chance(0.6) ? `_cmpnd${upTo(4)}` : undefined
      const held = compound ? compounds.get(compound)! : []
      const keys = new Set(held.map(keyOf))
      return [...(compound ? [compound] : []), ...someApart(atoms, keys.size + 1 + upTo(3), keys)]
    })
    const registered = [...compounds.keys()].filter(() => chance(0.5))
    const joined = [...own.filter(() => chance(0.08)), ...registered.filter(() => chance(0.3))]

    const active = createStaticCompilationSession()
    for (const [name, held] of compounds) active.compoundAtoms.set(name, held)
    for (const name of [...atoms, ...compounds.keys()]) active.markClassUsed(name)
    for (const atom of atoms) active.prunableClasses.add(esc(atom))
    const rules = (layer: string) =>
      shuffled(atoms.filter((atom) => kindOf(atom)[3] === layer)).map((atom) => {
        const [, property, condition] = kindOf(atom)
        const value = VALUES[property]![Number(atom.at(-5))]
        const selector = condition.replace('&', `.${esc(atom)}`)
        return `${selector}{${property}:${value}${layer === 'important' ? '!important' : ''}}`
      })
    const layers = ['u0', 'u1', 'important']
    const sheet = pruneStaticCss(
      `@layer base,utilities;@layer utilities{@layer ${layers.join(',')};` +
        `${layers.map((layer) => `@layer ${layer}{${rules(layer).join('')}}`).join('')}}:root{--made-with-bamboo:x}`,
      active,
    )

    const owners = new Map(
      shuffled([...atoms, ...compounds.keys()])
        .filter(() => chance(0.8))
        .map((name) => [name, shuffled(CHUNKS).slice(0, 1 + upTo(3))]),
    )
    const plan = {
      ...planOf(owners, { together: strings.map((each) => each.join(' ')), joined, registered }),
      // As where most of what a browser loads would hold a copy.
      combine: (lists: ReadonlyArray<readonly string[]>) => {
        const chunks = [...new Set(lists.flat())].sort()
        return chunks.length > 2 && chance(0.2) ? undefined : chunks
      },
    }

    /** The class lists one element can carry: `cx` writes a compound back whole, or as its atoms. */
    const written = (tokens: readonly string[]) => [
      tokens,
      ...tokens
        .filter((token) => registered.includes(token))
        .map((token) => [...tokens.filter((each) => each !== token), ...compounds.get(token)!]),
    ]
    const passed = [...atoms, ...registered]
    const merged = (base: string, over: string) => {
      const atomsOf = (name: string) => compounds.get(name) ?? [name]
      const keys = new Set(atomsOf(over).map(keyOf))
      const kept = atomsOf(base).filter((atom) => !keys.has(keyOf(atom)))
      return [...(kept.length === atomsOf(base).length ? [base] : kept), over]
    }
    const elements = [
      ...strings.flatMap(written),
      ...joined.flatMap((base) => passed.flatMap((over) => [merged(base, over), merged(over, base)])),
    ]
    return { active, sheet, plan, owners, elements, next, upTo, shuffled }
  }

  const NAME = /\.((?:\\.|[\w-])+)/
  const classOf = ({ selector }: CascadeEntry) => NAME.exec(selector)![1]!.replaceAll('\\', '')
  const styles = ({ selector }: CascadeEntry) => selector.replace(NAME, '&').replace(/::before$/, '')
  /**
   * How a rule gets from the element carrying its class to the one it styles: they are one, that one's
   * parent carries it, or some ancestor does, of which an element has many.
   */
  const reachOf = (entry: CascadeEntry) => {
    const template = styles(entry)
    return template.includes('>') ? 'parent' : template.includes(' ') ? 'ancestor' : 'itself'
  }
  const tagsOf = (entry: CascadeEntry) => {
    const template = styles(entry)
    return template.endsWith(' svg') ? ['svg'] : template.endsWith('(path,svg)') ? ['path', 'svg'] : undefined
  }
  const identity = ({ selector, layer, property, value, important }: CascadeEntry) =>
    [selector, layer.join('.'), property, value, important].join('|')

  const utilities = (css: string) => {
    const { entries, layers } = cascadeEntries(css)
    return { entries: entries.filter(({ layer }) => layer[0] === 'utilities'), layers }
  }

  test('gives every element on every page the winner the one sheet gives', () => {
    let pairs = 0
    let tied = 0
    let moved = 0
    for (let seed = 1; seed <= 150; seed++) {
      const { active, sheet, plan, owners, elements, upTo, shuffled } = make(seed)
      const split = splitStaticCss(sheet, active, plan)
      moved += split.moved.size
      const { entries, layers } = utilities(sheet)

      /** Every two declarations that can both apply to one element, with the one that wins. */
      const together = new Set(
        elements.flatMap((names) => names.flatMap((a) => names.filter((b) => a < b).map((b) => `${a} ${b}`))),
      )
      const meeting = entries.flatMap((a, at) =>
        entries.slice(at + 1).flatMap((b) => {
          if (a.target !== b.target || !propertiesCompete(a.property, b.property)) return []
          if (a.property === b.property && a.value === b.value) return []
          const [mine, theirs] = [classOf(a), classOf(b)]
          const tags = [tagsOf(a), tagsOf(b)]
          const apart = tags[0] && tags[1] && !tags[0].some((tag) => tags[1]!.includes(tag))
          const meet =
            reachOf(a) === reachOf(b) && reachOf(a) !== 'ancestor'
              ? mine === theirs || together.has(mine < theirs ? `${mine} ${theirs}` : `${theirs} ${mine}`)
              : !apart
          return meet ? [{ a, b, wins: compareCascade(a, b, layers) > 0 }] : []
        }),
      )

      for (let page = 0; page < 5; page++) {
        const loaded = shuffled(CHUNKS).slice(0, 1 + upTo(3))
        const sheets = shuffled([split.css, ...loaded.flatMap((chunk) => split.chunks.get(chunk) ?? [])])
        const here = utilities(sheets.join('\n'))
        const strongest = new Map<string, CascadeEntry>()
        for (const entry of here.entries) {
          const known = strongest.get(identity(entry))
          if (!known || compareCascade(entry, known, here.layers) > 0) strongest.set(identity(entry), entry)
        }
        const hasClass = (name: string) => {
          const chunks = owners.get(name)
          return !chunks || chunks.some((chunk) => loaded.includes(chunk))
        }
        for (const entry of entries) {
          if (hasClass(classOf(entry))) expect(strongest.has(identity(entry)), `${seed}: ${identity(entry)}`).toBe(true)
        }
        for (const { a, b, wins } of meeting) {
          if (!hasClass(classOf(a)) || !hasClass(classOf(b))) continue
          const [x, y] = [strongest.get(identity(a))!, strongest.get(identity(b))!]
          pairs++
          if (a.layer.join() === b.layer.join()) tied++
          if (compareCascade(x, y, here.layers) > 0 !== wins) {
            expect.fail(`seed ${seed}, page [${loaded}]: ${identity(a)} against ${identity(b)}`)
          }
        }
      }
    }
    // So that a change to what is made here cannot leave it checking nothing.
    expect(pairs).toBeGreaterThan(10_000)
    expect(tied).toBeGreaterThan(1000)
    expect(moved).toBeGreaterThan(1000)
  })
})
