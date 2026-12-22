// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import bamboocss from '@bamboocss/vite'
import { createBuilder, type InlineConfig } from 'vite'
import { createBuilder as createBuilder8 } from 'vite8'
import { describe, expect, onTestFinished, test } from 'vitest'

/**
 * Where the rules of a class go when several pages use it, in a build that says what it builds.
 *
 * Seven pages, each an entry, as an MPA has them and as Vike makes every page. A page links the entry
 * sheet and the sheets of the chunks it imports, so whatever its code writes has to be in one of
 * those, and what only other pages write should be in none. A server renders the pages before any
 * chunk is loaded, and can put components of its own around them that no page's chunks hold.
 *
 * Each style sets a value of its own, which is how a rule is found whatever its class is called.
 */
const STYLES = {
  shell: '100.1px',
  'a and b': '200.1px',
  everywhere: '300.1px',
  'a alone': '400.1px',
  badge: '500.1px',
  'dialog alone': '600.1px',
  'a and the dialog': '700.1px',
  header: '800.1px',
  'a style d and e import': '900.1px',
  'a component e and f write out': '950.1px',
  footer: '990.1px',
}
type Style = keyof typeof STYLES
const style = (name: Style) => `css({ width: '[${STYLES[name]}]' })`

const head = `import { css, cx } from '../styled-system/css'\n`
const page = (imports: string, body: string) =>
  `import { Shell } from './core'\n${head}${imports}\n` +
  `export const Page = () => <Shell><p className={${style('everywhere')}} />${body}</Shell>\n`
const FILES: Record<string, string> = {
  'bamboo.config.mjs': `export default { include: ['./src/**/*.{ts,tsx}'], preflight: false }\n`,
  // A sheet no script is compiled for when it changes.
  'src/plain.css': `.plain { top: 1px }\n`,
  'src/core.tsx':
    `import 'virtual:bamboo.css'\nimport './plain.css'\n${head}` +
    `export const Shell = (props) => <main id={props.id} className={cx(${style('shell')}, props.className)}>{props.children}</main>\n`,
  'src/page-a.tsx': page(
    `export const open = () => import('./dialog')`,
    `<i className={${style('a and b')}} /><i className={${style('a alone')}} /><i className={${style('a and the dialog')}} />`,
  ),
  'src/page-b.tsx': page(`export const open = () => import('./dialog')`, `<i className={${style('a and b')}} />`),
  'src/page-c.tsx': page(`import { Badge } from './badge'`, `<Badge label="c" />`),
  'src/page-d.tsx': page(`import { card } from './styles'`, `<i className={card} />`),
  'src/page-e.tsx': page(
    `import { card } from './styles'\nimport { Box } from './box'`,
    `<i className={card} /><Box>e</Box>`,
  ),
  'src/page-f.tsx': page(`import { Box } from './box'`, `<Box>f</Box>`),
  // Links the sheet of a chunk two other pages load with import().
  'src/page-g.tsx': page(`import { Dialog } from './dialog'`, `<Dialog open="g" />`),
  'src/dialog.tsx':
    `import { Shell } from './core'\n${head}` +
    `export function Dialog(props) {\n  console.log(props.open)\n` +
    `  return <Shell><b className={${style('dialog alone')}}><i className={${style('a and the dialog')}} /></b></Shell>\n}\n`,
  // Kept as it is by whoever renders it: it says more than an element.
  'src/badge.tsx':
    head +
    `export function Badge(props) {\n  const label = props.label ?? 'none'\n  console.log(label)\n  return <b className={${style('badge')}}>{label}</b>\n}\n`,
  'src/styles.ts': `${head}export const card = ${style('a style d and e import')}\n`,
  'src/box.tsx': `${head}export const Box = ({ children }) => <div className={${style('a component e and f write out')}}>{children}</div>\n`,
  // The server's own, which no page imports, around whichever page it renders.
  'src/server.tsx':
    `${head}import { Badge } from './badge'\n` +
    `const pages = import.meta.glob('./page-*.tsx')\n` +
    `export const render = async (name) => {\n` +
    `  const { Page } = await pages[\`./page-\${name}.tsx\`]()\n` +
    `  return <header className={${style('header')}}><Badge label={name} /><Page /></header>\n` +
    `}\n`,
}
/** A second server's, for a build of three environments: a class none of the others comes to. */
const EDGE = `${head}export const render = () => <footer className={${style('footer')}} />\n`

const PAGES = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

interface ManifestChunk {
  file: string
  name?: string
  css?: string[]
  imports?: string[]
}

interface PagesOptions {
  environments: string[]
  ssrManifest?: boolean
  /** The server writes its assets, its own copy of the stylesheet among them, as Vike's does. */
  emitAssets?: boolean
  compoundClasses?: boolean
  watch?: boolean
}

/** The project on disk, a builder of its environments, and what the client's output holds as it is then. */
const createPages = async (
  create: typeof createBuilder,
  { environments, ssrManifest = false, emitAssets = false, watch = false, ...options }: PagesOptions,
) => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-split-pages-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const files = environments.includes('edge') ? { ...FILES, 'src/edge.tsx': EDGE } : FILES
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), source)
  }
  const input = Object.fromEntries(PAGES.map((name) => [`page-${name}`, join(root, `src/page-${name}.tsx`)]))
  const server = (name: string, writesAssets: boolean) => ({
    outDir: `dist/${name}`,
    ssr: true,
    manifest: true,
    emitAssets: writesAssets,
    rollupOptions: { input: join(root, `src/${name}.tsx`) },
  })
  const config: InlineConfig = {
    root,
    configFile: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [bamboocss({ cwd: root, reportSummary: false, ...options })] as never,
    build: {
      minify: false,
      // Said for every environment: a server's is minified by default, whatever the client's is.
      cssMinify: false,
      watch: watch ? {} : null,
      rollupOptions: { external: [/^react/], preserveEntrySignatures: 'strict' },
    },
    builder: {
      async buildApp(builder) {
        for (const name of environments) await builder.build(builder.environments[name]!)
      },
    },
    environments: {
      client: { build: { outDir: 'dist/client', manifest: true, ssrManifest, rollupOptions: { input } } },
      ...(environments.includes('ssr') ? { ssr: { build: server('server', emitAssets) } } : {}),
      ...(environments.includes('edge') ? { edge: { build: server('edge', false) } } : {}),
    },
  }

  const readOutput = () => {
    const client = join(root, 'dist/client')
    const read = (file: string) => readFileSync(join(client, file), 'utf8')
    const manifest = JSON.parse(read('.vite/manifest.json')) as Record<string, ManifestChunk>
    const sheets = readdirSync(join(client, 'assets'))
      .filter((file) => file.endsWith('.css'))
      .map((file) => `assets/${file}`)
    const entrySheet = sheets.find((file) => read(file).includes('--made-with-bamboo'))!
    /** What Vite's HTML plugin, or a framework reading the manifest, links for a chunk: its own sheets and its imports'. */
    const loadedWith = (key: string, seen = new Set<string>()): { js: string[]; css: string[] } => {
      if (seen.has(key)) return { js: [], css: [] }
      seen.add(key)
      const { file, css = [], imports = [] } = manifest[key]!
      const below = imports.map((each) => loadedWith(each, seen))
      return { js: [file, ...below.flatMap(({ js }) => js)], css: [...below.flatMap((each) => each.css), ...css] }
    }
    const textOf = (files: string[]) => [...new Set(files)].map(read).join('\n')
    const holding = (css: string) => (Object.keys(STYLES) as Style[]).filter((name) => css.includes(STYLES[name]))
    // By its name: Rolldown lists a chunk a page also imports under the file it is written to.
    const chunk = (name: string) => {
      const { js, css } = loadedWith(Object.keys(manifest).find((key) => manifest[key]!.name === name)!)
      return { js: textOf(js), css: textOf(css), beside: holding(textOf(css.filter((file) => file !== entrySheet))) }
    }
    /** The server's own output: its sheets by name, those its manifest lists, and the scripts beside them. */
    const readServer = () => {
      const output = join(root, 'dist/server')
      const files = readdirSync(output, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'))
      const text = (file: string) => readFileSync(join(output, file), 'utf8')
      const listed = JSON.parse(text('.vite/manifest.json')) as Record<string, ManifestChunk>
      return {
        sheets: Object.fromEntries(files.filter((file) => file.endsWith('.css')).map((file) => [file, text(file)])),
        listed: [...new Set(Object.values(listed).flatMap(({ css = [] }) => css))],
        js: files
          .filter((file) => file.endsWith('.js'))
          .map(text)
          .join('\n'),
      }
    }
    return {
      entrySheet,
      readServer,
      entryCss: read(entrySheet),
      entry: holding(read(entrySheet)),
      pages: Object.fromEntries(PAGES.map((name) => [name, chunk(`page-${name}`)])),
      dialog: chunk('dialog'),
      /** Every class a sheet of the build has a rule for. */
      classes: new Set(
        [...textOf(sheets).matchAll(/\.((?:\\.|[\w-])+)/g)]
          .map(([, name]) => name!.replaceAll('\\', ''))
          .filter((name) => name.startsWith('_')),
      ),
    }
  }
  return { root, builder: await create(config), readOutput }
}

const buildPages = async (create: typeof createBuilder, options: PagesOptions) => {
  const { builder, readOutput } = await createPages(create, options)
  await builder.buildApp()
  return readOutput()
}

interface Watcher {
  on(event: 'event', listener: (event: { code: string; error?: Error }) => void): void
  close(): Promise<void>
}

/** Every class the scripts a page loads write, whose rules none of the sheets it links has. */
const unstyled = ({ pages, classes }: Pick<Awaited<ReturnType<typeof buildPages>>, 'pages' | 'classes'>) =>
  Object.entries(pages).flatMap(([name, { js, css }]) => {
    const written = new Set(js.split(/["'`\s]+/))
    const styled = new Set([...css.matchAll(/\.((?:\\.|[\w-])+)/g)].map(([, each]) => each!.replaceAll('\\', '')))
    return [...classes].filter((each) => written.has(each) && !styled.has(each)).map((each) => `${name}: ${each}`)
  })

for (const [version, create] of [
  [7, createBuilder],
  [8, createBuilder8 as unknown as typeof createBuilder],
] as const) {
  describe(`Vite ${version}`, () => {
    test('copies what several pages use into a sheet of each, where only browsers render them', async () => {
      const built = await buildPages(create, { environments: ['client'] })

      expect(unstyled(built)).toEqual([])
      expect(built.entry).toEqual(['shell', 'everywhere'])
      const beside = Object.fromEntries(PAGES.map((name) => [name, built.pages[name]!.beside]))
      expect(beside).toEqual({
        a: ['a and b', 'a alone', 'a and the dialog'],
        b: ['a and b'],
        c: ['badge'],
        d: ['a style d and e import'],
        e: ['a style d and e import', 'a component e and f write out'],
        f: ['a component e and f write out'],
        g: ['dialog alone', 'a and the dialog'],
      })
      expect(built.dialog.beside).toEqual(['dialog alone', 'a and the dialog'])
    }, 60_000)

    test.each([[['client', 'ssr']], [['ssr', 'client']]])(
      'keeps what a server puts around any page in the sheet they all link: %s',
      async (environments) => {
        const built = await buildPages(create, { environments })

        expect(unstyled(built)).toEqual([])
        // The header is the server's alone, and the badge, page c's too, is on every page it renders.
        expect(built.entry).toEqual(['shell', 'everywhere', 'badge', 'header'])
        const beside = Object.fromEntries(PAGES.map((name) => [name, built.pages[name]!.beside]))
        expect(beside).toEqual({
          a: ['a and b', 'a alone', 'a and the dialog'],
          // The dialog opens from both, and a server can render it open before its chunk is loaded.
          b: ['a and b', 'a and the dialog'],
          // Written before the server said so, its sheet has the badge as well.
          c: environments[0] === 'client' ? ['badge'] : [],
          d: ['a style d and e import'],
          e: ['a style d and e import', 'a component e and f write out'],
          f: ['a component e and f write out'],
          g: ['dialog alone', 'a and the dialog'],
        })
        expect(built.dialog.beside).toEqual(['dialog alone', 'a and the dialog'])
      },
      60_000,
    )

    /**
     * Vike links the sheets of a page's server code beside the client's, but one of the same hash, so
     * the server's copy under a name of its own had each page load what the split left out as well.
     * Built last, another server gives the sheet a rule, and its name moves in both outputs.
     */
    test.each([[['client', 'ssr']], [['client', 'ssr', 'edge']]])(
      "gives the copy a server writes the name and bytes of the client's sheet: %s",
      async (environments) => {
        const built = await buildPages(create, { environments, emitAssets: true })

        expect(unstyled(built)).toEqual([])
        expect(built.entry).toEqual([
          'shell',
          'everywhere',
          'badge',
          'header',
          ...(environments.includes('edge') ? ['footer'] : []),
        ])
        const { sheets, listed } = built.readServer()
        expect(sheets).toEqual({ [built.entrySheet]: built.entryCss })
        expect(listed).toEqual([built.entrySheet])
      },
      60_000,
    )

    test("keeps the copy a server writes before the client's its own, with every rule its code needs", async () => {
      const built = await buildPages(create, { environments: ['ssr', 'client'], emitAssets: true })

      expect(unstyled(built)).toEqual([])
      const { sheets, listed, js } = built.readServer()
      expect(Object.keys(sheets).toSorted()).toEqual(listed.toSorted())
      const css = Object.values(sheets).join('\n')
      expect(unstyled({ pages: { server: { js, css, beside: [] } }, classes: built.classes })).toEqual([])
    }, 60_000)

    /** What the server puts around a page is read off the files, which such a rebuild does not read again. */
    test('keeps it there in a watch, through a rebuild that compiles nothing', async () => {
      const { root, builder, readOutput } = await createPages(create, { environments: ['client', 'ssr'], watch: true })
      const watchers: Watcher[] = []
      onTestFinished(async () => void (await Promise.all(watchers.map((watcher) => watcher.close()))))
      let running = 0
      let failure: Error | undefined
      const settled = async (done: () => boolean) => {
        const deadline = Date.now() + 30_000
        while (running || !done()) {
          if (failure) throw failure
          if (Date.now() > deadline) throw new Error('the watch did not come to it within 30s')
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
      }
      for (const name of ['client', 'ssr']) {
        const watcher = (await builder.build(builder.environments[name]!)) as unknown as Watcher
        let ended = false
        watcher.on('event', ({ code, error }) => {
          if (code === 'START') running++
          if (code === 'END') running--
          if (code === 'END') ended = true
          if (code === 'ERROR') failure = error
        })
        watchers.push(watcher)
        await settled(() => ended)
      }
      expect(readOutput().entry).toEqual(['shell', 'everywhere', 'badge', 'header'])

      writeFileSync(join(root, 'src/plain.css'), `.plain { top: 2px }\n`)
      await settled(() => {
        try {
          return /top:\s*2px/.test(readOutput().entryCss)
        } catch {
          // Emptied, or half written, before the watcher has said it began.
          return false
        }
      })
      const built = readOutput()
      expect(built.entry).toEqual(['shell', 'everywhere', 'badge', 'header'])
      // Split with the server's output known, page c's sheet has no copy.
      expect(built.pages['c']!.beside).toEqual([])
      expect(unstyled(built)).toEqual([])
    }, 60_000)

    /**
     * A server built apart renders what it likes: by what an SSR manifest links, which is a chunk's own
     * sheets once it has rendered from it. And without compounds a run has not read the project's
     * styles, so what the server puts beside a client's is not known as the client's sheet is split.
     */
    test.each([
      ['a server built apart', { environments: ['client'], ssrManifest: true }],
      ['a server whose styles nothing read', { environments: ['client', 'ssr'], compoundClasses: false }],
    ])(
      'leaves what several pages use in the sheet they all link, beside %s',
      async (_, options) => {
        const built = await buildPages(create, options)

        expect(unstyled(built)).toEqual([])
        expect(built.entry).toEqual(expect.arrayContaining(['shell', 'a and b', 'everywhere', 'a and the dialog']))
        expect(built.pages['a']!.beside).toEqual(['a alone'])
        expect(built.dialog.beside).toEqual(['dialog alone'])
      },
      60_000,
    )
  })
}
