// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Builder } from '@bamboocss/node'
import { createBuilder, createServer, type Plugin } from 'vite'
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { bamboocss } from '../src'

/** Work a build does once and used to do again: the modules analyzed, and the project extracted. */
const project = (files: Record<string, string>) => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-reuse-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'src'))
  const config = `export default { include: ['./src/**/*.ts'], preflight: false }\n`
  for (const [file, text] of Object.entries({ 'bamboo.config.mjs': config, ...files })) {
    writeFileSync(join(root, file), text)
  }
  return root
}

const head = `import { css } from '../styled-system/css'\n`

/** Hand each Builder to `tap` once it has a context, as it first writes its artifacts. */
const watchBuilders = (tap: (builder: Builder) => void) => {
  const { emit } = Builder.prototype
  const seen = new WeakSet<Builder>()
  vi.spyOn(Builder.prototype, 'emit').mockImplementation(function (this: Builder) {
    if (!seen.has(this)) tap(this)
    seen.add(this)
    return emit.call(this)
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the analyses a build reads ahead', () => {
  const buildSite = async (between?: (root: string) => void) => {
    const root = project({
      'src/size.ts': `export const size = '[1.1px]'\n`,
      'src/shared.ts': `${head}import { size } from './size'\nexport const shared = css({ width: size })\n`,
      'src/other.ts': `${head}export const other = css({ width: '[2.2px]' })\n`,
      'src/client.ts': `import 'virtual:bamboo.css'\nimport { shared } from './shared'\nimport { other } from './other'\ndocument.body.className = shared + other\n`,
      'src/server.ts': `import { shared } from './shared'\nimport { other } from './other'\nexport default [shared, other]\n`,
    })

    /** How often each module was analyzed, by name. */
    const analyzed = new Map<string, number>()
    watchBuilders(({ context }) => {
      const { compileModules } = context!
      context!.compileModules = (sources, options) => {
        for (const { filename } of sources) {
          const name = filename.split(/[\\/]/).pop()!
          analyzed.set(name, (analyzed.get(name) ?? 0) + 1)
        }
        return compileModules(sources, options)
      }
    })

    const builder = await createBuilder({
      root,
      configFile: false,
      logLevel: 'silent',
      css: { postcss: { plugins: [] } },
      plugins: [bamboocss({ cwd: root, reportSummary: false })],
      builder: {
        async buildApp(app) {
          await app.build(app.environments.client!)
          between?.(root)
          await app.build(app.environments.ssr!)
        },
      },
      environments: {
        client: { build: { outDir: 'dist/client', rollupOptions: { input: join(root, 'src/client.ts') } } },
        ssr: { build: { outDir: 'dist/server', ssr: true, rollupOptions: { input: join(root, 'src/server.ts') } } },
      },
    })
    await builder.buildApp()

    const server = join(root, 'dist/server')
    const [file] = readdirSync(server).filter((name) => /\.m?js$/.test(name))
    const classes = readFileSync(join(server, file!), 'utf8').match(/_\w{6}:\w{5}/g)!
    return { analyzed, classes }
  }

  test('serve every environment', async () => {
    const { analyzed, classes } = await buildSite()

    expect(analyzed.get('shared.ts')).toBe(1)
    expect(analyzed.get('other.ts')).toBe(1)
    expect(new Set(classes).size).toBe(2)
  }, 60_000)

  test('are read again where a file they read was written between two', async () => {
    const { analyzed, classes } = await buildSite((root) =>
      writeFileSync(join(root, 'src/size.ts'), `export const size = '[2.2px]' as const\n`),
    )

    expect(analyzed.get('shared.ts')).toBe(2)
    // Both name the one width now.
    expect(new Set(classes).size).toBe(1)
  }, 60_000)
})

describe('a dev server beside the one serving the project', () => {
  const start = async (hooks: 'kept' | 'removed') => {
    const root = project({ 'src/card.ts': `${head}export const card = css({ width: '[1.1px]' })\n` })
    const extract = vi.fn()
    watchBuilders((builder) => {
      const run = builder.extract
      builder.extract = () => {
        extract()
        return run()
      }
    })
    const plugins = bamboocss({ cwd: root, reportSummary: false }).map(
      // As React Router starts the server it reads route exports with.
      (plugin): Plugin => (hooks === 'removed' ? { ...plugin, configureServer: undefined } : plugin),
    )
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      css: { postcss: { plugins: [] } },
      server: { middlewareMode: true, watch: null, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      plugins,
    })
    onTestFinished(() => server.close())
    await server.environments.ssr.pluginContainer.buildStart()
    return { root, extract, server }
  }

  test('writes the artifacts and compiles modules without extracting the project', async () => {
    const { root, extract, server } = await start('removed')

    expect(existsSync(join(root, 'styled-system/css'))).toBe(true)
    const module = await server.environments.ssr.transformRequest('/src/card.ts')
    expect(module?.code).toContain(`"_RO16FJ:w_[1.1px]"`)
    expect(extract).not.toHaveBeenCalled()

    const sheet = await server.environments.ssr.transformRequest('virtual:bamboo.css?inline')
    expect(sheet?.code, 'a request for it still gets one').toContain('1.1px')
    expect(extract).toHaveBeenCalled()
  }, 60_000)

  test('and one that serves it extracts as it starts', async () => {
    const { extract } = await start('kept')

    expect(extract).toHaveBeenCalled()
  }, 60_000)
})
