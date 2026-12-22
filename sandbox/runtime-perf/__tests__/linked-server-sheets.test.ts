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
import { basename, dirname, join } from 'node:path'
import bamboocss from '@bamboocss/vite'
import { createBuilder, type InlineConfig, type Plugin } from 'vite'
import { createBuilder as createBuilder8 } from 'vite8'
import { describe, expect, onTestFinished, test } from 'vitest'

/**
 * A site built as Astro builds one: its prerendered pages, those rendered on demand, and its client last,
 * beside an environment it declares and never builds. `sandbox/astro` builds a real one, of one kind of
 * page on one version.
 *
 * Astro notes the sheets a page links as the server rendering it is bundled, by the names they have then,
 * and only those of chunks holding a CSS module. So a sheet split off for a page's own chunk was linked by
 * nothing, one renamed once the client had compiled was linked by the name it had before, and the styles
 * of what only the client compiles were in neither.
 *
 * Each style sets a value of its own, which is how a rule is found whatever its class is called.
 */
const STYLES = {
  shell: '100.1px',
  home: '200.1px',
  about: '300.1px',
  live: '400.1px',
  island: '500.1px',
  'island parted': '510.1px',
  'island joined': '550.1px',
  nested: '600.1px',
  beside: '650.1px',
  button: '660.1px',
  panel: '670.1px',
  'panel base': '680.1px',
  'panel opened': '690.1px',
  'panel closed': '695.1px',
  script: '700.1px',
  menu: '800.1px',
  injected: '900.1px',
  unused: '990.1px',
}
type Style = keyof typeof STYLES
const style = (name: Style) => `css({ width: '[${STYLES[name]}]' })`
/** Two declarations, which a build writes as a compound. */
const pair = (name: Style) => `css({ width: '[${STYLES[name]}]', height: '[1.1px]' })`

const head = `import { css, cx } from '../styled-system/css'\n`

interface Page {
  /** The environment rendering it. */
  by: 'prerender' | 'ssr'
  styles: Style[]
  /** A component rendered in the browser alone, whose import Astro leaves out of the page's code. */
  island?: string
  /** One its server renders, which the browser then takes over. */
  hydrated?: string
  script?: string
  /** Its code calls no style function: all it has is the stylesheet and the island. */
  bare?: boolean
}
const PAGES: Record<string, Page> = {
  home: { by: 'prerender', styles: ['home'] },
  about: { by: 'prerender', styles: ['about'], island: 'island', hydrated: 'panel.svelte' },
  live: {
    by: 'ssr',
    styles: ['live'],
    hydrated: 'button.tsx',
    script: `import { css } from '../styled-system/css'\nimport { open } from './menu'\nopen(${style('script')})\n`,
  },
}
/** A shell around an app only the browser runs, on a site of nothing else. */
const APP: Record<string, Page> = { app: { by: 'prerender', styles: [], island: 'island', bare: true } }
const importsOf = ({ bare, hydrated }: Page) =>
  (bare ? `import 'virtual:bamboo.css'\n` : `import { shell } from './layout'\n${head}`) +
  (hydrated ? `import Hydrated from './${hydrated}'\n` : '')
const classesOf = ({ bare, styles }: Page) => (bare ? [] : ['shell', ...styles.map(style)])
/** A page as its author wrote it, which is the one place naming its island and holding its script. */
const written = (page: Page) =>
  `---\n${importsOf(page)}${page.island ? `import Island from './${page.island}'\n` : ''}---\n` +
  `<main>${classesOf(page).map((each) => `<i class={${each}} />`)}` +
  `${page.hydrated ? '<Hydrated client:load />' : ''}${page.island ? '<Island client:only="react" />' : ''}</main>\n` +
  (page.script ? `<script>\n${page.script}</script>\n` : '')
/** And as Astro compiles it. */
const compiled = (page: Page) => {
  const rendered = [...classesOf(page), ...(page.hydrated ? ['Hydrated'] : [])]
  return `${importsOf(page)}export const Page = () => [${rendered.join(', ')}]\n`
}
/**
 * `panel.svelte` as a framework's compiler writes it, which leaves the event handlers out of a server's
 * code, and in the browser's can read a constant a join names through a function.
 */
const panel = (server: boolean) =>
  `${head}const unref = (value) => value\nexport default (element) => {\n  const base = ${pair('panel base')}\n` +
  `  element.className = ${pair('panel')}\n` +
  (server
    ? ''
    : `  element.onclick = () => { element.className = cx(unref(base), ${pair('panel opened')}) }\n` +
      `  element.onblur = () => { element.className = ${pair('panel closed')} }\n`) +
  `}\n`

const FILES: Record<string, string> = {
  'bamboo.config.mjs': `export default { include: ['./src/**/*.{astro,svelte,ts,tsx}'], preflight: false }\n`,
  'src/layout.ts': `import 'virtual:bamboo.css'\n${head}export const shell = ${style('shell')}\n`,
  // Rendered by the browser alone on one page and by a server on another. Its state has a build keep it.
  'src/button.tsx':
    `import { useState } from 'react'\n${head}export default () => {\n  const [count] = useState(0)\n` +
    `  return <button className={${pair('button')}}>{count}</button>\n}\n`,
  'src/panel.svelte':
    `<script>\n  ${head}  const base = ${pair('panel base')}\n</script>\n<button class={${pair('panel')}}\n` +
    `  onclick={(event) => { event.target.className = cx(base, ${pair('panel opened')}) }}\n` +
    `  onblur={(event) => { event.target.className = ${pair('panel closed')} }}>x</button>\n`,
  'src/island.tsx':
    `${head}import Button from './button'\nimport { Nested } from './index'\nconst base = css({ width: '[${STYLES['island joined']}]', height: '[${STYLES.island}]' })\n` +
    `export default (props) => <b className={cx(${style('island parted')}, base, props.className)}><Nested /><Button /></b>\n`,
  'src/index.ts': `export * from './nested'\nexport * from './beside'\n`,
  'src/nested.tsx': `${head}export const Nested = () => <i className={${style('nested')}} />\n`,
  'src/beside.tsx': `${head}export const Beside = () => <i className={${style('beside')}} />\n`,
  'src/menu.ts': `${head}export const open = (name) => { document.body.className = cx(name, ${style('menu')}) }\n`,
  'src/injected.ts': `${head}document.title = ${style('injected')}\n`,
  'src/elsewhere.tsx': `${head}export const Elsewhere = () => <i className={${style('unused')}} />\n`,
}

interface SiteOptions {
  pages?: Record<string, Page>
  cssCodeSplit?: boolean
  /** A script an integration adds to every page, which no file of the site names. */
  injected?: boolean
  /** Code a plugin adds to the island in the browser's build, which its file does not hold. */
  added?: string
  splitCss?: boolean
  compoundClasses?: boolean
  pruneCss?: boolean
}

const build = async (
  create: typeof createBuilder,
  { pages: sources = PAGES, cssCodeSplit = true, injected = false, added = '', ...options }: SiteOptions = {},
) => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-linked-sheets-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const pageFiles = Object.entries(sources).map(([name, page]) => [`src/${name}.astro`, written(page)] as const)
  for (const [file, source] of [...Object.entries(FILES), ...pageFiles]) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), source)
  }

  const linked: Record<string, string[]> = {}
  const pageOf = (id: string) => sources[basename(id.split('?')[0]!, '.astro')]
  const astro: Plugin[] = [
    {
      name: 'astro:build',
      enforce: 'pre',
      sharedDuringBuild: true,
      resolveId: (id) => (id.includes('?astro&type=script') ? id : undefined),
      load(id) {
        if (id.includes('?astro&type=script')) return pageOf(id)!.script
        if (id.endsWith('.svelte')) return panel(this.environment.name !== 'client')
        return id.endsWith('.astro') ? compiled(pageOf(id)!) : undefined
      },
      // What a component's compiler makes of a join can part it, as Vue's reads each constant of one, and
      // then the style that constant overrides is written as well.
      transform: (code, id) =>
        id.endsWith('island.tsx')
          ? `${code.replace(', base,', ', unref(base),')}const unref = (value) => value\n${added}`
          : undefined,
    },
    {
      name: 'astro:rollup-plugin-build-css',
      enforce: 'post',
      sharedDuringBuild: true,
      applyToEnvironment: (environment) => environment.name !== 'client',
      generateBundle(_, bundle) {
        const held = (file: string, seen = new Set<string>()): string[] => {
          const chunk = bundle[file]
          if (chunk?.type !== 'chunk' || seen.has(file)) return []
          seen.add(file)
          const holdsCss = Object.keys(chunk.modules).some((id) => /\.css(?:$|\?)/.test(id))
          return [
            ...chunk.imports.flatMap((each) => held(each, seen)),
            ...(holdsCss ? (chunk.viteMetadata?.importedCss ?? []) : []),
          ]
        }
        for (const [file, chunk] of Object.entries(bundle)) {
          if (chunk.type !== 'chunk' || !chunk.isEntry) continue
          linked[chunk.name] = cssCodeSplit
            ? [...new Set(held(file))]
            : Object.keys(bundle).filter((each) => each.endsWith('.css'))
        }
      },
    },
  ]

  const inputs = (by: Page['by']) =>
    Object.fromEntries(
      Object.keys(sources)
        .filter((name) => sources[name]!.by === by)
        .map((name) => [name, join(root, `src/${name}.astro`)]),
    )
  const server = (by: Page['by']) => ({
    consumer: 'server' as const,
    build: { outDir: `dist/${by}`, ssr: true, emitAssets: true, rollupOptions: { input: inputs(by) } },
  })
  const config: InlineConfig = {
    root,
    configFile: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [...astro, bamboocss({ cwd: root, reportSummary: false, ...options })] as never,
    build: {
      minify: false,
      cssMinify: false,
      cssCodeSplit,
      rollupOptions: { external: [/^react/], preserveEntrySignatures: 'strict' },
    },
    builder: {
      async buildApp(builder) {
        const servers = (['prerender', 'ssr'] as const).filter((by) => Object.keys(inputs(by)).length)
        for (const name of [...servers, 'client']) await builder.build(builder.environments[name]!)
      },
    },
    environments: {
      prerender: server('prerender'),
      ssr: server('ssr'),
      astro: { consumer: 'server' },
      client: {
        build: {
          outDir: 'dist/client',
          rollupOptions: {
            input: [
              join(root, 'src/island.tsx'),
              ...Object.values(sources).flatMap(({ hydrated }) => (hydrated ? [join(root, 'src', hydrated)] : [])),
              ...Object.keys(sources)
                .filter((name) => sources[name]!.script)
                .map(
                  (name) =>
                    `${join(root, `src/${name}.astro`).replaceAll('\\', '/')}?astro&type=script&index=0&lang.ts`,
                ),
              ...(injected ? [join(root, 'src/injected.ts')] : []),
            ],
          },
        },
      },
    },
  }
  await (await create(config)).buildApp()

  const read = (folder: string) =>
    existsSync(join(root, folder))
      ? readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
          .filter((file) => /\.m?js$/.test(file))
          .map((file) => readFileSync(join(root, folder, file), 'utf8'))
          .join('\n')
      : ''
  /** What the sheets a page links hold; reading one that is not there throws. */
  const pages = Object.fromEntries(
    Object.entries(sources).map(([name, { by }]) => [
      name,
      {
        files: linked[name]!,
        css: linked[name]!.map((file) => readFileSync(join(root, 'dist', by, file), 'utf8')).join('\n'),
      },
    ]),
  )
  return {
    pages,
    browser: read('dist/client'),
    prerender: read('dist/prerender'),
    sheetsOfClient: readdirSync(join(root, 'dist/client'), { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.css'),
    ),
  }
}

const holding = (css: string) => (Object.keys(STYLES) as Style[]).filter((name) => css.includes(STYLES[name]))
/** The classes of `code` a rule of `css` gives `value`. */
const giving = (css: string, value: string, code: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => body!.includes(value))
    .flatMap(([, selectors]) =>
      [...selectors!.matchAll(/\.((?:\\.|[\w-])+)/g)].map(([, name]) => name!.replaceAll('\\', '')),
    )
    .filter((name) => code.includes(name))

for (const [version, create] of [
  [7, createBuilder],
  [8, createBuilder8 as unknown as typeof createBuilder],
] as const) {
  describe(`Vite ${version}`, () => {
    test.each([
      ['by default', {}],
      ['with one stylesheet for all the CSS', { cssCodeSplit: false }],
      ['with its utilities in one sheet', { splitCss: false }],
      ['with atoms alone', { compoundClasses: false }],
    ])(
      'links each page a sheet with every rule it needs, %s',
      async (_, options: SiteOptions) => {
        const { pages, browser, prerender, sheetsOfClient } = await build(create, options)

        for (const [name, { files }] of Object.entries(pages)) expect(files, name).toHaveLength(1)
        // The bundler compiles all of an index an island imports, whatever the island renders of it.
        const island: Style[] = ['island', 'island parted', 'island joined', 'nested', 'beside', 'button']
        const both: Style[] = [...island, 'panel', 'panel base', 'panel opened', 'panel closed']
        const prerendered: Style[] = ['shell', 'home', 'about', ...both]
        expect(holding(pages['home']!.css)).toEqual(prerendered)
        expect(holding(pages['about']!.css)).toEqual(prerendered)
        // Astro writes this sheet over the other where both hold the same CSS modules.
        expect(holding(pages['live']!.css)).toEqual(['shell', 'home', 'about', 'live', ...both, 'script', 'menu'])
        for (const [page, name] of [
          ['about', 'island'],
          ['about', 'island parted'],
          ['about', 'island joined'],
          ['about', 'nested'],
          // No server had compiled it when the sheet of this page was written, and one had for the next.
          ['about', 'button'],
          ['live', 'button'],
          ['about', 'panel'],
          ['about', 'panel base'],
          ['about', 'panel opened'],
          ['about', 'panel closed'],
          ['live', 'script'],
          ['live', 'menu'],
        ] as const) {
          expect(giving(pages[page]!.css, STYLES[name], browser), `${name}, on ${page}`).not.toEqual([])
        }
        // The browser takes an element over by the class its server wrote.
        const taken = giving(pages['about']!.css, STYLES.panel, browser)
        expect(taken).toEqual(giving(pages['about']!.css, STYLES.panel, prerender))
        expect(sheetsOfClient, 'nor does the client write one of its own').toEqual([])
      },
      60_000,
    )

    test.each([
      ['by default', {}],
      ['with atoms alone', { compoundClasses: false }],
    ])(
      'links a page with no style of its own a sheet with the rules of its island, %s',
      async (_, options: SiteOptions) => {
        const { pages, browser } = await build(create, { ...options, pages: APP })

        expect(holding(pages['app']!.css)).toEqual([
          'island',
          'island parted',
          'island joined',
          'nested',
          'beside',
          'button',
        ])
        expect(giving(pages['app']!.css, STYLES.nested, browser)).not.toEqual([])
      },
      60_000,
    )

    test('stops at a script no page names, whose rules no sheet has', async () => {
      const error = await build(create, { injected: true }).then(
        () => undefined,
        (reason: Error) => reason,
      )

      expect(error?.message).toContain("1 file(s) of the client's build use classes that no stylesheet of the site")
      expect(error?.message).toMatch(/src\/injected\.ts \(_[\w-]+:[\w-]+\)/)
      // Nothing is pruned there, so the sheet has it.
      const { pages } = await build(create, { injected: true, pruneCss: false })
      expect(holding(pages['home']!.css)).toContain('injected')
    }, 60_000)

    test('stops at a style the page of a component has no rule for, whatever another page has', async () => {
      const error = await build(create, { added: `export const added = ${style('live')}\n` }).then(
        () => undefined,
        (reason: Error) => reason,
      )

      expect(error?.message).toMatch(/src\/island\.tsx \(_[\w-]+:[\w-]+\)/)
    }, 60_000)
  })
}
