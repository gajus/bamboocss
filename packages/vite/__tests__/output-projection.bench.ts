import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, bench, describe } from 'vitest'
import type { Plugin } from 'vite'
import { VIRTUAL_CSS_ID } from '../src/css'
import { bamboocss } from '../src/plugin'

/**
 * What the early output pass costs a build that drops the rules of the exports its bundler removed,
 * and of every class its chunks no longer write (`renderedState` in the plugin), which no other bench
 * reaches: 200 modules of five exported styles each, every export's registration tied to its
 * initializer, and a bundle rendering one export of each. Read against the same pass over a bundle
 * rendering every export, where the projection asks the same questions and removes nothing.
 *
 * The hooks are driven as Vite calls them, as `output-lifecycle.test.ts` does, for one announced
 * environment: the only kind of run whose pass projects.
 */
const MODULES = 200
const EXPORTS = 5

const hookOf = (hook: unknown) =>
  (typeof hook === 'function' ? hook : (hook as { handler?: unknown } | undefined)?.handler) as (
    this: unknown,
    ...args: unknown[]
  ) => unknown

const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-output-projection-')))
afterAll(() => rmSync(cwd, { recursive: true, force: true }))
mkdirSync(join(cwd, 'src'))
writeFileSync(
  join(cwd, 'bamboo.config.ts'),
  `export default { include: ['./src/**/*.{js,jsx,ts,tsx}'], outdir: 'styled-system', hash: false }\n`,
)
const width = (module: number, binding: number) => `${module * EXPORTS + binding + 1}.25px`
const modules = Array.from({ length: MODULES }, (_, module) => {
  const id = join(cwd, `src/m${module}.ts`)
  const code =
    (module === 0 ? `import 'virtual:bamboo.css'\n` : '') +
    `import { css } from 'styled-system/css'\n` +
    Array.from(
      { length: EXPORTS },
      (_, binding) => `export const c${binding} = css({ width: '[${width(module, binding)}]', height: '[1px]' })\n`,
    ).join('')
  writeFileSync(id, code)
  return { id, code }
})

const list = bamboocss({ cwd, reportSummary: false })
const css = list.find((plugin) => plugin.name === 'bamboocss:css')!
const early = list.find((plugin) => plugin.name === 'bamboocss:css-early')!
const compiler = list.find((plugin) => plugin.name === 'bamboocss:compiler')!
const resolvedCss = hookOf(css.resolveId).call({}, VIRTUAL_CSS_ID, undefined, {}) as string
const plugins: Plugin[] = []
const config = {
  command: 'build',
  root: cwd,
  build: { sourcemap: false, watch: null, cssCodeSplit: true },
  css: {},
  configFileDependencies: [],
  plugins,
  builder: {},
  environments: { client: {} },
}
const exitListeners = new Set(process.listeners('beforeExit'))
await hookOf(css.configResolved).call({}, config)
await hookOf(compiler.configResolved).call({}, config)
for (const listener of process.listeners('beforeExit')) {
  if (!exitListeners.has(listener)) process.off('beforeExit', listener)
}

const environment = {
  name: 'client',
  config: { consumer: 'client', build: { sourcemap: false, cssCodeSplit: true, emitAssets: true } },
}
const ids = [...modules.map((module) => module.id), resolvedCss]
const context = { addWatchFile() {}, environment, getModuleIds: () => ids.values(), getModuleInfo: () => null }
const output: { dir: string; plugins: Array<Record<string, unknown>> } = { dir: join(cwd, 'out'), plugins: [] }
hookOf(compiler.options).call({ environment }, { output })
const [startMarker] = output.plugins
await hookOf(css.buildStart).call(context, {})
await hookOf(compiler.buildStart).call(context, {})
const sheet = (await hookOf(css.load).call(context, resolvedCss, {})) as string
/** Each module as compiled: one line per export, its registration and its compound. */
const compiled = new Map<string, string>()
for (const module of modules) {
  const result = await hookOf(compiler.transform).call(context, module.code, module.id, {})
  compiled.set(module.id, typeof result === 'string' ? result : ((result as { code: string } | null)?.code ?? ''))
}
hookOf(compiler.buildEnd).call(context, undefined)

const SHEET_NAME = 'assets/style-ORIGINAL.css'
const bindings = Array.from({ length: EXPORTS }, (_, binding) => `c${binding}`)

/**
 * What the chunk holds: the lines declaring the exports it renders, which the pass reads to tell
 * which classes are still written, beside a megabyte of other code with an underscore in about every
 * 190 characters, near what Vite's output of a React or Solid app has (3.6 to 5.8 in 1,000).
 */
const FILLER = Array.from(
  { length: 5500 },
  (_, index) =>
    `function f${index}(t,e){var n=t.items[${index % 97}],r=n&&n.key===e?n.value:null;if(r==null)return t.fallback(e,${index});` +
    `for(var o=0;o<r.length;o++)if(r[o]===e)return o;return t._index+${index}}`,
).join('\n')
const chunkCode = (rendered: number) =>
  [
    FILLER,
    ...modules.flatMap(({ id }) =>
      compiled
        .get(id)!
        .split('\n')
        .filter((line) => bindings.slice(0, rendered).some((binding) => line.startsWith(`export const ${binding} `))),
    ),
  ].join('\n')

/**
 * The pass over a fresh bundle whose chunk renders `rendered` of each module's exports, each after a
 * `renderStart` of its own: a pass is one output's, and the plugin prunes an output's sheet once.
 */
const pass = async (rendered: number) => {
  hookOf(startMarker!.renderStart).call(context)
  hookOf(early.renderStart).call(context, output)
  const bundle: Record<string, Record<string, unknown>> = {
    'entry.js': {
      type: 'chunk',
      fileName: 'entry.js',
      name: 'entry',
      isEntry: true,
      imports: [],
      modules: Object.fromEntries(
        modules.map(({ id }) => [
          id,
          {
            renderedLength: 100,
            renderedExports: bindings.slice(0, rendered),
            removedExports: bindings.slice(rendered),
          },
        ]),
      ),
      code: chunkCode(rendered),
      viteMetadata: { importedCss: new Set<string>() },
    },
    [SHEET_NAME]: { type: 'asset', fileName: SHEET_NAME, names: [], originalFileNames: [], source: sheet },
  }
  let emitted = 0
  const outputContext = {
    environment,
    emitFile: (file: { name?: string; source: string }) => {
      const fileName = `assets/${(file.name ?? 'chunk.css').replace(/\.css$/, '')}-${++emitted}.css`
      bundle[fileName] = { type: 'asset', fileName, names: [], originalFileNames: [], source: file.source }
      return fileName
    },
    getFileName: (reference: string) => reference,
  }
  await hookOf(early.generateBundle).call(outputContext, output, bundle, true)
  return Object.values(bundle)
    .map((entry) => (entry.type === 'asset' ? String(entry.source) : ''))
    .join('')
}

// A projection that stopped happening would leave both cases timing the same pass.
const projected = await pass(1)
const whole = await pass(EXPORTS)
if (!projected.includes(width(7, 0)) || projected.includes(width(7, 1)) || !whole.includes(width(7, 1))) {
  throw new Error('Expected the pass to drop the rules of removed exports, and only of those.')
}

const benchOptions = { iterations: 30, warmupIterations: 10, time: 1000 }

describe(`early output pass, ${MODULES} modules of ${EXPORTS} exported styles`, () => {
  bench(
    'control: every export rendered',
    async () => {
      await pass(EXPORTS)
    },
    benchOptions,
  )

  bench(
    'one export of each rendered, the rest dropped',
    async () => {
      await pass(1)
    },
    benchOptions,
  )
})
