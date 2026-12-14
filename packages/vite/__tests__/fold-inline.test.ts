import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { logger } from '@bamboocss/logger'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { parseCompoundEntry } from '../src/compound-class'
import type { FoldResult } from '../src/fold'
import { bamboocss } from '../src/plugin'
import { compiledRuntime, createFoldFixture } from './fixture'

/**
 * Components written out where they are used, in a production build: an element whose component
 * only styles the element it renders becomes that element, its class composed from every component
 * down to it and what the element gives it. @see FoldInline in native-extractor/src/fold/model.rs
 */

const head = `import { css, cx } from 'styled-system/css'\n`

const compoundsOf = (result: FoldResult) =>
  new Map(
    (result.compounds ?? []).map((entry) => {
      const { name, atoms } = parseCompoundEntry(entry)
      return [name, atoms] as const
    }),
  )

/** The atoms a class string stands for, compounds expanded, sorted. */
const atomsOf = (className: string, compounds: ReadonlyMap<string, readonly string[]>) =>
  className
    .split(' ')
    .filter(Boolean)
    .flatMap((name) => compounds.get(name) ?? [name])
    .sort()

/** Each `className={…}` or `class={…}` expression the module writes, in order. */
const classExpressions = (code: string) => {
  const expressions: string[] = []
  for (const match of code.matchAll(/\bclass(?:Name)?=\{/g)) {
    let depth = 1
    let index = match.index + match[0].length
    const start = index
    while (depth > 0) {
      const character = code[index++]
      if (character === '{') depth++
      else if (character === '}') depth--
    }
    expressions.push(code.slice(start, index - 1))
  }
  return expressions
}

/** A class expression the fold wrote, run against `params` with what compiled code is served. */
const evaluateClass = (expression: string, params: string[]) =>
  new Function('__bambooInlineCx', 'cxJoin', 'cvaMap', `return (${params.join(', ')}) => (${expression})`)(
    compiledRuntime.cx,
    compiledRuntime.cxJoin,
    compiledRuntime.cvaMap,
  ) as (...args: unknown[]) => string

/** The table a compiled lookup reads, as the module declares it. */
const lookupTable = (code: string, name: string) => new RegExp(`const ${name} = (.*);$`, 'm').exec(code)![1]!

/** The atoms a module-scope style compiles to, as the dev server writes them. */
const styleAtoms = (fixture: ReturnType<typeof createFoldFixture>, styles: Record<string, string>) => {
  const source = Object.entries(styles)
    .map(([name, style]) => `export const ${name} = css(${style})`)
    .join('\n')
  const { code } = fixture.fold(`${head}${source}`, 'app/src/oracle-styles.ts')
  return Object.fromEntries(
    Object.keys(styles).map((name) => [name, new RegExp(`const ${name} = "([^"]*)"`).exec(code)![1]!]),
  )
}

describe('a component written out where it is used', () => {
  const chain = `${head}
const base = css({ display: 'flex', gap: '2' })
const Base = ({ className, children }) => <button className={cx(base, className)}>{children}</button>
const Wrap = ({ className, children }) => <Base className={cx(css({ color: 'red', p: '3' }), className)}>{children}</Base>
export const Page = () => <main><Wrap>a</Wrap><Wrap>b</Wrap></main>
`

  test('omits registrations for every level of a fully written out local chain', () => {
    const { code, mergeable } = createFoldFixture().foldInline(chain)
    expect(code).toMatch(/<main><button className=\{"_[\w-]{7}"\}>a<\/button>/)
    expect(code).not.toContain('cxCompound')
    expect(mergeable).toBeUndefined()
  })

  test.each([
    'export { Wrap as Button }',
    'export default Wrap',
    'export const retained = [Wrap]',
    'export const Other = (props) => <Wrap {...props} />',
    'export const Other = () => <Slot><Wrap /></Slot>',
    'export const Other = () => eval("Wrap")',
  ])('preserves the joins of the entire chain with a remaining use: %s', (extra) => {
    const { mergeable } = createFoldFixture().foldInline(chain + extra)
    expect(mergeable).toHaveLength(2)
  })

  test('keeps the same compound registered for a surviving join outside the chain', () => {
    const { code, mergeable } = createFoldFixture().foldInline(
      chain +
        `
export const Other = (props) => <button className={cx(css({ color: 'red', p: '3' }), props.className)} />
`,
    )
    expect(mergeable).toHaveLength(1)
    expect(code).toContain(`cx("${mergeable![0]}", props.className)`)
  })

  test('an exported base keeps its registration even when the wrapper is fully inlined', () => {
    const { code, mergeable } = createFoldFixture().foldInline(chain + 'export { Base }')
    expect(mergeable).toHaveLength(1)
    // In the initializer, so it goes with `base` if the bundler drops `Base`.
    expect(code).toContain(`const base = (/* @__PURE__ */ __bambooCompound(["${mergeable![0]} `)
    expect(code).not.toMatch(/^__bambooCompound\(/m)
  })

  test('retains the registration when the fold cannot compose a proposed inline', () => {
    const { code, mergeable } = createFoldFixture().foldInline(`${head}
const Button = ({ className }) => <button className={cx(css({ p: '1', color: 'red' }), className, css({ m: '2' }))} />
export const Page = ({ extra }) => <main><Button /><Button className={extra} /></main>
`)
    expect(code).toContain('<Button className={extra} />')
    expect(mergeable).toHaveLength(1)
  })

  test('a chain of them in one module, to the element the last renders, its class one compound', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`${head}
const L0 = ({ className, children }) => <button className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</button>
const L1 = ({ className, children }) => <L0 className={cx(css({ margin: '1' }), className)}>{children}</L0>
const L2 = ({ className, children }) => <L1 className={cx(css({ gap: '2', color: 'blue' }), className)}>{children}</L1>
export default (i) => <L2>{i}</L2>
`)
    const compounds = compoundsOf(result)
    const written = /export default \(i\) => <button className=\{"([^"]+)"\}>\{i\}<\/button>/.exec(result.code)
    expect(written).not.toBeNull()
    // The class each component gives the one it renders comes after its own, and wins: blue.
    expect(atomsOf(written![1]!, compounds)).toEqual(
      atomsOf(
        compiledRuntime.cx('_Btm_AK:c_red _DJEIKl:p_1', '_0OoTQY:m_1', '_uetrIO:gap_2 _Btm_AK:c_blue'),
        compounds,
      ),
    )
    // Only the element reads it, so nothing registers it with `cx`.
    expect(result.mergeable ?? []).not.toContain(written![1])
    expect(result.folded.some((entry) => entry.name === 'L2' && entry.classNames.includes(written![1]!))).toBe(true)
  })

  test('Solid: `class`, and props read off the props object', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`${head}
const L0 = (props) => <button class={cx(css({ color: 'red', padding: '1' }), props.class)} type={props.type}>{props.children}</button>
const L1 = (props) => <L0 class={cx(css({ margin: '1' }), props.class)} type="button">{props.children}</L0>
export const A = (i) => <div><L1>{i()}</L1></div>
`)
    // In the order the element the last renders writes them.
    expect(result.mergeable).toBeUndefined()
    expect(result.code).toMatch(/<div><button class=\{"[^"]+"\} type="button">\{i\(\)\}<\/button><\/div>/)
  })

  test('across modules: named, default, through a barrel and renamed, its modules the dependencies', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/src/inline-across/button.tsx': `${head}const base = css({ color: 'red', padding: '2' })
export default function Button({ className, children }) { return <button className={cx(base, className)}>{children}</button> }
`,
      'app/src/inline-across/ghost.tsx': `${head}import Button from './button'
import { ghostStyle } from './styles'
export const GhostButton = ({ className, children }) => <Button className={cx(ghostStyle, className)}>{children}</Button>
`,
      'app/src/inline-across/styles.ts': `${head}export const ghostStyle = css({ bg: 'transparent', borderWidth: '1px' })\n`,
      'app/src/inline-across/index.ts': `export * from './ghost'\nexport { GhostButton as Ghost } from './ghost'\n`,
    })
    const result = fixture.foldInline(
      `import { Ghost, GhostButton } from './inline-across'
export const A = ({ items }) => <ul>{items.map((i) => <li key={i}><Ghost>{i}</Ghost><GhostButton>{i}</GhostButton></li>)}</ul>
`,
      'app/src/inline-across-app.tsx',
    )
    const [first, second] = classExpressions(result.code)
    expect(first).toBe(second)
    expect(result.code).toContain(
      `<li key={i}><button className={${first}}>{i}</button><button className={${first}}>{i}</button></li>`,
    )
    const compounds = compoundsOf(result)
    expect(atomsOf(JSON.parse(first!), compounds)).toEqual(
      ['_Btm_AK:c_red', '_DJEIKl:p_2', '_WSEF0_:bd-w_1px', '_w1ddk4:bg_transparent'].sort(),
    )
    const dependencies = result.dependencies.map((path) => path.replaceAll('\\', '/').replace(/^.*\/app\/src\//, ''))
    expect(dependencies.sort()).toEqual(
      [
        'inline-across/button.tsx',
        'inline-across/ghost.tsx',
        'inline-across/index.ts',
        'inline-across/styles.ts',
      ].sort(),
    )
  })

  test('each element its modules as its dependencies, a second of the same component as the first', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/src/inline-twice/button.tsx': `${head}const base = css({ color: 'red', padding: '2' })
export const Button = ({ className, children }) => <button className={cx(base, className)}>{children}</button>
`,
      'app/src/inline-twice/ghost.tsx': `${head}import { Button } from './button'
export const Ghost = ({ children }) => <Button className={css({ bg: 'transparent' })}>{children}</Button>
`,
    })
    const code = `import { Button } from './button'
import { Ghost } from './ghost'
export const A = () => <div><Ghost>a</Ghost><Ghost>b</Ghost><Button>c</Button></div>
`
    // Read off the analysis: the fold reports what every element depends on, which the first alone fills.
    const [analysis] = fixture.ctx.compileModules(
      [{ filename: join(fixture.ctx.config.cwd, 'app/src/inline-twice/app.tsx'), source: code }],
      { references: false, inline: true },
    )
    const modules = analysis!.inlines.map((inline) =>
      inline.dependencies.map((path) => path.replaceAll('\\', '/').replace(/^.*\/app\/src\//, '')).sort(),
    )
    expect(modules).toEqual([
      ['inline-twice/button.tsx', 'inline-twice/ghost.tsx'],
      ['inline-twice/button.tsx', 'inline-twice/ghost.tsx'],
      ['inline-twice/button.tsx'],
    ])
  })

  test('a change to a component another module renders is read by the next fold of that module', () => {
    const fixture = createFoldFixture()
    const app = `import { Card } from './card'\nexport const A = () => <main><Card /></main>\n`
    fixture.addFiles({
      'app/src/inline-change/card.tsx': `${head}export const Card = () => <div className={css({ color: 'red', padding: '1' })} />\n`,
    })
    const before = fixture.foldInline(app, 'app/src/inline-change/app.tsx')
    fixture.addFiles({
      'app/src/inline-change/card.tsx': `${head}export const Card = () => <section className={css({ color: 'blue', padding: '1' })} />\n`,
    })
    const after = fixture.foldInline(app, 'app/src/inline-change/app.tsx')
    expect(before.code).toContain('<main><div className=')
    expect(after.code).toContain('<main><section className=')
    expect(atomsOf(JSON.parse(classExpressions(after.code)[0]!), compoundsOf(after))).toContain('_Btm_AK:c_blue')
  })

  test('a change to a value a style imports, once another module has read that style', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/src/inline-nested-hit/palette.ts': `export const tint = 'red'\n`,
      'app/src/inline-nested-hit/styles.ts': `${head}import { tint } from './palette'
export const tone = css({ color: tint, padding: '1' })
`,
      'app/src/inline-nested-hit/card.tsx': `${head}import { tone } from './styles'
export const Card = ({ className }) => <div className={cx(tone, className)} />
`,
    })
    // Read first by a module of its own, so the component's module finds the style already evaluated.
    // Only that evaluation read the palette, and the component's module has to note it as read too.
    fixture.foldInline(
      `${head}import { tone } from './styles'\nexport const A = () => <p className={cx(tone)} />\n`,
      'app/src/inline-nested-hit/reader.tsx',
    )
    const app = `import { Card } from './card'\nexport const A = () => <main><Card /></main>\n`
    const before = fixture.foldInline(app, 'app/src/inline-nested-hit/app.tsx')
    fixture.addFiles({ 'app/src/inline-nested-hit/palette.ts': `export const tint = 'blue'\n` })
    const after = fixture.foldInline(app, 'app/src/inline-nested-hit/app.tsx')
    expect(atomsOf(JSON.parse(classExpressions(before.code)[0]!), compoundsOf(before))).toContain('_Btm_AK:c_red')
    expect(atomsOf(JSON.parse(classExpressions(after.code)[0]!), compoundsOf(after))).toContain('_Btm_AK:c_blue')
    expect(after.dependencies.some((path) => path.replaceAll('\\', '/').endsWith('inline-nested-hit/palette.ts'))).toBe(
      true,
    )
  })

  test('wherever it reaches the page: what a component returns, through conditions, arrays, fragments and .map()', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}import { memo, forwardRef } from 'react'
const Pure = ({ className, children }) => <span className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</span>
export const A = ({ on }) => (on ? <Pure>a</Pure> : null)
export function B() { if (Math.random()) return <Pure>b</Pure>; return null }
export const C = ({ items }) => <ul>{items?.map((i) => { return <li key={i}>{i > 1 && <><Pure>{i}</Pure></>}</li> })}</ul>
export const D = memo(forwardRef(() => <Pure>d</Pure>))
export const E = ({ items }) => items.map(function item(i) { return <Pure key={i}>{i}</Pure> })
export default function () { return [<Pure key="f">f</Pure>] as const }
`)
    expect(code).not.toMatch(/<Pure[ >]/)
  })

  test('the dev server keeps every component', () => {
    const fixture = createFoldFixture()
    const source = `${head}
const Card = ({ children }) => <div className={css({ color: 'red', padding: '1' })}>{children}</div>
export const A = () => <main><Card>x</Card></main>
`
    expect(fixture.fold(source).code).toContain('<main><Card>x</Card></main>')
    expect(fixture.foldCompound(source).code).toContain('<main><Card>x</Card></main>')
    expect(fixture.foldInline(source).code).toMatch(/<main><div className=\{"[^"]+"\}>x<\/div><\/main>/)
  })

  test('without compound classes, the atoms', () => {
    const fixture = createFoldFixture()
    const { code, compounds } = fixture.foldInline(
      `${head}
const Card = ({ children }) => <div className={css({ color: 'red', padding: '1' })}>{children}</div>
export const A = () => <main><Card>x</Card></main>
`,
      undefined,
      { compoundClasses: false },
    )
    expect(compounds).toBeUndefined()
    expect(code).toContain('<main><div className={"_Btm_AK:c_red _DJEIKl:p_1"}>x</div></main>')
  })
})

describe('what the element gives the component', () => {
  test('conditions over props, decided where it passes literals and asked where it passes expressions', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`${head}
const base = css({ color: 'red', padding: '2' })
const inactive = css({ opacity: '0.5' })
const secondary = css({ bg: 'blue', color: 'white' })
const ghost = css({ bg: 'transparent' })
const fullWidth = css({ width: 'full' })
const Button = ({ $active, $fullWidth, $variant, children }) => (
  <button className={cx(base, !$active && inactive, $variant === 'secondary' && secondary, $variant === 'ghost' && ghost, $fullWidth && fullWidth)}>{children}</button>
)
export const A = ({ i, variant }) => <div><Button $active={i % 4 !== 0} $fullWidth={i % 3 === 0} $variant={variant}>{i}</Button></div>
export const B = () => <div><Button $active $variant="ghost">x</Button></div>
`)
    const compounds = compoundsOf(result)
    const [, asked, decided] = classExpressions(result.code)
    // `Button` keeps its own class, which is the first expression; `A`'s and `B`'s follow.
    expect(result.code).toMatch(/export const A = \(\{ i, variant \}\) => <div><button className=\{/)
    expect(decided).toMatch(/^"[^"]+"$/)
    const atoms = styleAtoms(fixture, {
      base: `{ color: 'red', padding: '2' }`,
      inactive: `{ opacity: '0.5' }`,
      secondary: `{ bg: 'blue', color: 'white' }`,
      ghost: `{ bg: 'transparent' }`,
      fullWidth: `{ width: 'full' }`,
    })
    const reference = (active: boolean, full: boolean, variant: unknown) =>
      compiledRuntime.cx(
        atoms.base,
        !active && atoms.inactive,
        variant === 'secondary' && atoms.secondary,
        variant === 'ghost' && atoms.ghost,
        full && atoms.fullWidth,
      )
    const written = evaluateClass(asked!, ['i', 'variant'])
    for (const i of [0, 1, 3, 4, 6, 12]) {
      for (const variant of ['secondary', 'ghost', 'primary', undefined]) {
        expect(atomsOf(written(i, variant), compounds)).toEqual(
          atomsOf(reference(i % 4 !== 0, i % 3 === 0, variant), compounds),
        )
      }
    }
    expect(atomsOf(JSON.parse(decided!), compounds)).toEqual(atomsOf(reference(true, false, 'ghost'), compounds))
  })

  test('memo() and forwardRef() of React, the ref given to the element the component forwards it to', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`${head}import React, { forwardRef, memo } from 'react'
const Plain = memo(({ className, children }) => <span className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</span>)
const Field = forwardRef(({ className, ...rest }, ref) => <input ref={ref} className={cx(css({ padding: '2' }), className)} {...rest} />)
const Ghost = React.memo(React.forwardRef(function Ghost(props, ref) { return <Field ref={ref} className={css({ bg: 'transparent' })} /> }))
const Named = memo(Plain)
export default memo(Plain)
export const A = ({ inputRef }) => <form>
  <Plain>a</Plain>
  <Named>b</Named>
  <Field ref={inputRef} type="text" />
  <Field type="email" />
  <Ghost ref={inputRef} />
</form>
`)
    // Each component's own element is what it is written out to, and stays in its declaration.
    expect(result.code.slice(result.code.indexOf('export const A'))).not.toMatch(/<(Plain|Named|Field|Ghost)[ >/]/)
    const compounds = compoundsOf(result)
    // The component's class after the tag, the element's own attributes where it wrote them.
    expect(result.code).toMatch(/<input className=\{"[^"]+"\} ref=\{inputRef\} type="text" \/>/)
    expect(result.code).toMatch(/<input className=\{"[^"]+"\} type="email" \/>/)
    const ghost = /<input className=\{"([^"]+)"\} ref=\{inputRef\} \/>/.exec(result.code)
    expect(atomsOf(ghost![1]!, compounds)).toEqual(['_DJEIKl:p_2', '_w1ddk4:bg_transparent'])
  })

  test('a default, given where the element passes nothing, or undefined', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Box = ({ size = 'md', children }) => <div data-size={size} className={cx(css({ p: '1' }), size === 'lg' && css({ p: '4' }))}>{children}</div>
export const A = ({ big }) => <main><Box>a</Box><Box size={undefined}>b</Box><Box size="lg">c</Box><Box size={big}>d</Box></main>
`)
    expect(code).toContain('<div data-size="md" className={"_DJEIKl:p_1"}>a</div>')
    expect(code).toContain('<div data-size="md" className={"_DJEIKl:p_1"}>b</div>')
    expect(code).toContain('<div data-size="lg" className={"_DJEIKl:p_4"}>c</div>')
    expect(code).toContain('<div data-size={(big) === void 0 ? "md" : (big)} className={')
    const expression = classExpressions(code).at(-1)!
    const written = evaluateClass(expression, ['big'])
    expect(written(undefined)).toBe('_DJEIKl:p_1')
    expect(written('lg')).toBe('_DJEIKl:p_4')
    expect(written('sm')).toBe('_DJEIKl:p_1')
  })

  test('a class: composed where it is a css() or cx() call, joined at runtime where the build cannot read it', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`${head}
const Pure = ({ className, children }) => <span className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</span>
export const A = ({ on, className }) => <p>
  <Pure className={css({ color: 'blue' })}>a</Pure>
  <Pure className={cx(css({ margin: '2' }), on && css({ color: 'green' }))}>b</Pure>
  <Pure className={className}>c</Pure>
</p>
`)
    const compounds = compoundsOf(result)
    const [, composed, conditional, joined] = classExpressions(result.code)
    expect(atomsOf(JSON.parse(composed!), compounds)).toEqual(['_Btm_AK:c_blue', '_DJEIKl:p_1'])
    const answer = evaluateClass(conditional!, ['on'])
    expect(atomsOf(answer(true), compounds)).toEqual(['_0OoTQY:m_2', '_Btm_AK:c_green', '_DJEIKl:p_1'])
    expect(atomsOf(answer(false), compounds)).toEqual(['_0OoTQY:m_2', '_Btm_AK:c_red', '_DJEIKl:p_1'])
    // Joined with a class the build cannot see, so registered with `cx`, which merges it as its atoms.
    expect(joined).toMatch(/^__bambooInlineCx\("([^"]+)", \(className\)\)$/)
    const [, compound] = /^__bambooInlineCx\("([^"]+)"/.exec(joined!)!
    expect(result.mergeable).toContain(compound)
    expect(result.code).toContain(`cx as __bambooInlineCx`)
    compiledRuntime.cxCompound(
      (result.compounds ?? []).filter((entry) => result.mergeable?.includes(entry.split(' ')[0]!)),
    )
    expect(evaluateClass(joined!, ['className'])('_Btm_AK:c_blue').split(' ').sort()).toEqual(
      ['_Btm_AK:c_blue', '_DJEIKl:p_1'].sort(),
    )
    // Nothing in an attribute the element no longer writes is compiled on its own.
    expect(
      result.skipped.filter((entry) => entry.reason !== 'overlapping' && entry.reason !== 'opaque-composition'),
    ).toEqual([])
  })

  test('attributes: the component’s written after the tag, the element’s passed on kept in place', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Field = ({ label, className, ...rest }) => <input type="text" aria-label={label} title="a &amp; b" className={cx(css({ p: '1' }), className)} {...rest} required />
export const A = ({ name, value }) => <form><Field label="Name" name={name} value={value} required={false} type="email" key="k" /></form>
`)
    // `type` follows `{...rest}`, so the element's wins; `required` follows it, so the component's does.
    expect(code).toContain(
      '<form><input aria-label="Name" title="a &amp; b" className={"_DJEIKl:p_1"} required name={name} value={value} type="email" key="k" /></form>',
    )
  })

  test('an expression read more than once is copied only where reading it runs nothing', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Box = ({ size, children }) => <div data-size={size} className={cx(css({ p: '1' }), size === 'lg' && css({ p: '4' }))}>{children}</div>
export const A = ({ props, a, b }) => <main><Box size={props.size}>a</Box><Box size={a + b}>b</Box><Box size={pick()}>c</Box></main>
`)
    expect(code).toContain('<div data-size={props.size} className={')
    expect(code).toContain('<Box size={a + b}>b</Box>')
    expect(code).toContain('<Box size={pick()}>c</Box>')
  })

  test('a condition a component writes as a value: decided where the element passes literals, asked where it passes expressions', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Box = ({ open, children }) => <div aria-hidden={!open} data-state={open ? 'open' : 'closed'} className={css({ p: '1' })}>{children}</div>
const Sized = ({ size = 'md', children }) => <div data-size={size} className={css({ p: '2' })}>{children}</div>
const Big = ({ big, children }) => <Sized size={big ? 'lg' : undefined}>{children}</Sized>
export const A = ({ o, b }) => <main><Box open>a</Box><Box open={o}>b</Box><Big big={b}>c</Big></main>
`)
    expect(code).toContain('<div aria-hidden={false} data-state="open" className={"_DJEIKl:p_1"}>a</div>')
    const attribute = (name: string, index: number) =>
      new RegExp(`${name}=\\{(.+?)\\} (?:data|className)`, 'g').exec(code.split('<div ')[index + 1]!)?.[1]
    const read = (expression: string, name: string) =>
      new Function(name, `return (${expression})`) as (value: unknown) => unknown
    expect(read(attribute('aria-hidden', 3)!, 'o')(true)).toBe(false)
    expect(read(attribute('aria-hidden', 3)!, 'o')(0)).toBe(true)
    expect(read(attribute('data-state', 3)!, 'o')(1)).toBe('open')
    expect(read(attribute('data-state', 3)!, 'o')('')).toBe('closed')
    // The default the component destructures, where the condition answers `undefined`.
    expect(read(attribute('data-size', 4)!, 'b')(true)).toBe('lg')
    expect(read(attribute('data-size', 4)!, 'b')(false)).toBe('md')
  })
})

describe('what a component writes around its children', () => {
  test('elements, each class composed, around the children where the component renders them', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`${head}
const item = css({ display: 'block', margin: '0' })
const base = css({ borderStyle: 'none', padding: '1' })
const on = css({ color: 'red' })
const off = css({ color: 'blue' })
const Tab = ({ isActive, disabled, children }) => (
  <li role="presentation" className={item}>
    <button type="button" disabled={disabled} aria-selected={isActive} tabIndex={isActive ? 0 : -1} className={cx(base, isActive ? on : off)}>
      {children}
    </button>
  </li>
)
export const A = ({ i, active }) => <ul><Tab key={i} isActive={active === i} disabled={i > 2}>{i}</Tab></ul>
export const B = () => <ul><Tab isActive>Fixed</Tab></ul>
`)
    const compounds = compoundsOf(result)
    const asked =
      /export const A = \(\{ i, active \}\) => <ul><li role="presentation" className=\{"([^"]+)"\} key=\{i\}><button type="button" disabled=\{i > 2\} aria-selected=\{active === i\} tabIndex=\{(.+?)\} className=\{(.+?)\}>\{i\}<\/button><\/li><\/ul>/.exec(
        result.code,
      )
    expect(asked, result.code).not.toBeNull()
    const [, itemClass, tabIndex, buttonClass] = asked!
    const atoms = styleAtoms(fixture, {
      item: `{ display: 'block', margin: '0' }`,
      base: `{ borderStyle: 'none', padding: '1' }`,
      on: `{ color: 'red' }`,
      off: `{ color: 'blue' }`,
    })
    expect(atomsOf(itemClass!, compounds)).toEqual(atomsOf(atoms.item!, compounds))
    const index = new Function('active', 'i', `return (${tabIndex})`) as (active: unknown, i: unknown) => unknown
    expect([index(1, 1), index(1, 2)]).toEqual([0, -1])
    const written = evaluateClass(buttonClass!, ['active', 'i'])
    for (const [active, i] of [
      [1, 1],
      [1, 2],
    ]) {
      expect(atomsOf(written(active, i), compounds)).toEqual(
        atomsOf(compiledRuntime.cx(atoms.base, active === i ? atoms.on : atoms.off), compounds),
      )
    }
    // Decided where the element passes literals, and nothing written for what it does not pass.
    expect(result.code).toMatch(
      /export const B = \(\) => <ul><li role="presentation" className=\{"[^"]+"\}><button type="button" aria-selected tabIndex=\{0\} className=\{"([^"]+)"\}>Fixed<\/button><\/li><\/ul>/,
    )
    // Every class written is reported, so the stylesheet keeps its rules.
    const reported = new Set(result.folded.flatMap((entry) => entry.classNames.flatMap((names) => names.split(' '))))
    const classes = [itemClass!, ...[...buttonClass!.matchAll(/"([^"]+)"/g)].map(([, names]) => names!)]
    for (const className of classes.flatMap((names) => names.split(' '))) expect(reported).toContain(className)
  })

  test('one closing itself, and text and props as children, each text apart as JSX keeps it', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Icon = () => (
  <svg width="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 0l2 6z" fill="currentColor" />
  </svg>
)
const Labelled = ({ label, children }) => <label className={css({ display: 'block', p: '1' })}>
  {label}:
  {children}
  <b>!</b>
</label>
export const A = ({ i }) => <div><Icon /><Labelled label="Name">{i}</Labelled><Labelled label="X" /></div>
`)
    expect(code).toMatch(
      /<div><svg width="16" viewBox="0 0 16 16" aria-hidden="true"\s*><path d="M8 0l2 6z" fill="currentColor" \/><\/svg>/,
    )
    // `:` and the text the element holds are two texts, as they were: an empty expression between.
    expect(code).toMatch(/<label className=\{"[^"]+"\}>\{"Name"\}:\n {2}\{\/\*\*\/\}\{i\}<b>!<\/b><\/label>/)
    // Children it is not given render nothing, as `undefined` does.
    expect(code).toMatch(/<label className=\{"[^"]+"\}\s*>\{"X"\}:\n {2}\{null\}<b>!<\/b><\/label><\/div>/)
  })

  test('a prop it reads twice, copied where reading it runs nothing', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Twin = ({ title, children }) => <p className={css({ p: '1' })}><i title={title} /><b title={title} />{children}</p>
export const A = ({ t }) => <div><Twin title={t.name}>a</Twin></div>
`)
    expect(code).toContain('<div><p className={"_DJEIKl:p_1"}><i title={t.name} /><b title={t.name} />a</p></div>')
  })

  test('a function of the module, named where the element is in it, nothing shadows it, and it is there', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/src/inline-binding/list.tsx': `${head}function onKey() {}
export const Remote = ({ children }) => <ul onKeyDown={onKey} className={css({ display: 'flex', p: '1' })}>{children}</ul>
`,
    })
    const { code } = fixture.foldInline(
      `${head}import { Remote } from './list'
function onKey() {}
const handler = () => {}
let later = () => {}
const List = ({ children }) => <ul onKeyDown={onKey} onClick={handler} className={css({ display: 'flex', p: '1' })}>{children}</ul>
const Reassigned = ({ children }) => <ul onKeyDown={later} className={css({ display: 'flex', p: '1' })}>{children}</ul>
later = () => {}
const Late = ({ children }) => <ul onClick={late} className={css({ display: 'flex', p: '1' })}>{children}</ul>
export const A = () => <main><List>a</List></main>
export const B = ({ onKey }) => <main><List>b</List></main>
export const C = () => <main><Reassigned>c</Reassigned></main>
export const D = () => <main><Remote>d</Remote></main>
export const page = <main><Late>e</Late></main>
export const F = () => <main><Late>f</Late></main>
const late = () => {}
`,
      'app/src/inline-binding/app.tsx',
      // As a library builds, whose modules export nothing for another to import.
      { exportBindings: false },
    )
    expect(code).toMatch(/<main><ul onKeyDown=\{onKey\} onClick=\{handler\} className=\{"[^"]+"\}>a<\/ul><\/main>/)
    expect(code).toContain('<main><List>b</List></main>')
    expect(code).toContain('<main><Reassigned>c</Reassigned></main>')
    // Another module's function, which this one cannot name where that module exports it for none.
    expect(code).toContain('<main><Remote>d</Remote></main>')
    // Made as the module runs, before \`late\` is; in a component, once it has.
    expect(code).toContain('<main><Late>e</Late></main>')
    expect(code).toMatch(/<main><ul onClick=\{late\} className=\{"[^"]+"\}>f<\/ul><\/main>/)
  })

  describe('a function of the module declaring the component, which another writes it out', () => {
    const parts = `${head}function handleKeyDown(event) { event.currentTarget.focus() }
export const Tabs = ({ className, children }) => <div role="tablist" onKeyDown={handleKeyDown} className={cx(css({ display: 'flex', gap: '2' }), className)}>{children}</div>
`

    test('is imported from that module, which exports it for that', () => {
      const fixture = createFoldFixture()
      fixture.addFiles({ 'app/src/inline-fn/parts.tsx': parts })
      const { code, dependencies } = fixture.foldInline(
        `import { Tabs } from './parts'
export const A = () => <main><Tabs>a</Tabs><Tabs className="x">b</Tabs></main>
`,
        'app/src/inline-fn/app.tsx',
      )
      // One import for both elements, from the module itself, under a name nothing here spells.
      expect(code.match(/__bambooFn_handleKeyDown/g)).toHaveLength(1)
      expect(code).toContain(`import { __bambooFn_handleKeyDown as __bambooFn0 } from "./parts.tsx";`)
      expect(code).toMatch(
        /<main><div role="tablist" onKeyDown=\{__bambooFn0\} className=\{"[^"]+"\}>a<\/div><div role="tablist" onKeyDown=\{__bambooFn0\} className=\{[^}]+\}>b<\/div><\/main>/,
      )
      expect(dependencies.map((path) => path.replaceAll('\\', '/'))).toContainEqual(
        expect.stringMatching(/\/inline-fn\/parts\.tsx$/),
      )
      const declaring = fixture.foldInline(parts, 'app/src/inline-fn/parts.tsx')
      expect(declaring.code).toMatch(/\nexport \{ handleKeyDown as __bambooFn_handleKeyDown \};\n$/)
      // A second fold of what the first wrote exports it once.
      const again = fixture.foldInline(declaring.code, 'app/src/inline-fn/parts.tsx')
      expect(again.code.match(/as __bambooFn_handleKeyDown/g)).toHaveLength(1)
    })

    test("where a plugin ahead of this one rewrote the component, as React's compiler memoizes it", () => {
      const fixture = createFoldFixture()
      fixture.addFiles({ 'app/src/inline-fn-memoized/parts.tsx': parts })
      const { code } = fixture.foldInline(
        `import { Tabs } from './parts'\nexport const A = () => <main><Tabs>a</Tabs></main>\n`,
        'app/src/inline-fn-memoized/app.tsx',
      )
      expect(code).toContain(`import { __bambooFn_handleKeyDown as __bambooFn0 } from "./parts.tsx";`)
      // What the bundler hands this plugin where React's runs first: the module importing it reads
      // the file, and a component, while this reads none, but the same attributes, names and exports.
      const memoized = `${head}import { c as _c } from 'react/compiler-runtime'
function handleKeyDown(event) { event.currentTarget.focus() }
export const Tabs = (t0) => {
  const $ = _c(3)
  const { className, children } = t0
  let t1
  if ($[0] !== children || $[1] !== className) {
    t1 = <div role="tablist" onKeyDown={handleKeyDown} className={cx(css({ display: 'flex', gap: '2' }), className)}>{children}</div>
    $[0] = children
    $[1] = className
    $[2] = t1
  } else {
    t1 = $[2]
  }
  return t1
}
`
      expect(fixture.foldInline(memoized, 'app/src/inline-fn-memoized/parts.tsx').code).toContain(
        '\nexport { handleKeyDown as __bambooFn_handleKeyDown };\n',
      )
    })

    test('whatever the styles another module declares are, which a watch can change without folding it again', () => {
      const fixture = createFoldFixture()
      const declaring = `${head}import { tone } from './tone'
function handleKeyDown(event) { event.currentTarget.focus() }
export const Tabs = ({ children }) => <div onKeyDown={handleKeyDown} className={tone}>{children}</div>
`
      fixture.addFiles({
        'app/src/inline-fn-watch/tone.ts': `export const tone = globalThis.tone\n`,
        'app/src/inline-fn-watch/parts.tsx': declaring,
      })
      const app = `import { Tabs } from './parts'\nexport const A = () => <main><Tabs>a</Tabs></main>\n`
      expect(fixture.foldInline(app, 'app/src/inline-fn-watch/app.tsx').code).toContain('<main><Tabs>a</Tabs></main>')
      // Its component reads as none where the module importing it is, and it exports the function all the same,
      expect(fixture.foldInline(declaring, 'app/src/inline-fn-watch/parts.tsx').code).toContain(
        '\nexport { handleKeyDown as __bambooFn_handleKeyDown };\n',
      )
      // which that module imports once the style is one, with nothing to fold this one again.
      fixture.addFiles({ 'app/src/inline-fn-watch/tone.ts': `${head}export const tone = css({ display: 'flex' })\n` })
      expect(fixture.foldInline(app, 'app/src/inline-fn-watch/app.tsx').code).toContain(
        '<main><div onKeyDown={__bambooFn0} className=',
      )
    })

    test('of a component the module exports as its default, named or not', () => {
      const fixture = createFoldFixture()
      const declare = (name: string) => `${head}function handleKeyDown(event) { event.currentTarget.focus() }
export default function ${name}({ children }) { return <div onKeyDown={handleKeyDown} className={css({ display: 'flex' })}>{children}</div> }
`
      const modules = { named: declare('Tabs'), anonymous: declare('') }
      for (const [file, source] of Object.entries(modules)) {
        fixture.addFiles({ [`app/src/inline-fn-default/${file}.tsx`]: source })
      }
      const { code } = fixture.foldInline(
        `import Named from './named'
import Anonymous from './anonymous'
export const A = () => <main><Named>a</Named><Anonymous>b</Anonymous></main>
`,
        'app/src/inline-fn-default/app.tsx',
      )
      expect(code).toContain(`import { __bambooFn_handleKeyDown as __bambooFn0 } from "./named.tsx";`)
      expect(code).toContain(`import { __bambooFn_handleKeyDown as __bambooFn1 } from "./anonymous.tsx";`)
      expect(code).toMatch(
        /<main><div onKeyDown=\{__bambooFn0\} className=\{"[^"]+"\}>a<\/div><div onKeyDown=\{__bambooFn1\} className=\{"[^"]+"\}>b<\/div><\/main>/,
      )
      for (const [file, source] of Object.entries(modules)) {
        expect(fixture.foldInline(source, `app/src/inline-fn-default/${file}.tsx`).code).toContain(
          '\nexport { handleKeyDown as __bambooFn_handleKeyDown };\n',
        )
      }
    })

    test('as Solid compiles every module, whose elements are DOM', () => {
      const fixture = createFoldFixture()
      fixture.addFiles({
        'app/src/inline-fn-solid/parts.tsx': `${head}function handleKeyDown(event) { event.currentTarget.focus() }
export const Tabs = (props) => <div role="tablist" onKeyDown={handleKeyDown} class={cx(css({ display: 'flex' }), props.class)}>{props.children}</div>
`,
      })
      const { code } = fixture.foldInline(
        `import { Tabs } from './parts'\nexport const A = (props) => <main><Tabs>{props.label}</Tabs></main>\n`,
        'app/src/inline-fn-solid/app.tsx',
        { solid: true },
      )
      expect(code).toContain(`import { __bambooFn_handleKeyDown as __bambooFn0 } from "./parts.tsx";`)
      expect(code).toMatch(
        /<main><div role="tablist" onKeyDown=\{__bambooFn0\} class=\{"[^"]+"\}>\{props\.label\}<\/div><\/main>/,
      )
    })

    test('straight from the module declaring it, past a barrel and a component rendering it', () => {
      const fixture = createFoldFixture()
      const declaring = `${head}function select(event) { event.currentTarget.ariaSelected = 'true' }
const Tab = ({ className, children }) => <li className={cx(css({ listStyle: 'none' }), className)}><button type="button" onClick={select}>{children}</button></li>
export const WideTab = ({ children }) => <Tab className={css({ flex: '1' })}>{children}</Tab>
`
      fixture.addFiles({
        'app/src/inline-fn-barrel/ui/tab.tsx': declaring,
        'app/src/inline-fn-barrel/ui/index.ts': `export * from './tab'\n`,
      })
      const { code } = fixture.foldInline(
        `const __bambooFn0 = 'taken'
import { WideTab } from './ui'
export const A = () => <ul><WideTab>a</WideTab></ul>
`,
        'app/src/inline-fn-barrel/app.tsx',
      )
      expect(code).toContain(`import { __bambooFn_select as __bambooFn_0 } from "./ui/tab.tsx";`)
      expect(code).toMatch(
        /<ul><li className=\{"[^"]+"\}><button type="button" onClick=\{__bambooFn_0\}>a<\/button><\/li><\/ul>/,
      )
      // `Tab` is not exported, but `WideTab` renders it.
      expect(fixture.foldInline(declaring, 'app/src/inline-fn-barrel/ui/tab.tsx').code).toContain(
        '\nexport { select as __bambooFn_select };\n',
      )
    })

    test.each([
      ['a const', parts.replace('function handleKeyDown(event) {', 'const handleKeyDown = (event) => {')],
      ['a module saying where it runs', `'use client'\n${parts}`],
      ['a story', parts, 'parts.stories.tsx'],
      ['a name the module already exports', `${parts}export const __bambooFn_handleKeyDown = 1\n`],
    ])('not where the function is %s', (_, source, file = 'parts.tsx') => {
      const fixture = createFoldFixture()
      fixture.addFiles({ [`app/src/inline-fn-refused/${file}`]: source })
      const specifier = `./${file.replace(/\.tsx$/, '')}`
      const { code } = fixture.foldInline(
        `import { Tabs } from '${specifier}'\nexport const A = () => <main><Tabs>a</Tabs></main>\n`,
        'app/src/inline-fn-refused/app.tsx',
      )
      expect(code).toContain('<main><Tabs>a</Tabs></main>')
      expect(code).not.toContain('__bambooFn0')
      const declaring = fixture.foldInline(source, `app/src/inline-fn-refused/${file}`).code
      expect(declaring).not.toContain('as __bambooFn_handleKeyDown')
    })

    test('nor where the build exports none, as a library does', () => {
      const fixture = createFoldFixture()
      fixture.addFiles({ 'app/src/inline-fn-lib/parts.tsx': parts })
      const options = { exportBindings: false }
      const { code } = fixture.foldInline(
        `import { Tabs } from './parts'\nexport const A = () => <main><Tabs>a</Tabs></main>\n`,
        'app/src/inline-fn-lib/app.tsx',
        options,
      )
      expect(code).toContain('<main><Tabs>a</Tabs></main>')
      expect(fixture.foldInline(parts, 'app/src/inline-fn-lib/parts.tsx', options).code).not.toContain('export {')
    })

    test('exported where the fold of the module declaring it throws, which a build logs and goes on past', async () => {
      // Outside the checkout, so the native resolver cannot meet it from an unrelated test.
      const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-inline-fn-')))
      onTestFinished(() => rmSync(root, { recursive: true, force: true }))
      writeFileSync(
        join(root, 'bamboo.config.ts'),
        `export default { preflight: false, include: ['./src/**/*.tsx'], outdir: 'styled-system' }\n`,
      )
      mkdirSync(join(root, 'src'))
      // A retired token spelling in a recipe, which throws as the fold compiles it.
      const code = `import { css, cva } from '../styled-system/css'
function handleKeyDown(event) { event.currentTarget.focus() }
export const Tabs = ({ children }) => <div onKeyDown={handleKeyDown} className={css({ display: 'flex' })}>{children}</div>
export const retired = cva({ base: { boxShadow: '0 0 0 2px {colors.red.300/35}' } })
`
      const file = join(root, 'src/tabs.tsx')
      writeFileSync(file, code)
      const caught = vi.spyOn(logger, 'caughtError').mockImplementation(() => undefined)
      onTestFinished(() => caught.mockRestore())
      const plugin = bamboocss({ cwd: root, reportSummary: false }).find((p) => p.name === 'bamboocss:compiler')!
      const hookOf = <T>(hook: T | { handler: T } | undefined) =>
        typeof hook === 'function' ? hook : (hook as { handler: T } | undefined)?.handler
      await hookOf(plugin.buildStart)?.call({} as never, {} as never)
      const result = await hookOf(plugin.transform)?.call({ addWatchFile: () => {} } as never, code, file, {} as never)
      expect(caught).toHaveBeenCalledWith('vite:transform', expect.stringContaining('tabs.tsx'), expect.anything())
      expect(result).toEqual({ code: `${code}\nexport { handleKeyDown as __bambooFn_handleKeyDown };\n`, map: null })
    })

    test('exported where the module folds nothing else', () => {
      const fixture = createFoldFixture()
      // Its only style is another module's, which nothing here calls or joins.
      const declaring = `import { css } from 'styled-system/css'
import { tabs } from './styles'
function handleKeyDown(event) { event.currentTarget.focus() }
export const Tabs = ({ children }) => <div onKeyDown={handleKeyDown} className={tabs}>{children}</div>
`
      fixture.addFiles({
        'app/src/inline-fn-bare/styles.ts': `${head}export const tabs = css({ display: 'flex', gap: '2' })\n`,
        'app/src/inline-fn-bare/parts.tsx': declaring,
      })
      const options = { compoundClasses: false }
      const { code } = fixture.foldInline(
        `import { Tabs } from './parts'\nexport const A = () => <main><Tabs>a</Tabs></main>\n`,
        'app/src/inline-fn-bare/app.tsx',
        options,
      )
      expect(code).toContain('onKeyDown={__bambooFn0}')
      const declared = fixture.foldInline(declaring, 'app/src/inline-fn-bare/parts.tsx', options)
      expect(declared.code).toBe(`${declaring}\nexport { handleKeyDown as __bambooFn_handleKeyDown };\n`)
    })

    test('nor a function only a component no export reaches names', () => {
      const fixture = createFoldFixture()
      const { code } = fixture.foldInline(
        `${head}import { createRoot } from 'react-dom/client'
function handleKeyDown() {}
const Tabs = ({ children }) => <div onKeyDown={handleKeyDown} className={css({ display: 'flex' })}>{children}</div>
createRoot(document.body).render(<main><Tabs>a</Tabs></main>)
`,
        'app/src/inline-fn-local/parts.tsx',
      )
      expect(code).toContain('<main><div onKeyDown={handleKeyDown}')
      expect(code).not.toContain('__bambooFn')
      // Where an export reaches it, it is exported, read off the text alone: more than a module
      // writing `A` out could name, which a bundle drops where nothing imports it.
      const page = fixture.foldInline(
        `${head}function handleKeyDown() {}
const Tabs = ({ children }) => <div onKeyDown={handleKeyDown} className={css({ display: 'flex' })}>{children}</div>
export const A = () => <main><Tabs>a</Tabs></main>
`,
        'app/src/inline-fn-local/page.tsx',
      )
      expect(page.code).toContain('<main><div onKeyDown={handleKeyDown}')
      expect(page.code).toContain('\nexport { handleKeyDown as __bambooFn_handleKeyDown };\n')
    })
  })

  test('Array.from()’s callback reaches the page as .map()’s does, where Array is the global', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Pure = ({ children }) => <span className={css({ color: 'red', padding: '1' })}>{children}</span>
export const A = ({ n }) => <ul>{Array.from({ length: n }, (_, i) => <Pure key={i}>{i}</Pure>)}</ul>
export const B = ({ n, Array }) => <ul>{Array.from({ length: n }, (_, i) => <Pure key={i}>{i}</Pure>)}</ul>
`)
    expect(code).toMatch(
      /<ul>\{Array\.from\(\{ length: n \}, \(_, i\) => <span className=\{"[^"]+"\} key=\{i\}>\{i\}<\/span>\)\}<\/ul>/,
    )
    expect(code).toContain(
      'export const B = ({ n, Array }) => <ul>{Array.from({ length: n }, (_, i) => <Pure key={i}>{i}</Pure>)}</ul>',
    )
  })

  test('forwardRef(), the ref given to the element it gives it, inside what it writes', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}import { forwardRef } from 'react'
const Field = forwardRef(({ label }, ref) => <label className={css({ display: 'block', p: '1' })}>{label}<input ref={ref} className={css({ p: '2' })} /></label>)
export const A = ({ r }) => <form><Field ref={r} label="Name" /></form>
`)
    expect(code).toMatch(
      /<form><label className=\{"[^"]+"\}\s*>\{"Name"\}<input ref=\{r\} className=\{"_DJEIKl:p_2"\} \/><\/label><\/form>/,
    )
  })
})

/** What each call compiles to, as the dev server writes it: atoms. */
const callAtoms = (
  fixture: ReturnType<typeof createFoldFixture>,
  prelude: string,
  calls: Record<string, string>,
  filePath = 'app/src/oracle-calls.tsx',
) => {
  const source = Object.entries(calls)
    .map(([name, call]) => `export const ${name} = ${call}`)
    .join('\n')
  const { code } = fixture.fold(`${prelude}${source}\n`, filePath)
  return Object.fromEntries(
    Object.keys(calls).map((name) => [name, new RegExp(`const ${name} = "([^"]*)"`).exec(code)![1]!]),
  )
}

describe('a recipe a component calls', () => {
  test('of the config: decided where the element passes literals or nothing, looked up where it passes an expression', () => {
    const fixture = createFoldFixture()
    const imports = `import { css, cx } from 'styled-system/css'\nimport { buttonStyle } from 'styled-system/recipes'\n`
    const result = fixture.foldInline(`${imports}
const Btn = ({ size, variant, className, children }) => <button className={cx(buttonStyle({ size, variant }), className)}>{children}</button>
export const A = ({ size }) => <p>
  <Btn size="sm" variant="outline">a</Btn>
  <Btn>b</Btn>
  <Btn size={size} className={css({ color: 'green' })}>c</Btn>
</p>
`)
    expect(result.code).not.toMatch(/<Btn[ >]/)
    const oracle = callAtoms(fixture, imports, {
      smOutline: `buttonStyle({ size: 'sm', variant: 'outline' })`,
      sm: `buttonStyle({ size: 'sm' })`,
      md: `buttonStyle({ size: 'md' })`,
      other: `buttonStyle({ size: 'xl' })`,
      green: `css({ color: 'green' })`,
    })
    const compounds = compoundsOf(result)
    const [, literal, nothing, looked] = classExpressions(result.code)
    expect(atomsOf(JSON.parse(literal!), compounds)).toEqual(atomsOf(oracle.smOutline!, compounds))
    expect(atomsOf(JSON.parse(nothing!), compounds)).toEqual(atomsOf(oracle.md!, compounds))
    // The element's class comes after the recipe's, and wins: green.
    expect(looked).toMatch(/^cvaMap\(\[\(size\)\], __bambooLookup\d+\)$/)
    const answer = evaluateClass(
      looked!.replace(/__bambooLookup\d+/, (name) => lookupTable(result.code, name)),
      ['size'],
    )
    for (const [size, expected] of [
      ['sm', oracle.sm],
      ['md', oracle.md],
      [undefined, oracle.md],
      ['xl', oracle.other],
    ] as const) {
      expect(atomsOf(answer(size), compounds)).toEqual(atomsOf(compiledRuntime.cx(expected!, oracle.green!), compounds))
    }
  })

  test('a cva() of the component’s module, or one it imports, its modules the dependencies', () => {
    const fixture = createFoldFixture()
    const badge = `cva({ base: { display: 'inline-flex', px: '2' }, variants: { tone: { neutral: { color: 'gray' }, danger: { color: 'red' } }, size: { sm: { fontSize: 'sm' }, lg: { fontSize: 'lg' } } }, defaultVariants: { tone: 'neutral', size: 'sm' } })`
    const button = `cva({ base: { display: 'flex' }, variants: { tone: { primary: { color: 'blue' }, danger: { color: 'red' } } }, defaultVariants: { tone: 'primary' } })`
    fixture.addFiles({
      'app/src/inline-recipes/recipes.ts': `import { cva } from 'styled-system/css'\nexport const badge = ${badge}\n`,
      'app/src/inline-recipes/badge.tsx': `import { badge } from './recipes'
export const Badge = ({ tone, children }) => <span className={badge({ tone, size: 'lg' })}>{children}</span>
`,
      'app/src/inline-recipes/button.tsx': `import { cva, cx } from 'styled-system/css'
const button = ${button}
export const Button = ({ tone, className, children }) => <button className={cx(button({ tone }), className)}>{children}</button>
`,
    })
    const result = fixture.foldInline(
      `import { Badge } from './inline-recipes/badge'
import { Button } from './inline-recipes/button'
export const A = ({ tone }) => <div>
  <Badge tone="danger">a</Badge>
  <Badge tone={tone}>b</Badge>
  <Button>c</Button>
  <Button tone={tone}>d</Button>
</div>
`,
      'app/src/inline-recipes-app.tsx',
    )
    expect(result.code).not.toMatch(/<(Badge|Button)[ >]/)
    const oracle = callAtoms(
      fixture,
      `import { cva } from 'styled-system/css'\nconst badge = ${badge}\nconst button = ${button}\n`,
      {
        badgeDanger: `badge({ tone: 'danger', size: 'lg' })`,
        badgeNeutral: `badge({ tone: 'neutral', size: 'lg' })`,
        buttonPrimary: `button({ tone: 'primary' })`,
        buttonDanger: `button({ tone: 'danger' })`,
      },
    )
    const compounds = compoundsOf(result)
    const [danger, badgeLookup, plain, buttonLookup] = classExpressions(result.code)
    expect(atomsOf(JSON.parse(danger!), compounds)).toEqual(atomsOf(oracle.badgeDanger!, compounds))
    expect(atomsOf(JSON.parse(plain!), compounds)).toEqual(atomsOf(oracle.buttonPrimary!, compounds))
    const read = (expression: string) =>
      evaluateClass(
        expression.replace(/__bambooLookup\d+/, (name) => lookupTable(result.code, name)),
        ['tone'],
      )
    expect(atomsOf(read(badgeLookup!)('danger'), compounds)).toEqual(atomsOf(oracle.badgeDanger!, compounds))
    expect(atomsOf(read(badgeLookup!)(undefined), compounds)).toEqual(atomsOf(oracle.badgeNeutral!, compounds))
    expect(atomsOf(read(buttonLookup!)('danger'), compounds)).toEqual(atomsOf(oracle.buttonDanger!, compounds))
    expect(atomsOf(read(buttonLookup!)(undefined), compounds)).toEqual(atomsOf(oracle.buttonPrimary!, compounds))
    const dependencies = result.dependencies.map((path) => path.replaceAll('\\', '/').replace(/^.*\/app\/src\//, ''))
    expect(dependencies.sort()).toEqual(
      ['inline-recipes/badge.tsx', 'inline-recipes/button.tsx', 'inline-recipes/recipes.ts'].sort(),
    )
  })

  test('split by splitVariantProps, as the documentation writes one: the variants select its class, the rest are the element’s attributes', () => {
    const fixture = createFoldFixture()
    const button = `cva({ base: { display: 'inline-flex' }, variants: { size: { sm: { px: '2' }, md: { px: '4' } }, tone: { a: { color: 'red' }, b: { color: 'blue' } } }, defaultVariants: { size: 'md' } })`
    const prelude = `import { css, cva, cx } from 'styled-system/css'\nconst button = ${button}\n`
    const result = fixture.foldInline(`${prelude}
const Button = (props) => {
  const [variantProps, rest] = button.splitVariantProps(props)
  return <button {...rest} className={cx(button(variantProps), props.className)} />
}
function Submit(props) {
  const [variantProps, buttonProps] = button.splitVariantProps(props)
  return <button type="button" {...buttonProps} className={button(variantProps)} />
}
export const A = ({ go, tone }) => <p>
  <Button size="sm" type="button" onClick={go}>a</Button>
  <Button tone={tone} className={css({ margin: '1' })}>b</Button>
  <Button />
  <Submit size="sm" type="submit">c</Submit>
</p>
`)
    const page = result.code.slice(result.code.indexOf('export const A'))
    expect(page).not.toMatch(/<(Button|Submit)[ >/]/)
    // A variant is not an attribute; every other prop is, the element's `type` over the component's.
    expect(page).not.toMatch(/\b(size|tone)=/)
    expect(page).toContain(' type="button" onClick={go}>a</button>')
    expect(page).toContain(' type="submit">c</button>')
    const oracle = callAtoms(fixture, prelude, {
      sm: `button({ size: 'sm' })`,
      md: `button({})`,
      a: `button({ tone: 'a' })`,
      b: `button({ tone: 'b' })`,
      margin: `css({ margin: '1' })`,
    })
    const compounds = compoundsOf(result)
    const [small, looked, plain, submit] = classExpressions(page)
    expect(atomsOf(JSON.parse(small!), compounds)).toEqual(atomsOf(oracle.sm!, compounds))
    expect(atomsOf(JSON.parse(plain!), compounds)).toEqual(atomsOf(oracle.md!, compounds))
    expect(atomsOf(JSON.parse(submit!), compounds)).toEqual(atomsOf(oracle.sm!, compounds))
    const answer = evaluateClass(
      looked!.replace(/__bambooLookup\d+/, (name) => lookupTable(result.code, name)),
      ['tone'],
    )
    for (const [tone, expected] of [
      ['a', oracle.a],
      ['b', oracle.b],
      [undefined, oracle.md],
    ] as const) {
      expect(atomsOf(answer(tone), compounds)).toEqual(
        atomsOf(compiledRuntime.cx(expected!, oracle.margin!), compounds),
      )
    }
  })

  test('split by splitVariantProps of a recipe of the config, its variants the config’s', () => {
    const fixture = createFoldFixture()
    const imports = `import { css, cx } from 'styled-system/css'\nimport { buttonStyle } from 'styled-system/recipes'\n`
    const result = fixture.foldInline(`${imports}
export function Button(props) {
  const [variantProps, buttonProps] = buttonStyle.splitVariantProps(props)
  return <button type="button" {...buttonProps} className={buttonStyle(variantProps)} />
}
export const A = ({ size, go }) => <p>
  <Button size="sm" variant="outline" type="submit">a</Button>
  <Button size={size} onClick={go}>b</Button>
</p>
`)
    const page = result.code.slice(result.code.indexOf('export const A'))
    expect(page).not.toMatch(/<Button[ >/]/)
    expect(page).not.toMatch(/\b(size|variant)=/)
    expect(page).toContain(' type="submit">a</button>')
    expect(page).toMatch(/ type="button"[^>]* onClick=\{go\}>b<\/button>/)
    const oracle = callAtoms(fixture, imports, {
      smOutline: `buttonStyle({ size: 'sm', variant: 'outline' })`,
      sm: `buttonStyle({ size: 'sm' })`,
      md: `buttonStyle({ size: 'md' })`,
    })
    const compounds = compoundsOf(result)
    const [literal, looked] = classExpressions(page)
    expect(atomsOf(JSON.parse(literal!), compounds)).toEqual(atomsOf(oracle.smOutline!, compounds))
    const answer = evaluateClass(
      looked!.replace(/__bambooLookup\d+/, (name) => lookupTable(result.code, name)),
      ['size'],
    )
    for (const [size, expected] of [
      ['sm', oracle.sm],
      ['md', oracle.md],
      [undefined, oracle.md],
    ] as const) {
      expect(atomsOf(answer(size), compounds)).toEqual(atomsOf(expected!, compounds))
    }
  })

  test('split by a recipe of the config, by the variants of the config each build has, though its module is the same', () => {
    const chip = (variants: Record<string, Record<string, object>>) => ({
      theme: { extend: { recipes: { chip: { className: 'chip', base: { display: 'inline-block' }, variants } } } },
    })
    const written = (variants: Record<string, Record<string, object>>) => {
      const fixture = createFoldFixture(chip(variants))
      // Its own module, which a fold reads once for every call after it while its bytes hold.
      fixture.addFiles({
        'app/src/config-chip/chip.tsx': `import { chip } from 'styled-system/recipes'
export function Chip(props) {
  const [variants, rest] = chip.splitVariantProps(props)
  return <i {...rest} className={chip(variants)} />
}
`,
      })
      const { code } = fixture.foldInline(
        `import { Chip } from './config-chip/chip'\nexport const A = () => <p><Chip tone="a" size="b">x</Chip></p>\n`,
        'app/src/config-chip-page.tsx',
      )
      return code.slice(code.indexOf('export const A'))
    }
    // The same module, read for one config and then another: `size` is an attribute where it is not a variant.
    expect(written({ tone: { a: { color: 'red' } } })).toMatch(/<i className=\{[^}]*\} size="b">x<\/i>/)
    expect(written({ tone: { a: { color: 'red' } }, size: { b: { padding: '1' } } })).toMatch(
      /<i className=\{[^}]*\}>x<\/i>/,
    )
  })

  test('split by splitVariantProps, kept where what it binds is read otherwise, or what splits is not a cva() the build knows', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`import { cva, cx, sva } from 'styled-system/css'
const tone = cva({ base: { display: 'flex' }, variants: { tone: { a: { color: 'blue' }, b: { color: 'red' } } } })
const other = cva({ base: { display: 'grid' }, variants: { tone: { a: { color: 'green' } } } })
const card = sva({ slots: ['root'], base: { root: { p: '1' } }, variants: { tone: { a: { root: { color: 'red' } } } } })
const Let = (props) => { let [v, rest] = tone.splitVariantProps(props); return <i {...rest} className={tone(v)} /> }
const Read = (props) => { const [v, rest] = tone.splitVariantProps(props); return <i {...rest} data-tone={v.tone} className={tone(v)} /> }
const Other = (props) => { const [v, rest] = tone.splitVariantProps(props); return <i {...rest} className={other(v)} /> }
const Copy = (props) => { const [v, rest] = tone.splitVariantProps({ ...props }); return <i {...rest} className={tone(v)} /> }
const Whole = (props) => { const [v] = tone.splitVariantProps(props); return <i {...props} className={tone(v)} /> }
const RestRead = (props) => { const [v, rest] = tone.splitVariantProps(props); return <i title={rest.title} className={tone(v)} /> }
const Slot = (props) => { const [v, rest] = card.splitVariantProps(props); return <i {...rest} className={card(v).root} /> }
const More = (props) => { const [v, rest] = tone.splitVariantProps(props); const x = 1; return <i {...rest} className={tone(v)} /> }
const Destructured = ({ className, ...props }) => { const [v, rest] = tone.splitVariantProps(props); return <i {...rest} className={cx(tone(v), className)} /> }
const Merged = (props) => { const [v, rest] = tone.splitVariantProps(props); return <i {...rest} className={tone({ ...v, tone: 'a' })} /> }
export const A = () => <p>
  <Let tone="a">a</Let>
  <Read tone="a">b</Read>
  <Other tone="a">c</Other>
  <Copy tone="a">d</Copy>
  <Whole tone="a">e</Whole>
  <RestRead tone="a" title="t">f</RestRead>
  <Slot tone="a">g</Slot>
  <More tone="a">h</More>
  <Destructured tone="a">i</Destructured>
  <Merged tone="b">j</Merged>
</p>
`)
    for (const name of ['Let', 'Read', 'Other', 'Copy', 'Whole', 'RestRead', 'Slot', 'More', 'Destructured', 'Merged'])
      expect(result.code).toMatch(new RegExp(`<${name}[ >]`))
  })

  test('kept where the build cannot select its variants', () => {
    const fixture = createFoldFixture()
    const result = fixture.foldInline(`import { cva, sva } from 'styled-system/css'
import { buttonStyle } from 'styled-system/recipes'
const tone = cva({ base: { display: 'flex' }, variants: { tone: { a: { color: 'blue' }, b: { color: 'red' } } } })
const card = sva({ slots: ['root'], base: { root: { p: '1' } } })
const Spread = ({ children, ...rest }) => <i className={tone({ ...rest })}>{children}</i>
const Whole = (props) => <i className={tone(props)}>{props.children}</i>
const Fallback = ({ t, children }) => <i className={tone({ tone: t ?? 'a' })}>{children}</i>
const Slot = ({ children }) => <i className={card().root}>{children}</i>
const Responsive = ({ size, children }) => <i className={buttonStyle({ size })}>{children}</i>
const Called = ({ t, children }) => <i className={tone({ tone: t })}>{children}</i>
const Nested = ({ t, children }) => <i className={tone({ tone: t })}>{children}</i>
export const A = ({ pick }) => <p>
  <Spread tone="a">a</Spread>
  <Whole tone="a">b</Whole>
  <Fallback t="b">c</Fallback>
  <Slot>d</Slot>
  <Responsive size={{ base: 'sm', md: 'md' }}>f</Responsive>
  <Called t={pick()}>g</Called>
  <Nested t={<b />}>h</Nested>
</p>
`)
    for (const name of ['Spread', 'Whole', 'Fallback', 'Slot', 'Responsive', 'Called', 'Nested'])
      expect(result.code).toMatch(new RegExp(`<${name}[ >]`))
  })
})

describe('an element that keeps its component', () => {
  const pure = `${head}
const Pure = ({ className, children }) => <span className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</span>
`
  test.each([
    ['a component with a hook', `<Hooked>a</Hooked>`],
    ['a spread of props', `<Pure {...props}>a</Pure>`],
    ['ref, to a component that is not forwardRef()', `<Pure ref={r}>a</Pure>`],
    ['ref, to a forwardRef() that does not give it its element', `<Ignores ref={r}>a</Ignores>`],
    ['a class the element computes by a call', `<Pure className={f()}>a</Pure>`],
    ['an element passed as a prop', `<Pure icon={<b />}>a</Pure>`],
    ['children the component does not render', `<Plain>a</Plain>`],
    ['type arguments', `<Pure<string>>a</Pure>`],
    ['a memo() comparing props itself', `<Compared>a</Compared>`],
    ['a memo() that is not React’s', `<Fake>a</Fake>`],
    ['a component with defaultProps', `<Defaulted>a</Defaulted>`],
    ['a component a class reads a prop of conditionally', `<Chip on={t} className={c}>a</Chip>`],
    ['children rendered twice', `<Twice>a</Twice>`],
    ['a component in what it writes around its children', `<Nested>a</Nested>`],
    ['what it writes around its children given to another component', `<Boxed>a</Boxed>`],
    ['a spread in what it writes around its children', `<Spread title={t}>a</Spread>`],
    ['an expression that runs code, copied into what it writes', `<Titled title={f()}>a</Titled>`],
    ['an expression read twice by what it writes, which reading may not repeat', `<Twin title={t + c}>a</Twin>`],
  ])('%s', (_, element) => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${pure}import { useState, memo, forwardRef } from 'react'
import { memo as fake } from './not-react'
const Hooked = ({ children }) => { const [x] = useState(0); return <div className={css({ p: '1' })}>{children}</div> }
const Plain = () => <i className={css({ color: 'red', p: '1' })} />
const Compared = memo(({ children }) => <i className={css({ color: 'red', p: '1' })}>{children}</i>, () => true)
const Fake = fake(({ children }) => <i className={css({ color: 'red', p: '1' })}>{children}</i>)
const Ignores = forwardRef(({ children }, ref) => <i className={css({ color: 'red', p: '1' })}>{children}</i>)
const Defaulted = ({ children }) => <i className={css({ color: 'red', p: '1' })}>{children}</i>
Defaulted.defaultProps = { title: 'x' }
const Chip = ({ on, className, children }) => <i className={cx(css({ p: '1', m: '1' }), on && className)}>{children}</i>
const Twice = ({ children }) => <p className={css({ p: '1' })}>{children}<i>{children}</i></p>
const Nested = ({ children }) => <p className={css({ p: '1' })}><Pure>x</Pure>{children}</p>
const Boxed = ({ children }) => <Pure><b>t</b>{children}</Pure>
const Spread = ({ children, ...rest }) => <p className={css({ p: '1' })}><i {...rest} />{children}</p>
const Titled = ({ title, children }) => <p className={css({ p: '1' })}><i title={title} />{children}</p>
const Twin = ({ title, children }) => <p className={css({ p: '1' })}><i title={title} /><b title={title} />{children}</p>
export const A = ({ props, r, f, t, c }) => <div>${element}</div>
`)
    expect(code).toContain(`<div>${element}</div>`)
  })

  test('handed to a component as a child, unless that component is written out to an intrinsic element', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
const Pure = ({ className, children }) => <span className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</span>
export const A = () => <div>
  <Tabs><Pure>a</Pure></Tabs>
  <Tabs>{[1].map((n) => <Pure key={n}>{n}</Pure>)}</Tabs>
  <Pure>{[1].map((n) => <Pure key={n}>{n}</Pure>)}</Pure>
</div>
`)
    expect(code).toContain('<Tabs><Pure>a</Pure></Tabs>')
    expect(code).toContain('<Tabs>{[1].map((n) => <Pure key={n}>{n}</Pure>)}</Tabs>')
    expect(code).toMatch(
      /<span className=\{"[^"]+"\}>\{\[1\]\.map\(\(n\) => <span className=\{"[^"]+"\} key=\{n\}>\{n\}<\/span>\)\}<\/span>/,
    )
  })

  test('handed on through a variable, a helper, a prop or a callback, to code that can look at it', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(
      `${head}import { useMemo } from 'react'
import { Tabs, List } from './tabs'
const Pure = ({ className, children }) => <span className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</span>
const renderItem = () => <Pure>b</Pure>
const Header = () => <Pure>c</Pure>
export const A = () => { const items = [<Pure key="a">a</Pure>]; return <Tabs>{items}</Tabs> }
export const B = () => <Tabs>{renderItem()}</Tabs>
export const C = () => <Tabs>{Header()}</Tabs>
export const D = () => <List render={(item) => <Pure>{item}</Pure>} />
export const E = () => <Tabs>{() => <Pure>e</Pure>}</Tabs>
export const F = () => <Tabs>{useMemo(() => <Pure>f</Pure>, [])}</Tabs>
export const G = () => <Tabs>{(<Pure>g</Pure>) ? 1 : 2}</Tabs>
`,
      'app/src/inline-escape/app.tsx',
    )
    expect(code).toContain('const items = [<Pure key="a">a</Pure>]')
    expect(code).toContain('const renderItem = () => <Pure>b</Pure>')
    expect(code).toContain('const Header = () => <Pure>c</Pure>')
    expect(code).toContain('<List render={(item) => <Pure>{item}</Pure>} />')
    expect(code).toContain('<Tabs>{() => <Pure>e</Pure>}</Tabs>')
    expect(code).toContain('useMemo(() => <Pure>f</Pure>, [])')
    expect(code).toContain('(<Pure>g</Pure>) ? 1 : 2')
  })

  test('a component a package renders is named where the module importing it can name it', () => {
    const fixture = createFoldFixture()
    const { code, mergeable } = fixture.foldInline(`${head}
import { Link } from 'some-router'
const NavLink = ({ className, children, to }) => <Link to={to} className={cx(css({ color: 'blue', p: '1' }), className)} replace={undefined}>{children}</Link>
export const A = () => <nav><NavLink to="/a">home</NavLink></nav>
`)
    const [, written] = classExpressions(code)
    expect(code).toContain(`<nav><Link className={${written}} replace={void 0} to="/a">home</Link></nav>`)
    // `Link` may join it with `cx`.
    expect(mergeable).toContain(JSON.parse(written!))
  })

  test('a component reached through node_modules, which its package renders', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/src/inline-package/node_modules/ds/button.tsx': `${head}export const Button = ({ children }) => <button className={css({ color: 'red', padding: '1' })}>{children}</button>\n`,
      'app/src/inline-package/button.tsx': `${head}export const Button = ({ children }) => <button className={css({ color: 'red', padding: '1' })}>{children}</button>\n`,
    })
    const { code } = fixture.foldInline(
      `import { Button } from './node_modules/ds/button'
import { Button as Own } from './button'
export const A = () => <main><Button>a</Button><Own>b</Own></main>
`,
      'app/src/inline-package/app.tsx',
    )
    expect(code).toMatch(/<main><Button>a<\/Button><button className=\{"[^"]+"\}>b<\/button><\/main>/)
  })

  test('a workspace package linked into node_modules, read where it lies; one installed there keeps its components', () => {
    // Outside the checkout, as the native resolver reads the disk, and by its real path, which
    // Windows spells long only through `realpathSync.native`.
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-inline-workspace-')))
    const write = (file: string, contents: string) => {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), contents)
    }
    try {
      write('packages/ds/package.json', JSON.stringify({ name: '@acme/ds', exports: './src/index.ts' }))
      write('packages/ds/src/index.ts', `export { Button } from './button'\n`)
      write(
        'packages/ds/src/button.tsx',
        `${head}export const Button = ({ className, children }) => <button className={cx(css({ color: 'red', padding: '1' }), className)}>{children}</button>\n`,
      )
      write('node_modules/published/package.json', JSON.stringify({ name: 'published', exports: './index.tsx' }))
      write(
        'node_modules/published/index.tsx',
        `${head}export const Chip = ({ children }) => <i className={css({ color: 'red', padding: '1' })}>{children}</i>\n`,
      )
      mkdirSync(join(root, 'node_modules/@acme'), { recursive: true })
      // As a package manager links a workspace package; a junction, which Windows makes without elevated rights.
      symlinkSync(join(root, 'packages/ds'), join(root, 'node_modules/@acme/ds'), 'junction')
      const result = createFoldFixture().foldInline(
        `import { Button } from '@acme/ds'
import { Chip } from 'published'
export const A = () => <main><Button>a</Button><Chip>b</Chip></main>
`,
        join(root, 'app/src/page.tsx'),
      )
      expect(result.code).toMatch(/<main><button className=\{"[^"]+"\}>a<\/button><Chip>b<\/Chip><\/main>/)
      // Where they lie, as the bundler names them, so editing the component rebuilds the page.
      const real = root.replaceAll('\\', '/')
      expect(result.dependencies.map((path) => path.replaceAll('\\', '/')).sort()).toEqual(
        [`${real}/packages/ds/src/button.tsx`, `${real}/packages/ds/src/index.ts`].sort(),
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('a component rendered where a binding of the same name shadows the module’s', () => {
    const fixture = createFoldFixture()
    const { code } = fixture.foldInline(`${head}
import { Link } from 'some-router'
const NavLink = ({ children }) => <Link className={css({ color: 'blue', p: '1' })}>{children}</Link>
export const A = ({ Link }) => <nav><NavLink>home</NavLink></nav>
`)
    expect(code).toContain('<nav><NavLink>home</NavLink></nav>')
  })
})

describe('where Solid compiles the JSX', () => {
  const solidHead = `${head}import { For, Show } from 'solid-js'\n`
  /** Where a module may be React's: no Solid, or Solid among others, as the plugin passes them. */
  const otherwise = [undefined, false] as const

  test('a prop that calls a signal is a getter: written where each read of it is, and dropped where none is', () => {
    const fixture = createFoldFixture()
    const source = `${solidHead}
const Tab = (props) => (
  <li class={css({ display: 'block' })}>
    <button disabled={props.disabled} aria-selected={props.isActive ? 'true' : 'false'} tabindex={props.isActive ? 0 : -1} class={cx(css({ padding: '2' }), props.isActive ? css({ color: 'blue.500' }) : css({ color: 'gray.600' }))}>
      {props.children}
    </button>
  </li>
)
const isDisabled = (g, t) => t === g.disabledIdx
export const Group = (props) => <ul>{Array.from({ length: props.group().count }, (_, t) => <Tab isActive={t === props.group().activeIdx} disabled={isDisabled(props.group(), t)} onPick={track(t)}>{t}</Tab>)}</ul>
`
    const path = 'app/src/solid-getters.tsx'
    const result = fixture.foldInline(source, path, { solid: true })
    const written =
      /<li class=\{"[^"]+"\}><button disabled=\{isDisabled\(props\.group\(\), t\)\} aria-selected=\{(.+?)\} tabindex=\{(.+?)\} class=\{(.+?)\}>\{t\}<\/button><\/li>/.exec(
        result.code,
      )
    expect(written, result.code).not.toBeNull()
    const [, selected, index, buttonClass] = written!
    const read = (expression: string) =>
      new Function('t', 'props', `return (${expression})`) as (t: number, props: unknown) => unknown
    const props = { group: () => ({ activeIdx: 1 }) }
    expect([read(selected!)(1, props), read(selected!)(2, props)]).toEqual(['true', 'false'])
    expect([read(index!)(1, props), read(index!)(2, props)]).toEqual([0, -1])
    const atoms = styleAtoms(fixture, {
      base: `{ padding: '2' }`,
      on: `{ color: 'blue.500' }`,
      off: `{ color: 'gray.600' }`,
    })
    const compounds = compoundsOf(result)
    const classOf = evaluateClass(buttonClass!, ['t', 'props'])
    for (const t of [1, 2]) {
      expect(atomsOf(classOf(t, props), compounds)).toEqual(
        atomsOf(compiledRuntime.cx(atoms.base, t === 1 ? atoms.on : atoms.off), compounds),
      )
    }
    // Read three times, as the component read the getter; `onPick`, read nowhere, runs nowhere.
    expect(result.code.split('t === props.group().activeIdx').length - 1).toBe(3)
    expect(result.code).not.toContain('track(t)')
    // Where a module may be React's, the element evaluates it once: the component is kept.
    for (const solid of otherwise) {
      expect(createFoldFixture().foldInline(source, path, { solid }).code).toContain('<Tab isActive=')
    }
  })

  test.each([
    ['a call, which is a getter', 'flag()', true],
    ['`new`, which Solid evaluates once', 'new Flag()', false],
    ['a call marked to be evaluated once', '/*@once*/ flag()', false],
    // A getter for Solid 2's compiler, but evaluated once for Solid 1's, where it is not the whole prop.
    ['a tagged template', 'on ? tag`a` : null', false],
    ['a Bamboo call, which the fold compiles only where it is written', `pick(css({ color: 'blue' }))`, false],
  ])('read twice: %s', (_, value, written) => {
    const { code } = createFoldFixture().foldInline(
      `${solidHead}
const Tab = (props) => <button aria-selected={props.on ? 'true' : 'false'} tabindex={props.on ? 0 : -1} class={css({ color: 'red' })}>{props.children}</button>
export const A = () => <div><Tab on={${value}}>a</Tab></div>
`,
      'app/src/solid-read-twice.tsx',
      { solid: true },
    )
    expect(code.includes('<Tab on={'), code).toBe(!written)
  })

  test('a component destructuring its props reads each once, where it is made: kept where what it destructures is read reactively', () => {
    const source = `${solidHead}
const Label = ({ title, children }) => <span title={title} class={css({ color: 'red' })}>{children}</span>
export function A(props) {
  const name = props.name
  return <div><Label title={props.title}>a</Label><Label title="x">{props.count}</Label><Label title={name}>b</Label></div>
}
`
    const path = 'app/src/solid-destructured.tsx'
    for (const solid of [true, false]) {
      const { code } = createFoldFixture().foldInline(source, path, { solid })
      // Read again as it changes, where Label read it once.
      expect(code).toContain('<Label title={props.title}>a</Label>')
      expect(code).toContain('<Label title="x">{props.count}</Label>')
      // A plain value is the same however often it is read.
      expect(code).toMatch(/<span class=\{"[^"]+"\} title=\{name\}>b<\/span>/)
    }
    // React's component reads each where it renders, as the element written out does.
    expect(createFoldFixture().foldInline(source, path).code).not.toContain('<Label')
  })

  test('an element is written out wherever it is: what it makes is DOM, which no component can tell apart', () => {
    const source = `${solidHead}
const Badge = (props) => <span class={css({ color: 'red' })}>{props.children}</span>
export const A = (props) => <Show when={props.on} fallback={<Badge>none</Badge>}><For each={props.items}>{(item) => <Badge>{item}</Badge>}</For></Show>
`
    const path = 'app/src/solid-anywhere.tsx'
    expect(createFoldFixture().foldInline(source, path, { solid: true }).code).toMatch(
      /fallback=\{<span class=\{"[^"]+"\}>none<\/span>\}><For each=\{props\.items\}>\{\(item\) => <span class=\{"[^"]+"\}>\{item\}<\/span>\}<\/For>/,
    )
    // Where a module may be React's, a component handed one can read its `type` or clone it.
    for (const solid of otherwise) {
      expect(createFoldFixture().foldInline(source, path, { solid }).code).toContain('fallback={<Badge>none</Badge>}')
    }
  })

  test('but not in what an element written out before it moves, which is copied as it is written', () => {
    const { code, skipped } = createFoldFixture().foldInline(
      `${solidHead}
const Badge = (props) => <span class={css({ color: 'red' })}>{props.children}</span>
const Card = (props) => <section class={css({ padding: '2' })}>{props.header}</section>
export const A = () => <div><Card header={() => <Badge>x</Badge>} /></div>
`,
      'app/src/solid-moved.tsx',
      { solid: true },
    )
    expect(code).toMatch(/<div><section class=\{"[^"]+"\}\s*>\{\(\(\) => <Badge>x<\/Badge>\)\}<\/section><\/div>/)
    // Never composed, rather than composed and then dropped as overlapping what was written first.
    expect(skipped.filter(({ reason }) => reason === 'overlapping')).toEqual([])
  })

  test('a component named in a copied getter still renders there, and its joins stay registered', () => {
    // `title` is kept where `Card` reads it first, with `<L>` written out in it, and copied as
    // written where it reads it again, where `<L>` is still `<L>`.
    const source = `${solidHead}
const L = (props) => <i class={cx(css({ color: 'red', p: '3' }), props.on && css({ m: '2', bg: 'white' }), props.class)} />
const Card = (props) => <div title={props.title}>{props.title}</div>
export const Page = (p) => <main><Card title={wrap(() => <L on class={p.c} />)} /></main>
`
    const path = 'app/src/solid-copied-getter.tsx'
    const result = createFoldFixture().foldInline(source, path, { solid: true })
    expect(result.code).toContain('{(wrap(() => <L on class={p.c} />))}')
    const exported = createFoldFixture().foldInline(`${source}export { L }\n`, path, { solid: true })
    expect(result.mergeable).toHaveLength(3)
    expect(result.mergeable).toEqual(exported.mergeable)
  })
})
