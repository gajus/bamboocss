// @vitest-environment node
// Builds real projects through Vite, whose `import.meta.glob` and SSR build happy-dom cannot run.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { codegen, loadConfigAndCreateContext } from '@bamboocss/node'
import { build, type Rollup } from 'vite'
import { afterAll, describe, expect, test } from 'vitest'
import { bamboocss } from '../src/plugin'

const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-renders-beyond-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const jsx = `/** @jsx h */\nconst h = (_: unknown, props: { className?: string }) => props.className\n`
const button = `${jsx}import { css } from '../../styled-system/css'
export default (i: number) => <button className={css({ color: 'blue', padding: '[1.2345px]', fontSize: '[13.5px]' })}>{i}</button>
`

const built = async (name: string, harness: string) => {
  const cwd = join(root, name)
  const write = (file: string, source: string) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true })
    writeFileSync(join(cwd, file), source)
  }
  write(
    'bamboo.config.mjs',
    `export default { include: ['./case/**/*.tsx'], outdir: 'styled-system', preflight: false }\n`,
  )
  write('case/a/index.tsx', button)
  write('harness.tsx', `import 'virtual:bamboo.css'\n${harness}`)
  await codegen(await loadConfigAndCreateContext({ cwd }))
  const result = (await build({
    root: cwd,
    configFile: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [bamboocss({ cwd, reportSummary: false })],
    build: { write: false, minify: false, ssr: join(cwd, 'harness.tsx') },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[]
  const js = (Array.isArray(result) ? result : [result])
    .flatMap((each) => each.output)
    .map((output) => ('code' in output ? output.code : ''))
    .join('\n')
  expect(js).not.toMatch(/__bambooCompounds|cxCompound/)
  return (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)) as Record<string, unknown>
}

/** The class string as atoms, each `_key:value`. */
const isAtoms = (className: unknown) =>
  typeof className === 'string' &&
  className.split(' ').length === 3 &&
  className.split(' ').every((atom) => atom.includes(':'))

describe('a component only a file outside `include` renders', () => {
  test('writes atoms where that file globs it and renders each module many times', async () => {
    const bundle = await built(
      'glob',
      `const renders = import.meta.glob<{ default: (i: number) => string }>('./case/*/index.tsx', { eager: true })
export const render = (id: string, n: number) => Array.from({ length: n }, (_, i) => renders[\`./case/\${id}/index.tsx\`]!.default(i))
`,
    )
    const classes = (bundle['render'] as (id: string, n: number) => string[])('a', 3)
    expect(classes).toHaveLength(3)
    expect(isAtoms(classes[0]), String(classes[0])).toBe(true)
  }, 60_000)

  test('writes atoms where that file imports it and renders it in a list', async () => {
    const bundle = await built(
      'list',
      `import A from './case/a/index'\nexport const list = [0, 1, 2].map((i) => A(i))\n`,
    )
    const [className] = bundle['list'] as string[]
    expect(isAtoms(className), String(className)).toBe(true)
  }, 60_000)

  test('is written as its atoms where that file renders it once', async () => {
    const bundle = await built('once', `import A from './case/a/index'\nexport const once = A(0)\n`)
    expect(isAtoms(bundle['once']), String(bundle['once'])).toBe(true)
  }, 60_000)
})
