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
import bamboocss from '@bamboocss/vite'
import { createBuilder, type InlineConfig, type Plugin } from 'vite'
import { createBuilder as createBuilder8 } from 'vite8'
import { expect, onTestFinished, test } from 'vitest'

/**
 * React Router writes the manifest its browser code reads each route's sheets from straight to disk,
 * as the server's build loads a virtual module. A style only the server's modules hold then gives the
 * client's sheet a rule back and a new name, and that manifest kept the old one.
 */
const head = `import { css } from '../styled-system/css'\n`
const SERVER_MANIFEST = 'virtual:server-manifest'

const buildSite = async (create: typeof createBuilder, only: string) => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-manifest-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const files = {
    'bamboo.config.mjs': `export default { include: ['./src/**/*.tsx'], preflight: false }\n`,
    'src/root.tsx': `import 'virtual:bamboo.css'\n${head}export const shell = css({ width: '[1.1px]' })\n`,
    'src/only.tsx': `${head}export const only = css({ ${only} })\n`,
    'src/server.tsx':
      `import manifest from '${SERVER_MANIFEST}'\nimport { shell } from './root'\n` +
      `import { only } from './only'\nexport default [manifest, shell, only]\n`,
  }
  mkdirSync(join(root, 'src'))
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, file), text)

  const client = join(root, 'dist/client')
  const written = join(client, 'assets/manifest-abc.js')
  let provisional: string[] = []
  const framework: Plugin = {
    name: 'framework',
    sharedDuringBuild: true,
    resolveId: (id) => (id === SERVER_MANIFEST ? `\0${id}` : undefined),
    load(id) {
      if (id !== `\0${SERVER_MANIFEST}`) return
      const chunks: Array<{ isEntry?: boolean; css: string[] }> = Object.values(
        JSON.parse(readFileSync(join(client, '.vite/manifest.json'), 'utf8')),
      )
      provisional = chunks.find((chunk) => chunk.isEntry)!.css
      writeFileSync(written, `window.manifest = ${JSON.stringify(provisional)}`)
      return `export default ${JSON.stringify(provisional)}`
    },
  }
  const config: InlineConfig = {
    root,
    configFile: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [framework, bamboocss({ cwd: root, reportSummary: false }) as never],
    builder: {
      async buildApp(builder) {
        await builder.build(builder.environments.client!)
        await builder.build(builder.environments.ssr!)
      },
    },
    environments: {
      client: {
        build: {
          outDir: 'dist/client',
          manifest: true,
          rollupOptions: { input: join(root, 'src/root.tsx'), preserveEntrySignatures: 'strict' },
        },
      },
      ssr: { build: { outDir: 'dist/server', ssr: true, rollupOptions: { input: join(root, 'src/server.tsx') } } },
    },
  }
  await (await create(config)).buildApp()

  const sheetsIn = (text: string) => [...new Set(text.match(/assets\/[\w.-]+\.css/g))]
  const server = join(root, 'dist/server')
  return {
    client,
    provisional,
    browser: sheetsIn(readFileSync(written, 'utf8')),
    server: sheetsIn(
      readdirSync(server, { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.m?js$/.test(file))
        .map((file) => readFileSync(join(server, file), 'utf8'))
        .join('\n'),
    ),
  }
}

for (const [version, create] of [
  ['vite 7', createBuilder],
  ['vite 8', createBuilder8 as unknown as typeof createBuilder],
] as const) {
  test(`${version}: a manifest a framework writes itself names the sheet as it ends up`, async () => {
    const site = await buildSite(create, `height: '[2.2px]'`)
    expect(site.browser, 'the server gave the sheet a rule back').not.toEqual(site.provisional)
    expect(site.browser).toHaveLength(1)
    expect(site.browser).toEqual(site.server)
    expect(readFileSync(join(site.client, site.browser[0]!), 'utf8')).toContain('2.2px')
  }, 60_000)

  test(`${version}: and is left alone where the server adds nothing`, async () => {
    const site = await buildSite(create, `width: '[1.1px]'`)
    expect(site.browser).toEqual(site.provisional)
    expect(existsSync(join(site.client, site.browser[0]!))).toBe(true)
  }, 60_000)
}
