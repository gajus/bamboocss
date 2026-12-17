// @vitest-environment node
// Loads a `bamboo.config.mjs` written outside the project and runs a dev server, which happy-dom cannot.
import { withoutMergeCodes } from '@bamboocss/fixture'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { codegen, loadConfigAndCreateContext } from '@bamboocss/node'
import { createServer, type HotPayload, type Update, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { bamboocss } from '../src/plugin'

/**
 * An edit to a module that accepts itself, on a real dev server, where the browser has to be told
 * about each module that folded a value out of it.
 *
 * Vite's own pass stops at a self-accepting module, so the plugin names those consumers itself,
 * unless a module Vite matched for the file will walk to them. It asked that of every module Vite
 * matched, and Vite matches one more for any file the stylesheet extracts: the stylesheet watches
 * each such file, and `vite:css-analysis` records each as an id-less asset node, which never
 * accepts itself and whose only importer is the stylesheet. So the plugin always deferred, and
 * Vite's pass reached the stylesheet and the edited module and no consumer. The browser kept the
 * class compiled from the previous contents until a full reload. The plugin's tests drove the hook
 * with the self-accepting module alone, as Vite never hands it.
 */
let root: string

const write = (file: string, contents: string) => {
  const target = join(root, file)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, contents)
}

const ACCEPT = `if (import.meta.hot) import.meta.hot.accept()\n`
const dependency = (color: string) => `export const shared = { color: '${color}' }\n${ACCEPT}`

beforeAll(async () => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-fold-hmr-')))
  write(
    'bamboo.config.mjs',
    `export default { include: ['./src/**/*.ts'], outdir: 'styled-system', preflight: false }\n`,
  )
  write('src/dep.ts', dependency('red.300'))
  write(
    'src/consumer.ts',
    `import { css } from '../styled-system/css'\nimport { shared } from './dep'\nexport const cls = css(shared)\n${ACCEPT}`,
  )
  write('src/main.ts', `import 'virtual:bamboo.css'\nimport { cls } from './consumer'\nexport { cls }\n`)
  await codegen(await loadConfigAndCreateContext({ cwd: root }))
}, 120_000)

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true })
})

describe('editing a self-accepting module a fold read from', () => {
  let server: ViteDevServer | undefined

  afterAll(async () => {
    await server?.close()
  })

  test('tells the browser to update the consumer, with the class compiled from the new contents', async () => {
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      css: { postcss: { plugins: [] } },
      plugins: [bamboocss({ cwd: root, reportSummary: false })],
      server: { middlewareMode: true, ws: false, watch: null },
    })
    const client = server.environments.client
    const sent: HotPayload[] = []
    client.hot.send = ((payload: HotPayload) => void sent.push(payload)) as typeof client.hot.send

    // What a browser loading the page asks for: the entry, the modules it imports, and the sheet, by
    // the id the dev server's middleware takes `/@id/__x00__virtual:bamboo.css` to.
    for (const url of ['/src/main.ts', '/src/consumer.ts', '/src/dep.ts', '\0virtual:bamboo.css']) {
      await client.transformRequest(url)
    }
    const before = (await client.transformRequest('/src/consumer.ts'))?.code
    expect(withoutMergeCodes(before ?? '')).toContain('"c_red.300"')
    const matched = [...(client.moduleGraph.getModulesByFile(join(root, 'src/dep.ts').replaceAll('\\', '/')) ?? [])]
    const dependencyModule = matched.find((module) => module.id)
    expect(dependencyModule?.isSelfAccepting, 'the edited module accepts itself').toBe(true)

    write('src/dep.ts', dependency('blue.300'))
    server.watcher.emit('change', join(root, 'src/dep.ts'))

    const updated = () =>
      sent.flatMap((payload) => (payload.type === 'update' ? payload.updates : [])).map((update: Update) => update.path)
    await vi.waitFor(() => expect(updated()).toContain('/src/consumer.ts'), { timeout: 10_000, interval: 50 })

    const after = (await client.transformRequest('/src/consumer.ts'))?.code
    expect(withoutMergeCodes(after ?? ''), 'the class the update brings is compiled from the edit').toContain(
      '"c_blue.300"',
    )
  }, 60_000)
})
