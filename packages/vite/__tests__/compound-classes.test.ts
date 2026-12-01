import { describe, expect, test } from 'vitest'
import { cascadeOrder } from '../../core/__tests__/cascade-oracle'
import { bare } from '../src/class-name'
import { compoundClassName, isAtomClassName, parseCompoundEntry } from '../src/compound-class'
import { splitStaticCss, type CoOccurrences } from '../src/css-output-module'
import { pruneStaticCss } from '../src/prune-static-css'
import { createStaticCompilationSession } from '../src/static-session'
import { compiledRuntime, createFoldFixture } from './fixture'

/**
 * Compound classes: one class for the atoms of a class string only an element reads.
 *
 * The runtime `cx` merges classes by reading atom names, so a string it can reach keeps its atoms. One
 * that reaches nothing but the `className` of an element is never merged again, and a production build
 * writes one class for it, which the stylesheet adds to every rule its atoms have.
 */

const head = `import { css, cx } from 'styled-system/css'\n`

/** What a module folds to with compounds, and what each compound it wrote stands for. */
const foldCompound = (code: string, config?: Parameters<typeof createFoldFixture>[0]) => {
  const fixture = createFoldFixture(config)
  const result = fixture.foldCompound(head + code)
  const compounds = new Map(
    (result.compounds ?? []).map((entry) => {
      const { name, atoms } = parseCompoundEntry(entry)
      return [name, atoms] as const
    }),
  )
  return { ...result, compounds, fixture }
}

/** The class strings a folded module writes, as literals. */
const literals = (code: string) => [...code.matchAll(/"([^"]*)"/g)].map((match) => match[1]!)

const COMPOUND = /^_[\w-]{7}$/

describe('which class strings are written as compounds', () => {
  test('a style written as the className of an element', () => {
    const { code, compounds } = foldCompound(
      `export const A = () => <div className={css({ color: 'red', padding: '4' })} />`,
    )
    const [name] = [...compounds.keys()]
    expect(name).toMatch(COMPOUND)
    expect(code).toContain(`className={"${name}"}`)
    expect(compounds.get(name!)).toHaveLength(2)
    expect(compounds.get(name!)!.every((atom) => isAtomClassName(atom))).toBe(true)
  })

  test('only in a production build: the fold a dev server runs writes atoms', () => {
    const fixture = createFoldFixture()
    const result = fixture.fold(`${head}export const A = () => <div className={css({ color: 'red', padding: '4' })} />`)
    expect(result.compounds).toBeUndefined()
    expect(literals(result.code)[0]!.split(' ')).toHaveLength(2)
  })

  test('through a condition, a logical operator and a template', () => {
    const { code, compounds } = foldCompound(
      `export const A = ({ on }) => <>
        <span className={on ? css({ color: 'green', margin: '3' }) : \`x \${css({ color: 'pink', margin: '4' })}\`} />
        <span className={on && css({ color: 'blue', margin: '5' })} />
      </>`,
    )
    expect(compounds.size).toBe(3)
    for (const name of compounds.keys()) expect(code).toContain(`"${name}"`)
    expect(code).toContain('`x ${"')
  })

  test('not a string handed to a component, which may join it with cx', () => {
    const { compounds } = foldCompound(
      `export const A = () => <Button className={css({ color: 'red', padding: '4' })} />`,
    )
    expect(compounds.size).toBe(0)
  })

  test('not a string read any other way', () => {
    const { compounds } = foldCompound(
      `export const styles = { root: css({ color: 'red', padding: '4' }) }
       export const f = () => css({ color: 'blue', padding: '4' })
       export const A = () => <div className={[css({ color: 'green', padding: '4' })].join(' ')} />`,
    )
    expect(compounds.size).toBe(0)
  })

  test('not a string of one atom, which a compound would not shorten', () => {
    const { compounds } = foldCompound(`export const A = () => <div className={css({ color: 'red' })} />`)
    expect(compounds.size).toBe(0)
  })

  describe('a module-scope binding', () => {
    test('that only elements read', () => {
      const { code, compounds } = foldCompound(
        `const card = css({ color: 'red', padding: '4' })
         export const A = ({ on }) => <><li className={card} /><li className={on ? card : undefined} /></>`,
      )
      const [name] = [...compounds.keys()]
      expect(code).toContain(`const card = "${name}"`)
    })

    test('not one the module exports, which another module may join with cx', () => {
      const { compounds } = foldCompound(
        `export const card = css({ color: 'red', padding: '4' })
         export const A = () => <li className={card} />`,
      )
      expect(compounds.size).toBe(0)
    })

    test('not one read otherwise as well', () => {
      const { compounds } = foldCompound(
        `const card = css({ color: 'red', padding: '4' })
         export const A = () => <li className={card} />
         export const B = () => <Item className={card} />`,
      )
      expect(compounds.size).toBe(0)
    })

    test('that a cx() the compiler composes reads, since it reads the declarations and not the string', () => {
      const { code, compounds } = foldCompound(
        `const base = css({ color: 'red', padding: '4' })
         const raised = css({ boxShadow: 'md', margin: '2' })
         export const A = ({ on }) => <div className={cx(base, on && raised)} />`,
      )
      const base = /const base = "(_[\w-]{7})"/.exec(code)?.[1]
      const raised = /const raised = "(_[\w-]{7})"/.exec(code)?.[1]
      expect(base).toBeDefined()
      expect(raised).toBeDefined()
      // The call is written as what both answers share and the rest of each, which here are the
      // bindings' own atoms: the same compounds, named alike.
      expect(literals(code).slice(2).sort()).toEqual([base, `${base} ${raised}`].sort())
      expect(compounds.size).toBe(2)
    })

    test('not one a cx() left to the runtime reads, which merges its atoms', () => {
      const { code, compounds } = foldCompound(
        `const tab = css({ display: 'flex', gap: '1' })
         export const A = (props) => <ul className={cx(tab, props.className)} />`,
      )
      expect(code).toContain('cx(tab, props.className)')
      expect(compounds.size).toBe(0)
    })

    test('that a cx() joining a class passed in composes, where the binding is not what it passes on', () => {
      const { code, compounds } = foldCompound(
        `const tab = css({ display: 'flex', gap: '1' })
         export const A = ({ on, className }) => <ul className={cx(tab, on && css({ color: 'red' }), className)} />`,
      )
      expect(code).toMatch(/const tab = "_[\w-]{7}"/)
      // The call itself still joins `className` at runtime, so what it composes keeps its atoms.
      expect(code).toMatch(/cx\(\(on\) \? "[^"]*:[^"]*" : "[^"]*:[^"]*", className\)/)
      expect(compounds.size).toBe(1)
    })
  })

  describe('a cx()', () => {
    test('of no condition, as one compound', () => {
      const { code, compounds } = foldCompound(
        `export const A = () => <div className={cx(css({ color: 'red', padding: '4' }), css({ color: 'blue' }))} />`,
      )
      const [name] = [...compounds.keys()]
      expect(code).toContain(`className={"${name}"}`)
      expect(compounds.get(name!)!.some((atom) => atom.includes('blue'))).toBe(true)
    })

    test('keeping a class passed through as written', () => {
      const { code, compounds } = foldCompound(
        `export const A = () => <div className={cx('external', css({ color: 'red', padding: '4' }))} />`,
      )
      const [name] = [...compounds.keys()]
      expect(literals(code)).toEqual([`external ${name}`])
    })

    test('written out whole, as the atoms every combination holds and the rest of each', () => {
      const { code, compounds } = foldCompound(
        `export const A = ({ on, big }) => <div className={cx(
           css({ display: 'flex', gap: '2', padding: '4', color: 'black' }),
           on && css({ color: 'red', margin: '1' }),
           big && css({ fontSize: 'xl', lineHeight: '2' }),
         )} />`,
      )
      const written = literals(code)
      expect(written).toHaveLength(4)
      // One compound of what all four share, in every string.
      const shared = written
        .map((string) => new Set(string.split(' ')))
        .reduce((a, b) => new Set([...a].filter((name) => b.has(name))))
      expect(shared.size).toBe(1)
      const [base] = [...shared]
      expect(compounds.get(base!)!.map(bare).sort()).toEqual(
        expect.arrayContaining([expect.stringContaining('d_flex'), expect.stringContaining('gap_2')]),
      )
      // The shared atoms are written into the stylesheet once, not once per combination.
      const counts = new Map<string, number>()
      for (const atoms of compounds.values()) for (const atom of atoms) counts.set(atom, (counts.get(atom) ?? 0) + 1)
      for (const atom of compounds.get(base!)!) expect(counts.get(atom)).toBe(1)
    })

    test('in segments, as a compound per answer', () => {
      const flags = ['a', 'b', 'c', 'd', 'e', 'f']
      // Each sets two properties no other sets, so each is a group of its own.
      const pairs = [
        ['color', 'borderColor'],
        ['margin', 'opacity'],
        ['padding', 'cursor'],
        ['width', 'flexGrow'],
        ['height', 'order'],
        ['top', 'left'],
      ]
      const { code, compounds } = foldCompound(
        `export const A = ({ ${flags.join(', ')} }) => <div className={cx(
           css({ display: 'flex', gap: '1' }),
           ${flags.map((flag, index) => `${flag} && css({ ${pairs[index]![0]}: '1', ${pairs[index]![1]}: '1' })`).join(',\n')}
         )} />`,
      )
      expect(code).toContain('cxJoin(')
      // The constant classes, and each condition's answer: one compound each, not one per combination.
      expect(compounds.size).toBe(1 + flags.length)
    })
  })

  describe('a className passed in as one name', () => {
    /**
     * The expression written as the element's `className`, run with the helpers the plugin serves
     * against `className` and `lines`, its classes with each compound written as its atoms: what an
     * element carries, as the cascade reads it.
     */
    const run = (source: string, compounding: boolean) => {
      const fixture = createFoldFixture()
      const result = compounding ? fixture.foldCompound(head + source) : fixture.fold(head + source)
      const compounds = new Map(
        (result.compounds ?? []).map((entry) => [parseCompoundEntry(entry).name, parseCompoundEntry(entry).atoms]),
      )
      // The tables and bindings the module declares, which the expression reads.
      const tables = result.code
        .split('\n')
        .filter((line) => line.trimStart().startsWith('const '))
        .join('\n')
      const expression = /className=\{(.*)\} \/>/.exec(result.code)![1]!
      const evaluate = new Function(
        'cx',
        'cvaMap',
        'cvaJoin',
        'cxJoin',
        `${tables}\nreturn (className, lines, on) => ${expression}`,
      )(compiledRuntime.cx, compiledRuntime.cvaMap, compiledRuntime.cvaJoin, compiledRuntime.cxJoin) as (
        className?: string,
        lines?: boolean,
        on?: boolean,
      ) => string
      const atoms = (className?: string, lines?: boolean, on?: boolean) =>
        evaluate(className, lines, on)
          .split(' ')
          .filter(Boolean)
          .flatMap((name) => compounds.get(name) ?? [name])
          .sort()
      return { code: result.code, compounds, evaluate, atoms }
    }

    const cases = {
      'a style': `const tab = css({ display: 'flex', gap: '1' })
        export const A = ({ className }) => <ul className={cx(tab, className)} />`,
      'styles and a condition': `const tab = css({ display: 'flex', gap: '1' })
        export const A = ({ className, on }) => <ul className={cx(tab, on && css({ color: 'red', gap: '2' }), className)} />`,
      'a recipe lookup': `const code = cva({ base: { fontFamily: 'mono', fontSize: 'sm' }, variants: { lines: { true: { paddingLeft: '4', fontSize: 'xs' } } } })
        export const A = ({ className, lines }) => <code className={cx(code({ lines }), className)} />`,
    }

    for (const [name, source] of Object.entries(cases)) {
      test(`merges ${name} only where a class is passed, and is a compound where none is`, () => {
        const withCva = source.includes('cva(')
          ? source.replace('const code', `import { cva } from 'styled-system/css'\nconst code`)
          : source
        const compounded = run(withCva, true)
        const atomic = run(withCva, false)
        expect(compounded.code).toMatch(/className=\{\(className \? /)
        for (const passed of [undefined, '', 'external', '_Btm_AK:c_blue']) {
          for (const lines of [false, true]) {
            for (const on of [false, true]) {
              expect(compounded.atoms(passed, lines, on), `${passed} ${lines} ${on}`).toEqual(
                atomic.atoms(passed, lines, on),
              )
            }
          }
        }
        // Where none is passed, one class or two: what every answer shares, and the rest.
        expect(compounded.evaluate(undefined, true, true).split(' ').length).toBeLessThanOrEqual(2)
      })
    }
  })

  describe('a class passed in between two styles', () => {
    /** The atoms of `color` the class an element carries ends with, as the runtime `cx` leaves them. */
    const colorsOf = (fold: (code: string) => { code: string }, source: string, passed: string) => {
      const { code } = fold(head + source)
      const tables = code
        .split('\n')
        .filter((line) => line.trimStart().startsWith('const '))
        .join('\n')
      const expression = /className=\{(.*)\} \/>/.exec(code)![1]!
      const evaluate = new Function('cx', 'cvaMap', 'css', `${tables}\nreturn (className, size) => ${expression}`)(
        compiledRuntime.cx,
        compiledRuntime.cvaMap,
        () => {
          throw new Error('a css() call was left uncompiled')
        },
      ) as (className: string, size: string) => string
      return { code, classes: evaluate(passed, 'sm').split(' ') }
    }

    for (const [name, source] of Object.entries({
      styles: `export const A = ({ className }) => <div className={cx(css({ margin: '1' }), className, css({ color: 'red' }))} />`,
      'a recipe lookup': `import { cva } from 'styled-system/css'
        const button = cva({ base: { margin: '1' }, variants: { size: { sm: { padding: '1' } } } })
        export const A = ({ className, size }) => <div className={cx(button({ size }), className, css({ color: 'red' }))} />`,
    })) {
      test(`keeps the style after it winning, beside ${name}`, () => {
        const fixture = createFoldFixture()
        // A class passed in setting `color`, as the runtime `cx` reads one.
        const blue = /"([^"]*c_blue[^"]*)"/.exec(
          fixture.fold(`${head}export const b = css({ color: 'blue' })`).code,
        )![1]!
        for (const fold of [fixture.fold, fixture.foldCompound]) {
          const { classes } = colorsOf(fold, source, blue)
          expect(classes.some((name) => name.includes('c_red'))).toBe(true)
          expect(classes).not.toContain(blue)
        }
      })
    }
  })

  describe('a recipe lookup', () => {
    test("written as an element's className, with its leaves as compounds", () => {
      const { code, compounds } = foldCompound(
        `import { cva } from 'styled-system/css'
         const code = cva({ base: { fontFamily: 'mono', fontSize: 'sm' }, variants: { lines: { true: { paddingLeft: '4', counterReset: 'line' } } } })
         export const A = ({ lines }) => <><code className={code({ lines })} /><code className={code({ lines: true })} /></>`,
      )
      const table = /const __bambooLookup\d+ = (.*);/.exec(code)![1]!
      const leaves = (JSON.parse(table) as [number, unknown[], string[]])[2]
      // The base's atoms once, as one compound both leaves hold.
      const [base] = leaves[0]!.split(' ')
      expect(leaves[1]!.split(' ')).toContain(base)
      expect(compounds.get(base!)).toHaveLength(2)
      // A selection the build knows is one compound.
      expect(code).toMatch(/className=\{"_[\w-]{7}"\}/)
    })

    test('not one read through a slot, or handed to a component', () => {
      const { compounds } = foldCompound(
        `import { cva } from 'styled-system/css'
         const code = cva({ base: { fontFamily: 'mono', fontSize: 'sm' }, variants: { lines: { true: { paddingLeft: '4' } } } })
         export const A = ({ lines }) => <Code className={code({ lines })} />`,
      )
      expect(compounds.size).toBe(0)
    })
  })

  test("past the project's prefix", () => {
    const { compounds } = foldCompound(
      `export const A = () => <div className={css({ color: 'red', padding: '4' })} />`,
      {
        prefix: 'pf',
      },
    )
    const [[name, atoms]] = [...compounds]
    expect(name).toMatch(/^pf-_[\w-]{7}$/)
    expect(atoms!.every((atom) => isAtomClassName(atom, 'pf'))).toBe(true)
  })
})

describe('a compound class name', () => {
  test('is the same for the same atoms in any order, and differs for others', () => {
    expect(compoundClassName(['_a:1', '_b:2'])).toBe(compoundClassName(['_b:2', '_a:1']))
    expect(compoundClassName(['_a:1', '_b:2'])).not.toBe(compoundClassName(['_a:1', '_b:3']))
  })

  test('is never read as an atom by the runtime cx', () => {
    const name = compoundClassName(['_AQSe3b:h5u26', '_Btm_AK:MUHWE'])
    expect(name).not.toContain(':')
    expect(isAtomClassName(name)).toBe(false)
  })
})

/** A sheet as the output pass reads it, in the utilities layer and marked as Bamboo's. */
const SENTINEL = ':root{--made-with-bamboo:x}'

/**
 * For each property, what an element carrying `classes` matches in `css`, ranked weakest first, with
 * each of those classes written `&`: the same for two class lists means an element renders the same
 * with either.
 */
const matched = (css: string, classes: ReadonlySet<string>) => {
  const ranked: Record<string, string[]> = {}
  for (const [property, entries] of Object.entries(cascadeOrder(css))) {
    const mine = entries.flatMap((entry) => {
      let named = false
      const written = entry.replace(/\.((?:\\.|[\w-])+)/g, (token, name: string) => {
        if (!classes.has(bare(name))) return token
        named = true
        return '&'
      })
      return named ? [written] : []
    })
    if (mine.length) ranked[property] = mine
  }
  return ranked
}

describe('the stylesheet a compound is used with', () => {
  test('gives an element carrying it exactly what it gave one carrying its atoms, in the cascade', () => {
    const { compounds, fixture, folded } = foldCompound(
      `const card = css({ color: 'red', padding: '4', _hover: { color: 'blue' }, md: { padding: '8' } })
       export const A = ({ on, big }) => <>
         <li className={card} />
         <div className={cx(
           css({ display: 'flex', gap: '2', padding: '4', color: 'black', _focus: { outline: 'none' } }),
           on && css({ color: 'red', margin: '1', _dark: { color: 'white' } }),
           big && css({ fontSize: 'xl', lineHeight: '2', md: { fontSize: '2xl' } }),
         )} />
       </>`,
    )
    expect(compounds.size).toBeGreaterThan(3)
    const sheet = fixture.getStyleSetCss() + SENTINEL
    const session = createStaticCompilationSession()
    for (const [name, atoms] of compounds) session.compoundAtoms.set(name, atoms)
    const written = folded.flatMap((entry) => entry.classNames)
    for (const string of written) for (const name of string.split(' ')) session.usedClasses.add(name)
    const aliased = pruneStaticCss(sheet, session, { prune: false })

    // Each class string as written, against the atoms it was composed from.
    for (const string of written) {
      const names = new Set(string.split(' ').filter(Boolean))
      const atoms = new Set([...names].flatMap((name) => compounds.get(name) ?? [name]).map(bare))
      expect(matched(aliased, names), string).toEqual(matched(sheet, atoms))
    }
  })

  test('names a compound in each rule of its atoms, beside them', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    const css = `@layer utilities{@layer s1{._aaaaaa\\:1{color:red}}@layer s2{._bbbbbb\\:2:hover{margin:0}}}${SENTINEL}`
    const result = pruneStaticCss(css, session, { prune: false })
    expect(result).toContain('._aaaaaa\\:1,._cmpnd01{color:red}')
    expect(result).toContain('._bbbbbb\\:2:hover,._cmpnd01:hover{margin:0}')
  })

  test('drops an atom nothing names but the compound, and keeps one named on its own', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    session.usedClasses.add('_bbbbbb\\:2')
    session.prunableClasses.add('_aaaaaa\\:1')
    session.prunableClasses.add('_bbbbbb\\:2')
    const css = `@layer utilities{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}}${SENTINEL}`
    const result = pruneStaticCss(css, session)
    expect(result).toContain('@layer utilities{._cmpnd01{color:red}._bbbbbb\\:2,._cmpnd01{margin:0}}')
  })

  test('prunes a copy of a sheet it pruned again without naming a compound twice or missing its atoms', () => {
    // A framework copying one environment's sheet into another, whose output pass prunes the copy.
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    session.usedClasses.add('_bbbbbb\\:2')
    session.prunableClasses.add('_aaaaaa\\:1')
    session.prunableClasses.add('_bbbbbb\\:2')
    const css = `@layer utilities{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}}${SENTINEL}`
    const required = new Set(['_cmpnd01', '_bbbbbb\\:2'])
    const once = pruneStaticCss(css, session, { requiredClasses: required })
    expect(pruneStaticCss(once, session, { requiredClasses: required })).toBe(once)
  })

  test('names a compound alongside an atom a selector names twice, wherever it does', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    const css = `@layer utilities{._aaaaaa\\:1+._aaaaaa\\:1{margin-top:4px}._bbbbbb\\:2{color:red}}${SENTINEL}`
    const result = pruneStaticCss(css, session, { prune: false })
    expect(result).toContain(':is(._aaaaaa\\:1,._cmpnd01)+:is(._aaaaaa\\:1,._cmpnd01){margin-top:4px}')
  })

  test('gives rules to a compound it is required to have, though nothing it counts as used names it', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    const css = `@layer utilities{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}}${SENTINEL}`
    const result = pruneStaticCss(css, session, { requiredClasses: new Set(['_cmpnd01']) })
    expect(result).toContain('._aaaaaa\\:1,._cmpnd01{color:red}')
  })

  test('gives no rules to a compound nothing uses', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    const css = `@layer utilities{._aaaaaa\\:1{color:red}}${SENTINEL}`
    expect(pruneStaticCss(css, session, { prune: false })).not.toContain('_cmpnd01')
  })

  test('fails a compound one of whose atoms has no rule, rather than ship it unstyled', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    const css = `@layer utilities{._aaaaaa\\:1{color:red}}${SENTINEL}`
    expect(() => pruneStaticCss(css, session, { requiredClasses: new Set(['_cmpnd01']) })).toThrow(/_bbbbbb:2/)
  })

  test('records which compounds it gave rules, for a later environment, when the run writes them', () => {
    const session = createStaticCompilationSession()
    session.compoundClasses = true
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    pruneStaticCss(`@layer utilities{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}}${SENTINEL}`, session)
    expect([...session.prunedClasses].filter((entry) => entry.startsWith('\0'))).toEqual([
      '\0compounds',
      '\0compound _cmpnd01',
    ])
  })
})

describe('the per-chunk split, with a compound', () => {
  test('holds a compound whose rules share a sublayer with a class on the same element', () => {
    const session = createStaticCompilationSession()
    const css =
      `@layer utilities{@layer s1,s2;` +
      `@layer s1{._cmpnd01{color:red}}` +
      `@layer s2{._cmpnd01{margin:0}._other00{margin:4px}}` +
      `}${SENTINEL}`
    const together: CoOccurrences = new Map([
      ['_cmpnd01', new Set(['_other00'])],
      ['_other00', new Set(['_cmpnd01'])],
    ])
    // The compound would leave for a lazy chunk and the class beside it stay: their `s2` rules
    // would then resolve by which sheet the document parsed first.
    const { chunks } = splitStaticCss(css, session, new Map([['_cmpnd01', 'route.js']]), together)
    expect(chunks.size).toBe(0)
  })

  test('moves a compound with all its rules where nothing beside it competes', () => {
    const session = createStaticCompilationSession()
    const css = `@layer utilities{@layer s1,s2;@layer s1{._cmpnd01{color:red}}@layer s2{._cmpnd01{margin:0}}}${SENTINEL}`
    const { css: entry, chunks } = splitStaticCss(css, session, new Map([['_cmpnd01', 'route.js']]))
    expect(entry).not.toContain('_cmpnd01')
    expect(chunks.get('route.js')).toContain('._cmpnd01{color:red}')
    expect(chunks.get('route.js')).toContain('._cmpnd01{margin:0}')
  })
})
