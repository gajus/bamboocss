import { describe, expect, test } from 'vitest'
import { splitStaticCss, withoutMoved } from '../src/split-static-css'
import { planSplit, type OutputChunkShape } from '../src/split-plan'
import { createStaticCompilationSession, type WrittenBeyond } from '../src/static-session'

/**
 * Which chunks' sheets hold the rules of each class.
 *
 * Every chunk here holds one module, `/<name>.tsx`, and says the classes it writes. `core` carries
 * the entry sheet.
 */
interface Chunk {
  entry?: boolean
  /** The chunks it imports, and those it loads with `import()`. */
  imports?: string[]
  lazy?: string[]
  /** The class strings its module writes. */
  writes?: string[]
}

const SHEET = 'assets/core.css'

const plan = (
  chunks: Record<string, Chunk>,
  {
    joined = {},
    beyond,
    ...options
  }: {
    renderedBy?: 'browser' | 'server'
    browser?: boolean
    joined?: Record<string, string[]>
    beyond?: Partial<WrittenBeyond>
  } = {},
) => {
  const session = createStaticCompilationSession()
  const nameOf = (moduleId: string) => moduleId.slice(1, -4)
  session.classNamesOf = (_, moduleId) => chunks[nameOf(moduleId)]?.writes ?? []
  session.joinedClassNamesOf = (_, moduleId) => joined[nameOf(moduleId)]
  if (beyond) {
    session.writtenBeyond = () => ({
      classes: new Set(),
      together: new Set(),
      joined: new Set(),
      ...beyond,
    })
  }
  const output = Object.entries(chunks).map(
    ([name, { entry = false, imports = [], lazy = [] }]): OutputChunkShape => ({
      type: 'chunk',
      fileName: name,
      name,
      isEntry: entry,
      imports,
      dynamicImports: lazy,
      modules: { [`/${name}.tsx`]: {} },
      viteMetadata: { importedCss: new Set(name === 'core' ? [SHEET] : []) },
    }),
  )
  session.bundledModules.set('client', {
    held: new Set(output.flatMap(({ modules }) => Object.keys(modules))),
    withSheet: new Set(),
  })
  const made = planSplit(output, 'client', session, { sheets: new Set([SHEET]), browser: true, ...options })
  /** The chunks whose sheets hold each class's rules, `entry` where the entry sheet does. */
  const where = (...classNames: string[]) =>
    Object.fromEntries(classNames.map((name) => [name, made.destinations.get(name)?.join(' ') ?? 'entry']))
  return { ...made, session, where }
}

/** Six pages, each an entry, as an MPA builds them and as Vike makes every page. */
const PAGES: Record<string, Chunk> = {
  core: { writes: ['shell'] },
  a: { entry: true, imports: ['core', 'card'], lazy: ['dialog'], writes: ['only-a', 'a-b', 'in-most', 'a-dialog'] },
  b: { entry: true, imports: ['core', 'card'], lazy: ['dialog'], writes: ['a-b', 'in-most', 'shell'] },
  c: { entry: true, imports: ['core'], lazy: ['chart'], writes: ['in-most', 'card'] },
  d: { entry: true, imports: ['core'], writes: ['in-most'] },
  e: { entry: true, imports: ['core'] },
  f: { entry: true, imports: ['core'] },
  card: { imports: ['core'], writes: ['card'] },
  dialog: { imports: ['core'], lazy: ['picker'], writes: ['only-dialog', 'a-dialog', 'in-lazy'] },
  picker: { imports: ['core'], writes: ['only-picker', 'dialog-picker'] },
  chart: { imports: ['core'], writes: ['in-lazy'] },
}

/** One page, whose routes are chunks `import()` loads. */
const ROUTES: Record<string, Chunk> = {
  core: { entry: true, lazy: ['one', 'two', 'three', 'four', 'five'], writes: ['shell'] },
  one: { imports: ['core'], writes: ['only-one', 'one-two', 'in-most', 'shell'] },
  two: { imports: ['core'], writes: ['one-two', 'in-most'] },
  three: { imports: ['core'], writes: ['in-most'] },
  four: { imports: ['core'], writes: ['in-most'] },
  five: { imports: ['core'] },
}

describe('which sheets hold the rules of a class', () => {
  describe('where only a browser renders the pages', () => {
    test('are those of every chunk writing it', () => {
      const { where } = plan(PAGES, { renderedBy: 'browser' })
      expect(where('only-a', 'a-b', 'only-dialog', 'a-dialog', 'in-lazy', 'only-picker')).toEqual({
        'only-a': 'a',
        'a-b': 'a b',
        'only-dialog': 'dialog',
        'a-dialog': 'a dialog',
        'in-lazy': 'chart dialog',
        'only-picker': 'picker',
      })
    })

    test('and of a route loaded with import() alike', () => {
      const { where } = plan(ROUTES, { renderedBy: 'browser' })
      expect(where('only-one', 'one-two')).toEqual({ 'only-one': 'one', 'one-two': 'one two' })
    })

    test('is the entry sheet for one the code every page loads writes, or none does', () => {
      expect(plan(PAGES, { renderedBy: 'browser' }).where('shell', 'nobody')).toEqual({
        shell: 'entry',
        nobody: 'entry',
      })
      expect(plan(ROUTES, { renderedBy: 'browser' }).where('shell')).toEqual({ shell: 'entry' })
    })

    /** Six pages and three `import()`s: four copies serve the pages, and five would not. */
    test('is the entry sheet where most of what is loaded would hold a copy', () => {
      const pages = plan(PAGES, { renderedBy: 'browser' })
      expect(pages.where('in-most')).toEqual({ 'in-most': 'a b c d' })
      const more = { ...PAGES, e: { ...PAGES.e, writes: ['in-most'] } }
      expect(plan(more, { renderedBy: 'browser' }).where('in-most')).toEqual({ 'in-most': 'entry' })
      expect(plan(ROUTES, { renderedBy: 'browser' }).where('in-most')).toEqual({ 'in-most': 'entry' })
    })
  })

  describe('where a server renders them first', () => {
    test('are those a page rendering it links with its markup', () => {
      const { where } = plan(PAGES, { renderedBy: 'server' })
      expect(where('only-a', 'a-b', 'a-dialog', 'dialog-picker')).toEqual({
        'only-a': 'a',
        'a-b': 'a b',
        // The dialog's own sheet would come with its script, after the markup: the pages opening it have it.
        'a-dialog': 'a b',
        'dialog-picker': 'picker',
      })
      const shared = { ...PAGES, chart: { ...PAGES.chart, writes: ['in-lazy', 'dialog-picker'] } }
      expect(plan(shared, { renderedBy: 'server' }).where('dialog-picker', 'in-lazy')).toEqual({
        // The picker opens from the dialog, and that from two pages.
        'dialog-picker': 'a b c',
        'in-lazy': 'a b c',
      })
    })

    /** Page f links the dialog's sheet, and says nothing of what a and b link. */
    test('covers the pages that come to a chunk by an import() beside those importing it', () => {
      const imported = { ...PAGES, f: { ...PAGES.f, imports: ['core', 'dialog'] } }
      expect(plan(imported, { renderedBy: 'server' }).where('only-dialog', 'a-dialog', 'in-lazy')).toEqual({
        'only-dialog': 'dialog',
        'a-dialog': 'a b dialog',
        // Four of the six pages: a and b, c by the chart, and f.
        'in-lazy': 'entry',
      })
    })

    /** Any page can render what the code every page loads does. */
    test('is the entry sheet where the code every page loads leads to a chunk writing it', () => {
      const opened = { ...PAGES, core: { ...PAGES.core, lazy: ['dialog'] } }
      expect(plan(opened, { renderedBy: 'server' }).where('a-dialog', 'only-dialog', 'a-b')).toEqual({
        'a-dialog': 'entry',
        'only-dialog': 'dialog',
        'a-b': 'a b',
      })
    })

    /** A client's router loads each page's entry with `import()`, and no server renders a page inside another. */
    test('does not take a page for one every other leads to', () => {
      const routed = { ...PAGES, core: { ...PAGES.core, lazy: ['a', 'b', 'c', 'd', 'e', 'f'] } }
      const names = ['only-a', 'a-b', 'a-dialog', 'only-dialog']
      expect(plan(routed, { renderedBy: 'server' }).where(...names)).toEqual(
        plan(PAGES, { renderedBy: 'server' }).where(...names),
      )
    })

    /** But one a chunk loaded with `import()` imports is rendered inside the page loading that chunk. */
    test('covers a page that comes to another page’s module by an import()', () => {
      const nested = {
        ...PAGES,
        c: { ...PAGES.c, writes: ['c-d'] },
        d: { ...PAGES.d, writes: ['c-d'] },
        f: { ...PAGES.f, lazy: ['panel'] },
        panel: { imports: ['core', 'c'] },
      }
      expect(plan(nested, { renderedBy: 'server' }).where('c-d')).toEqual({ 'c-d': 'c d f' })
    })

    test('is a chunk’s own for one it alone writes, however it is loaded', () => {
      expect(plan(PAGES, { renderedBy: 'server' }).where('only-dialog', 'only-picker')).toEqual({
        'only-dialog': 'dialog',
        'only-picker': 'picker',
      })
      expect(plan(ROUTES, { renderedBy: 'server' }).where('only-one')).toEqual({ 'only-one': 'one' })
    })

    test('is the entry sheet where nothing links the chunks writing it', () => {
      // Every route opens from the one page, which has nothing but the entry sheet until they do.
      expect(plan(ROUTES, { renderedBy: 'server' }).where('one-two')).toEqual({ 'one-two': 'entry' })
      // And one nothing is known to load.
      const stray = { ...PAGES, stray: { writes: ['a-b'] } }
      expect(plan(stray, { renderedBy: 'server' }).where('a-b')).toEqual({ 'a-b': 'entry' })
    })

    test('goes by where a class passed in at runtime can meet it', () => {
      const { where } = plan(PAGES, { renderedBy: 'server', joined: { dialog: ['only-dialog'] } })
      expect(where('only-dialog')).toEqual({ 'only-dialog': 'a b' })
    })

    test('is the entry sheet for one that code of another environment puts on a page', () => {
      const beyond = { classes: new Set(['only-a', 'a-b', 'nobody']) }
      const { where, destinations } = plan(PAGES, { renderedBy: 'server', beyond })
      expect(where('only-a', 'a-b', 'only-dialog')).toEqual({
        'only-a': 'entry',
        'a-b': 'entry',
        'only-dialog': 'dialog',
      })
      expect(destinations.has('nobody')).toBe(false)
    })
  })

  describe('where the run has not said what renders them', () => {
    test('is a chunk’s own for one it alone writes, and otherwise the entry sheet', () => {
      const { where } = plan(PAGES)
      expect(where('only-a', 'only-dialog', 'a-b', 'a-dialog', 'in-lazy')).toEqual({
        'only-a': 'a',
        'only-dialog': 'dialog',
        'a-b': 'entry',
        'a-dialog': 'entry',
        'in-lazy': 'entry',
      })
      expect(plan(ROUTES).where('only-one', 'one-two')).toEqual({ 'only-one': 'one', 'one-two': 'entry' })
    })

    test('is the entry sheet for one a class passed in at runtime can meet', () => {
      expect(plan(PAGES, { joined: { a: ['only-a'] } }).where('only-a')).toEqual({ 'only-a': 'entry' })
    })

    /** Its sheet would be linked before the one the entry sheet is linked by, and the two compare by that. */
    test('is the entry sheet for a chunk that imports nothing carrying it', () => {
      const apart = { ...PAGES, a: { ...PAGES.a, imports: ['core', 'card', 'icons'] }, icons: { writes: ['icon'] } }
      expect(plan(apart).where('icon')).toEqual({ icon: 'entry' })
      expect(plan(apart, { renderedBy: 'server' }).where('icon')).toEqual({ icon: 'icons' })
      expect(plan(apart, { renderedBy: 'browser' }).where('icon')).toEqual({ icon: 'icons' })
    })

    test('keeps rules that have to stand together in the entry sheet unless one chunk needs them all', () => {
      const pages = { ...PAGES, d: { ...PAGES.d, writes: ['in-most', 'only-d'] } }
      const together = (options: Parameters<typeof plan>[1], ...classNames: string[]) => {
        const { combine, destinations } = plan(pages, options)
        return combine(classNames.map((name) => destinations.get(name)!))
      }
      expect(together({}, 'only-picker', 'dialog-picker')).toEqual(['picker'])
      expect(together({}, 'only-a', 'only-d')).toBeUndefined()

      const renderedBy = 'server'
      expect(together({ renderedBy }, 'only-a', 'only-d')).toEqual(['a', 'd'])
      expect(together({ renderedBy }, 'only-a', 'a-b')).toEqual(['a', 'b'])
      // Four of the six pages would hold a copy.
      expect(together({ renderedBy }, 'a-b', 'only-d', 'in-lazy')).toBeUndefined()
    })
  })

  /** A framework links the sheets of what a server renders by rules of its own. */
  test('is as where nothing was said for a server’s own output', () => {
    const { where } = plan(PAGES, { browser: false, renderedBy: 'server' })
    expect(where('only-a', 'only-dialog', 'a-dialog')).toEqual({
      'only-a': 'entry',
      'only-dialog': 'dialog',
      'a-dialog': 'entry',
    })
  })

  /** A chunk's imports' sheets are linked with its own, so a copy beside them serves nobody. */
  test('is not one always loaded with another of them', () => {
    const chunks: Record<string, Chunk> = {
      core: {},
      a: { entry: true, imports: ['core', 'card'], writes: ['card'] },
      b: { entry: true, imports: ['core', 'left'], writes: ['round'] },
      c: { entry: true, imports: ['core', 'right'] },
      d: { entry: true, imports: ['core'], writes: ['card'] },
      card: { writes: ['card'] },
      left: { imports: ['right'], writes: ['round'] },
      right: { imports: ['left'], writes: ['round'] },
    }
    for (const renderedBy of ['browser', 'server'] as const) {
      expect(plan(chunks, { renderedBy }).where('card', 'round'), renderedBy).toEqual({
        card: 'card d',
        // These two import each other: either is loaded with both, and the first has the rules.
        round: 'left',
      })
    }
  })

  /** Vike's client router, or the entry starting React Router's: nothing says what links its chunks' sheets. */
  test('is the entry sheet for what an entry that loads no sheet imports', () => {
    const chunks = {
      ...PAGES,
      router: { entry: true, imports: ['links'], writes: ['router'] },
      links: { writes: ['a-b'] },
    }
    for (const renderedBy of ['browser', 'server', undefined] as const) {
      expect(plan(chunks, { renderedBy }).where('router', 'a-b')).toEqual({ router: 'entry', 'a-b': 'entry' })
    }
  })

  test('says which modules the code every page loads holds, for what a server renders beside it', () => {
    const { session } = plan(PAGES, { renderedBy: 'server' })
    expect(session.bundledModules.get('client')!.withSheet).toEqual(new Set(['/core.tsx']))
  })
})

describe('routing selectors that reach other elements', () => {
  const sheet = (body: string) => ':root{--made-with-bamboo:1}@layer utilities{' + body + '}'
  // The broad rule is the only reason to split. Four pages use the same component.
  const pages = (count: number) =>
    Object.fromEntries([
      ['core', {}],
      ...[...'abcdef'].map((name, i) => [
        name,
        { entry: true, imports: ['core'], writes: i < count ? ['parent'] : [] },
      ]),
    ]) as Record<string, Chunk>
  const selector = '.parent>*,.parent span,.parent+:first-child{color:red}'
  test.each(['browser', 'server'] as const)('spares unrelated pages in a %s-rendered app', (renderedBy) => {
    const made = plan(pages(4), { renderedBy })
    made.session.prunableClasses.add('parent')
    const css = sheet('@layer u0{.parent{display:grid}}@layer u1{' + selector + '}')
    const split = splitStaticCss(css, made.session, made)
    expect(made.destinations.size).toBe(0)
    expect([...split.chunks.keys()]).toEqual([...'abcd'])
    for (const chunk of split.chunks.values()) {
      expect(chunk).toContain(selector)
      expect(chunk).not.toContain('display:grid')
    }
    expect(split.css).toContain('display:grid')
    expect(split.css).not.toContain('color:red')
    expect(withoutMoved(css, made.session, split.moved)).toBe(split.css)
  })

  test('keeps unproven or global rules and selectors that can match without the carrier', () => {
    const css = sheet(selector)
    for (const made of [
      plan(pages(4)),
      plan(pages(6), { renderedBy: 'browser' }),
      plan(pages(4), { renderedBy: 'server', beyond: { classes: new Set(['parent']) } }),
    ]) {
      made.session.prunableClasses.add('parent')
      expect(splitStaticCss(css, made.session, made).chunks.size).toBe(0)
    }
    const made = plan(pages(4), { renderedBy: 'server' })
    made.session.prunableClasses.add('parent')
    expect(splitStaticCss(sheet(':not(.parent) span{color:red}'), made.session, made).chunks.size).toBe(0)
  })

  test('keeps the whole order-dependent group in each sheet, or in the entry when it spans every page', () => {
    for (const count of [4, 6]) {
      const chunks = pages(0)
      for (const [i, name] of [...'abcdef'].entries()) if (i < count) chunks[name]!.writes = [i < 3 ? 'red' : 'blue']
      const made = plan(chunks, { renderedBy: 'server' })
      made.session.prunableClasses = new Set(['red', 'blue'])
      const rules = '.red span{color:red}.blue span{color:blue}'
      const split = splitStaticCss(sheet(rules), made.session, made)
      if (count === 4) {
        expect([...split.chunks.keys()]).toEqual([...'abcd'])
        for (const css of split.chunks.values()) expect(css).toContain(rules)
      } else {
        expect(split.chunks.size).toBe(0)
        expect(split.css).toContain(rules)
      }
    }
  })
})
