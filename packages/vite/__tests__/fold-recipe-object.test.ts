import { describe, expect, test } from 'vitest'
import { generateCx } from '../../generator/src/artifacts/js/cx'
import { compiledRuntime, createFoldFixture } from './fixture'

/**
 * Inline recipes held in a module-scope object, `const styles = { button: cva(…) }`, and called
 * through it, `styles.button(…)`. Each is a definition of its own: its calls compile to what the
 * same recipe bound by itself compiles to, and its value is erased. The object had no binding of
 * its own to recognise a recipe by, so the call was left to a runtime recipe that throws, and the
 * build failed with `runtime-binding` — on what is a common way to keep a component's recipes
 * together.
 *
 * Only where nothing can read a recipe once it is erased: anything else leaves the object as it is
 * written, and its recipes reported as the values they are.
 */

const BUTTON = `{
  base: { display: 'flex' },
  variants: {
    size: { sm: { padding: '2' }, lg: { padding: '4' } },
    tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' } },
  },
  compoundVariants: [{ size: 'lg', tone: 'loud', css: { fontWeight: 'bold' } }],
  defaultVariants: { size: 'sm' },
}`

const CARD = `{
  slots: ['root', 'title'],
  base: { root: { display: 'grid' }, title: { fontWeight: 'bold' } },
  variants: { size: { sm: { title: { fontSize: 'sm' } }, lg: { title: { fontSize: 'lg' } } } },
}`

/**
 * Fold `source` as the strict compiler does and run it against the `cx` this build emits and the
 * helpers the plugin serves — the shipped text evaluated, not a copy of it.
 */
const compileAndRun = (source: string, exports: string[]) => {
  const fixture = createFoldFixture()
  const result = fixture.foldStrict(source)
  const { js } = generateCx(fixture.ctx as never)
  const helpers = new Function(js.replace(/export\s*\{[^}]*\}/, 'return { cx }'))()
  const code = result.code.replace(/^import .*$/gm, '').replaceAll('export const ', 'const ')
  const module = new Function(
    'cx',
    'cvaMap',
    'cvaJoin',
    'cvaPick',
    'splitProps',
    `${code}\nreturn { ${exports.join(', ')} }`,
  )(helpers.cx, compiledRuntime.cvaMap, compiledRuntime.cvaJoin, compiledRuntime.cvaPick, compiledRuntime.splitProps)
  return { result, code, module: module as Record<string, any> }
}

describe('a recipe held in an object', () => {
  const source = `import { css, cva, sva } from 'styled-system/css'
const button = cva(${BUTTON})
const card = sva(${CARD})
const styles = { button: cva(${BUTTON}), 'card': sva(${CARD}), title: css({ color: 'blue.500' }) }
export const held = (size, tone) => styles.button({ size, tone })
export const keyed = (size, tone) => styles['button']({ size, tone })
export const bound = (size, tone) => button({ size, tone })
export const heldTitle = (size) => styles.card({ size }).title
export const boundTitle = (size) => card({ size }).title
export const heldStatic = styles.button({ size: 'lg', tone: 'loud' })
export const boundStatic = button({ size: 'lg', tone: 'loud' })
export const heldSplit = (props) => styles.button.splitVariantProps(props)
export const boundSplit = (props) => button.splitVariantProps(props)
export const title = styles.title
`
  const { result, code, module } = compileAndRun(source, [
    'held',
    'keyed',
    'bound',
    'heldTitle',
    'boundTitle',
    'heldStatic',
    'boundStatic',
    'heldSplit',
    'boundSplit',
    'title',
  ])

  test('compiles every call, and erases each recipe it holds, leaving what else it holds', () => {
    expect(result.skipped).toEqual([])
    expect(code).not.toMatch(/\b[cs]va\(/)
    expect(code).toContain('button: undefined')
    expect(code).toContain("'card': undefined")
    expect(module.title).toBeTypeOf('string')
  })

  const sizes = ['sm', 'lg', null, undefined]
  const tones = ['quiet', 'loud', null, undefined]
  test.each(sizes.flatMap((size) => tones.map((tone) => [String(size), String(tone), size, tone] as const)))(
    'selects what the same recipe bound by itself selects, size=%s tone=%s',
    (_size, _tone, size, tone) => {
      expect(module.held(size, tone)).toBe(module.bound(size, tone))
      expect(module.keyed(size, tone)).toBe(module.bound(size, tone))
    },
  )

  test('a slot, a static selection, and a split, as the recipe bound by itself gives them', () => {
    for (const size of sizes) expect(module.heldTitle(size)).toBe(module.boundTitle(size))
    expect(module.heldStatic).toBe(module.boundStatic)
    const props = { size: 'lg', id: 'x' }
    expect(module.heldSplit(props)).toEqual(module.boundSplit(props))
    expect(module.heldSplit(props)).toEqual([{ size: 'lg' }, { id: 'x' }])
  })
})

describe('an object a recipe could still be read from once erased', () => {
  test.each([
    ['exported', `export const styles = { button: cva(${BUTTON}) }\nexport const a = styles.button({ size: 'sm' })`],
    [
      'aliased',
      `const styles = { button: cva(${BUTTON}) }\nconst alias = styles\nexport const a = alias.button({ size: 'sm' })`,
    ],
    ['a recipe of it read as a value', `const styles = { button: cva(${BUTTON}) }\nexport const b = styles.button`],
    [
      'a method of it, which reads it as `this`',
      `const styles = { button: cva(${BUTTON}), make: function () { return this.button({}) } }\nexport const a = styles.make()`,
    ],
    [
      'read by a key known at runtime',
      `const styles = { button: cva(${BUTTON}) }\nexport const a = (key) => styles[key]({})`,
    ],
    [
      'written to',
      `const styles = { button: cva(${BUTTON}) }\nstyles.button = () => ''\nexport const a = styles.button({ size: 'sm' })`,
    ],
    ['spread', `const styles = { button: cva(${BUTTON}) }\nexport const copy = { ...styles }`],
    [
      'called optionally',
      `const styles = { button: cva(${BUTTON}) }\nexport const a = styles.button?.({ size: 'sm' })`,
    ],
    [
      'holding a spread',
      `const base = {}\nconst styles = { ...base, button: cva(${BUTTON}) }\nexport const a = styles.button({})`,
    ],
  ])('%s, is left as written and reported', (_label, body) => {
    const result = createFoldFixture().foldStrict(`import { cva } from 'styled-system/css'\n${body}\n`)

    expect(result.skipped.map(({ reason }) => reason)).toContain('runtime-binding')
    expect(result.code).toMatch(/\bcva\(/)
  })
})
