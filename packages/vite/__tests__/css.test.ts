import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Builder } from '@bamboocss/node'
import * as bambooConfig from '@bamboocss/config'
import { esc } from '@bamboocss/shared'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { asError, bamboocssCss, bamboocssCssEarly, bamboocssCssSettled, VIRTUAL_CSS_ID } from '../src/css'
import { optimizeStaticCssAssets } from '../src/css-output-module'
import { createCompilationHost } from '../src/compilation-host'
import { createLazyCssOutputModule } from '../src/lazy-modules'
import {
  createStaticCompilationSession,
  type EmittedSheet,
  remainingEnvironments,
  type StaticCompilationSession,
} from '../src/static-session'

/**
 * The css plugin is the integration: without it nothing emits a stylesheet and every class
 * the generated runtime returns names a rule that does not exist. So these assert that a
 * real config produces real css through the virtual module, not merely that the hooks are
 * shaped correctly.
 *
 * `sandbox/codegen` is used because it carries a real bamboo config and real source.
 */
const cwd = join(dirname(fileURLToPath(import.meta.url)), '../../../sandbox/codegen')

const hookOf = <T>(hook: T | { handler: T } | undefined): T | undefined =>
  typeof hook === 'function' ? hook : (hook as { handler: T } | undefined)?.handler

/** A path spelled with `/`, as the plugin hands Vite a file to watch on every platform. */
const slash = (path: string) => path.replaceAll('\\', '/')

const load = async (id: string, command: 'build' | 'serve' = 'build') => {
  const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
  const resolvedConfig = hookOf(plugin.configResolved)
  await resolvedConfig?.call({} as never, { command, build: { sourcemap: false } } as never)
  const resolved = hookOf(plugin.resolveId)!.call({} as never, id, undefined, {} as never)
  if (typeof resolved !== 'string') return null

  const watched: string[] = []
  const ctx = { addWatchFile: (file: string) => watched.push(file) }
  const css = await hookOf(plugin.load)!.call(ctx as never, resolved, undefined as never)

  return { css: typeof css === 'string' ? css : (css as { code: string })?.code, watched }
}

describe('the virtual stylesheet', () => {
  test('resolves only its own id', () => {
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
    const resolve = hookOf(plugin.resolveId)!

    expect(resolve.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never)).toBe(`\0${VIRTUAL_CSS_ID}`)
    // Anything else belongs to another plugin, including a real file that happens to be css.
    expect(resolve.call({} as never, './app.css', undefined, {} as never)).toBeNull()
    expect(resolve.call({} as never, 'styled-system/styles.css', undefined, {} as never)).toBeNull()
  })

  test('emits a stylesheet the runtime can match against', async () => {
    const result = await load(VIRTUAL_CSS_ID)

    expect(result).not.toBeNull()
    const css = result!.css

    // The layer statement is what orders bamboo against a project's own css, and the
    // sentinel is what every other integration uses to recognise a generated sheet.
    expect(css).toContain('@layer reset, base, tokens, utilities')
    expect(css).not.toContain('@layer reset, base, tokens, recipes, utilities')
    expect(css).toContain('--made-with-bamboo')
    // Real utilities, from the sandbox's real source rather than from a fixture.
    expect(css).toMatch(/@layer utilities\{/)
    expect(css.length).toBeGreaterThan(1000)
  }, 60_000)

  test('registers the extracted files, so an edit invalidates the sheet', async () => {
    const result = await load(VIRTUAL_CSS_ID)

    // `vite build --watch` rebuilds a module only when something it declared as a
    // dependency changes. Without this the stylesheet would be generated once and then
    // stay stale for the rest of the session.
    expect(result!.watched.length).toBeGreaterThan(0)
    expect(result!.watched.some((file) => file.endsWith('.tsx'))).toBe(true)
  }, 60_000)

  test('registers resolver-read dependencies outside include as stylesheet watch files', async () => {
    const fixtureDir = join(cwd, 'src/__css-resolution-watch')
    const entry = join(fixtureDir, 'entry.tsx')
    const dependency = join(fixtureDir, 'dependency.ts')
    const unrelated = join(fixtureDir, 'unrelated.ts')
    const explicitDependency = join(fixtureDir, 'theme-input.json')
    const configPath = join(cwd, '__css-resolution-watch.bamboo.config.ts')
    mkdirSync(fixtureDir, { recursive: true })
    writeFileSync(dependency, `export const shared = { color: 'red.300' }\n`)
    writeFileSync(unrelated, `export const runtime = Math.random()\n`)
    writeFileSync(explicitDependency, `{ "theme": "red" }\n`)
    writeFileSync(
      entry,
      `import { css } from '../../styled-system/css'\nimport { shared } from './dependency'\nimport { runtime } from './unrelated'\nexport const className = css(shared)\nexport { runtime }\n`,
    )
    writeFileSync(
      configPath,
      `import base from './bamboo.config'\nexport default { ...base, include: ['./src/__css-resolution-watch/**/*.tsx'], dependencies: ['./src/__css-resolution-watch/*.json'] }\n`,
    )

    const plugin = bamboocssCss({ cwd, configPath, session: createStaticCompilationSession() })
    const watched: string[] = []
    try {
      await hookOf(plugin.configResolved)?.call({} as never, { command: 'serve', build: { sourcemap: false } } as never)
      const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
      const context = { addWatchFile: (file: string) => watched.push(slash(file)) }
      const css = await hookOf(plugin.load)!.call(context as never, resolved, undefined as never)
      // A dev server registers them from `transform`, which Vite runs after every load.
      await hookOf(plugin.transform)!.call(context as never, css as string, resolved, undefined as never)

      expect(css).toContain('--colors-red-300')
      expect(watched).toContain(slash(entry))
      expect(watched).toContain(slash(dependency))
      expect(watched).toContain(slash(explicitDependency))
      expect(watched).not.toContain(slash(unrelated))

      const listeners = new Map<string, (file: string) => void>()
      const reloaded: string[] = []
      await hookOf(plugin.configureServer)!.call(
        {} as never,
        {
          environments: { client: { moduleGraph: { getModulesByFile: () => undefined } } },
          moduleGraph: {
            getModuleById: (id: string) => (id === resolved ? { id } : undefined),
            getModulesByFile: () => undefined,
            invalidateModule() {},
          },
          reloadModule: (mod: { id: string }) => void reloaded.push(mod.id),
          middlewares: { use() {} },
          config: { root: cwd },
          watcher: { on: (event: string, listener: (file: string) => void) => listeners.set(event, listener) },
        } as never,
      )
      listeners.get('change')!(dependency)
      expect(reloaded, 'a resolver-read file with no Vite module still repaints').toEqual([resolved])

      listeners.get('change')!(explicitDependency)
      expect(reloaded, 'an explicit config dependency is part of the sheet watch set').toEqual([resolved, resolved])

      const ignoredAddition = join(fixtureDir, 'notes.txt')
      writeFileSync(ignoredAddition, `not an extraction input\n`)
      listeners.get('add')!(ignoredAddition)
      expect(reloaded, 'unrelated additions do not force an inventory scan').toEqual([resolved, resolved])

      const addedDependency = join(fixtureDir, 'added-theme.json')
      writeFileSync(addedDependency, `{ "theme": "blue" }\n`)
      listeners.get('add')!(addedDependency)
      expect(reloaded, 'a new config dependency forces glob re-expansion').toEqual([resolved, resolved, resolved])

      const newlyIncluded = join(fixtureDir, 'new-entry.tsx')
      writeFileSync(newlyIncluded, `export const added = true\n`)
      listeners.get('add')!(newlyIncluded)
      expect(reloaded, 'an add outside the old inventory forces membership reconciliation').toEqual([
        resolved,
        resolved,
        resolved,
        resolved,
      ])
    } finally {
      rmSync(fixtureDir, { force: true, recursive: true })
      rmSync(configPath, { force: true })
    }
  }, 60_000)

  test('prebuild callers share active generations and a failed generation can retry', async () => {
    const failure = new Error('test prebuild failed')
    const emit = vi.spyOn(Builder.prototype, 'emit').mockRejectedValueOnce(failure)
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
    const buildStart = hookOf(plugin.buildStart)!

    try {
      const first = buildStart.call({ environment: { name: 'client' } } as never, {} as never)
      const concurrent = buildStart.call({ environment: { name: 'ssr' } } as never, {} as never)
      const failures = await Promise.allSettled([first, concurrent])

      expect(failures.map((result) => result.status)).toEqual(['rejected', 'rejected'])
      expect(failures.map((result) => (result.status === 'rejected' ? result.reason : undefined))).toEqual([
        failure,
        failure,
      ])
      expect(emit).toHaveBeenCalledTimes(1)

      await expect(buildStart.call({ environment: { name: 'client' } } as never, {} as never)).resolves.toBeUndefined()
      expect(emit).toHaveBeenCalledTimes(2)

      const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
      await hookOf(plugin.load)!.call({ addWatchFile() {} } as never, resolved, undefined as never)

      let finishEmit!: () => void
      emit.mockImplementationOnce(
        () =>
          new Promise<void>((resolveEmit) => {
            finishEmit = resolveEmit
          }),
      )
      const laterLoad = hookOf(plugin.load)!.call({ addWatchFile() {} } as never, resolved, undefined as never)
      await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(3))

      let buildStartFinished = false
      const concurrentBuildStart = Promise.resolve(
        buildStart.call({ environment: { name: 'ssr' } } as never, {} as never),
      ).then(() => {
        buildStartFinished = true
      })
      await new Promise((resolveImmediate) => setImmediate(resolveImmediate))
      expect(buildStartFinished).toBe(false)

      finishEmit()
      await Promise.all([laterLoad, concurrentBuildStart])
      expect(emit).toHaveBeenCalledTimes(3)
    } finally {
      emit.mockRestore()
    }
  }, 60_000)

  test('keeps dev validation adjacent to its serialized CSS generation while the output chunk loads', async () => {
    let finishModule!: (module: { pruneStaticCss: (css: string) => string }) => void
    const importCssOutput = vi.fn(
      () =>
        new Promise<{ pruneStaticCss: (css: string) => string }>((resolve) => {
          finishModule = resolve
        }),
    )
    const loadCssOutput = createLazyCssOutputModule(importCssOutput as never)
    const emit = vi.spyOn(Builder.prototype, 'emit')
    const validationBuildCounts: number[] = []
    const plugin = bamboocssCss({ cwd, loadCssOutput, session: createStaticCompilationSession() })

    try {
      await hookOf(plugin.configResolved)?.call(
        {} as never,
        { build: { sourcemap: false }, command: 'serve', configFileDependencies: [], root: cwd } as never,
      )
      await hookOf(plugin.buildStart)!.call({ environment: { name: 'client' } } as never, {} as never)
      expect(emit).toHaveBeenCalledTimes(1)

      const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
      const first = hookOf(plugin.load)!.call(
        { addWatchFile() {}, environment: { name: 'client' } } as never,
        resolved,
        undefined as never,
      )
      const concurrent = hookOf(plugin.load)!.call(
        { addWatchFile() {}, environment: { name: 'ssr' } } as never,
        resolved,
        undefined as never,
      )

      await vi.waitFor(() => expect(importCssOutput).toHaveBeenCalledTimes(1))
      await new Promise((resolveImmediate) => setImmediate(resolveImmediate))
      expect(emit, 'no later generation starts while the shared module is unresolved').toHaveBeenCalledTimes(1)

      finishModule({
        pruneStaticCss(css) {
          validationBuildCounts.push(emit.mock.calls.length)
          return css
        },
      })
      const [firstCss, concurrentCss] = await Promise.all([first, concurrent])

      // One generation serves every environment. The sheet is a function of the sources, so
      // the concurrent SSR load joins the client's pass rather than chaining an identical
      // extraction and optimization behind it — and both validate against the inventory of
      // the one pass that ran.
      expect(emit).toHaveBeenCalledTimes(1)
      expect(concurrentCss).toBe(firstCss)
      expect(
        validationBuildCounts,
        'each result is validated before any later generation mutates its inventory',
      ).toEqual([1, 1])
    } finally {
      emit.mockRestore()
    }
  }, 60_000)

  /**
   * Where the extracted files are registered decides whether Vite keeps them.
   *
   * Vite attaches what `load` registers to the module's node, and a request for a module its graph
   * has no node for yet loads first and creates the node afterwards, dropping the registrations
   * without a word. TanStack Start requests the sheet that way on every page load when
   * `__root.tsx` imports it, and an edit then never reached the sheet. `transform` runs once the
   * node exists, so a dev server registers there and only there: both would walk the whole
   * inventory twice per request. A build keeps registering from `load`, which is what
   * `vite build --watch` relies on.
   */
  test('a dev server registers the extracted files from transform, a build from load', async () => {
    const registrations = async (command: 'build' | 'serve', id: string) => {
      const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
      await hookOf(plugin.configResolved)?.call(
        {} as never,
        { build: { sourcemap: false }, command, configFileDependencies: [], root: cwd } as never,
      )
      const resolved = hookOf(plugin.resolveId)!.call({} as never, id, undefined, {} as never) as string
      const fromLoad: string[] = []
      const css = await hookOf(plugin.load)!.call(
        { addWatchFile: (file: string) => fromLoad.push(file) } as never,
        resolved,
        undefined as never,
      )
      const fromTransform: string[] = []
      const transform = (moduleId: string) =>
        hookOf(plugin.transform)!.call(
          { addWatchFile: (file: string) => fromTransform.push(file) } as never,
          css as string,
          moduleId,
          undefined as never,
        )
      await transform(resolved)
      return { fromLoad, fromTransform, transform }
    }

    const dev = await registrations('serve', VIRTUAL_CSS_ID)
    expect(dev.fromLoad).toEqual([])
    expect(dev.fromTransform.some((file) => file.endsWith('.tsx'))).toBe(true)

    // Every other module is left alone, or each would become an importer of the whole inventory.
    const registered = dev.fromTransform.length
    await dev.transform(join(cwd, 'src/main.tsx'))
    expect(dev.fromTransform).toHaveLength(registered)

    // Each `registrations` call globs the sandbox afresh, and other test files write
    // temporary sources into it while this one runs — `plugin.test.ts` creates and deletes
    // `src/__environment-css-owner.tsx`. Whether such a file exists is not what this test is
    // about, and comparing two raw globs taken moments apart made it fail roughly one run in
    // two under load. The claim is that the three entry points register the *same* set, so
    // compare on the files none of them can disagree about.
    const stable = (files: string[]) => [...new Set(files)].filter((file) => !basename(file).startsWith('__')).sort()

    // The query forms are the same stylesheet, with the same edges.
    const direct = await registrations('serve', `${VIRTUAL_CSS_ID}?direct`)
    expect(stable(direct.fromTransform)).toEqual(stable(dev.fromTransform))

    const build = await registrations('build', VIRTUAL_CSS_ID)
    expect(stable(build.fromLoad)).toEqual(stable(dev.fromTransform))
    expect(build.fromTransform).toEqual([])
  }, 60_000)

  test('one generation serves every load until a watched file changes', async () => {
    const emit = vi.spyOn(Builder.prototype, 'emit')
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })

    try {
      await hookOf(plugin.configResolved)?.call(
        {} as never,
        { build: { sourcemap: false }, command: 'serve', configFileDependencies: [], root: cwd } as never,
      )
      const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string

      const watched: string[] = []
      const firstContext = { addWatchFile: (file: string) => watched.push(file) }
      const first = await hookOf(plugin.load)!.call(firstContext as never, resolved, undefined as never)
      await hookOf(plugin.transform)!.call(firstContext as never, first as string, resolved, undefined as never)
      const builds = emit.mock.calls.length

      // Nothing changed, so the SSR environment's load is answered from the pass above — and
      // still registers its own watch files, or that graph would never invalidate the sheet.
      const laterWatched: string[] = []
      const laterContext = { addWatchFile: (file: string) => laterWatched.push(file) }
      const second = await hookOf(plugin.load)!.call(laterContext as never, resolved, undefined as never)
      await hookOf(plugin.transform)!.call(laterContext as never, second as string, resolved, undefined as never)
      expect(second).toBe(first)
      expect(emit).toHaveBeenCalledTimes(builds)
      expect(laterWatched).toEqual(watched)

      // A change to an extracted file starts a new generation; the next load regenerates.
      const listeners = new Map<string, (file: string) => void>()
      await hookOf(plugin.configureServer)!.call(
        {} as never,
        {
          environments: { client: { moduleGraph: { getModulesByFile: () => undefined } } },
          moduleGraph: {
            getModuleById: () => undefined,
            getModulesByFile: () => undefined,
            invalidateModule: () => {},
          },
          reloadModule: () => {},
          middlewares: { use() {} },
          config: { root: cwd },
          watcher: { on: (event: string, listener: (file: string) => void) => listeners.set(event, listener) },
        } as never,
      )
      listeners.get('change')!(watched.find((file) => file.endsWith('.tsx'))!)

      const third = await hookOf(plugin.load)!.call({ addWatchFile() {} } as never, resolved, undefined as never)
      expect(emit).toHaveBeenCalledTimes(builds + 1)
      expect(third, 'the sources are byte-identical, so the regenerated sheet is too').toBe(first)
    } finally {
      emit.mockRestore()
    }
  }, 60_000)

  /**
   * Those same registrations are what make forcing a reload redundant most of the time.
   *
   * `vite:css-analysis` turns `addWatchFile` into real importer edges, so the virtual module is
   * a direct importer of every file the extractor read and Vite propagates an edit to it
   * unprompted. Forcing one as well is a second `updateModules`, which the browser answers by
   * refetching the whole stylesheet a second time — 36 kB a copy on the app this was measured
   * on, on every keystroke.
   *
   * The watcher still has to cover the case it was written for: a file the extractor reads that
   * never became a module, where Vite matches nothing and nothing repaints at all.
   */
  test('forces a stylesheet reload only for a file Vite has no module for', async () => {
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
    await hookOf(plugin.configResolved)?.call(
      {} as never,
      { build: { sourcemap: false }, command: 'serve', configFileDependencies: [], root: cwd } as never,
    )
    const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string

    const watched: string[] = []
    const context = { addWatchFile: (file: string) => watched.push(file) }
    const css = await hookOf(plugin.load)!.call(context as never, resolved, undefined as never)
    await hookOf(plugin.transform)!.call(context as never, css as string, resolved, undefined as never)
    const edited = watched.find((file) => file.endsWith('.tsx'))!

    const inGraph = new Set<string>()
    const reloaded: string[] = []
    const listeners = new Map<string, (file: string) => void>()
    await hookOf(plugin.configureServer)!.call(
      {} as never,
      {
        // Deliberately not the same object as `moduleGraph`: the sheet is looked up in the mixed
        // graph and the question of whether Vite already reaches it is the client graph's, since
        // an ssr environment never applies a stylesheet update.
        environments: {
          client: { moduleGraph: { getModulesByFile: (file: string) => inGraph.has(file) && new Set([1]) } },
        },
        moduleGraph: {
          getModuleById: (id: string) => (id === resolved ? { id } : undefined),
          getModulesByFile: () => undefined,
          invalidateModule: () => {},
        },
        reloadModule: (mod: { id: string }) => void reloaded.push(mod.id),
        middlewares: { use() {} },
        config: { root: cwd },
        watcher: { on: (event: string, listener: (file: string) => void) => listeners.set(event, listener) },
      } as never,
    )

    listeners.get('change')!(edited)
    expect(reloaded, 'nothing else would repaint').toEqual([resolved])

    reloaded.length = 0
    inGraph.add(edited)
    listeners.get('change')!(edited)
    expect(reloaded, "Vite's own pass already carries the sheet").toEqual([])

    // Still only about the extractor's own files, graph or no graph.
    inGraph.add(join(cwd, 'not-extracted.tsx'))
    listeners.get('change')!(join(cwd, 'not-extracted.tsx'))
    expect(reloaded).toEqual([])
  }, 60_000)

  /**
   * A `<link>` to the stylesheet's URL loads it as a module of its own, `?direct`, and a project
   * that only links the sheet has no other. A file the extractor reads that never became a module
   * has to repaint that one too, since Vite matches nothing for it.
   */
  test('forces a reload of the linked stylesheet as well', async () => {
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
    await hookOf(plugin.configResolved)?.call(
      {} as never,
      { build: { sourcemap: false }, command: 'serve', configFileDependencies: [], root: cwd } as never,
    )
    const resolved = hookOf(plugin.resolveId)!.call(
      {} as never,
      `${VIRTUAL_CSS_ID}?direct`,
      undefined,
      {} as never,
    ) as string

    const watched: string[] = []
    const context = { addWatchFile: (file: string) => watched.push(file) }
    const css = await hookOf(plugin.load)!.call(context as never, resolved, undefined as never)
    await hookOf(plugin.transform)!.call(context as never, css as string, resolved, undefined as never)
    const edited = watched.find((file) => file.endsWith('.tsx'))!

    const reloaded: string[] = []
    const listeners = new Map<string, (file: string) => void>()
    await hookOf(plugin.configureServer)!.call(
      {} as never,
      {
        environments: { client: { moduleGraph: { getModulesByFile: () => undefined } } },
        moduleGraph: {
          getModuleById: (id: string) => (id === resolved ? { id } : undefined),
          getModulesByFile: () => undefined,
          invalidateModule: () => {},
        },
        reloadModule: (mod: { id: string }) => void reloaded.push(mod.id),
        middlewares: { use() {} },
        config: { root: cwd },
        watcher: { on: (event: string, listener: (file: string) => void) => listeners.set(event, listener) },
      } as never,
    )

    listeners.get('change')!(edited)
    expect(reloaded, 'nothing else would repaint the linked sheet').toEqual([resolved])
  }, 60_000)

  /**
   * `?url` on a dev server, which Vite leaves to its asset plugin, and that plugin skips an id with
   * no file behind it. The CSS itself came back as the module instead of the URL.
   */
  test('a dev server answers ?url with the URL a link fetches the stylesheet from', async () => {
    // Vite 6 and up carry the base decoded as `decodedBase`. Vite 5 has only the encoded `base`.
    const configs = [
      { server: { origin: 'http://localhost:4000' }, base: '/my%20app/', decodedBase: '/my app/' },
      { server: { origin: 'http://localhost:4000' }, base: '/my%20app/' },
    ]

    for (const config of configs) {
      const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
      await hookOf(plugin.configResolved)?.call(
        {} as never,
        { build: { sourcemap: false }, command: 'serve', configFileDependencies: [], root: cwd } as never,
      )
      await hookOf(plugin.configureServer)!.call(
        {} as never,
        {
          middlewares: { use() {} },
          config: { ...config, root: cwd },
          environments: { client: { moduleGraph: { getModulesByFile: () => undefined } } },
          moduleGraph: { getModuleById: () => undefined, getModulesByFile: () => undefined, invalidateModule() {} },
          reloadModule() {},
          watcher: { on() {} },
        } as never,
      )
      const resolved = hookOf(plugin.resolveId)!.call(
        {} as never,
        `${VIRTUAL_CSS_ID}?url`,
        undefined,
        {} as never,
      ) as string

      const watched: string[] = []
      const context = { addWatchFile: (file: string) => watched.push(file) }
      const code = await hookOf(plugin.load)!.call(context as never, resolved, undefined as never)
      await hookOf(plugin.transform)!.call(context as never, code as string, resolved, undefined as never)

      // Behind the server's origin and base, with the base escaped exactly once.
      expect(code, JSON.stringify(config)).toBe(
        'export default "http://localhost:4000/my%20app/@id/__x00__virtual:bamboo.css"',
      )
      // The URL does not change with the sources. Registered here, Vite's import analysis would
      // make every extracted file an import of this module.
      expect(watched).toEqual([])
    }
  }, 60_000)

  test('recipe declarations are atoms and recipe rules are never emitted', async () => {
    const fixtureDir = join(cwd, 'src/__static-composition-css-test')
    const fixture = join(fixtureDir, 'styles.ts')
    mkdirSync(fixtureDir, { recursive: true })
    writeFileSync(
      fixture,
      `
        import { css, cva } from '../../styled-system/css'
        const box = cva({ base: { width: '[123.4567px]' } })
        export const recipe = box()
        export const utility = css({ width: '[123.4567px]' })
      `,
    )

    try {
      const compiled = (await load(VIRTUAL_CSS_ID))!.css

      expect(compiled.match(/width:\s*123\.4567px/g)).toHaveLength(1)
      expect(compiled).not.toMatch(/@layer recipes\{/)
      expect(compiled).toMatch(/@layer utilities\{/)
    } finally {
      rmSync(fixtureDir, { recursive: true, force: true })
    }
  }, 60_000)

  test('development emits the same atom representation without a recipe sheet', async () => {
    const fixtureDir = join(cwd, 'src/__static-composition-dev-test')
    const fixture = join(fixtureDir, 'styles.ts')
    mkdirSync(fixtureDir, { recursive: true })
    writeFileSync(
      fixture,
      `import { cva } from '../../styled-system/css'\nexport const box = cva({ base: { width: '[456.789px]' } })\n`,
    )

    try {
      const css = (await load(VIRTUAL_CSS_ID, 'serve'))!.css

      expect(css).not.toMatch(/@layer recipes\{/)
      expect(css).toContain('width: 456.789px')
      expect(css).toContain('width: 456.789px')
    } finally {
      rmSync(fixtureDir, { recursive: true, force: true })
    }
  }, 60_000)
})

/**
 * The folders `include` reaches outside the dev server's root, which Vite would not watch: a file
 * added there has to raise an `add` to reach the sheet.
 */
describe('the folders a dev server watches beyond its root', () => {
  test('are each handed once to every watcher, where they really lie outside', async () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-vite-watch-')))
    onTestFinished(() => rmSync(root, { force: true, recursive: true }))
    const app = join(root, 'app')
    const link = process.platform === 'win32' ? 'junction' : 'dir'
    mkdirSync(join(app, 'src'), { recursive: true })
    mkdirSync(join(root, 'shared'), { recursive: true })
    mkdirSync(join(root, 'elsewhere'), { recursive: true })
    // Inside the root as written, so Vite's own watch follows it there.
    symlinkSync(join(root, 'elsewhere'), join(app, 'src/linked'), link)
    writeFileSync(
      join(app, 'bamboo.config.ts'),
      `export default { include: ${JSON.stringify(['src/**/*.tsx', 'src/linked/**/*.tsx', '../shared/**/*.tsx', '../later/**/*.tsx'])}, outdir: 'styled-system', preflight: false }\n`,
    )
    const source = join(app, 'src/app.tsx')
    writeFileSync(
      source,
      `import { css } from '../styled-system/css'\nexport const app = css({ width: '[742.1px]' })\n`,
    )
    // The root as Vite was handed it, through a link: `src` is inside it all the same.
    const linkedRoot = join(root, 'linked-app')
    symlinkSync(app, linkedRoot, link)

    const plugin = bamboocssCss({ cwd: app, session: createStaticCompilationSession() })
    await hookOf(plugin.configResolved)?.call({} as never, { build: { sourcemap: false }, command: 'serve' } as never)
    const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const serve = async () => {
      const added: string[] = []
      const listeners = new Map<string, (file: string) => void>()
      await hookOf(plugin.configureServer)!.call(
        {} as never,
        {
          middlewares: { use() {} },
          config: { root: linkedRoot },
          environments: { client: { moduleGraph: { getModulesByFile: () => undefined } } },
          moduleGraph: { getModuleById: () => undefined, getModulesByFile: () => undefined, invalidateModule() {} },
          reloadModule() {},
          watcher: {
            add: (path: string) => void added.push(path),
            on: (event: string, listener: (file: string) => void) => listeners.set(event, listener),
          },
        } as never,
      )
      // An edit to a file the sheet was built from, so the next load is a pass of its own.
      return { added, edit: () => listeners.get('change')!(source) }
    }
    const pass = () => hookOf(plugin.load)!.call({ addWatchFile() {} } as never, resolved, undefined as never)

    const first = await serve()
    await pass()
    // `../later` is not there yet: the watcher looks out for it.
    expect(first.added).toEqual([join(root, 'shared'), join(root, 'later')])

    first.edit()
    await pass()
    expect(first.added, 'once each').toHaveLength(2)

    // There now, as a link: handed over again where it really is.
    mkdirSync(join(root, 'target'))
    symlinkSync(join(root, 'target'), join(root, 'later'), link)
    first.edit()
    await pass()
    expect(first.added).toEqual([join(root, 'shared'), join(root, 'later'), join(root, 'target')])

    // A restart's new watcher, given them as it is configured: it may serve the sheet it remembers
    // without a pass.
    expect((await serve()).added).toEqual([join(root, 'shared'), join(root, 'target')])
  }, 60_000)
})

/**
 * `optimizeStaticCssAssets` walks a bundle Vite handed us, not one we built. Rollup's types
 * promise every field these touch, but the peer range is `vite: ">=5"` — which covers a
 * Rollup-compatible bundler — and any plugin can put a chunk-shaped entry in the bundle
 * before this runs. A client hit an undefined `referencedFiles` and shipped a patched `dist`.
 *
 * These drive the function over hand-built bundles, so a shape Rollup never produces can be
 * asserted. The end-to-end rename is covered against real Rollup in
 * `sandbox/runtime-perf/__tests__/vite-plugin.test.ts`; that path cannot express this one.
 */
describe('late CSS asset renaming', () => {
  const CSS_NAME = 'assets/index-aaaaaaaa.css'

  const prunableSheet = () =>
    `@layer reset, base, tokens, recipes, utilities;` +
    `@layer utilities{.h_\\[345\\.6789px\\]{height:345.6789px}}` +
    `:root{--made-with-bamboo:🌱}`

  const sessionWithPruning = () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('h_[345.6789px]'))
    return session
  }

  const CHUNK_NAME = 'assets/entry-bbbbbbbb.js'

  interface TestChunk {
    type: 'chunk'
    fileName: string
    code: string
    map: null
    referencedFiles?: string[]
    viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> }
  }

  const cssAsset = () => ({ type: 'asset' as const, fileName: CSS_NAME, names: [], source: prunableSheet() })

  /** `referencedFiles` omitted entirely, which is the shape Rollup's type says cannot happen. */
  const chunk = (referencedFiles?: string[]): TestChunk => ({
    type: 'chunk',
    fileName: CHUNK_NAME,
    code: `import ${JSON.stringify(`./${CSS_NAME}`)}\n`,
    map: null,
    ...(referencedFiles ? { referencedFiles } : {}),
  })

  /** The bundle is mutated in place, so the entry is held rather than read back out by key. */
  const bundleWith = (entry: TestChunk) => ({
    bundle: { [CSS_NAME]: cssAsset(), [CHUNK_NAME]: entry } as Record<string, unknown>,
    entry,
  })

  /**
   * By value rather than by key: the rename moves `fileName` in place and re-keys the bundle
   * where the bundler allows it, which Rollup does and Rolldown refuses.
   */
  const renamedName = (bundle: Record<string, unknown>) =>
    Object.values(bundle).find(
      (output): output is { fileName: string } =>
        typeof output === 'object' && output !== null && (output as { type?: string }).type === 'asset',
    )?.fileName

  test('renames the asset and rewrites chunk code when referencedFiles is absent', () => {
    const { bundle, entry } = bundleWith(chunk())

    expect(() => optimizeStaticCssAssets(bundle as never, sessionWithPruning())).not.toThrow()

    const next = renamedName(bundle)
    expect(next).toBeDefined()
    expect(next).not.toBe(CSS_NAME)
    // The rename is worthless if the importer still points at the old name.
    expect(entry.code).toContain(next!)
    expect(entry.code).not.toContain(CSS_NAME)
  })

  test('rewrites referencedFiles when the bundler does provide it', () => {
    const { bundle, entry } = bundleWith(chunk([CSS_NAME]))

    optimizeStaticCssAssets(bundle as never, sessionWithPruning())

    expect(entry.referencedFiles).toEqual([renamedName(bundle)])
  })

  /**
   * What Vite's manifest lists beside a chunk: its stylesheets, and the assets its code asks for by
   * URL, the sheet itself among those for `virtual:bamboo.css?url`. Left under the name nothing was
   * written by, it had React Router move a file that did not exist and fail the build.
   */
  test("moves the name in the lists Vite's manifest is written from", () => {
    const other = 'assets/logo-cccccccc.svg'
    const viteMetadata = { importedCss: new Set([CSS_NAME]), importedAssets: new Set([other, CSS_NAME]) }
    const { bundle } = bundleWith({ ...chunk(), viteMetadata })

    optimizeStaticCssAssets(bundle as never, sessionWithPruning())

    const next = renamedName(bundle)
    expect(next).not.toBe(CSS_NAME)
    expect([...viteMetadata.importedCss]).toEqual([next])
    expect([...viteMetadata.importedAssets]).toEqual([other, next])
  })

  test('leaves the asset name alone when pruning changed nothing', () => {
    const { bundle } = bundleWith(chunk())

    optimizeStaticCssAssets(bundle as never, createStaticCompilationSession())

    expect(Object.keys(bundle)).toContain(CSS_NAME)
  })

  /**
   * `prune: false` is what `pruneCss: false` passes, and what a build environment that is not
   * the last one of its run passes, since the environments still to come can each add to
   * reachability.
   *
   * Byte-identical rather than reprinted through postcss with removal disabled: the rename is
   * driven by the bytes changing, so a reprint that only moved whitespace would give the
   * stylesheet a new content-hashed name for no change in what it contains.
   *
   * This is also the only way to decline the rename, and that is the point. Pruned bytes under
   * the unpruned sheet's name is how a stale stylesheet outlives a deploy, so a caller that
   * cannot accept a renamed asset has to give up the pruning too — there is no longer an
   * argument that asks for the unsafe half.
   */
  test('leaves the sheet untouched, byte for byte, when pruning is held back', () => {
    const { bundle, entry } = bundleWith(chunk())

    const result = optimizeStaticCssAssets(bundle as never, sessionWithPruning(), { prune: false })

    const asset = bundle[CSS_NAME] as { source: string; fileName: string }
    expect(asset.source).toBe(prunableSheet())
    expect(asset.fileName).toBe(CSS_NAME)
    expect(entry.code).toContain(CSS_NAME)
    // Reported so the caller can say the sheet was seen and deliberately left whole.
    expect(result.sheets).toBe(1)
  })
})

/**
 * Pruning never goes off in silence.
 *
 * It is the difference between the stylesheet a project extracted and the one it ships, and
 * there is now one way for it not to happen: the user asked. Waiting on an uncompiled
 * environment used to be a second, and made the feature inert in every SSR framework — the
 * client emits the sheet and finishes before the server environment starts.
 *
 * Driven through the real `generateBundle` hook rather than `optimizeStaticCssAssets`, because
 * the branch under test is the caller's, not the helper's.
 */
describe('saying why the stylesheet was not pruned', () => {
  const sheet =
    `@layer reset, base, tokens, recipes, utilities;` +
    `@layer utilities{.h_\\[345\\.6789px\\]{height:345.6789px}}` +
    `:root{--made-with-bamboo:🌱}`

  const generate = async (options: {
    pruneCss?: boolean
    pending?: string[]
    replacing?: string[]
    write?: boolean
  }) => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('h_[345.6789px]'))
    if (options.pending) {
      session.expectedEnvironments = new Set(['client', ...options.pending])
      session.participatingEnvironments.add('client')
      session.completedEnvironments.add('client')
    }
    for (const environment of options.replacing ?? []) {
      session.participatingEnvironments.add(environment)
      session.completedEnvironments.add(environment)
      session.replacingEnvironments.add(environment)
    }

    const plugin = bamboocssCss({ cwd, session, pruneCss: options.pruneCss })
    const handler = hookOf(plugin.generateBundle)!
    const bundle = { 'a.css': { type: 'asset', fileName: 'a.css', names: [], source: sheet } }

    const lines: string[] = []
    const spy = vi.spyOn(console, 'log').mockImplementation((...args) => void lines.push(args.join(' ')))
    try {
      await handler.call(
        { environment: { name: 'client' } } as never,
        { dir: join(cwd, 'dist') } as never,
        bundle as never,
        (options.write === true) as never,
      )
    } finally {
      spy.mockRestore()
    }
    const asset = Object.values(bundle).find((output) => output.type === 'asset')!
    return { lines: lines.join('\n'), source: String(asset.source), session }
  }

  test('says so when the user turned it off', async () => {
    const { lines, source } = await generate({ pruneCss: false })

    expect(lines).toContain('pruneCss: false')
    expect(source, 'nothing removed').toContain('345.6789px')
  })

  /**
   * Reachability is only whole once every environment has compiled, and the sheet is carried by
   * the one that imports it — usually the first to build. So a written sheet is pruned against
   * what the run knows so far and handed on with its unpruned source, for the last environment
   * to prune again and rename only if that restores a rule.
   */
  test('prunes against what the run knows while an environment is still to compile, and hands the written sheet on', async () => {
    const { source, session } = await generate({ pending: ['ssr'], write: true })

    expect(source, 'the unreachable atom went').not.toContain('345.6789px')
    expect(session.deferredSheets).toHaveLength(1)
    const [handedOn] = session.deferredSheets
    expect(handedOn).toMatchObject({
      environment: 'client',
      dir: join(cwd, 'dist'),
      originalFileName: 'a.css',
      fileName: expect.stringMatching(/^a\.b-[A-Za-z0-9]+\.css$/),
      source: sheet,
      provisional: source,
      sourcemap: false,
    })
    // The asset itself and the bundle around it travel along, so a finalization can move them.
    expect(handedOn?.asset?.fileName).toBe(handedOn?.fileName)
    expect(handedOn?.bundle?.[handedOn.fileName]).toBe(handedOn?.asset)
  })

  /**
   * In a watch, an environment replacing its output counts as complete, its old output being what
   * is on disk. A sheet written meanwhile is pruned against that, and awaits the replacement, to be
   * pruned again once it settles; the environment replacing its own sheet awaits nothing for itself.
   * Neither is held as a first build's sheet is, for the run to complete.
   */
  test('a written sheet awaits another environment replacing its output, and not its own', async () => {
    const awaiting = async (replacing: string) => {
      const { session } = await generate({ replacing: [replacing], write: true })
      expect(session.deferredSheets).toEqual([])
      return [...(session.pendingSheets.get('client')?.[0]?.awaiting ?? [])]
    }
    expect(await awaiting('ssr')).toEqual(['ssr'])
    expect(await awaiting('client')).toEqual([])
  })

  /** An in-memory build has no file to finalize, so the guard in `buildEnd` stays its answer. */
  test('prunes an in-memory build the same way, with nothing to hand on', async () => {
    const { source, session } = await generate({ pending: ['ssr'] })

    expect(source, 'the unreachable atom went').not.toContain('345.6789px')
    expect(session.deferredSheets).toEqual([])
  })

  /** The user's own setting still wins, and still stops the pruning outright. */
  test('honours pruneCss: false regardless of pending environments', async () => {
    const { lines, source } = await generate({ pruneCss: false, pending: ['ssr'] })

    expect(lines).toContain('pruneCss: false')
    expect(source, 'nothing removed').toContain('345.6789px')
  })

  test('says nothing when it did prune', async () => {
    const { lines, source } = await generate({})

    expect(lines).not.toContain('pruning')
    expect(source, 'the unreachable atom went').not.toContain('345.6789px')
  })
})

/**
 * A watch rebuild renders into the same output options object as the build before it. The
 * names the early pass prunes are remembered per output so the late pass leaves them alone,
 * and that memory has to end with the build: a rebuild re-emitting a sheet under an unchanged
 * name shipped it unpruned, with every stale epoch's rules still in it.
 */
describe('a watch rebuild prunes again', () => {
  const sheet =
    `@layer reset, base, tokens, utilities;` +
    `@layer utilities{.h_\\[345\\.6789px\\]{height:345.6789px}}` +
    `:root{--made-with-bamboo:🌱}`

  test('after renderStart, a sheet under a name the previous build pruned is pruned once more', async () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('h_[345.6789px]'))
    const plugin = bamboocssCssEarly({ session, pruneCss: true })
    const generate = hookOf(plugin.generateBundle)!
    const renderStart = hookOf(plugin.renderStart)!
    const outputOptions = { dir: join(cwd, 'dist') }
    const context = { environment: { name: 'client' } } as never

    const build = async () => {
      const bundle = { 'a.css': { type: 'asset', fileName: 'a.css', names: [], source: sheet } }
      await generate.call(context, outputOptions as never, bundle as never, false as never)
      return String(Object.values(bundle).find((output) => output.type === 'asset')!.source)
    }

    expect(await build(), 'the first build prunes').not.toContain('345.6789px')
    // The same output options, as a watcher hands them to the next build.
    await renderStart.call(context, outputOptions as never, {} as never)
    expect(await build(), 'the rebuild prunes again').not.toContain('345.6789px')
  })
})

/**
 * A server environment's copy of the sheet is one Vite discards, and what its markup links by name.
 * Named after its own bytes, it linked a sheet nothing wrote wherever its prune and the written
 * sheet's differed, so it takes the written one's name and bytes, or, when none has been written
 * yet, is moved to it once one is.
 */
describe("a server's discarded copy of the sheet", () => {
  const sheet =
    `@layer reset, base, tokens, utilities;` +
    `@layer utilities{.h_\\[345\\.6789px\\]{height:345.6789px}.w_\\[3\\.1px\\]{width:3.1px}}` +
    `:root{--made-with-bamboo:🌱}`
  const server = { name: 'ssr', config: { consumer: 'server', build: { ssr: true, emitAssets: false } } }
  const setUp = () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('h_[345.6789px]'))
    session.prunableClasses.add(esc('w_[3.1px]'))
    session.markClassUsed('h_[345.6789px]')
    // A lazy chunk owning the used atom, which a split would move into a sheet of the chunk's own.
    session.classNamesOf = (_environment, moduleId) => (moduleId === '/lazy.tsx' ? ['h_[345.6789px]'] : [])
    const generate = hookOf(bamboocssCssEarly({ session, pruneCss: true }).generateBundle)!
    return { session, generate }
  }
  const bundleOf = () => ({
    'a.css': { type: 'asset', fileName: 'a.css', names: [], source: sheet },
    'entry.js': {
      type: 'chunk',
      fileName: 'entry.js',
      name: 'entry',
      isEntry: true,
      imports: [],
      modules: { '/entry.tsx': {} },
      code: `export const href = "/a.css"\n`,
    },
    'lazy.js': {
      type: 'chunk',
      fileName: 'lazy.js',
      name: 'lazy',
      isEntry: false,
      imports: [],
      modules: { '/lazy.tsx': {} },
      code: ``,
    },
  })

  test('takes the name and bytes of the sheet written under its original name, unsplit and not deferred', async () => {
    const { session, generate } = setUp()
    session.expectedEnvironments = new Set(['ssr', 'client', 'rsc'])
    session.emittedSheets.set('client', [
      { environment: 'client', browser: true, original: 'a.css', fileName: 'a.b-written.css', source: '/* written */' },
    ])
    const emitFile = vi.fn(() => 'reference')
    const bundle = bundleOf()

    await generate.call(
      { environment: server, emitFile, getFileName: () => 'lazy-sheet.css' } as never,
      { dir: join(tmpdir(), 'bamboo-discarded-out') } as never,
      bundle as never,
      true as never,
    )

    const copy = Object.values(bundle).find((output) => output.type === 'asset') as { fileName: string; source: string }
    expect(copy.fileName).toBe('a.b-written.css')
    expect(copy.source).toBe('/* written */')
    expect(bundle['entry.js'].code).toContain('/a.b-written.css')
    expect(emitFile, 'a discarded copy is not split').not.toHaveBeenCalled()
    expect(session.deferredSheets).toEqual([])
    // Named, and nothing more until the output is written: a rejected output names nothing.
    expect(session.pendingSheets.get('ssr')).toMatchObject([
      { copy: true, original: 'a.css', fileName: 'a.b-written.css' },
    ])
    expect(session.sheetAliases.size).toBe(0)
  })
})

/**
 * A server environment that writes the sheet, rather than discarding it.
 *
 * A framework rendering pages from one links each chunk's sheets itself, so the sheet is split there
 * as in the browser. `@vitejs/plugin-rsc` links a server module's sheets only when the module imports
 * CSS itself, so a server component loaded with `import()` would have had its utilities in a sheet no
 * page links. Under it the server environment keeps the sheet whole, and under Astro, which does the
 * same.
 */
describe('a server environment that writes the sheet', () => {
  const sheet =
    `@layer reset, base, tokens, utilities;` +
    `@layer utilities{.h_\\[345\\.6789px\\]{height:345.6789px}.w_\\[3\\.1px\\]{width:3.1px}}` +
    `:root{--made-with-bamboo:🌱}`
  const writing = (plugins: string[]) => ({
    name: 'ssr',
    config: { consumer: 'server', build: { ssr: true, emitAssets: true }, plugins: plugins.map((name) => ({ name })) },
  })
  const bundleOf = () => ({
    'a.css': { type: 'asset', fileName: 'a.css', names: [], source: sheet },
    'entry.js': {
      type: 'chunk',
      fileName: 'entry.js',
      name: 'entry',
      isEntry: true,
      imports: [],
      modules: { '/entry.tsx': {} },
      code: `export const href = "/a.css"\n`,
      viteMetadata: { importedCss: new Set(['a.css']) },
    },
    'lazy.js': {
      type: 'chunk',
      fileName: 'lazy.js',
      name: 'lazy',
      isEntry: false,
      imports: [],
      modules: { '/lazy.tsx': {} },
      code: ``,
      viteMetadata: { importedCss: new Set<string>() },
    },
  })
  const sessionOf = () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('h_[345.6789px]'))
    session.markClassUsed('h_[345.6789px]')
    // A lazy chunk owning the used atom, which a split moves into a sheet of the chunk's own.
    session.classNamesOf = (_environment, moduleId) => (moduleId === '/lazy.tsx' ? ['h_[345.6789px]'] : [])
    return session
  }
  const run = async (plugins: string[], session = sessionOf(), dir?: string) => {
    const generate = hookOf(bamboocssCssEarly({ session, pruneCss: true }).generateBundle)!
    const bundle: Record<string, { type: string; source?: string; viteMetadata?: { importedCss: Set<string> } }> =
      bundleOf()
    const emitFile = vi.fn(({ source }: { source: string }) => {
      bundle['assets/lazy.css'] = { type: 'asset', source }
      return 'assets/lazy.css'
    })

    await generate.call(
      { environment: writing(plugins), emitFile, getFileName: (reference: string) => reference } as never,
      { dir } as never,
      bundle as never,
      (dir !== undefined) as never,
    )
    const entrySheet = Object.values(bundle).find((output) => output.source?.includes('--made-with-bamboo'))
    return { emitFile, entrySheet: entrySheet?.source ?? '', lazy: bundle['lazy.js']!, session }
  }

  test("is split for a framework that links each chunk's sheets", async () => {
    const { emitFile, entrySheet, lazy } = await run(['pages:build', 'vite:css'])

    expect(emitFile, "the lazy chunk's sheet").toHaveBeenCalledOnce()
    expect(lazy.viteMetadata?.importedCss, 'attached where the framework reads it').toContain('assets/lazy.css')
    expect(entrySheet, 'the moved atom').not.toContain('345.6789px')
  })

  // For a guard to say so if a copy of the entry sheet turns up without it.
  test('records what the split moved, and where to', async () => {
    const session = sessionOf()
    await run(['pages:build'], session)
    expect(session.splitClasses?.get('h_[345.6789px]')).toEqual({ environment: 'ssr', chunks: ['lazy.js'] })

    // Forgotten once that environment passes again without moving it.
    await run(['rsc'], session)
    expect(session.splitClasses?.has('h_[345.6789px]')).toBe(false)
  })

  test('is kept whole under @vitejs/plugin-rsc, which links nothing for a module importing no CSS', async () => {
    const { emitFile, entrySheet, lazy } = await run(['rsc', 'rsc:importer-resources', 'vite:css'])

    expect(emitFile, 'no chunk sheet').not.toHaveBeenCalled()
    expect(lazy.viteMetadata?.importedCss.size).toBe(0)
    expect(entrySheet, "the lazy chunk's atom stays where every page links it").toContain('345.6789px')
  })

  /**
   * Astro links a page the sheets of the chunks holding a CSS module, by the names they have as the
   * server is bundled, and builds its client after. A chunk's sheet of ours was linked by nothing, and
   * a sheet finalized once the client had compiled was linked by the name it had before.
   */
  describe('whose pages link that sheet, as Astro has them', () => {
    const linked = () => {
      const session = sessionOf()
      session.linksServerSheets = true
      session.prunableClasses.add(esc('w_[3.1px]'))
      session.expectedEnvironments = new Set(['ssr', 'astro', 'client'])
      session.participatingEnvironments.add('ssr')
      return session
    }

    test('is kept whole', async () => {
      const { emitFile, entrySheet, lazy } = await run(['astro:build'], linked())

      expect(emitFile, 'no chunk sheet').not.toHaveBeenCalled()
      expect(lazy.viteMetadata?.importedCss.size).toBe(0)
      expect(entrySheet).toContain('345.6789px')
      expect(entrySheet, 'a rule nothing uses').not.toContain('3.1px')
    })

    test('is final as it is written, whatever is still to compile', async () => {
      const { session } = await run(['astro:build'], linked(), '/out/server')
      expect(session.deferredSheets).toEqual([])
      // Where another framework's is pruned again once the run is complete.
      const other = await run(['pages:build'], Object.assign(linked(), { linksServerSheets: false }), '/out/server')
      expect(other.session.deferredSheets).toHaveLength(1)
    })

    test('holds the rules of what only the client compiles', async () => {
      const session = linked()
      session.classesToCome = () => new Set(['w_[3.1px]'])
      const { entrySheet } = await run(['astro:build'], session)

      expect(entrySheet).toContain('3.1px')
      expect([...session.prunedClasses], 'nor is it lost to the check at the end of that build').toEqual([])
    })

    test('has the name its pages link where Vite emits it in a hook of its own', async () => {
      const session = linked()
      const bundle = bundleOf()
      const { 'a.css': asset, ...chunks } = bundle
      const context = { environment: writing(['astro:build']) }
      const late: Record<string, object> = chunks
      await hookOf(bamboocssCssEarly({ session, pruneCss: true }).generateBundle)!.call(
        context as never,
        {} as never,
        late as never,
        false as never,
      )
      late['a.css'] = asset
      const settled = bamboocssCssSettled({ session, pruneCss: true })
      await hookOf(settled.generateBundle)!.call(context as never, {} as never, late as never, false as never)

      const name = (asset as { fileName: string }).fileName
      expect(name).toMatch(/^a\.b-[\w-]+\.css$/)
      expect(asset.source).toContain('345.6789px')
      expect(asset.source).not.toContain('3.1px')
    })

    test("completes its run with the client's build, as Astro declares others it never makes", () => {
      const session = linked()
      session.completedEnvironments.add('ssr')
      expect(remainingEnvironments(session, 'ssr')).toEqual(['astro', 'client'])
      expect(remainingEnvironments(session, 'client')).toEqual([])
      session.completedEnvironments.add('client')
      expect(remainingEnvironments(session)).toEqual([])

      session.linksServerSheets = false
      expect(remainingEnvironments(session)).toEqual(['astro'])
    })
  })

  /**
   * Vike links the sheets of a page's server code beside the client's unless a server's is one of
   * them by its hash. Whole, the server's copy never was once the client's was split, so each page
   * loaded every rule twice.
   */
  describe("whose pages have a browser environment's sheet", () => {
    const written = {
      environment: 'client',
      browser: true,
      original: 'b.css',
      fileName: 'b.b-written.css',
      source: '/* written */:root{--made-with-bamboo:🌱}',
      dir: '/out/client',
      extracted: sheet,
      placedFor: 'server',
      lost: new Set<string>(),
    } satisfies EmittedSheet
    const beside = async (
      sheets: EmittedSheet[],
      { plugins = ['vite:css'], pruneCss = true, prepare = (_: StaticCompilationSession, _bundle: object) => {} } = {},
    ) => {
      const session = sessionOf()
      session.prunableClasses.add(esc('w_[3.1px]'))
      session.emittedSheets.set('client', sheets)
      const bundle: Record<string, { type: string; fileName?: string; source?: string; code?: string }> = bundleOf()
      prepare(session, bundle)
      const emitFile = vi.fn(() => 'assets/lazy.css')
      await hookOf(bamboocssCssEarly({ session, pruneCss }).generateBundle)!.call(
        { environment: writing(plugins), emitFile, getFileName: (reference: string) => reference } as never,
        { dir: '/out/server' } as never,
        bundle as never,
        true as never,
      )
      return { session, bundle, emitFile, pending: session.pendingSheets.get('ssr') ?? [] }
    }

    test('takes the name and bytes of that sheet, unsplit, and nothing it lost counts', async () => {
      const { session, bundle, emitFile, pending } = await beside([written])

      const copy = Object.values(bundle).find((output) => output.type === 'asset')!
      expect(copy).toMatchObject({ fileName: 'b.b-written.css', source: written.source })
      expect(bundle['entry.js']!.code).toContain('/b.b-written.css')
      expect(emitFile).not.toHaveBeenCalled()
      // Under the browser's original name, by which its links move with that sheet.
      expect(pending).toMatchObject([{ copy: true, original: 'b.css', fileName: 'b.b-written.css' }])
      expect([...session.prunedClasses]).toEqual([])
      expect(session.deferredSheets).toEqual([])
    })

    test('takes the last such sheet, and one short of a used rule only while it is still to be finalized', async () => {
      const short = { ...written, lost: new Set(['h_[345.6789px]']) }
      const nameOf = async (...args: Parameters<typeof beside>) => (await beside(...args)).pending[0]!.fileName

      expect(await nameOf([written, { ...written, fileName: 'b.b-later.css' }])).toBe('b.b-later.css')
      expect(await nameOf([short])).toMatch(/^a\.b-/)
      const held = { environment: 'client', dir: short.dir, originalFileName: 'b.css', fileName: short.fileName }
      const prepare = (session: StaticCompilationSession) => {
        // One environment more to come, or the run would be finalized here, before the copy is named.
        session.expectedEnvironments = new Set(['client', 'ssr', 'edge'])
        session.deferredSheets.push({ ...held, source: sheet, provisional: short.source, sourcemap: false })
      }
      expect(await nameOf([short], { prepare })).toBe('b.b-written.css')
      // A class nothing uses any more is no loss.
      expect(await nameOf([{ ...written, lost: new Set(['w_[3.1px]']) }])).toBe('b.b-written.css')
    })

    test.each<[string, EmittedSheet[], Parameters<typeof beside>[1]?]>([
      ['none was written', []],
      ['it was extracted from other source', [{ ...written, extracted: `${sheet}\n` }]],
      ['only browsers render its pages', [{ ...written, placedFor: 'browser' }]],
      ['nothing said what renders its pages', [{ ...written, placedFor: undefined }]],
      ["it is another server's", [{ ...written, browser: false }]],
      ['it is held in memory', [{ ...written, dir: undefined }]],
      ['a page links no other sheet, under @vitejs/plugin-rsc', [written], { plugins: ['rsc'] }],
      ['nothing is pruned', [written], { pruneCss: false }],
      [
        'the output has two copies, which would take one name',
        [written],
        {
          prepare: (_, bundle) =>
            void Object.assign(bundle, { 'c.css': { type: 'asset', fileName: 'c.css', names: [], source: sheet } }),
        },
      ],
    ])('keeps a name and bytes of its own where %s', async (_, sheets, options) => {
      const { bundle, pending } = await beside(sheets, options)

      const copies = Object.values(bundle).filter((output) => output.type === 'asset')
      expect(copies.length).toBeGreaterThan(0)
      for (const copy of copies) {
        expect(copy.fileName).toMatch(/^[ac]\./)
        expect(copy.source).not.toBe(written.source)
      }
      for (const sheet of pending) expect(sheet.copy).toBe(false)
    })
  })
})

/**
 * Atoms a runtime join of a module's own calls puts on one element, in one sublayer.
 *
 * Joined rather than merged, so the stylesheet's order decides between them, and the split must
 * not put them in two sheets: the entry sheet and a chunk sheet have no order relative to each
 * other that matches the unsplit sheet's. Each was written in a class string of its own, so only
 * the module's join group says they meet.
 */
describe('a runtime join of compiled calls', () => {
  const sheet =
    `@layer reset, base, tokens, utilities;` +
    `@layer utilities{@layer s010-c0-p3000{.c_\\[\\#100\\]{color:#100}.c_\\[\\#200\\]{color:#200}}}` +
    `:root{--made-with-bamboo:🌱}`
  const run = async (joinGroups: string[]) => {
    const session = createStaticCompilationSession()
    for (const atom of ['c_[#100]', 'c_[#200]']) {
      session.prunableClasses.add(esc(atom))
      session.markClassUsed(atom)
    }
    // `c_[#100]` is the entry's too, so it stays in the entry sheet; `c_[#200]` is the lazy chunk's alone.
    session.classNamesOf = (_environment, moduleId) =>
      moduleId === '/lazy.tsx' ? ['c_[#100]', 'c_[#200]'] : moduleId === '/entry.tsx' ? ['c_[#100]'] : []
    session.joinGroupsOf = (_environment, moduleId) => (moduleId === '/lazy.tsx' ? joinGroups : [])
    const generate = hookOf(bamboocssCssEarly({ session, pruneCss: true }).generateBundle)!
    const bundle: Record<string, object> = {
      'a.css': { type: 'asset', fileName: 'a.css', names: [], source: sheet },
      'entry.js': {
        type: 'chunk',
        fileName: 'entry.js',
        name: 'entry',
        isEntry: true,
        imports: [],
        modules: { '/entry.tsx': {} },
        code: `export const href = "/a.css"\n`,
      },
      'lazy.js': {
        type: 'chunk',
        fileName: 'lazy.js',
        name: 'lazy',
        isEntry: false,
        imports: [],
        modules: { '/lazy.tsx': {} },
        code: ``,
      },
    }
    const emitFile = vi.fn(() => 'assets/lazy.css')

    await generate.call(
      {
        environment: { name: 'client', config: { consumer: 'client', build: { emitAssets: true } } },
        emitFile,
        getFileName: (reference: string) => reference,
      } as never,
      {} as never,
      bundle as never,
      false as never,
    )
    return emitFile
  }

  test('keeps a pair the join puts on one element in one sheet', async () => {
    expect(await run(['c_[#100] c_[#200]']), 'nothing moved out').not.toHaveBeenCalled()
  })

  test("moves the chunk's own atom where nothing says the two meet", async () => {
    expect(await run([])).toHaveBeenCalledOnce()
  })
})

/**
 * An entry per page, as an MPA builds and as Vike makes every page.
 *
 * Counting what any entry imports as loaded up front kept every page's atoms in the sheet every
 * page downloads, and only what a page imports lazily split. What counts now is what every page
 * loading the sheet imports. Here `core.js` carries the sheet and every page imports it, `router.js`
 * is an entry loading no sheet, as Vike's client router is, `both.js` is imported by both pages and
 * `orphan.js` by page a alone, though it imports nothing carrying the sheet.
 */
describe('an entry per page', () => {
  const declarations: Record<string, string> = {
    'c_[#300]': 'color:#300',
    'w_[901px]': 'width:901px',
    'w_[902px]': 'width:902px',
    'w_[903px]': 'width:903px',
    'w_[904px]': 'width:904px',
  }
  const atoms = Object.keys(declarations)
  const sheet =
    `@layer reset, base, tokens, utilities;` +
    `@layer utilities{@layer s010-c0-p3000{${atoms.map((atom) => `.${esc(atom)}{${declarations[atom]}}`).join('')}}}` +
    `:root{--made-with-bamboo:🌱}`
  const classes: Record<string, string> = {
    '/shell.tsx': 'c_[#300]',
    '/page-a.tsx': 'w_[901px]',
    '/page-b.tsx': 'w_[902px]',
    '/orphan.tsx': 'w_[903px]',
    '/both.tsx': 'w_[904px]',
  }
  const chunk = (name: string, isEntry: boolean, imports: string[], moduleId: string, css: string[] = []) => ({
    type: 'chunk',
    fileName: `${name}.js`,
    name,
    isEntry,
    imports,
    modules: { [moduleId]: {} },
    code: ``,
    viteMetadata: { importedCss: new Set(css) },
  })
  const run = async (environment: { name: string; config: object }) => {
    const session = createStaticCompilationSession()
    for (const atom of atoms) {
      session.prunableClasses.add(esc(atom))
      session.markClassUsed(atom)
    }
    session.classNamesOf = (_environment, moduleId) => (classes[moduleId] ? [classes[moduleId]] : [])
    const generate = hookOf(bamboocssCssEarly({ session, pruneCss: true }).generateBundle)!
    const bundle: Record<string, { type: string; source?: string; viteMetadata?: { importedCss: Set<string> } }> = {
      'assets/core.css': { type: 'asset', fileName: 'assets/core.css', names: [], source: sheet } as never,
      'router.js': chunk('router', true, [], '/router.ts'),
      'core.js': chunk('core', false, [], '/shell.tsx', ['assets/core.css']),
      'page-a.js': chunk('page-a', true, ['core.js', 'both.js', 'orphan.js'], '/page-a.tsx'),
      'page-b.js': chunk('page-b', true, ['core.js', 'both.js'], '/page-b.tsx'),
      'both.js': chunk('both', false, ['core.js'], '/both.tsx'),
      'orphan.js': chunk('orphan', false, [], '/orphan.tsx'),
    }
    const emitFile = vi.fn(({ name, source }: { name: string; source: string }) => {
      bundle[`assets/${name}`] = { type: 'asset', source }
      return `assets/${name}`
    })

    await generate.call(
      { environment, emitFile, getFileName: (reference: string) => reference } as never,
      {} as never,
      bundle as never,
      false as never,
    )
    const entrySheet = Object.values(bundle).find((output) => output.source?.includes('--made-with-bamboo'))
    return { bundle, emitFile, entrySheet: entrySheet?.source ?? '' }
  }

  test("gives each page the atoms only it imports, in a sheet linked where its chunk's are", async () => {
    const { bundle, emitFile, entrySheet } = await run({
      name: 'client',
      config: { consumer: 'client', build: { emitAssets: true } },
    })

    expect(emitFile, "a sheet for each page's chunk").toHaveBeenCalledTimes(2)
    expect(bundle['page-a.js']!.viteMetadata?.importedCss).toContain('assets/page-a.css')
    expect(bundle['page-b.js']!.viteMetadata?.importedCss).toContain('assets/page-b.css')
    expect(bundle['assets/page-a.css']!.source).toContain('901px')
    expect(bundle['assets/page-b.css']!.source).toContain('902px')
    expect(entrySheet, "page a's atom").not.toContain('901px')
    expect(entrySheet, "page b's atom").not.toContain('902px')
    expect(entrySheet, 'an atom of the chunk carrying the sheet').toContain('#300')
    expect(entrySheet, 'an atom of a chunk every page imports').toContain('904px')
    // Its sheet could be linked ahead of the entry sheet, which nothing else orders it after.
    expect(entrySheet, 'an atom of a chunk importing nothing that carries the sheet').toContain('903px')
  })

  // What a server page links is its framework's call: Vike links a server sheet whose name hashes
  // differently from all of the client page's in that page too.
  test('keeps what any entry imports on a server, as before', async () => {
    const { emitFile, entrySheet } = await run({
      name: 'ssr',
      config: { consumer: 'server', build: { ssr: true, emitAssets: true } },
    })

    expect(emitFile).not.toHaveBeenCalled()
    for (const value of ['901px', '902px', '903px', '904px']) expect(entrySheet).toContain(value)
  })
})

/**
 * A compound class only a lazy chunk writes, standing for an atom the entry also uses.
 *
 * The compound is named in that atom's rule, with its declarations, so the two cannot compete, and
 * the compound has to move with its chunk though the atom stays. Noting the two together kept nearly
 * every compound in the entry sheet. What it competes with on an element still keeps it there.
 */
describe('a compound class a lazy chunk writes', () => {
  const sheet =
    `@layer reset, base, tokens, utilities;` +
    `@layer utilities{@layer u0{` +
    `.c_\\[\\#400\\]{color:#400}.w_\\[905px\\]{width:905px}.m_\\[906px\\]{margin:906px}` +
    `.is_\\[907px\\]{inline-size:907px}}}` +
    `:root{--made-with-bamboo:🌱}`
  const run = async (lazy: string) => {
    const session = createStaticCompilationSession()
    for (const atom of ['c_[#400]', 'w_[905px]', 'm_[906px]', 'is_[907px]']) {
      session.prunableClasses.add(esc(atom))
      session.markClassUsed(atom)
    }
    session.compoundAtoms.set('_cmplazy', ['c_[#400]', 'w_[905px]'])
    session.markClassUsed('_cmplazy')
    // The default projection requires only atoms; a build's requires every compound its outputs write.
    session.beginOutputProjection = () => ({
      cssLoaded: true,
      requiredClasses: new Set(session.usedClasses),
      restore() {},
    })
    // The entry uses the compound's color, and the margin and inline size the lazy chunk may put beside it.
    session.classNamesOf = (_environment, moduleId) =>
      moduleId === '/lazy.tsx' ? [lazy] : moduleId === '/entry.tsx' ? ['c_[#400] m_[906px] is_[907px]'] : []
    const generate = hookOf(bamboocssCssEarly({ session, pruneCss: true }).generateBundle)!
    const bundle: Record<string, { type: string; source?: string }> = {
      'a.css': { type: 'asset', fileName: 'a.css', names: [], source: sheet } as never,
      'entry.js': {
        type: 'chunk',
        fileName: 'entry.js',
        name: 'entry',
        isEntry: true,
        imports: [],
        modules: { '/entry.tsx': {} },
        code: ``,
        viteMetadata: { importedCss: new Set(['a.css']) },
      } as never,
      'lazy.js': {
        type: 'chunk',
        fileName: 'lazy.js',
        name: 'lazy',
        isEntry: false,
        imports: [],
        modules: { '/lazy.tsx': {} },
        code: ``,
        viteMetadata: { importedCss: new Set<string>() },
      } as never,
    }
    const emitFile = vi.fn(({ source }: { source: string }) => {
      bundle['assets/lazy.css'] = { type: 'asset', source }
      return 'assets/lazy.css'
    })

    await generate.call(
      {
        environment: { name: 'client', config: { consumer: 'client', build: { emitAssets: true } } },
        emitFile,
        getFileName: (reference: string) => reference,
      } as never,
      {} as never,
      bundle as never,
      false as never,
    )
    const entrySheet = Object.values(bundle).find((output) => output.source?.includes('--made-with-bamboo'))
    return { emitFile, entrySheet: entrySheet?.source ?? '', lazySheet: bundle['assets/lazy.css']?.source ?? '' }
  }

  test('moves with its chunk while the atom it shares with the entry stays', async () => {
    const { emitFile, entrySheet, lazySheet } = await run('_cmplazy')

    expect(emitFile).toHaveBeenCalledOnce()
    // Its two rules merged into one, as the `inline-size` rule setting a value of theirs follows both.
    expect(lazySheet).toMatch(/\._cmplazy\{color:#400;width:905px\}/)
    expect(entrySheet).not.toContain('_cmplazy')
    expect(entrySheet, "the entry's atom").toMatch(/\.c_\\\[\\#400\\\]\{color:#400\}/)
  })

  test('moves beside a class it meets on an element but sets nothing of', async () => {
    const { emitFile, entrySheet, lazySheet } = await run('_cmplazy m_[906px]')

    expect(emitFile).toHaveBeenCalledOnce()
    expect(lazySheet).toContain('_cmplazy')
    expect(entrySheet).not.toContain('_cmplazy')
    expect(entrySheet, 'the margin it meets').toMatch(/\.m_\\\[906px\\\]\{margin:906px\}/)
  })

  test('stays beside a class it competes with on an element that stays in the entry sheet', async () => {
    // `inline-size` resolves to `width` in a horizontal writing mode, and the two are in one layer.
    const { emitFile, entrySheet } = await run('_cmplazy is_[907px]')

    expect(emitFile, 'nothing moved').not.toHaveBeenCalled()
    expect(entrySheet).toContain('_cmplazy')
  })
})

// A watching build reads its config again only once it changed, as a dev server does; the host
// is told so from the resolved config.
describe('a watching build', () => {
  test.each([
    ['a build watching', { command: 'build', build: { watch: {}, sourcemap: false } }, true],
    ['a build not watching', { command: 'build', build: { watch: null, sourcemap: false } }, false],
    ['a dev server', { command: 'serve', build: { watch: {}, sourcemap: false } }, false],
  ])('is told to the host for %s', async (_, config, watching) => {
    const host = createCompilationHost({ loadBuilder: () => Promise.reject(new Error('not loaded')) })
    const setWatch = vi.spyOn(host, 'setWatch')
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession(), host })

    await hookOf(plugin.configResolved)?.call({} as never, config as never)

    expect(setWatch).toHaveBeenCalledWith(watching)
  })
})

/**
 * Whatever a hook throws while the dev server is serving must be an object.
 *
 * Vite's dev error middleware puts what it is handed into a `WeakSet` to deduplicate it, and
 * `WeakSet.add` throws `TypeError: Invalid value used in weak set` for a primitive. The real
 * failure is then replaced by a stack trace about weak sets, in the one mode where the
 * terminal is where the user would have read it. It surfaced twice: once from `transform`
 * compiling a module, once from `load` answering a request for the stylesheet.
 */
describe('thrown values are always objects', () => {
  test.each([['a string' as unknown], [undefined], [null], [42], [Symbol('nope')]])(
    'normalizes %p into an Error carrying the original',
    (thrown) => {
      const error = asError(thrown, 'failed to compile app/x.tsx')

      expect(error).toBeInstanceOf(Error)
      // The whole point: an object, so Vite can deduplicate it rather than crash on it.
      expect(() => new WeakSet().add(error)).not.toThrow()
      expect(error.message).toContain('failed to compile app/x.tsx')
      expect(error.message).toContain(String(thrown))
      expect((error as Error & { cause?: unknown }).cause).toBe(thrown)
    },
  )

  test('an Error passes through untouched, keeping its stack', () => {
    const original = new TypeError('the real problem')
    expect(asError(original, 'context')).toBe(original)
  })
})

/**
 * Reachability keys are escaped at most once.
 *
 * `esc` is idempotent for a name that needs no escaping and not otherwise: `d_flex` survives
 * any number of passes, while `--scrollbar-width_10px` becomes `\--scrollbar-width_10px` and
 * then `\\--scrollbar-width_10px`. A key escaped twice matches no rule in the sheet, so the
 * atom is pruned and its elements render unstyled — and it happens *only* to names that need
 * escaping, which is why it presented as "every custom property and vendor-prefixed property
 * lost its rule" while flat declarations were untouched.
 */
describe('marking a class used', () => {
  const markedBy = (className: string) => {
    const session = createStaticCompilationSession()
    session.markClassUsed(className)
    return [...session.usedClasses]
  }

  test.each([
    ['--scrollbar-width_10px', '\\--scrollbar-width_10px'],
    ['-webkit-line-clamp_2', '\\-webkit-line-clamp_2'],
    ['hover:c_red.300', 'hover\\:c_red\\.300'],
    ['d_flex', 'd_flex'],
  ])('escapes %p once', (semantic, selector) => {
    expect(markedBy(semantic)).toEqual([selector])
  })

  // The same name arriving already in selector form must not be escaped a second time.
  test.each([['\\--scrollbar-width_10px'], ['hover\\:c_red\\.300']])('leaves %p alone', (selector) => {
    expect(markedBy(selector)).toEqual([selector])
  })

  test('splits a multi-atom string and escapes each part once', () => {
    expect(markedBy('--size_sizes.3 d_flex')).toEqual(['\\--size_sizes\\.3', 'd_flex'])
  })
})

/**
 * A config edit has to reach a running dev server.
 *
 * Tokens live in `bamboo.config.ts`, and they are what a designer iterates on most — so
 * "restart the dev server to see a colour change" is the wrong instruction for the one file most
 * likely to be edited all afternoon. Nothing watched it: `watch` is the CLI's own watcher, and a
 * project running `vite dev` never reaches it.
 *
 * Declared through Vite's own config-file list rather than a watcher of ours, which is what
 * reaches a config *outside* `root` — a monorepo with one config above `apps/web`, or a preset
 * in `node_modules` — and what makes the restart Vite's, with its concurrency guard and its
 * error reporting rather than a second copy of both.
 *
 * A restart rather than re-emitting the sheet: this plugin and the compiler hold separate
 * contexts and only this one reloads its config, so an edit that changes what compiles left the
 * compiler naming classes from the old config against a sheet emitted from the new one.
 */
describe('the bamboo config in dev', () => {
  const resolvedConfig = async (command: 'build' | 'serve') => {
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
    const config = { command, root: cwd, build: { sourcemap: false }, configFileDependencies: [] as string[] }
    await hookOf(plugin.configResolved)?.call({} as never, config as never)
    return config
  }

  /** As Vite spells the file a watcher event names, with `/` on Windows too. */
  const spelled = (...segments: string[]) => join(...segments).replaceAll('\\', '/')

  test('is declared to Vite as a config file, with what it imports', async () => {
    const { configFileDependencies } = await resolvedConfig('serve')

    expect(configFileDependencies).toContain(spelled(cwd, 'bamboo.config.ts'))
    // The import graph, not only the entry: a preset edit has to restart the server too.
    expect(configFileDependencies).toContain(spelled(cwd, 'preset.ts'))
  })

  test('is not declared in a build, where nothing restarts', async () => {
    expect((await resolvedConfig('build')).configFileDependencies).toEqual([])
  })

  // A preset named by path is bundled on its own as the config loads, so it is in no import of the
  // config's: an edit to it reached neither Vite's restart nor the plugin's watcher, which turns
  // away a file no sheet was built from, and the server served the old preset.
  test('declares a preset named by path once the config has loaded', async () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-vite-named-preset-')))
    onTestFinished(() => rmSync(root, { force: true, recursive: true }))
    writeFileSync(
      join(root, 'bamboo.config.ts'),
      `export default { presets: ['./named-preset.ts'], include: [], outdir: 'styled-system', preflight: false }\n`,
    )
    writeFileSync(
      join(root, 'named-preset.ts'),
      `export default { theme: { tokens: { colors: { brand: { value: 'red' } } } } }\n`,
    )
    const plugin = bamboocssCss({ cwd: root, session: createStaticCompilationSession() })
    const config = { command: 'serve', root, build: { sourcemap: false }, configFileDependencies: [] as string[] }

    await hookOf(plugin.configResolved)?.call({} as never, config as never)
    expect(config.configFileDependencies).toContain(spelled(root, 'bamboo.config.ts'))
    expect(config.configFileDependencies, 'named, not imported').not.toContain(spelled(root, 'named-preset.ts'))

    await hookOf(plugin.buildStart)!.call({ environment: { name: 'client' } } as never, {} as never)
    expect(config.configFileDependencies).toContain(spelled(root, 'named-preset.ts'))
  })

  test('shares config dependency discovery across concurrent environment resolution', async () => {
    const discover = vi.spyOn(bambooConfig, 'getConfigDependencies')
    const plugin = bamboocssCss({ cwd, session: createStaticCompilationSession() })
    const config = () => ({
      command: 'serve' as const,
      root: cwd,
      build: { sourcemap: false },
      configFileDependencies: [] as string[],
    })
    const client = config()
    const ssr = config()

    try {
      await Promise.all([
        hookOf(plugin.configResolved)?.call({ environment: { name: 'client' } } as never, client as never),
        hookOf(plugin.configResolved)?.call({ environment: { name: 'ssr' } } as never, ssr as never),
      ])

      expect(discover).toHaveBeenCalledTimes(1)
      expect(client.configFileDependencies).toEqual(ssr.configFileDependencies)
      expect(client.configFileDependencies).toContain(join(cwd, 'bamboo.config.ts').replaceAll('\\', '/'))
    } finally {
      discover.mockRestore()
    }
  })
})

/**
 * The stylesheet has to reach the bundle, except where a bundle does not carry one.
 *
 * A build that compiled classes and emits no stylesheet ships markup full of real class names
 * and no rules — green, and entirely unstyled. That guard is worth keeping sharp, so both
 * halves are pinned: it fires when the sheet is gone, and it stands down for an SSR bundle,
 * which Vite strips CSS assets from unless `ssrEmitAssets` asks otherwise. The second half is
 * why a Qwik `vite build --ssr` used to fail while its client build was correct.
 */
describe('the emitted stylesheet', () => {
  const finish = async (build: { ssr?: boolean | string; ssrEmitAssets?: boolean }) => {
    const session = createStaticCompilationSession()
    const plugin = bamboocssCss({ cwd, session })

    await hookOf(plugin.configResolved)?.call(
      {} as never,
      {
        command: 'build',
        build: { sourcemap: false, ...build },
      } as never,
    )

    // `load` is what records that this environment served the stylesheet, and only an
    // environment that did answers for it.
    const environment = { name: 'client', config: { build } }
    const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never)
    await hookOf(plugin.load)!.call({ addWatchFile() {}, environment } as never, resolved as string, undefined as never)
    session.transformedFiles.add(join(cwd, 'src/anything.tsx'))

    // An empty bundle is the failure itself: classes were compiled and nothing carries a sheet.
    const generateBundle = hookOf(plugin.generateBundle)!
    return () => generateBundle.call({ environment } as never, {} as never, {}, false)
  }

  test('fails a build that compiled classes and emits no stylesheet', async () => {
    await expect((await finish({}))()).rejects.toThrow('no emitted asset carries the generated stylesheet')
  }, 60_000)

  test('says nothing to an SSR bundle, which emits no assets by design', async () => {
    await expect((await finish({ ssr: 'entry.tsx' }))()).resolves.toBeUndefined()
  }, 60_000)

  /**
   * Astro's prerender build: `ssrEmitAssets` on, no CSS asset, and the stylesheet module bundled
   * into a chunk its own CSS plugin inlines into the page HTML.
   */
  test('says nothing to an SSR bundle that kept the stylesheet module in a chunk', async () => {
    const session = createStaticCompilationSession()
    const plugin = bamboocssCss({ cwd, session })
    const build = { ssr: true, ssrEmitAssets: true }
    await hookOf(plugin.configResolved)?.call({} as never, { command: 'build', build } as never)
    const environment = { name: 'prerender', config: { build } }
    const resolved = hookOf(plugin.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never)
    await hookOf(plugin.load)!.call({ addWatchFile() {}, environment } as never, resolved as string, undefined as never)
    session.transformedFiles.add(join(cwd, 'src/anything.tsx'))

    const bundle = { 'page.mjs': { type: 'chunk', fileName: 'page.mjs', modules: { [resolved as string]: {} } } }
    await expect(
      hookOf(plugin.generateBundle)!.call({ environment } as never, {} as never, bundle as never, false),
    ).resolves.toBeUndefined()
  }, 60_000)

  test('still answers for an SSR bundle that does emit assets', async () => {
    await expect((await finish({ ssr: 'entry.tsx', ssrEmitAssets: true }))()).rejects.toThrow(
      'no emitted asset carries the generated stylesheet',
    )
  }, 60_000)
})
