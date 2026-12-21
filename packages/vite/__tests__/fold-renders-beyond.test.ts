// @vitest-environment node
// Builds real projects through Vite, whose `import.meta.glob` and SSR build happy-dom cannot run.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { codegen, loadConfigAndCreateContext } from '@bamboocss/node'
import { build, type Rollup } from 'vite'
import { afterAll, describe, expect, test } from 'vitest'
import { bamboocss } from '../src/plugin'

/**
 * A component only a file outside `include` renders is no page, which renders it once.
 *
 * The render graph reads the inventory, and a function nothing there runs is a page's own. A
 * project's `include` need not hold what renders its components, though: css-in-js-bench's lanes
 * include their cases alone, and a harness outside it globs them and renders each a thousand
 * times. Read as pages, each case's class string was written as its atoms on a thousand buttons,
 * and the benchmark's markup grew 50% for its own. So the graph also reads the root's other files
 * that reach into the inventory, for what they run of it; each project here holds `PAGES` pages of
 * one class each, so that no page writes a share of the classes large enough to keep compounds.
 */

const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-renders-beyond-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const PAGES = 150
const jsx = `/** @jsx h */\nconst h = (_: unknown, props: { className?: string }) => props.className\n`
const button = `${jsx}import { css } from '../../styled-system/css'
export default (i: number) => <button className={css({ color: 'blue', padding: '[1.2345px]', fontSize: '[13.5px]' })}>{i}</button>
`

/**
 * What `harness.tsx`, outside `include`, exports, built for the server: `include` holds the case
 * `case/a` and the pages, and the harness alone renders the case.
 */
const built = async (name: string, harness: string) => {
  const cwd = join(root, name)
  const write = (file: string, source: string) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true })
    writeFileSync(join(cwd, file), source)
  }
  write(
    'bamboo.config.mjs',
    `export default { include: ['./case/**/*.tsx', './pages/**/*.tsx'], outdir: 'styled-system', preflight: false }\n`,
  )
  write('case/a/index.tsx', button)
  for (let index = 0; index < PAGES; index++) {
    write(
      `pages/P${index}.tsx`,
      `${jsx}import { css } from '../styled-system/css'\nexport default function P${index}() { return <p className={css({ color: 'red' })} /> }\n`,
    )
  }
  write('harness.tsx', `import 'virtual:bamboo.css'\n${harness}`)
  await codegen(await loadConfigAndCreateContext({ cwd }))
  const result = (await build({
    root: cwd,
    configFile: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [bamboocss({ cwd, reportSummary: false })],
    // An application's build: a library's hands every export to its consumers, who may render any
    // of them many times, and keeps every compound.
    build: { write: false, minify: false, ssr: join(cwd, 'harness.tsx') },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[]
  const js = (Array.isArray(result) ? result : [result])
    .flatMap((each) => each.output)
    .map((output) => ('code' in output ? output.code : ''))
    .join('\n')
  return (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)) as Record<string, unknown>
}

/** A compound class: one name, past whose prefix no `:` separates a key from a value. */
const isCompound = (className: unknown) => typeof className === 'string' && /^_[\w-]+$/.test(className)
/** The class string as atoms, each `_key:value`. */
const isAtoms = (className: unknown) =>
  typeof className === 'string' &&
  className.split(' ').length === 3 &&
  className.split(' ').every((atom) => atom.includes(':'))

describe('a component only a file outside `include` renders', () => {
  test('keeps its compound where that file globs it and renders each module many times', async () => {
    const bundle = await built(
      'glob',
      `const renders = import.meta.glob<{ default: (i: number) => string }>('./case/*/index.tsx', { eager: true })
export const render = (id: string, n: number) => Array.from({ length: n }, (_, i) => renders[\`./case/\${id}/index.tsx\`]!.default(i))
`,
    )
    const classes = (bundle['render'] as (id: string, n: number) => string[])('a', 3)
    expect(classes).toHaveLength(3)
    expect(isCompound(classes[0]), String(classes[0])).toBe(true)
  }, 60_000)

  test('keeps its compound where that file imports it and renders it in a list', async () => {
    const bundle = await built(
      'list',
      `import A from './case/a/index'\nexport const list = [0, 1, 2].map((i) => A(i))\n`,
    )
    const [className] = bundle['list'] as string[]
    expect(isCompound(className), String(className)).toBe(true)
  }, 60_000)

  test('is written as its atoms where that file renders it once', async () => {
    const bundle = await built('once', `import A from './case/a/index'\nexport const once = A(0)\n`)
    expect(isAtoms(bundle['once']), String(bundle['once'])).toBe(true)
  }, 60_000)
})
