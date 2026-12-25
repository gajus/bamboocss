// @vitest-environment node
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, type Rollup } from 'vite'
import { expect, test } from 'vitest'
import { generateCxRuntime } from '@bamboocss/node'
import { bamboocssCompiledRuntime, COMPILED_RUNTIME_ID } from '../src/compiled-runtime'
import { bamboocss } from '../src/plugin'
import { compiledRuntimeFor, createFoldFixture } from './fixture'

const bundle = async (root: string, ssr: boolean) => {
  const result = (await build({
    root,
    configFile: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [bamboocss({ cwd: root, reportSummary: false })],
    build: {
      write: false,
      minify: false,
      ssr,
      ssrEmitAssets: ssr,
      rollupOptions: { input: join(root, 'entry.ts'), preserveEntrySignatures: 'strict' },
    },
  })) as Rollup.RollupOutput
  const js = result.output.map((o) => ('code' in o ? o.code : '')).join('')
  const css = result.output.map((o) => ('source' in o ? o.source : '')).join('')
  const module = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
  return { module, css }
}

test('client and SSR agree on grouped fragments, independent slots and utility overrides', async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-components-')))
  try {
    writeFileSync(
      join(root, 'bamboo.config.mjs'),
      `export default {
      include:['./entry.ts'],outdir:'styled-system',preflight:false,hash:{className:true},
      prefix:'test',layers:{recipes:'components', utilities:'atoms'}
    }`,
    )
    writeFileSync(
      join(root, 'entry.ts'),
      `
      import 'virtual:bamboo.css'
      import {css,cva,sva,cx} from './styled-system/css'
      const button = cva({
        base:{display:'flex',position:'relative',color:'red',_hover:{opacity:0.7}},
        variants:{tone:{cool:{color:'blue'},warm:{color:'orange'}},strong:{true:{color:'purple'}}},
        compoundVariants:[{tone:['warm','cool'],strong:true,css:{color:'green',fontWeight:'bold'}}],
        defaultVariants:{tone:'cool'}
      })
      const field = sva({slots:['root','label'],base:{root:{display:'grid'},label:{color:'red'}},
        variants:{active:{true:{label:{color:'blue'}},false:{label:{width:'[997.45px]'}}}}})
      export const choose = (props) => button(props)
      export const literal = button({strong:true})
      export const slots = field({active:true})
      export const utility = css({color:'black'})
      export const merge = (a,b) => cx(a,b)
    `,
    )
    const { module: client, css } = await bundle(root, false)
    const { module: server } = await bundle(root, true)
    expect(client.literal).toBe(server.literal)
    expect(client.choose({ strong: true })).toBe(client.literal)
    expect(client.choose({ tone: null })).toBe(client.literal.split(' ')[0])
    expect(client.literal.split(' ')).toHaveLength(4)
    expect(client.slots).toEqual(server.slots)
    expect(client.slots.label.split(' ')).toHaveLength(2)
    expect(client.slots.root.split(' ')).toHaveLength(1)
    expect(css).toContain('@layer components')
    expect(css).toContain('@layer atoms')
    expect(css).toContain(':hover')
    expect(css).not.toContain('997.45px')
    expect(css).not.toContain('@scope')
    for (const name of [client.literal, client.slots.root, client.slots.label].join(' ').split(' ')) {
      expect(name).toMatch(/^test-_r-/)
      expect(css).toContain('.' + name)
    }
    // A production build leaves out the check for a recipe's class, which the dev server makes.
    expect(client.merge(client.literal, client.utility)).toBe(client.literal + ' ' + client.utility)
    expect(client.merge(null, [false, client.slots.label])).toBe(client.slots.label)
    expect(client.merge('external', client.utility)).toBe('external ' + client.utility)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 60000)

test('runtime rejects forwarded recipe strings even on the single argument fast paths', () => {
  const { componentClass } = createFoldFixture()
  const cls = componentClass(0, { display: 'flex' })
  const { cx } = compiledRuntimeFor()
  for (const args of [[cls], [null, cls], [cls, false], [[cls]], ['third-party ' + cls]]) {
    expect(() => cx(...args)).toThrow(/cannot merge recipe/)
  }
  expect(cx('_r-user-defined-class', 'x')).toBe('_r-user-defined-class x')
})

test('only a production build leaves the recipe check out', async () => {
  const load = async (command: 'build' | 'serve') => {
    const asked: boolean[] = []
    const plugin = bamboocssCompiledRuntime(async (dev) => {
      asked.push(dev)
      return ''
    })
    ;(plugin.configResolved as (config: object) => void)({ command })
    await (plugin.load as (id: string) => unknown)('\0' + COMPILED_RUNTIME_ID)
    return asked
  }
  expect(await load('serve')).toEqual([true])
  expect(await load('build')).toEqual([false])
  expect(generateCxRuntime('', { checkRecipes: false })).not.toContain('cxCheck')
})

test('a slot result inside a nested cx is a compile error', () => {
  const result = createFoldFixture().foldStrict(`import {cx as join,sva} from 'styled-system/css'
    const field = sva({slots:['root'],base:{root:{color:'blue'}}})
    export const f = (on) => join('external',[on && field().root])`)
  expect(result.skipped).toContainEqual(expect.objectContaining({ name: 'cx', reason: 'recipe-composition' }))
})

test('only reachable variants and compound rules survive the production CSS pass', async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-finite-')))
  try {
    writeFileSync(
      join(root, 'bamboo.config.mjs'),
      "export default {include:['./entry.ts'], outdir:'styled-system',preflight:false}",
    )
    writeFileSync(
      join(root, 'entry.ts'),
      `
import 'virtual:bamboo.css'
import {cva} from './styled-system/css'
const button=cva({base:{display:'flex'},variants:{
 tone:{a:{width:'[701px]'},b:{width:'[702px]'},c:{width:'[703px]'},d:{width:'[704px]'}},
 size:{sm:{height:'[705px]'},lg:{height:'[706px]'}}},
 defaultVariants:{tone:'a'},
 compoundVariants:[{tone:'c',size:'sm',css:{height:'[707px]'}},{tone:['b','d'],size:'lg',css:{height:'[708px]'}}]})
export const choose=(read,size)=>button({tone:read() ? 'b' : size==='sm' ? undefined : null,size})
`,
    )
    const { module: client, css } = await bundle(root, false)
    const { module: server } = await bundle(root, true)
    for (const n of [701, 702, 705, 706, 708]) expect(css).toContain(n + 'px')
    for (const n of [703, 704, 707]) expect(css).not.toContain(n + 'px')
    for (const flag of [true, false])
      for (const size of ['lg', 'sm']) {
        let reads = 0
        const cls = client.choose(() => {
          reads++
          return flag
        }, size)
        expect(reads).toBe(1)
        expect(cls).toBe(server.choose(() => flag, size))
        expect(cls.split(' ')).toHaveLength(size === 'sm' ? 3 : flag ? 4 : 2)
      }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
