import { logger } from '@bamboocss/logger'
import postcss from 'postcss'
import { describe, expect, test, vi } from 'vitest'
import { cascadeEntries, cascadeOrder, compareCascade, describeEntry } from '../../core/__tests__/cascade-oracle'
import chrome from '../../core/__tests__/chrome-shorthands.json' with { type: 'json' }
import { bare } from '../src/class-name'
import {
  compoundClassName,
  conditionStylesAnotherElement,
  isAtomClassName,
  matchesNestingElement,
  parseCompoundEntry,
  shortCompoundNames,
} from '../src/compound-class'
import { splitStaticCss } from '../src/css-output-module'
import { pruneStaticCss } from '../src/prune-static-css'
import { createStaticCompilationSession } from '../src/static-session'
import type { FoldResult } from '../src/fold'
import { compiledRuntime, createFoldFixture } from './fixture'
import { planOf } from './split-fixture'

/**
 * Compound classes: one class for the atoms of a class string, in a production build, which the
 * stylesheet adds to every rule its atoms have.
 *
 * The runtime `cx` merges classes by reading atom names. A string it may meet is registered with it,
 * so it merges the compound as its atoms and writes it back whole where none was overridden. One
 * that reaches nothing but the `className` of an element is never merged again, and is not.
 */

const head = `import { css, cx } from 'styled-system/css'\n`

/** What a module folds to with compounds, and what each compound it wrote stands for. */
const foldCompound = (
  code: string,
  config?: Parameters<typeof createFoldFixture>[0],
  compoundNames?: ReadonlyMap<string, string>,
) => {
  const fixture = createFoldFixture(config)
  const result = fixture.foldCompound(head + code, undefined, { compoundNames })
  const compounds = new Map(
    (result.compounds ?? []).map((entry) => {
      const { name, atoms } = parseCompoundEntry(entry)
      return [name, atoms] as const
    }),
  )
  return { ...result, compounds, registered: new Set(result.mergeable ?? []), fixture }
}

/**
 * The expression a folded module writes as its element's `className`, run against `params` with the
 * helpers the plugin serves, after the module's own declarations and its registration of compounds.
 */
const elementClass = (code: string, params: string[]) => {
  const declarations = code
    .split('\n')
    .filter((line) => /^(?:const |__bambooCompound_*\()/.test(line.trimStart()))
    .join('\n')
  const expression = /className=\{(.*)\} \/>/.exec(code)![1]!
  return new Function(
    'cx',
    'cvaMap',
    'cvaJoin',
    'cxJoin',
    '__bambooCompound',
    'css',
    `${declarations}\nreturn (${params.join(', ')}) => ${expression}`,
  )(
    compiledRuntime.cx,
    compiledRuntime.cvaMap,
    compiledRuntime.cvaJoin,
    compiledRuntime.cxJoin,
    compiledRuntime.cxCompound,
    () => {
      throw new Error('a css() call was left uncompiled')
    },
  ) as (...args: unknown[]) => string
}

/** The class strings a folded module writes, as literals. */
const literals = (code: string) => [...code.matchAll(/"([^"]*)"/g)].map((match) => match[1]!)

const COMPOUND = /^_[\w-]{7}$/

describe('properties of local style objects', () => {
  const styles = `const styles = { card: css({ color: 'red', padding: '4' }), 'on': css({ color: 'blue', gap: '2' }) } as const`

  test('composes a conditional property read just like a standalone style, including its overrides', () => {
    const result = foldCompound(`// 🎋 offset
      ${styles}
      export const A = ({ active }) => <div className={cx(styles.card, active && styles['on'])} />`)
    const control = foldCompound(`
      const card = css({ color: 'red', padding: '4' })
      const on = css({ color: 'blue', gap: '2' })
      export const A = ({ active }) => <div className={cx(card, active && on)} />`)
    expect(result.code.split('export const A')[1]).toBe(control.code.split('export const A')[1])
    expect(result.code).not.toContain('cx(styles.')
    expect(result.compounds).toEqual(control.compounds)
    expect(result.registered.size).toBe(0)
  })

  test('supports a pattern, a string key, and TypeScript wrappers around the read', () => {
    const { registered, compounds } = foldCompound(`
      import { flex } from 'styled-system/patterns'
      const styles = { ['row']: flex({ gap: '2' }) } satisfies Record<string, string>
      export const A = () => <div className={(styles.row as string)} />`)
    expect(compounds.size).toBe(1)
    expect(registered.size).toBe(0)
  })

  test('a property of an exported object can still escape', () => {
    const { registered } = foldCompound(`export ${styles}
      export const A = () => <div className={styles.card} />`)
    expect(registered.size).toBe(2)
  })

  test('a forwarded property stays registered independently of a sibling read by elements', () => {
    const { code, compounds, registered } = foldCompound(`${styles}
      export const A = () => <div class={styles.card}><Item className={styles[\`on\`]} /></div>
      export const B = (styles) => <Item className={styles.card} />`)
    expect(compounds.size).toBe(2)
    expect([...registered]).toEqual([/'on': "(_[\w-]{7})"/.exec(code)?.[1]])
    expect(code).toContain('<Item className={styles.card}')
  })

  test('a join left to the runtime still sees the property and its registration', () => {
    const { code, registered } = foldCompound(`${styles}
      export const A = (props) => <div className={cx(styles.card, props.className)} />`)
    expect(code).toContain('cx(styles.card, props.className)')
    expect([...registered]).toEqual([/card: "(_[\w-]{7})"/.exec(code)?.[1]])
  })

  test.each([
    'styles.card = other',
    'delete styles.card',
    'styles.on++',
    '({ card: styles.card } = other)',
    'use(styles)',
    'const alias = styles',
    'use(styles[key])',
    'styles.on()',
    'export { styles }',
    'eval("styles.card = other")',
  ])('keeps the object and its registrations when it cannot exclude mutation via %s', (extra) => {
    const { code, registered } = foldCompound(`${styles}
      ${extra}
      export const A = () => <div className={cx(styles.card, styles.on)} />`)
    expect(registered.size).toBe(2)
    expect(code).toContain('cx(styles.card, styles.on)')
  })

  test.each(['...other', 'get x() { return this }', 'card: other', '[key]: other', '__proto__: other'])(
    'declines an object with %s',
    (extra) => {
      const { registered } = foldCompound(`
        const styles = { card: css({ color: 'red', padding: '4' }), ${extra} }
        export const A = () => <div className={styles.card} />`)
      expect(registered.size).toBe(1)
    },
  )
})

/** The compounds registered with the runtime `cx`, which every copy of it on the page shares. */
const registry = () => Reflect.get(globalThis, '__bambooCompounds') as Map<string, string[]>

/** What a folded module's initializer of `binding` evaluates to, with the helpers the plugin serves. */
const initialized = (code: string, binding: string) => {
  const line = code.split('\n').find((text) => new RegExp(`^(?:export )?const ${binding} = `).test(text.trimStart()))!
  return new Function('__bambooCompound', `return ${line.slice(line.indexOf(' = ') + 3)}`)(
    compiledRuntime.cxCompound,
  ) as string
}

/** A registration made where the module starts, ahead of anything in it. */
const EAGER = /^__bambooCompound\(\[/m

describe('an exported style and its consumers', () => {
  const source = `export const card = css({ color: 'red', padding: '4' })\n`

  test('only the export owns its registration, which its initializer makes', () => {
    const { code, registered, exportRegistrations } = foldCompound(source)
    expect(registered.size).toBe(1)
    const [name] = registered
    expect(exportRegistrations).toEqual([[name, 'card']])
    expect(code).toContain('export const card = (/* @__PURE__ */ __bambooCompound([')
    expect(code).not.toMatch(EAGER)
    expect(initialized(code, 'card')).toBe(name)
  })

  test.each(['export { card as other }', 'export const use = (extra) => cx(card, extra)'])(
    'registers in the initializer, but tells the stylesheet of no removal, with another reference: %s',
    (extra) => {
      const { code, registered, exportRegistrations } = foldCompound(source + extra)
      expect(registered.size).toBe(1)
      expect(exportRegistrations).toBeUndefined()
      expect(code).toContain('export const card = (/* @__PURE__ */ __bambooCompound([')
      expect(code).not.toMatch(EAGER)
    },
  )

  test.each([
    'export const read = () => eval("card")',
    "export const other = css({ color: 'red', padding: '4' })",
    "export const C = () => <Item className={css({ color: 'red', padding: '4' })} />",
  ])('keeps the eager registration with another possible reader: %s', (extra) => {
    const { code, registered, exportRegistrations } = foldCompound(source + extra)
    expect(registered.size).toBe(1)
    expect(exportRegistrations).toBeUndefined()
    expect(code).toMatch(EAGER)
    expect(code).not.toContain('@__PURE__')
  })

  test.each(['className', 'class'])('writes the exact imported value only on an intrinsic %s', (attr) => {
    const { fixture, registered } = foldCompound(source, { prefix: 'acme' })
    fixture.addFiles({
      'app/src/styles.ts': head + source,
      'app/src/barrel.ts': "export { card as tile } from './styles'",
    })
    const input = `import { tile as item } from './barrel'
// 🎋 UTF-16 offsets
export const A = () => <div ${attr}={item}><Item ${attr}={item}/><span ${attr}={item}/></div>
export const B = (item) => <div ${attr}={item}/>
export const C = () => read(item)`
    const result = fixture.foldCompound(input)
    const [name] = registered
    expect(result.code).toContain(`<div ${attr}={"${name}"}><Item ${attr}={item}/><span ${attr}={"${name}"}/></div>`)
    expect(result.code).toContain(`(item) => <div ${attr}={item}/>`)
    expect(result.code).toContain('read(item)')
    expect(result.dependencies.some((path) => path.endsWith('styles.ts'))).toBe(true)
    expect(result.dependencies.some((path) => path.endsWith('barrel.ts'))).toBe(true)
    expect(result.mergeable).toBeUndefined()
    expect(fixture.fold(input).code).toBe(input)
  })
})

describe('a local style a runtime join reads', () => {
  // A component's own style: once every caller writes the component out, the bundler drops the
  // component, and the registration has to be able to go with the binding.
  const source = `const base = css({ color: 'teal', padding: '7' })
export const Button = ({ className }) => <button className={cx(base, className)} />\n`

  test('carries its registration in its initializer, and claims no removal of its rules', () => {
    const { code, registered, exportRegistrations } = foldCompound(source)
    expect(registered.size).toBe(1)
    const [name] = registered
    expect(code).toContain(`const base = (/* @__PURE__ */ __bambooCompound(["${name} `)
    expect(code).not.toMatch(EAGER)
    expect(exportRegistrations).toBeUndefined()
  })

  test('is registered once its initializer has run, and merges as its atoms', () => {
    const { code, registered, compounds } = foldCompound(source)
    const [name] = registered
    const padding = compounds.get(name!)!.find((atom) => !atom.startsWith('_Btm_AK:'))!
    expect(registry()?.has(name!) ?? false).toBe(false)
    expect(initialized(code, 'base')).toBe(name)
    expect(registry().has(name!)).toBe(true)
    expect(compiledRuntime.cx(name, '_Btm_AK:c_red').split(' ').sort()).toEqual(['_Btm_AK:c_red', padding].sort())
  })

  test.each([
    "export const B = () => <Item className={css({ color: 'teal', padding: '7' })} />",
    "const again = css({ color: 'teal', padding: '7' })\nexport const C = (extra) => cx(again, extra)",
    'export const read = () => eval("base")',
  ])('keeps the eager registration where something else may hand out its class: %s', (extra) => {
    const { code, registered } = foldCompound(source + extra)
    expect(registered.size).toBe(1)
    expect(code).toMatch(EAGER)
    expect(code).not.toContain('@__PURE__')
  })
})

describe('an exported style an element reads', () => {
  const source = `export const card = css({ color: 'red', padding: '4' })\n`
  const setup = () => {
    const { fixture, registered } = foldCompound(source)
    fixture.addFiles({
      'app/src/styles.ts': head + source,
      'app/src/barrel.ts': "export { card as tile } from './styles'",
    })
    return { fixture, name: [...registered][0]! }
  }

  test('is written only where the tag is an element under every JSX runtime', () => {
    const { fixture, name } = setup()
    const result = fixture.foldCompound(`import { tile } from './barrel'
export const A = () => <div className={tile}><svg className={tile}><circle className={tile}/></svg><ds-button className={tile}/><my_widget className={tile}/></div>`)
    // Vue's JSX resolves a lowercase tag it does not know as an HTML or SVG tag to a component.
    expect(result.code).toContain(
      `<div className={"${name}"}><svg className={"${name}"}><circle className={"${name}"}/></svg><ds-button className={tile}/><my_widget className={tile}/></div>`,
    )
  })

  test('is no compiled call of the module reading it', () => {
    const { fixture } = setup()
    const result = fixture.foldCompound(`import { tile } from './barrel'
export const A = () => <div className={tile} />`)
    expect(result.folded.map((entry) => entry.imported)).toEqual([true])
  })

  test('keeps its binding read where a module it was read through has no side effects', () => {
    const { fixture, name } = setup()
    const input = `import { tile } from './barrel'
export const A = () => <div className={tile} />`
    const barrel = fixture.foldCompound(input, undefined, { keepsSideEffects: (file) => !file.endsWith('barrel.ts') })
    expect(barrel.code).toBe(input)
    expect(barrel.folded).toEqual([])
    const kept = fixture.foldCompound(input, undefined, { keepsSideEffects: () => true })
    expect(kept.code).toContain(`<div className={"${name}"} />`)
    expect(kept.code).toContain(`import "./barrel";`)
  })
})

describe('an import an edit took the last value read of', () => {
  test('is kept for its side effects where a cx() composed it', () => {
    const { fixture } = foldCompound('')
    fixture.addFiles({ 'app/src/styles.ts': head + `export const card = css({ color: 'red', padding: '4' })\n` })
    const result = fixture.foldCompound(`${head}import { card } from './styles'
export const A = () => <div className={cx(card, css({ margin: '2' }))} />`)
    expect(result.code).not.toContain('cx(card')
    expect(result.code).toContain(`import { card } from './styles'\nimport "./styles";`)
  })

  test('is kept where an element written out named a default import, and not for a type', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/src/side-button.tsx': `${head}export default function Button({ children }) { return <button className={css({ color: 'blue' })}>{children}</button> }\n`,
      'app/src/side-types.ts': `export type Tone = 'quiet'\n`,
    })
    const result = fixture.foldInline(`import Button from './side-button'
import type { Tone } from './side-types'
export const A = (tone: Tone) => <div><Button>{tone}</Button></div>`)
    expect(result.code).toContain('<button className=')
    expect(result.code).toContain(`import Button from './side-button'\nimport "./side-button";`)
    expect(result.code).not.toContain(`import "./side-types";`)
  })
})

describe('which class strings are written as compounds', () => {
  test('a style written as the className of an element', () => {
    const { code, compounds, registered } = foldCompound(
      `export const A = () => <div className={css({ color: 'red', padding: '4' })} />`,
    )
    const [name] = [...compounds.keys()]
    expect(name).toMatch(COMPOUND)
    expect(code).toContain(`className={"${name}"}`)
    // Nothing but the element reads it, so nothing registers it with `cx`.
    expect(registered.size).toBe(0)
    expect(code).not.toContain('cxCompound')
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

  test('registered, a string handed to a component, which may join it with cx', () => {
    const { code, compounds, registered } = foldCompound(
      `export const A = () => <Button className={css({ color: 'red', padding: '4' })} />`,
    )
    const [name] = [...compounds.keys()]
    expect(code).toContain(`className={"${name}"}`)
    expect([...registered]).toEqual([name])
    expect(code).toMatch(new RegExp(`__bambooCompound\\(\\["${name}`))
    expect(code).toContain(`cxCompound as __bambooCompound`)
  })

  test('registered, a string read any other way', () => {
    const { compounds, registered } = foldCompound(
      `export const styles = { root: css({ color: 'red', padding: '4' }) }
       export const f = () => css({ color: 'blue', padding: '4' })
       export const A = () => <div className={[css({ color: 'green', padding: '4' })].join(' ')} />`,
    )
    expect(compounds.size).toBe(3)
    expect(registered.size).toBe(3)
  })

  test('not a string of one atom, which a compound would not shorten', () => {
    const { compounds } = foldCompound(`export const A = () => <div className={css({ color: 'red' })} />`)
    expect(compounds.size).toBe(0)
  })

  // A compound's selector for one, `._cmp > *`, is checked against every element at each restyle.
  describe('without an atom styling another element, which the element carries beside it', () => {
    const own = {
      color: 'red',
      padding: '4',
      _hover: { color: 'blue' },
      _dark: { color: 'white' },
      _before: { content: '""' },
      _rtl: { paddingLeft: '2' },
      _groupHover: { opacity: '0.5' },
      '& + &': { marginTop: '2' },
      '&:has(> img)': { gap: '1' },
    }
    const away = {
      '& > *': { margin: '1' },
      '&& > *': { flex: '1' },
      _icon: { color: 'black' },
      '& ~ p': { _hover: { color: 'green' } },
      _focus: { '& svg': { fill: 'red' } },
      md: { '& > p': { gap: '3' } },
      '&:hover, & > span': { opacity: '0.7' },
    }
    const atomsOf = (fixture: ReturnType<typeof createFoldFixture>, styles: object) =>
      fixture.runtimeCss(styles).split(' ').sort()

    test('a style written as the className of an element', () => {
      const { code, compounds, fixture } = foldCompound(
        `export const A = () => <div className={css(${JSON.stringify({ ...own, ...away })})} />`,
      )
      const [[name, atoms]] = [...compounds]
      expect(compounds.size).toBe(1)
      expect(atoms).toEqual(atomsOf(fixture, own))
      expect(literals(code)[0]!.split(' ').sort()).toEqual([name, ...atomsOf(fixture, away)].sort())
    })

    test('each combination of a runtime cx written out whole', () => {
      const { code, compounds, fixture } = foldCompound(
        `export const A = ({ on }) => <div className={cx(css({ color: 'red', padding: '4', margin: '2', '& > *': { margin: '1' } }), on && css({ color: 'blue', gap: '2', _icon: { color: 'black' } }))} />`,
      )
      const [child] = atomsOf(fixture, { '& > *': { margin: '1' } })
      const [icon] = atomsOf(fixture, { _icon: { color: 'black' } })
      expect(compounds.size).toBeGreaterThan(0)
      for (const atoms of compounds.values()) expect(atoms).not.toContain(child)
      for (const atoms of compounds.values()) expect(atoms).not.toContain(icon)
      const classOf = elementClass(code, ['on'])
      expect(classOf(false).split(' ')).toContain(child)
      expect(classOf(false).split(' ')).not.toContain(icon)
      expect(classOf(true).split(' ')).toEqual(expect.arrayContaining([child, icon]))
      expect(
        classOf(true)
          .split(' ')
          .some((name) => compounds.has(name)),
      ).toBe(true)
    })

    test("past the project's prefix", () => {
      const { code, compounds, fixture } = foldCompound(
        `export const A = () => <div className={css({ color: 'red', padding: '4', '& > *': { margin: '1' } })} />`,
        { prefix: 'pf' },
      )
      const [[name, atoms]] = [...compounds]
      const [child] = atomsOf(fixture, { '& > *': { margin: '1' } })
      expect(child).toMatch(/^pf-_/)
      expect(atoms).toEqual(atomsOf(fixture, { color: 'red', padding: '4' }))
      expect(literals(code)[0]!.split(' ').sort()).toEqual([name, child].sort())
    })

    test('the compound a runtime join of an imported style is handed, as the module declaring it writes it', () => {
      const source = `export const card = css({ color: 'red', padding: '4', '& > *': { margin: '1' } })\n`
      const { compounds, fixture } = foldCompound(source)
      const [[declared, atoms]] = [...compounds]
      expect(atoms).toHaveLength(2)
      fixture.addFiles({ 'app/src/styles.ts': head + source })
      const result = fixture.foldCompound(`import { cx } from 'styled-system/css'
import { card } from './styles'
export const B = ({ className }) => <div className={cx(card, className)} />`)
      expect(result.joinedClassNames).toContain(declared)
      expect(result.joinedClassNames).toEqual(
        expect.arrayContaining([...atoms!, ...atomsOf(fixture, { '& > *': { margin: '1' } })]),
      )
    })
  })

  describe('a module-scope binding', () => {
    test('an unread local needs no registration, but a separate export or direct eval can read it', () => {
      const style = "const card = css({ color: 'red', padding: '4' })\n"
      expect(foldCompound(style).registered.size).toBe(0)
      expect(foldCompound(style + 'export { card as tile }').registered.size).toBe(1)
      expect(foldCompound(style + 'export const get = () => eval("card")').registered.size).toBe(1)
    })

    test('that only elements read', () => {
      const { code, compounds } = foldCompound(
        `const card = css({ color: 'red', padding: '4' })
         export const A = ({ on }) => <><li className={card} /><li className={on ? card : undefined} /></>`,
      )
      const [name] = [...compounds.keys()]
      expect(code).toContain(`const card = "${name}"`)
    })

    test('registered, one the module exports, which another module may join with cx', () => {
      const { compounds, registered } = foldCompound(
        `export const card = css({ color: 'red', padding: '4' })
         export const A = () => <li className={card} />`,
      )
      expect(compounds.size).toBe(1)
      expect(registered.size).toBe(1)
    })

    test('registered, one read otherwise as well', () => {
      const { registered } = foldCompound(
        `const card = css({ color: 'red', padding: '4' })
         export const A = () => <li className={card} />
         export const B = () => <Item className={card} />`,
      )
      expect(registered.size).toBe(1)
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

    test('registered, one a cx() left to the runtime reads', () => {
      const { code, registered } = foldCompound(
        `const tab = css({ display: 'flex', gap: '1' })
         export const A = (props) => <ul className={cx(tab, props.className)} />`,
      )
      expect(code).toContain('cx(tab, props.className)')
      expect(registered.size).toBe(1)
    })

    test('one a cx() joining a class passed in composes, which registers what it composes', () => {
      const { code, registered } = foldCompound(
        `const tab = css({ display: 'flex', gap: '1' })
         export const A = ({ on, className }) => <ul className={cx(tab, on && css({ color: 'red' }), className)} />`,
      )
      // What the call composes meets `className` in the runtime `cx`, so each compound it writes is
      // registered: the binding's own among them, which both answers share.
      const tab = /const tab = "(_[\w-]{7})"/.exec(code)![1]!
      const call = /cx\((\(on\) \? "[^"]*" : "[^"]*"), className\)/.exec(code)![1]!
      const written = [...call.matchAll(/_[\w-]{7}/g)].map((match) => match[0])
      expect(written).toContain(tab)
      for (const name of written) expect(registered.has(name)).toBe(true)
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

    test('written out whole, as the atoms every combination holds and a compound for each answer', () => {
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
      // Each atom is written into the stylesheet once, not once per combination: the base, and a
      // compound for each condition's answer, which both strings where it holds carry.
      const counts = new Map<string, number>()
      for (const atoms of compounds.values()) for (const atom of atoms) counts.set(atom, (counts.get(atom) ?? 0) + 1)
      expect([...counts.values()].every((count) => count === 1)).toBe(true)
      expect(compounds.size).toBe(3)
      for (const name of compounds.keys()) {
        if (name === base) continue
        expect(written.filter((string) => string.split(' ').includes(name))).toHaveLength(2)
      }
      // The base's color, which an answer overrides, stands as an atom where none does.
      expect(written.filter((string) => string.split(' ').some((name) => name.includes('c_black')))).toHaveLength(2)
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

  describe('a className passed in', () => {
    /** What an element carries, run with a class passed in: its classes with each compound as its atoms. */
    const run = (source: string, compounding: boolean) => {
      const fixture = createFoldFixture()
      const result = compounding ? fixture.foldCompound(head + source) : fixture.fold(head + source)
      const compounds = new Map(
        (result.compounds ?? []).map((entry) => [parseCompoundEntry(entry).name, parseCompoundEntry(entry).atoms]),
      )
      const evaluate = elementClass(result.code, ['className', 'lines', 'on'])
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
      'a recipe lookup': `import { cva } from 'styled-system/css'
        const code = cva({ base: { fontFamily: 'mono', fontSize: 'sm' }, variants: { lines: { true: { paddingLeft: '4', fontSize: 'xs' } } } })
        export const A = ({ className, lines }) => <code className={cx(code({ lines }), className)} />`,
    }

    for (const [name, source] of Object.entries(cases)) {
      test(`merges with ${name} as their atoms would, and keeps a compound nothing passed in overrides`, () => {
        const compounded = run(source, true)
        const atomic = run(source, false)
        for (const passed of [undefined, '', 'external', '_Btm_AK:c_blue', '_Fg8Gj5:d_grid']) {
          for (const lines of [false, true]) {
            for (const on of [false, true]) {
              expect(compounded.atoms(passed, lines, on), `${passed} ${lines} ${on}`).toEqual(
                atomic.atoms(passed, lines, on),
              )
            }
          }
        }
        // Nothing passed in, or nothing it overrides: a compound, and the one atom every combination
        // shares, which stands on its own rather than in a compound per combination.
        for (const passed of [undefined, 'external']) {
          const classes = compounded
            .evaluate(passed, true, true)
            .split(' ')
            .filter((name) => name !== 'external')
          expect(classes.length, String(passed)).toBeLessThanOrEqual(2)
          expect(
            classes.filter((name) => COMPOUND.test(name)),
            String(passed),
          ).toHaveLength(1)
        }
      })
    }
  })

  describe('a class passed in between two styles', () => {
    /** The classes an element carries, as the runtime `cx` leaves them, each compound as its atoms. */
    const colorsOf = (fold: (code: string) => FoldResult, source: string, passed: string) => {
      const result = fold(head + source)
      const compounds = new Map(
        (result.compounds ?? []).map((entry) => [parseCompoundEntry(entry).name, parseCompoundEntry(entry).atoms]),
      )
      const classes = elementClass(result.code, ['className', 'size'])(passed, 'sm')
        .split(' ')
        .flatMap((name) => compounds.get(name) ?? [name])
      return { classes }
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

    test('of two variants, as the base and a compound for each value', () => {
      const { code, compounds } = foldCompound(
        `import { cva } from 'styled-system/css'
         const button = cva({
           base: { display: 'flex', gap: '2' },
           variants: {
             size: { sm: { padding: '1', fontSize: 'sm' }, lg: { padding: '4', fontSize: 'lg' } },
             tone: { quiet: { color: 'gray.500', borderWidth: '0' }, loud: { color: 'red.500', borderWidth: '2' } },
           },
         })
         export const A = ({ size, tone }) => <button className={button({ size, tone })} />`,
      )
      const table = /const __bambooLookup\d+ = (.*);/.exec(code)![1]!
      const leaves = (JSON.parse(table) as [number, unknown[], string[]])[2]
      expect(leaves).toHaveLength(9)
      // Five compounds, not one per combination: each atom is named beside one.
      expect(compounds.size).toBe(5)
      const counts = new Map<string, number>()
      for (const atoms of compounds.values()) for (const atom of atoms) counts.set(atom, (counts.get(atom) ?? 0) + 1)
      expect([...counts.values()].every((count) => count === 1)).toBe(true)
      for (const leaf of leaves) {
        const classes = leaf.split(' ')
        expect(classes.length).toBeLessThanOrEqual(3)
        for (const name of classes) expect(name).toMatch(COMPOUND)
      }
    })

    test("with an atom two values share in each value's compound", () => {
      const { code, compounds } = foldCompound(
        `import { cva } from 'styled-system/css'
         const badge = cva({
           base: { display: 'flex', gap: '2', color: 'black' },
           variants: {
             tone: {
               quiet: { color: 'gray.500', fontWeight: 'bold' },
               loud: { color: 'red.500', fontWeight: 'bold' },
               plain: { fontStyle: 'italic', textTransform: 'uppercase' },
             },
             size: { sm: { padding: '1', fontSize: 'sm' }, lg: { padding: '4', fontSize: 'lg' } },
           },
         })
         export const A = ({ size, tone }) => <span className={badge({ size, tone })} />`,
      )
      const table = /const __bambooLookup\d+ = (.*);/.exec(code)![1]!
      const leaves = (JSON.parse(table) as [number, unknown[], string[]])[2]
      const bold = [...compounds].filter(([, atoms]) => atoms.some((atom) => atom.includes('fw_bold')))
      // In the compound of each value setting it, and in no string on its own.
      expect(bold).toHaveLength(2)
      expect(leaves.some((leaf) => leaf.split(' ').some((name) => name.includes('fw_bold')))).toBe(false)
      // The base's color, which two values override, is in the compound of the one that keeps it,
      // and stands as an atom only where no value is chosen.
      const black = [...compounds].filter(([, atoms]) => atoms.some((atom) => atom.includes('c_black')))
      expect(black).toHaveLength(1)
      expect(black[0]![1].some((atom) => atom.endsWith('_italic'))).toBe(true)
      const alone = leaves.filter((leaf) => leaf.split(' ').some((name) => name.includes('c_black')))
      expect(alone).toHaveLength(3)
      for (const leaf of leaves) expect(leaf.split(' ').length).toBeLessThanOrEqual(3)
    })

    test('registered, one handed to a component', () => {
      const { compounds, registered } = foldCompound(
        `import { cva } from 'styled-system/css'
         const code = cva({ base: { fontFamily: 'mono', fontSize: 'sm' }, variants: { lines: { true: { paddingLeft: '4' } } } })
         export const A = ({ lines }) => <Code className={code({ lines })} />`,
      )
      expect(compounds.size).toBeGreaterThan(0)
      expect([...compounds.keys()].every((name) => registered.has(name))).toBe(true)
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

describe('a condition styling another element than the one carrying the class', () => {
  test.each([
    ['&:hover', true],
    ['.dark &', true],
    ['&::before', true],
    ['& + &', true],
    ['&:not(& + &)', true],
    ['&:has(> img)', true],
    ['&:is(:hover, [data-hover])', true],
    [':where([dir=rtl], :dir(rtl)) &', true],
    ['.peer:is(:checked) ~ &', true],
    ['&::placeholder, &[data-placeholder]', true],
    ['[data-label="a > b"] &', true],
    ['&:nth-child(2n+1)', true],
    ['&:hover ', true],
    ['& > *', false],
    ['& :where(svg)', false],
    ['& + *', false],
    ['&:hover > span', false],
    ['& ~ :not(&)', false],
    [':is(&) > *', false],
    ['&:hover, & > span', false],
    ['.a\\&b', false],
  ])('%s matches the element & stands for: %s', (selector, expected) => {
    expect(matchesNestingElement(selector)).toBe(expected)
  })

  test('of several parts, styles another element where any part does, and an at-rule styles none', () => {
    const { ctx } = createFoldFixture()
    const another = (condition: Parameters<typeof ctx.conditions.getRaw>[0]) =>
      conditionStylesAnotherElement(ctx.conditions.getRaw(condition)!)
    expect(another('@media print')).toBe(false)
    expect(another('_hover')).toBe(false)
    expect(another('_icon')).toBe(true)
    expect(another(['@media print', '&:hover'])).toBe(false)
    expect(another(['@media print', '& > *'])).toBe(true)
    expect(
      another({ '@media (hover: hover)': { '&:hover': '@slot' }, '@media (hover: none)': { '&:active': '@slot' } }),
    ).toBe(false)
    expect(
      another({ '@media (hover: hover)': { '&:hover': '@slot' }, '@media (hover: none)': { '& > *': '@slot' } }),
    ).toBe(true)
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

describe('a compound named shorter than its hash', () => {
  test('goes by the fewest characters of its hash no other compound of the build starts with', () => {
    const hashes = ['_x1y2z3w', '_bcdzzzz', '_aaaaaaa', '_abcdefg', '_aaabbbb', '_bcdefgh']
    expect(Object.fromEntries(shortCompoundNames(hashes))).toEqual({
      _aaaaaaa: '_aaaa',
      _aaabbbb: '_aaab',
      _abcdefg: '_ab',
      _bcdefgh: '_bcde',
      _bcdzzzz: '_bcdz',
      _x1y2z3w: '_x',
    })
    // Whatever order the build met them in, or however often.
    expect(shortCompoundNames([...hashes].reverse().concat(hashes))).toEqual(shortCompoundNames(hashes))
  })

  test('is shorter than a hash, which a compound the build did not name goes by', () => {
    expect(Object.fromEntries(shortCompoundNames(['_ppppaaa', '_ppppbbb']))).toEqual({
      _ppppaaa: '_ppppa',
      _ppppbbb: '_ppppb',
    })
    // Six in common: seven is the hash itself, which it keeps.
    expect(shortCompoundNames(['_qqqqqqa', '_qqqqqqb', '_r000000'])).toEqual(new Map([['_r000000', '_r']]))
  })

  test("is read past the project's prefix, and names nothing not shaped as a hash", () => {
    expect(
      Object.fromEntries(shortCompoundNames(['pf-_abcdefg', 'pf-_bbbbbbb', '_ccccccc', 'pf-_short'], 'pf')),
    ).toEqual({ 'pf-_abcdefg': 'pf-_a', 'pf-_bbbbbbb': 'pf-_b' })
  })

  test('is what the fold writes and reports where the build named it, and any other keeps its hash', () => {
    const code =
      `export const A = ({ items }) => items.map((i) => <div key={i} className={css({ color: 'red', padding: '4' })} />)\n` +
      `export const B = ({ items }) => items.map((i) => <p key={i} className={css({ color: 'blue', margin: '1' })} />)`
    const hashed = foldCompound(code)
    const [first, second] = [...hashed.compounds.keys()]
    expect([first, second]).toEqual([expect.stringMatching(COMPOUND), expect.stringMatching(COMPOUND)])
    const named = foldCompound(code, undefined, new Map([[first!, '_ab']]))
    expect(named.compounds).toEqual(
      new Map([
        ['_ab', hashed.compounds.get(first!)],
        [second, hashed.compounds.get(second!)],
      ]),
    )
    expect(named.code).toContain('"_ab"')
    expect(named.code).not.toContain(first)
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

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
/** The longhands Chrome sets for each shorthand, `border-top` setting three. */
const longhands = new Map(
  Object.entries(chrome.shorthands).map(([name, set]) => [kebab(name), (set as string[]).map(kebab)]),
)

/**
 * `matched` by each longhand Chrome sets, so a shorthand ranks with the longhands it sets: an element
 * carrying `border-top` and `border-color` takes its top border's color from the later.
 */
const matchedLonghands = (css: string, classes: ReadonlySet<string>) => {
  const { entries, layers } = cascadeEntries(css)
  const byLonghand = new Map<string, typeof entries>()
  for (const entry of entries) {
    for (const longhand of longhands.get(entry.property) ?? [entry.property]) {
      const key = `${longhand}${entry.target}`
      byLonghand.set(key, [...(byLonghand.get(key) ?? []), entry])
    }
  }
  const ranked: Record<string, string[]> = {}
  for (const key of [...byLonghand.keys()].sort()) {
    const mine = byLonghand
      .get(key)!
      .sort((a, b) => compareCascade(a, b, layers))
      .flatMap((entry) => {
        let named = false
        const written = describeEntry(entry).replace(/\.((?:\\.|[\w-])+)/g, (token, name: string) => {
          if (!classes.has(bare(name))) return token
          named = true
          return '&'
        })
        return named ? [`${written} {${entry.property}}`] : []
      })
    if (mine.length) ranked[key] = mine
  }
  return ranked
}

describe('the stylesheet a compound is used with', () => {
  test('gives an element carrying it exactly what it gave one carrying its atoms, in the cascade', () => {
    const { compounds, fixture, folded } = foldCompound(
      `const card = css({ color: 'red', padding: '4', _hover: { color: 'blue' }, md: { padding: '8' },
         '&&': { margin: '2' }, '&&[aria-pressed=true]': { color: 'green' }, _dark: { '&&': { color: 'white' } },
         '&& > *': { margin: '1' }, '&& svg': { color: 'black' } })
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

  test('names a compound only on the element it matches, beside an atom styling another element', () => {
    const { compounds, fixture, folded } = foldCompound(
      `export const A = () => <ul className={css({ display: 'flex', gap: '2', _hover: { gap: '3' },
         '& > *': { flex: '1' }, '& + *': { marginTop: '1' }, _icon: { color: 'red' } })} />`,
    )
    const sheet = fixture.getStyleSetCss() + SENTINEL
    const session = createStaticCompilationSession()
    for (const [name, atoms] of compounds) session.compoundAtoms.set(name, atoms)
    const [written] = folded.flatMap((entry) => entry.classNames)
    for (const name of written!.split(' ')) session.usedClasses.add(name)
    const aliased = pruneStaticCss(sheet, session, { prune: false })

    const [name] = [...compounds.keys()]
    expect(written!.split(' ')).toHaveLength(4)
    expect(aliased).toContain(`.${name}:`)
    // Never before a combinator, where Chrome would check the selector against every element.
    expect(aliased).not.toMatch(new RegExp(`\\.${name}(?:\\s*[>+~]|\\s+[^\\s{,])`))
    const names = new Set(written!.split(' '))
    const atoms = new Set([...names].flatMap((each) => compounds.get(each) ?? [each]).map(bare))
    expect(matched(aliased, names)).toEqual(matched(sheet, atoms))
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

  test('writes the same sheet whatever order the modules writing its compounds finished in', () => {
    const sheet = (order: string[]) => {
      const session = createStaticCompilationSession()
      for (const name of order) {
        session.compoundAtoms.set(name, ['_aaaaaa:1', '_bbbbbb:2'])
        session.usedClasses.add(name)
      }
      const css = `@layer utilities{._aaaaaa\\:1{color:red}._bbbbbb\\:2:hover{margin:0}}${SENTINEL}`
      return pruneStaticCss(css, session, { prune: false })
    }
    const sorted = sheet(['_cmpnd01', '_cmpnd02', '_cmpnd03'])
    expect(sorted).toContain('._aaaaaa\\:1,._cmpnd01,._cmpnd02,._cmpnd03{color:red}')
    expect(sheet(['_cmpnd03', '_cmpnd01', '_cmpnd02'])).toBe(sorted)
    expect(sheet(['_cmpnd02', '_cmpnd03', '_cmpnd01'])).toBe(sorted)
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

  // `& + &`: a sibling naming the compound at both would ask that the other element carry this
  // compound too, where it could carry the atom any way at all.
  test('writes a selector naming an atom on two elements once for each alternative at the one it matches', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    const css = `@layer utilities{._aaaaaa\\:1+._aaaaaa\\:1{margin-top:4px}._bbbbbb\\:2{color:red}}${SENTINEL}`
    const result = pruneStaticCss(css, session, { prune: false })
    expect(result).toContain(
      ':is(._aaaaaa\\:1,._cmpnd01)+._aaaaaa\\:1,:is(._aaaaaa\\:1,._cmpnd01)+._cmpnd01{margin-top:4px}',
    )
  })

  // Such a selector names other classes, so the prune keeps it whole: the `:is()` is where an atom no
  // element carries can go, an alternative that matches nothing wherever it stands.
  test('leaves an atom no element carries out of the :is() naming it beside its compounds', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'])
    session.compoundAtoms.set('_cmpnd02', ['_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    session.usedClasses.add('_cmpnd02')
    session.usedClasses.add('_cccccc\\:3')
    for (const atom of ['_aaaaaa\\:1', '_bbbbbb\\:2', '_cccccc\\:3']) session.prunableClasses.add(atom)
    const css =
      `@layer utilities{._aaaaaa\\:1._aaaaaa\\:1{margin-top:4px}` +
      `._aaaaaa\\:1.dark._aaaaaa\\:1.dark{padding:0}` +
      `._bbbbbb\\:2+._bbbbbb\\:2{color:red}` +
      `._cccccc\\:3:not(._cccccc\\:3+._cccccc\\:3){margin:0}}` +
      `@layer base{._aaaaaa\\:1~._aaaaaa\\:1{gap:0}}${SENTINEL}`
    const result = pruneStaticCss(css, session)
    // Named twice on one element, an atom's own selector goes, though it names another class too.
    expect(result).toContain('._cmpnd01._cmpnd01{margin-top:4px}')
    expect(result).toContain('._cmpnd01.dark._cmpnd01.dark{padding:0}')
    // Named on two elements, an atom no element carries is written at neither.
    expect(result).toContain(':is(._cmpnd01,._cmpnd02)+._cmpnd01,:is(._cmpnd01,._cmpnd02)+._cmpnd02{color:red}')
    expect([...session.prunedClasses]).toEqual(expect.arrayContaining(['_aaaaaa:1', '_bbbbbb:2']))
    // An element carries this one by itself.
    expect(result).toContain(
      '._cccccc\\:3:not(:is(._cccccc\\:3,._cmpnd01)+._cccccc\\:3),' +
        '._cmpnd01:not(:is(._cccccc\\:3,._cmpnd01)+._cmpnd01){margin:0}',
    )
    // Outside the utilities, nothing is pruned.
    expect(result).toContain(':is(._aaaaaa\\:1,._cmpnd01)~._aaaaaa\\:1,:is(._aaaaaa\\:1,._cmpnd01)~._cmpnd01{gap:0}')
    // Nor by a pass that prunes nothing.
    const unpruned = pruneStaticCss(css, session, { prune: false })
    expect(unpruned).toContain(
      ':is(._bbbbbb\\:2,._cmpnd01,._cmpnd02)+._bbbbbb\\:2,:is(._bbbbbb\\:2,._cmpnd01,._cmpnd02)+._cmpnd01,' +
        ':is(._bbbbbb\\:2,._cmpnd01,._cmpnd02)+._cmpnd02{color:red}',
    )
    expect(unpruned).toContain('._aaaaaa\\:1._aaaaaa\\:1,._cmpnd01._cmpnd01{margin-top:4px}')
  })

  // `&&`, which names an atom twice to raise its specificity. The browser files a selector under a
  // class of the element it matches, and checks one with an `:is()` of several there against every
  // element on the page.
  test('names a compound twice beside an atom a selector names twice on the element it matches', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1'])
    session.compoundAtoms.set('_cmpnd02', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    session.usedClasses.add('_cmpnd02')
    const own =
      `._bbbbbb\\:2{order:1}._aaaaaa\\:1._aaaaaa\\:1{margin:0}` +
      `._aaaaaa\\:1._aaaaaa\\:1[aria-pressed=true]:hover{color:red}` +
      `.dark ._aaaaaa\\:1._aaaaaa\\:1{padding:0}`
    const css = `@layer utilities{${own}._aaaaaa\\:1._aaaaaa\\:1>*{gap:0}}${SENTINEL}`
    const result = pruneStaticCss(css, session, { prune: false })
    expect(result).toContain('._aaaaaa\\:1._aaaaaa\\:1,._cmpnd01._cmpnd01,._cmpnd02._cmpnd02{margin:0}')
    expect(result).toContain(
      '._aaaaaa\\:1._aaaaaa\\:1[aria-pressed=true]:hover,._cmpnd01._cmpnd01[aria-pressed=true]:hover,' +
        '._cmpnd02._cmpnd02[aria-pressed=true]:hover{color:red}',
    )
    expect(result).toContain(
      '.dark ._aaaaaa\\:1._aaaaaa\\:1,.dark ._cmpnd01._cmpnd01,.dark ._cmpnd02._cmpnd02{padding:0}',
    )
    // Or twice on another element, as `&& > *` does.
    expect(result).toContain('._aaaaaa\\:1._aaaaaa\\:1>*,._cmpnd01._cmpnd01>*,._cmpnd02._cmpnd02>*{gap:0}')
    // A copy given its compounds already is given none again.
    expect(pruneStaticCss(result, session, { prune: false })).toBe(result)
  })

  // Core writes `&` beside a combinator, and in a condition with `&&`, inside an `:is()` of its class,
  // which the browser files by that class.
  describe('a shape core writes for `&`', () => {
    const [A, C1, C2] = ['._aaaaaa\\:1', '._cmpnd01', '._cmpnd02']
    const shapes = [
      {
        written: `:is(${A}):is(${A}) > *`,
        carried: `:is(${A}):is(${A}) > *,:is(${C1}):is(${C1}) > *,:is(${C2}):is(${C2}) > *`,
        uncarried: `:is(${C1}):is(${C1}) > *,:is(${C2}):is(${C2}) > *`,
      },
      {
        written: `:is(.dark ${A}):is(.dark ${A})`,
        carried: `:is(.dark ${A}):is(.dark ${A}),:is(.dark ${C1}):is(.dark ${C1}),:is(.dark ${C2}):is(.dark ${C2})`,
        uncarried: `:is(.dark ${C1}):is(.dark ${C1}),:is(.dark ${C2}):is(.dark ${C2})`,
      },
      {
        written: `:is(${A}) + :is(${A})`,
        carried: [A, C1, C2].map((name) => `:is(${A},${C1},${C2}) + :is(${name})`).join(','),
        uncarried: [C1, C2].map((name) => `:is(${C1},${C2}) + :is(${name})`).join(','),
      },
      {
        written: `:is(${A}):not(:is(${A}) + :is(${A}))`,
        carried: [A, C1, C2].map((name) => `:is(${name}):not(:is(${A},${C1},${C2}) + :is(${name}))`).join(','),
        uncarried: [C1, C2].map((name) => `:is(${name}):not(:is(${C1},${C2}) + :is(${name}))`).join(','),
      },
      {
        written: `:is(${A}):has(+ :is(${A}))`,
        carried: [A, C1, C2].map((name) => `:is(${name}):has(+ :is(${A},${C1},${C2}))`).join(','),
        uncarried: [C1, C2].map((name) => `:is(${name}):has(+ :is(${C1},${C2}))`).join(','),
      },
    ]
    const sheet = `@layer utilities{._bbbbbb\\:2{order:0}${shapes.map(({ written }, index) => `${written}{z-index:${index}}`).join('')}}${SENTINEL}`
    const session = (carried: boolean) => {
      const created = createStaticCompilationSession()
      created.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1'])
      created.compoundAtoms.set('_cmpnd02', ['_aaaaaa:1', '_bbbbbb:2'])
      created.usedClasses.add('_cmpnd01')
      created.usedClasses.add('_cmpnd02')
      created.prunableClasses.add('_aaaaaa\\:1')
      if (carried) created.usedClasses.add('_aaaaaa\\:1')
      return created
    }

    test.each([true, false])(
      'names the compound where its atom stands, once for each where the atom is on two elements (carried: %s)',
      (carried) => {
        const result = pruneStaticCss(sheet, session(carried))
        for (const [index, shape] of shapes.entries()) {
          expect(result).toContain(`${carried ? shape.carried : shape.uncarried}{z-index:${index}}`)
        }
      },
    )

    test.each([true, false])('comes back the same from a second pass (carried: %s)', (carried) => {
      const once = pruneStaticCss(sheet, session(carried))
      expect(pruneStaticCss(once, session(carried))).toBe(once)
      // And from one where no element carries the atom, as one written in the first pass's list.
      if (carried) expect(pruneStaticCss(once, session(false))).toBe(pruneStaticCss(sheet, session(false)))
    })
  })

  // The selectors written once for each alternative grow with their square: 300 compounds, as many as
  // a common atom has, would write one rule of 1 MB.
  test('lists every alternative at each element past 32 of them, the element it matches too', () => {
    const A = '._aaaaaa\\:1'
    const run = (compounds: number) => {
      const session = createStaticCompilationSession()
      const names = Array.from({ length: compounds }, (_, index) => `_cmp${String(index).padStart(4, '0')}`)
      for (const name of names) {
        session.compoundAtoms.set(name, ['_aaaaaa:1'])
        session.usedClasses.add(name)
      }
      const result = pruneStaticCss(`@layer utilities{:is(${A}) + :is(${A}){margin:0}}${SENTINEL}`, session, {
        prune: false,
      })
      return { names, result, again: pruneStaticCss(result, session, { prune: false }) }
    }
    const within = run(31)
    expect(within.result.split(' + ')).toHaveLength(33)
    const past = run(32)
    const list = `:is(${[A, ...past.names.map((name) => `.${name}`)].join(',')})`
    expect(past.result).toContain(`@layer utilities{${list} + ${list}{margin:0}}`)
    expect(past.again).toBe(past.result)
  })

  // `.x:not(.compound)` would match an element carrying another compound of the atom, which
  // `.x:not(.atom)` does not.
  test('lists every alternative where a :not() could match an element for the compound it does not carry', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1'])
    session.compoundAtoms.set('_cmpnd02', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    session.usedClasses.add('_cmpnd02')
    const [A, list] = ['._aaaaaa\\:1', ':is(._aaaaaa\\:1,._cmpnd01,._cmpnd02)']
    const written = (selector: string) => {
      const css = `@layer utilities{._bbbbbb\\:2{order:0}${selector}{margin:0}}${SENTINEL}`
      return /\}([^{}]+)\{margin:0\}/.exec(pruneStaticCss(css, session, { prune: false }))![1]
    }
    const each = (write: (name: string) => string) => [A, '._cmpnd01', '._cmpnd02'].map(write).join(',')
    expect(written(`:not(${A})`)).toBe(`:not(${list})`)
    expect(written(`.x:not(${A})`)).toBe(`.x:not(${list})`)
    expect(written(`:nth-child(2 of ${A})`)).toBe(`:nth-child(2 of ${list})`)
    expect(written(`:is(${A}:hover,.x):not(${A}.y)`)).toBe(`:is(${list}:hover,.x):not(${list}.y)`)
    // Beside a place the selector requires the atom, or under no such pseudo-class, the compound is
    // named where the atom is.
    expect(written(`${A}:not(${A}.y)`)).toBe(each((name) => `${name}:not(${name}.y)`))
    expect(written(`:is(${A}:hover,${A}:focus)>i`)).toBe(each((name) => `:is(${name}:hover,${name}:focus)>i`))
  })

  test('lists each atom where a selector names two, adding to a list a second pass meets', () => {
    const session = createStaticCompilationSession()
    session.compoundAtoms.set('_cmpnd01', ['_aaaaaa:1'])
    session.compoundAtoms.set('_cmpnd02', ['_aaaaaa:1', '_bbbbbb:2'])
    session.usedClasses.add('_cmpnd01')
    session.usedClasses.add('_cmpnd02')
    const css = `@layer utilities{._bbbbbb\\:2{order:0}._aaaaaa\\:1+._bbbbbb\\:2{margin:0}}${SENTINEL}`
    const result = pruneStaticCss(css, session, { prune: false })
    expect(result).toContain(':is(._aaaaaa\\:1,._cmpnd01,._cmpnd02)+:is(._bbbbbb\\:2,._cmpnd02){margin:0}')
    expect(pruneStaticCss(result, session, { prune: false })).toBe(result)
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

describe("a compound's rules in a sublayer", () => {
  /** A session using each of `compounds`, whose atoms nothing names but `alone`. */
  const sessionFor = (compounds: Record<string, string[]>, alone: string[] = []) => {
    const session = createStaticCompilationSession()
    for (const [name, atoms] of Object.entries(compounds)) {
      session.compoundAtoms.set(name, atoms)
      session.usedClasses.add(name)
      for (const atom of atoms) session.prunableClasses.add(atom.replace(':', '\\:'))
    }
    for (const atom of alone) session.usedClasses.add(atom.replace(':', '\\:'))
    return session
  }
  const sublayer = (rules: string) => `@layer utilities{@layer s1{${rules}}}${SENTINEL}`

  test('are merged into one, where no atom an element carries shares them', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'] })
    const css = sublayer('._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}._cccccc\\:3{padding:0}')
    expect(pruneStaticCss(css, session)).toContain('@layer s1{._cmpnd01{color:red;margin:0;padding:0}}')
  })

  test("leave a rule an element carrying the atom keeps where that writes fewer bytes than the atom's declarations", () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'] }, ['_bbbbbb:2'])
    const rules = (declaration: string) =>
      sublayer(`._aaaaaa\\:1{color:red}._bbbbbb\\:2{${declaration}}._cccccc\\:3{padding:0}`)
    // `,._cmpnd01` is ten bytes, and `;margin:0` nine.
    const once = pruneStaticCss(rules('margin:0'), session)
    expect(once).toContain('@layer s1{._cmpnd01{color:red;margin:0;padding:0}._bbbbbb\\:2{margin:0}}')
    // Merged out of the atom's rule, it is not named there again by a second pass.
    expect(pruneStaticCss(once, session)).toBe(once)
    expect(pruneStaticCss(rules('margin-top:12px'), session)).toContain(
      '@layer s1{._cmpnd01{color:red;padding:0}._bbbbbb\\:2,._cmpnd01{margin-top:12px}}',
    )
  })

  test('leave a rule as they would going by their hashes, under a shorter name', () => {
    const session = sessionFor({ _Qzc: ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'] }, ['_bbbbbb:2'])
    session.compoundNames = new Map([['_cmpnd01', '_Qzc']])
    const css = sublayer('._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}._cccccc\\:3{padding:0}')
    // `,._Qzc` is six bytes against `;margin:0`'s nine, but `,._cmpnd01` ten: a shorter name leaves
    // where its hash would, so a build naming its compounds so has the rules it had.
    expect(pruneStaticCss(css, session)).toContain(
      '@layer s1{._Qzc{color:red;margin:0;padding:0}._bbbbbb\\:2{margin:0}}',
    )
    // As often as a selector names it: `&&` writes it twice, and `,._Qzc._Qzc` is eleven bytes
    // against `;margin-top:12px`'s sixteen, where `,._cmpnd01._cmpnd01` is nineteen.
    const doubled = sublayer(
      '._aaaaaa\\:1._aaaaaa\\:1{color:red}._bbbbbb\\:2._bbbbbb\\:2{margin-top:12px}._cccccc\\:3._cccccc\\:3{padding:0}',
    )
    const hashed = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'] }, ['_bbbbbb:2'])
    const merged = '._Qzc._Qzc{color:red;margin-top:12px;padding:0}._bbbbbb\\:2._bbbbbb\\:2{margin-top:12px}'
    expect(pruneStaticCss(doubled, hashed)).toContain(merged.replaceAll('_Qzc', '_cmpnd01'))
    expect(pruneStaticCss(doubled, session)).toContain(merged)
  })

  test('leave a rule naming an atom together where they share the rule they merge into', () => {
    // `margin-top:12px` is written once for both, where it frees twenty bytes.
    const session = sessionFor(
      { _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_dddddd:4'], _cmpnd02: ['_aaaaaa:1', '_bbbbbb:2', '_eeeeee:5'] },
      ['_bbbbbb:2'],
    )
    const css =
      `@layer utilities{@layer s1{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin-top:12px}}` +
      `@layer s2{._dddddd\\:4{order:1}._eeeeee\\:5{order:2}}}${SENTINEL}`
    expect(pruneStaticCss(css, session)).toContain(
      '@layer s1{._cmpnd01,._cmpnd02{color:red;margin-top:12px}._bbbbbb\\:2{margin-top:12px}}',
    )
  })

  test('give two compounds sharing a rule each its declarations, and one rule where they share all', () => {
    const session = sessionFor({
      _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'],
      _cmpnd02: ['_aaaaaa:1', '_cccccc:3'],
      _cmpnd03: ['_aaaaaa:1', '_cccccc:3', '_dddddd:4'],
    })
    const css = `@layer utilities{@layer s1{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}._cccccc\\:3{padding:0}}@layer s2{._dddddd\\:4{order:1}}}${SENTINEL}`
    expect(pruneStaticCss(css, session)).toContain(
      '@layer s1{._cmpnd01{color:red;margin:0}._cmpnd02,._cmpnd03{color:red;padding:0}}',
    )
  })

  test('are merged in each conditional block and sublayer apart, not across them', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3', '_dddddd:4', '_eeeeee:5'] })
    const css =
      `@layer utilities{@layer s1{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}}` +
      `@layer s2{@media (min-width:40em){._cccccc\\:3{padding:0}._dddddd\\:4{gap:0}}._eeeeee\\:5{order:1}}}${SENTINEL}`
    const result = pruneStaticCss(css, session)
    expect(result).toContain('@layer s1{._cmpnd01{color:red;margin:0}}')
    expect(result).toContain('@layer s2{@media (min-width:40em){._cmpnd01{padding:0;gap:0}}._cmpnd01{order:1}}')
  })

  test('are merged where a selector names the compound twice, as `&&` does, though another shares the atom', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'], _cmpnd02: ['_aaaaaa:1'] })
    const css = sublayer('._aaaaaa\\:1._aaaaaa\\:1{color:red}._bbbbbb\\:2._bbbbbb\\:2{margin:0}')
    expect(pruneStaticCss(css, session)).toContain(
      '@layer s1{._cmpnd01._cmpnd01{color:red;margin:0}._cmpnd02._cmpnd02{color:red}}',
    )
  })

  test('stay where their run sets the same property under another condition', () => {
    // Conditions the sorter ranks alike share a sublayer, and an element can match both: the later wins.
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] }, ['_dddddd:4'])
    const tied = (focus: string) =>
      sublayer(`._aaaaaa\\:1:hover{margin:0}._dddddd\\:4:focus{${focus}}._bbbbbb\\:2:hover{color:red}`)
    expect(pruneStaticCss(tied('color:blue'), session)).toContain(
      '._cmpnd01:hover{margin:0}._dddddd\\:4:focus{color:blue}._cmpnd01:hover{color:red}',
    )
    // Nothing else there sets the property, so nothing can tell the order.
    expect(pruneStaticCss(tied('outline:0'), session)).toContain(
      '._cmpnd01:hover{margin:0;color:red}._dddddd\\:4:focus{outline:0}',
    )
  })

  // The rule they merge into goes where the first of them was, so the others pass every rule between.
  test('stay where a rule between theirs sets a value of theirs, as `border-color` does of `border-top`', () => {
    // An element carrying both compounds takes its top border's color from the later of the two rules.
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'], _cmpnd02: ['_cccccc:3'] })
    const rules = (other: string) =>
      sublayer(`._aaaaaa\\:1{color:red}._cccccc\\:3{${other}}._bbbbbb\\:2{border-top:1px solid green}`)
    expect(pruneStaticCss(rules('border-color:blue'), session)).toContain(
      '._cmpnd01{color:red}._cmpnd02{border-color:blue}._cmpnd01{border-top:1px solid green}',
    )
    // `inline-size` resolves to `width` in a horizontal writing mode, but sets nothing of a border.
    expect(pruneStaticCss(rules('inline-size:0'), session)).toContain(
      '._cmpnd01{color:red;border-top:1px solid green}._cmpnd02{inline-size:0}',
    )
  })

  test('are merged where a rule setting a value of theirs stands before the first of them or after the last', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'], _cmpnd02: ['_cccccc:3'] })
    const rival = '._cccccc\\:3{border-color:blue}'
    const own = '._aaaaaa\\:1{color:red}._bbbbbb\\:2{border-top:1px solid green}'
    const before = pruneStaticCss(sublayer(rival + own), session)
    expect(before).toContain('._cmpnd02{border-color:blue}._cmpnd01{color:red;border-top:1px solid green}')
    const after = pruneStaticCss(sublayer(own + rival), session)
    expect(after).toContain('._cmpnd01{color:red;border-top:1px solid green}._cmpnd02{border-color:blue}')
    // An element carrying both takes what one carrying their atoms took, by every longhand.
    const atoms = new Set(['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'])
    const both = new Set(['_cmpnd01', '_cmpnd02'])
    expect(matchedLonghands(before, both)).toEqual(matchedLonghands(sublayer(rival + own), atoms))
    expect(matchedLonghands(after, both)).toEqual(matchedLonghands(sublayer(own + rival), atoms))
    expect(matchedLonghands(before, both)).not.toEqual(matchedLonghands(after, both))
  })

  test('are merged once a rule between theirs has left, so a copy pruned again comes back the same', () => {
    // `_cmpnd02` leaves its `border-color` rule for one before both of `_cmpnd01`'s, which then pass nothing.
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'], _cmpnd02: ['_cccccc:3', '_dddddd:4'] })
    const css = sublayer(
      '._dddddd\\:4{color:red}._aaaaaa\\:1{display:flex}._cccccc\\:3{border-color:blue}' +
        '._bbbbbb\\:2{border-top:1px solid green}',
    )
    const once = pruneStaticCss(css, session)
    expect(once).toContain(
      '@layer s1{._cmpnd02{color:red;border-color:blue}._cmpnd01{display:flex;border-top:1px solid green}}',
    )
    expect(pruneStaticCss(once, session)).toBe(once)
    const atoms = new Set(['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3', '_dddddd:4'])
    expect(matchedLonghands(once, new Set(['_cmpnd01', '_cmpnd02']))).toEqual(matchedLonghands(css, atoms))
  })

  // `srOnly` and `position` both set `position`, each through a merge key of its own, so the runtime
  // `cx` keeps both on an element, which takes the later rule's.
  test('stay where a rule between theirs sets their property under their condition through another merge key', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] }, ['_cccccc:3'])
    const css = sublayer(
      '._aaaaaa\\:1{color:red}._cccccc\\:3{position:relative}._bbbbbb\\:2{position:absolute;width:1px}',
    )
    const once = pruneStaticCss(css, session)
    expect(once).toContain(
      '@layer s1{._cmpnd01{color:red}._cccccc\\:3{position:relative}._cmpnd01{position:absolute;width:1px}}',
    )
    expect(pruneStaticCss(once, session)).toBe(once)
    const atoms = new Set(['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'])
    expect(matchedLonghands(once, new Set(['_cmpnd01', '_cccccc:3']))).toEqual(matchedLonghands(css, atoms))
    // Set through their key, `position` comes from an atom `cx` never leaves on an element beside
    // theirs, and they merge.
    const own = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] }, ['_bbbbbb:4'])
    expect(pruneStaticCss(css.replace('_cccccc\\:3', '_bbbbbb\\:4'), own)).toContain(
      '@layer s1{._cmpnd01{color:red;position:absolute;width:1px}._bbbbbb\\:4{position:relative}}',
    )
  })

  test('are merged once a rule between theirs no longer sets a value of theirs another way, though it stays', () => {
    // `_cmpnd02` leaves the `border-top` rule `_cmpnd03` keeps, which then sets it under `[data-dark]`
    // alone, as `_cmpnd01` does. Through the merge key of `_cmpnd01`'s atom, `_bbbbbb`, which `cx`
    // leaves on an element once, `_cmpnd01`'s rules pass nothing; through another, they would pass a
    // rule an element can carry beside theirs, and stay apart.
    const prune = (rival: string) => {
      const session = sessionFor({
        _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'],
        _cmpnd02: ['_cccccc:3', '_dddddd:4'],
        _cmpnd03: [rival],
      })
      const css = sublayer(
        `[data-light] ._dddddd\\:4{margin:0}[data-dark] ._aaaaaa\\:1{color:red}` +
          `[data-light] ._cccccc\\:3,[data-dark] .${rival.replace(':', '\\:')}{border-top:1px solid green}` +
          `[data-dark] ._bbbbbb\\:2{border-top:2px solid blue}`,
      )
      const once = pruneStaticCss(css, session)
      expect(pruneStaticCss(once, session)).toBe(once)
      // An element carrying two compounds takes what one carrying their atoms took.
      const carrying = (...compounds: string[]) => {
        const atoms = new Set(compounds.flatMap((name) => session.compoundAtoms.get(name)!))
        expect(matchedLonghands(once, new Set(compounds))).toEqual(matchedLonghands(css, atoms))
      }
      carrying('_cmpnd01', '_cmpnd02')
      return { once, carrying }
    }
    expect(prune('_bbbbbb:5').once).toContain(
      '@layer s1{[data-light] ._cmpnd02{margin:0;border-top:1px solid green}' +
        '[data-dark] ._cmpnd01{color:red;border-top:2px solid blue}[data-dark] ._cmpnd03{border-top:1px solid green}}',
    )
    const { once, carrying } = prune('_eeeeee:5')
    expect(once).toContain(
      '@layer s1{[data-light] ._cmpnd02{margin:0;border-top:1px solid green}[data-dark] ._cmpnd01{color:red}' +
        '[data-dark] ._cmpnd03{border-top:1px solid green}[data-dark] ._cmpnd01{border-top:2px solid blue}}',
    )
    carrying('_cmpnd01', '_cmpnd03')
  })

  test('are merged once the rule they stayed in no longer styles the pseudo-element a rule between styles', () => {
    // `_cmpnd02` leaves the last rule for one ahead, taking the `::before` the `_cmpnd03` rule styles too.
    const session = sessionFor({
      _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'],
      _cmpnd02: ['_cccccc:3', '_dddddd:4'],
      _cmpnd03: ['_eeeeee:5'],
    })
    const css = sublayer(
      '._cmpnd01{color:red}._cmpnd03::before{border-top:1px solid green}._cmpnd02::before{margin:0}' +
        '._cmpnd01,._cmpnd02::before{border-top:2px solid blue}',
    )
    const once = pruneStaticCss(css, session)
    expect(once).toContain(
      '@layer s1{._cmpnd01{color:red;border-top:2px solid blue}._cmpnd03::before{border-top:1px solid green}' +
        '._cmpnd02::before{margin:0;border-top:2px solid blue}}',
    )
    expect(pruneStaticCss(once, session)).toBe(once)
    const together = new Set(['_cmpnd01', '_cmpnd02'])
    expect(matchedLonghands(once, together)).toEqual(matchedLonghands(css, together))
  })

  test('are merged past a rule setting their property more specifically, whose order decides nothing', () => {
    // Specificity decides between the two, so the hover wins wherever it stands.
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] }, ['_dddddd:4'])
    const css = sublayer('._aaaaaa\\:1{margin:0}._dddddd\\:4:hover{color:blue}._bbbbbb\\:2{color:red}')
    expect(pruneStaticCss(css, session)).toContain('._cmpnd01{margin:0;color:red}._dddddd\\:4:hover{color:blue}')
  })

  test('are merged past a rule styling another pseudo-element', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] }, ['_dddddd:4'])
    const css = sublayer(
      '._aaaaaa\\:1::before{content:""}._dddddd\\:4::after{content:"x"}._bbbbbb\\:2::before{color:red}',
    )
    expect(pruneStaticCss(css, session)).toContain(
      '._cmpnd01::before{content:"";color:red}._dddddd\\:4::after{content:"x"}',
    )
  })

  // The prune keeps a selector naming a class beside an atom, `.dark ._atom`, so these name only
  // compounds, as a copy of a pruned sheet does.
  test('read a condition off the classes beside the compound, so nested themes keep their order', () => {
    // Inside a `.light` region inside a `.dark` one, both rules apply, and the later wins.
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_cccccc:3'] })
    const css = sublayer('.dark ._cmpnd01{background:black}.light ._cmpnd01{color:black}.dark ._cmpnd01{color:white}')
    expect(pruneStaticCss(css, session)).toContain(
      '.dark ._cmpnd01{background:black}.light ._cmpnd01{color:black}.dark ._cmpnd01{color:white}',
    )
    // A sheet naming only compounds, whose atoms the session never read, says nothing of which atom
    // sets each `color`, so the two rules count as setting it through two merge keys, as `_dark` and
    // `'.dark &'` would, and the later is not merged past the earlier.
    expect(pruneStaticCss(css.replace('.light', '.dark'), session)).toContain(
      '.dark ._cmpnd01{background:black;color:black}.dark ._cmpnd01{color:white}',
    )
  })

  test('read the spellings one atom writes for its condition as one', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'], _cmpnd02: ['_cccccc:3'] })
    const css = sublayer(
      '.dark ._cmpnd01,[data-theme=dark] ._cmpnd01{color:white}' +
        '.dark ._cmpnd02,[data-theme=dark] ._cmpnd02{color:gray}' +
        '.dark ._cmpnd01,[data-theme=dark] ._cmpnd01{background:black}',
    )
    expect(pruneStaticCss(css, session)).toContain(
      '.dark ._cmpnd01,[data-theme=dark] ._cmpnd01{color:white;background:black}' +
        '.dark ._cmpnd02,[data-theme=dark] ._cmpnd02{color:gray}',
    )
  })

  test('read a condition per class, in a rule the optimizer merged from two', () => {
    // An element carrying both compounds, hovered and active, takes the later `color`.
    const session = sessionFor({
      _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'],
      _cmpnd02: ['_cccccc:3'],
      _cmpnd03: ['_dddddd:4'],
      _cmpnd04: ['_eeeeee:5'],
    })
    const css = sublayer(
      '._aaaaaa\\:1:hover{margin:0}' +
        '._cccccc\\:3[data-active],._eeeeee\\:5:hover{color:blue}' +
        '._bbbbbb\\:2:hover,._dddddd\\:4[data-active]{color:red}',
    )
    expect(pruneStaticCss(css, session)).toContain(
      '._cmpnd01:hover{margin:0}._cmpnd02[data-active],._cmpnd04:hover{color:blue}' +
        '._cmpnd01:hover,._cmpnd03[data-active]{color:red}',
    )
  })

  test('stay where they hold an important declaration, which resolves by source order', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] })
    const css = sublayer('._aaaaaa\\:1{padding:0!important}._bbbbbb\\:2{padding-top:4px!important}')
    expect(pruneStaticCss(css, session)).toContain('._cmpnd01{padding:0!important}._cmpnd01{padding-top:4px!important}')
  })

  test('stay as they are outside the sublayers of the utilities, and in a pass that prunes nothing', () => {
    const session = sessionFor({ _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2'] })
    const css = `@layer utilities{._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}}@layer base{@layer s1{._aaaaaa\\:1{gap:0}._bbbbbb\\:2{order:1}}}${SENTINEL}`
    const result = pruneStaticCss(css, session)
    expect(result).toContain('@layer utilities{._cmpnd01{color:red}._cmpnd01{margin:0}}')
    expect(result).toContain('._aaaaaa\\:1,._cmpnd01{gap:0}._bbbbbb\\:2,._cmpnd01{order:1}')
    expect(
      pruneStaticCss(sublayer('._aaaaaa\\:1{color:red}._bbbbbb\\:2{margin:0}'), session, { prune: false }),
    ).toContain('._aaaaaa\\:1,._cmpnd01{color:red}._bbbbbb\\:2,._cmpnd01{margin:0}')
  })

  test('are merged once: a copy of the sheet pruned again comes back the same', () => {
    const session = sessionFor(
      { _cmpnd01: ['_aaaaaa:1', '_bbbbbb:2', '_eeeeee:5'], _cmpnd02: ['_aaaaaa:1', '_cccccc:3', '_eeeeee:5'] },
      ['_dddddd:4'],
    )
    const css = sublayer(
      '._aaaaaa\\:1:hover{margin:0}._dddddd\\:4:focus{margin:1px}._bbbbbb\\:2:hover{color:red}' +
        '._cccccc\\:3:hover{padding:2px}._eeeeee\\:5:hover{gap:0}',
    )
    const required = new Set(['_cmpnd01', '_cmpnd02', '_dddddd\\:4'])
    const once = pruneStaticCss(css, session, { requiredClasses: required })
    // Each goes where the first of its rules was, ahead of the `:focus` margin as that rule was.
    expect(once).toContain(
      '._cmpnd01:hover{margin:0;color:red;gap:0}._cmpnd02:hover{margin:0;padding:2px;gap:0}' +
        '._dddddd\\:4:focus{margin:1px}}',
    )
    expect(pruneStaticCss(once, session, { requiredClasses: required })).toBe(once)
  })

  // Carried by elements too, every rule names an atom, and a compound leaves one where that writes
  // fewer bytes: for a condition, whose selector repeats it for each compound, more than for none.
  test.each([false, true])(
    'give an element carrying a compound what its atoms gave it, in the cascade (atoms carried: %s)',
    (carried) => {
      const { compounds, fixture, folded } = foldCompound(
        // Two objects writing `[data-active]` and `[data-open]` in opposite orders share a sublayer
        // between them, where each rule is placed to suit both.
        `const card = css({
         color: 'red', fontWeight: 'bold', textAlign: 'center',
         '&[data-active]': { color: 'blue', fontWeight: 'normal', textDecoration: 'underline' },
         '&[data-open]': { color: 'green', fontStyle: 'italic', letterSpacing: 'wide' },
         _hover: { color: 'blue', fontWeight: 'normal' }, md: { color: 'green', fontSize: 'lg' },
       })
       const flipped = css({ '&[data-open]': { color: 'purple', textTransform: 'uppercase' }, '&[data-active]': { color: 'gray', textAlign: 'left' } })
       export const A = ({ on, big }) => <>
         <li className={card} />
         <p className={flipped} />
         <div className={cx(
           css({ display: 'flex', color: 'black', fontWeight: 'bold', _focus: { outline: 'none', color: 'red' } }),
           on && css({ color: 'red', fontStyle: 'italic', _dark: { color: 'white', fontWeight: 'bold' } }),
           big && css({ fontSize: 'xl', lineHeight: '2', md: { fontSize: '2xl', lineHeight: '3' } }),
         )} />
       </>`,
      )
      const sheet = fixture.getStyleSetCss() + SENTINEL
      const session = createStaticCompilationSession()
      for (const [name, atoms] of compounds) {
        session.compoundAtoms.set(name, atoms)
        for (const atom of atoms) session.prunableClasses.add(atom)
      }
      const written = folded.flatMap((entry) => entry.classNames)
      for (const string of written) for (const name of string.split(' ')) session.usedClasses.add(name)
      if (carried) for (const atoms of compounds.values()) for (const atom of atoms) session.usedClasses.add(atom)
      const pruned = pruneStaticCss(sheet, session)
      // Something merged: a rule for one compound alone sets two properties. Where every rule names an
      // atom, out of rules naming one.
      expect(pruned).toMatch(/\._[\w-]{7}[^{},]*\{[^{}]*;[^{}]*;[^{}]*\}/)

      for (const string of written) {
        const names = new Set(string.split(' ').filter(Boolean))
        const atoms = new Set([...names].flatMap((name) => compounds.get(name) ?? [name]).map(bare))
        expect(matched(pruned, names), string).toEqual(matched(sheet, atoms))
      }
      // An element carrying the atoms alone is given what it was.
      if (carried) {
        for (const atoms of compounds.values()) {
          const alone = new Set(atoms.map(bare))
          expect(matched(pruned, alone)).toEqual(matched(sheet, alone))
        }
      }
    },
  )
})

describe('a rule holding more simple selectors than Chromium files', () => {
  /** `count` compounds of the same atoms, which no element carries but `alone`. */
  const sessionWith = (count: number, alone: string[] = []) => {
    const session = createStaticCompilationSession()
    const names = Array.from({ length: count }, (_, index) => `_k${index.toString(36).padStart(6, '0')}`)
    for (const name of names) {
      session.compoundAtoms.set(name, ['_aaaaaa:1', '_bbbbbb:2'])
      session.usedClasses.add(name)
    }
    session.prunableClasses.add('_aaaaaa\\:1')
    session.prunableClasses.add('_bbbbbb\\:2')
    for (const atom of alone) session.usedClasses.add(atom.replace(':', '\\:'))
    return { names, session }
  }
  /** The selectors of each rule setting `property`. */
  const rulesSetting = (css: string, property: string) => {
    const rules: string[][] = []
    postcss.parse(css).walkRules((rule) => {
      if (rule.nodes.some((node) => node.type === 'decl' && node.prop === property)) rules.push(rule.selectors)
    })
    return rules
  }

  test('is written as several in a row, each naming the atom an element carries', () => {
    const { names, session } = sessionWith(5000, ['_aaaaaa:1'])
    const css = `@layer utilities{@layer s1{._aaaaaa\\:1{display:flex}}@layer s2{._bbbbbb\\:2{order:1}}}${SENTINEL}`
    const once = pruneStaticCss(css, session)

    // The atom is written in each, and its compounds shared out between them, 4,096 simple selectors
    // at most to a rule. Each compound is its only rule in a sublayer, so none is merged.
    const beside = rulesSetting(once, 'display')
    expect(beside.map((selectors) => selectors.length)).toEqual([4096, 906])
    for (const selectors of beside) expect(selectors[0]).toBe('._aaaaaa\\:1')
    expect(beside.flatMap((selectors) => selectors.slice(1)).sort()).toEqual(names.map((name) => `.${name}`).sort())
    // Where no element carries the atom, every selector is shared out.
    const alone = rulesSetting(once, 'order')
    expect(alone.map((selectors) => selectors.length)).toEqual([4096, 904])
    expect(alone.flat().sort()).toEqual(names.map((name) => `.${name}`).sort())
    expect(once).toContain('{display:flex}._aaaaaa\\:1,')

    // An element carrying a compound is given what it was, and one carrying the atom alone matches
    // each of the rules, which set the same.
    for (const name of [names[0]!, names[4095]!, names[4999]!]) {
      expect(matched(once, new Set([name]))).toEqual(matched(css, new Set(['_aaaaaa:1', '_bbbbbb:2'])))
    }
    expect(matched(once, new Set(['_aaaaaa:1']))).toEqual({ display: ['&', '&'] })
    // A second pass reads each as naming the atom, and leaves them.
    expect(pruneStaticCss(once, session)).toBe(once)
  })

  test('counts each simple selector of a condition, as Chromium does', () => {
    // `.dark ._k…` is two simple selectors: 2,100 of them hold 4,202 with the atom's.
    const { session } = sessionWith(2100, ['_aaaaaa:1'])
    const css = (selector: string) =>
      `@layer utilities{@layer s1{${selector}{color:#fff}}@layer s2{._bbbbbb\\:2{order:1}}}${SENTINEL}`
    expect(rulesSetting(pruneStaticCss(css('.dark ._aaaaaa\\:1'), session), 'color')).toHaveLength(2)
    expect(rulesSetting(pruneStaticCss(css('._aaaaaa\\:1'), session), 'color')).toHaveLength(1)
  })

  test('is warned of in a sheet holding more selectors than Chromium files', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    try {
      // With the marker's `:root`, one more than each list.
      const sheet = (count: number) =>
        `@layer base{${Array.from({ length: count }, (_, index) => `.g${index}`).join(',')}{color:red}}${SENTINEL}`
      pruneStaticCss(sheet(262_144), createStaticCompilationSession(), { environment: 'client' })
      expect(warn).toHaveBeenCalledOnce()
      expect(warn.mock.calls[0]![1]).toMatch(
        /^The stylesheet for the "client" environment holds 262,145 selectors\. Chromium files 262,144 /,
      )
      warn.mockClear()
      pruneStaticCss(sheet(262_143), createStaticCompilationSession())
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})

describe('the per-chunk split, with a compound', () => {
  const holding = (...names: string[]) => {
    const session = createStaticCompilationSession()
    for (const name of names) session.compoundAtoms.set(name, [])
    return session
  }

  test('holds the rules of a compound that share a sublayer with those of a class on the same element', () => {
    const css =
      `@layer utilities{@layer s1,s2;` +
      `@layer s1{._cmpnd01{color:red}}` +
      `@layer s2{._cmpnd01{margin:0}._other00{margin:4px}}` +
      `}${SENTINEL}`
    // The compound leaves for a lazy chunk and the class beside it stays: were its `s2` rule to leave
    // too, theirs would resolve by which sheet the document parsed first.
    const plan = planOf([['_cmpnd01', 'route.js']], { together: ['_cmpnd01 _other00'] })
    const { css: entry, chunks } = splitStaticCss(css, holding('_cmpnd01', '_other00'), plan)
    expect(chunks.get('route.js')).toContain('._cmpnd01{color:red}')
    expect(chunks.get('route.js')).not.toContain('margin')
    expect(entry).toContain('@layer s2{._cmpnd01{margin:0}._other00{margin:4px}}')
  })

  test('moves a compound with all its rules where nothing beside it competes', () => {
    const css = `@layer utilities{@layer s1,s2;@layer s1{._cmpnd01{color:red}}@layer s2{._cmpnd01{margin:0}}}${SENTINEL}`
    const { css: entry, chunks } = splitStaticCss(css, holding('_cmpnd01'), planOf([['_cmpnd01', 'route.js']]))
    expect(entry).not.toContain('_cmpnd01')
    expect(chunks.get('route.js')).toContain('._cmpnd01{color:red}')
    expect(chunks.get('route.js')).toContain('._cmpnd01{margin:0}')
  })
})

describe('the runtime cx, meeting compounds', () => {
  /** A deterministic generator, so a failure names a seed that reproduces it. */
  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const KEYS = ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd', 'eeeeee', 'ffffff']
  const atom = (key: number, value: number) => `_${KEYS[key]}:v${value}xxx`

  test('merges as it merges their atoms, and keeps a compound none of whose atoms was overridden', () => {
    const { cx, cxCompound } = compiledRuntime
    const next = random(7)
    const pick = (n: number) => Math.floor(next() * n)
    // Compounds of two to four atoms of distinct keys.
    const compounds = new Map<string, string[]>()
    for (let index = 0; index < 40; index++) {
      const keys = [...KEYS.keys()].sort(() => next() - 0.5).slice(0, 2 + pick(3))
      compounds.set(
        `_oracle${String(index).padStart(2, '0')}`,
        keys.map((key) => atom(key, pick(3))),
      )
    }
    cxCompound([...compounds].map(([name, atoms]) => [name, ...atoms].join(' ')))
    const expand = (classes: string) =>
      classes
        .split(' ')
        .filter(Boolean)
        .flatMap((name) => compounds.get(name) ?? [name])
    // A string as compiled code passes one: one class per key, compounds or atoms.
    const string = () => {
      const tokens: string[] = []
      const used = new Set<string>()
      for (let count = pick(4); count >= 0; count--) {
        const roll = pick(3)
        const candidate =
          roll === 0
            ? [...compounds.keys()][pick(compounds.size)]!
            : roll === 1
              ? atom(pick(KEYS.length), pick(3))
              : 'external'
        const keys = expand(candidate).map((name) => name.slice(1, 7))
        if (keys.some((key) => used.has(key))) continue
        for (const key of keys) used.add(key)
        tokens.push(candidate)
      }
      return tokens.join(' ')
    }
    let kept = 0
    for (let run = 0; run < 2000; run++) {
      const [a, b] = [string(), string()]
      const merged = cx(a, b)
      expect(expand(merged).sort(), `${a} | ${b}`).toEqual(
        cx(expand(a).join(' '), expand(b).join(' ')).split(' ').filter(Boolean).sort(),
      )
      // A compound written whole stands for atoms none of which was overridden.
      for (const name of merged.split(' ')) if (compounds.has(name)) kept++
    }
    expect(kept).toBeGreaterThan(100)
  })

  test('writes a compound whole where nothing overrides it, and its atoms that are left where something does', () => {
    const { cx, cxCompound } = compiledRuntime
    cxCompound(['_wholeA1 _aaaaaa:v1xxx _bbbbbb:v1xxx'])
    expect(cx('_wholeA1', 'external')).toBe('_wholeA1 external')
    expect(cx('_wholeA1', '_bbbbbb:v2xxx')).toBe('_aaaaaa:v1xxx _bbbbbb:v2xxx')
    expect(cx('_aaaaaa:v9xxx', '_wholeA1')).toBe('_wholeA1')
  })
})
