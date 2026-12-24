import { withoutMergeCodes } from '@bamboocss/fixture'
import { logger } from '@bamboocss/logger'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, win32 } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, test, vi } from 'vitest'
import { VIRTUAL_CSS_ID } from '../src/css'
import { bamboocss, compilerParsePath, describeRefusal, isGeneratedOutput, shouldTransform } from '../src/plugin'
import { compileVueSfc } from './fixture'

/**
 * The plugin wrapper, separate from the fold itself.
 *
 * `bamboocss()` returns the css emitter, the JS/TS compiler, and the SFC compiler.
 */
const plugins = (options?: Parameters<typeof bamboocss>[0]) => {
  const list = bamboocss(options)
  const css = list.find((p) => p.name === 'bamboocss:css')!
  const fold = list.find((p) => p.name === 'bamboocss:compiler')!
  return { list, css, fold }
}

const callTransform = async (plugin: { transform?: unknown }, code: string, id: string) => {
  const hook = plugin.transform as any
  const handler = typeof hook === 'function' ? hook : hook?.handler
  if (!handler) throw new Error('plugin has no transform hook')
  return handler.call({} as never, code, id, {} as never)
}

const hookOf = <T>(hook: T | { handler: T } | undefined): T | undefined =>
  typeof hook === 'function' ? hook : (hook as { handler: T } | undefined)?.handler

/** A path spelled with `/`, as the plugin hands Vite a file to watch on every platform. */
const slash = (path: string) => path.replaceAll('\\', '/')

const SOURCE = `import { css } from 'styled-system/css'\nexport const cls = css({ color: 'red.300' })\n`

describe('plugin contract', () => {
  test('returns the css emitter and the fold, in that order', () => {
    const { list } = plugins()

    // The css plugin owns the extraction the fold's context reads from, so it goes first. Its
    // early half carries only a `pre`-ordered output hook, so its position is immaterial, and so
    // is that of the module serving the helpers compiled code imports, which answers one id.
    expect(list.map((p) => p.name)).toEqual([
      'bamboocss:css',
      'bamboocss:css-early',
      'bamboocss:compiler',
      'bamboocss:compiler-sfc',
      'bamboocss:compiled-runtime',
    ])
  })

  test('the fold runs before other plugins', () => {
    // Runs `pre` so it sees module source as close as possible to what the CSS
    // extractor reads off disk.
    expect(plugins().fold.enforce).toBe('pre')
  })

  test('compiles Vue, Svelte and Astro script modules, not the wrapping SFC', () => {
    expect(shouldTransform('/app/src/Card.tsx')).toBe(true)
    expect(shouldTransform('/app/src/Card.vue')).toBe(true)
    expect(shouldTransform('/app/src/Card.svelte?svelte&type=script&lang=ts')).toBe(true)
    expect(shouldTransform('\0virtual:app.vue')).toBe(false)

    const sfc =
      '<script setup lang="ts">import { css } from "s"\nconst x = css({ color: "red.300" })</script>\n<template />'
    expect(compilerParsePath('/app/src/Card.vue', sfc)).toBeNull()
    expect(
      compilerParsePath('/app/src/Card.vue?vue&type=script&setup=true&lang.ts', 'const x = css({ color: "red.300" })'),
    ).toBe('/app/src/Card.vue.__bamboo__.ts')
    expect(
      compilerParsePath(
        '/app/src/Card.vue?vue&type=script&setup=true&lang.tsx',
        'const x = <div className={css({ color: "red.300" })} />',
      ),
    ).toBe('/app/src/Card.vue.__bamboo__.tsx')
    expect(
      compilerParsePath(
        '/app/src/Card.svelte?svelte&type=script&lang=jsx',
        'const x = <div className={css({ color: "red.300" })} />',
      ),
    ).toBe('/app/src/Card.svelte.__bamboo__.tsx')
    expect(
      compilerParsePath('/app/src/Card.svelte', 'export function Card() { return css({ color: "red.300" }) }'),
    ).toBe('/app/src/Card.svelte.__bamboo__.ts')
    expect(
      compilerParsePath('/app/src/Page.astro', '---\nconst x = css({ color: "red.300" })\n---\n<div />'),
    ).toBeNull()
    expect(
      compilerParsePath('/app/src/Page.astro', 'import { css } from "s"\nexport const x = css({ color: "red.300" })'),
    ).toBe('/app/src/Page.astro.__bamboo__.ts')

    // MDX's, once MDX has compiled the document. @see fold-mdx.test.ts
    expect(shouldTransform('/app/src/Doc.mdx')).toBe(true)
    expect(compilerParsePath('/app/src/Doc.mdx', 'import { css } from "s"\n\n# Title\n')).toBeNull()
    expect(
      compilerParsePath(
        '/app/src/Doc.mdx',
        'function _createMdxContent(props) {}\nexport default function MDXContent() {}',
      ),
    ).toBe('/app/src/Doc.mdx.__bamboo__.tsx')
  })

  /**
   * Compiled output holding a tag its markup did, in a string or a template: a JSON-LD script in
   * `<svelte:head>`, an inline Astro script, a `<template>` element. It was skipped as a component
   * not yet compiled, and its `css()` calls reached the browser, where they throw.
   */
  test('compiles a compiled component whose markup carries a script, a template or a style', () => {
    const svelte = createRequire(join(dirname(fileURLToPath(import.meta.url)), '../../plugin-svelte/package.json'))(
      'svelte/compiler',
    ) as { compile(source: string, options: object): { js: { code: string } } }
    const script = `<script>\nimport { css } from 'styled-system/css'\n</script>\n`
    for (const markup of [
      `<svelte:head><script type="application/ld+json">{ "@type": "Thing" }</script></svelte:head>`,
      `{@html '<script type="application/ld+json">{}</' + 'script>'}`,
      `<template id="row"><td>x</td></template>`,
    ]) {
      for (const generate of ['client', 'server']) {
        const source = `${script}${markup}\n<p class={css({ color: 'red.300' })}>x</p>\n`
        const { js } = svelte.compile(source, { filename: '/app/src/Card.svelte', generate })
        expect(compilerParsePath('/app/src/Card.svelte', js.code), `${generate}: ${markup}`).toBe(
          '/app/src/Card.svelte.__bamboo__.ts',
        )
      }
    }

    const astro = [
      `import { createComponent as $$createComponent, render as $$render } from "astro/runtime/server/index.js";`,
      `import { css } from 'styled-system/css';`,
      'const $$Page = $$createComponent(($$result) => $$render`<script is:inline>window.x = 1</script>',
      '<template><p></p></template><p class="${css({ color: "red.300" })}">x</p>`);',
      'export default $$Page;',
    ].join('\n')
    expect(compilerParsePath('/app/src/Page.astro', astro)).toBe('/app/src/Page.astro.__bamboo__.ts')

    const vue = compileVueSfc(
      `<script setup lang="ts">import { css } from 'styled-system/css'\nconst html = '<style>p {}</style>'\n</script>\n<template><p :class="css({ color: 'red.300' })">{{ html }}</p></template>\n`,
      'build',
    )
    expect(compilerParsePath('/app/src/Card.vue', vue)).toBe('/app/src/Card.vue.__bamboo__.ts')
  })

  test('SFC compilation runs after framework plugins', () => {
    const sfc = plugins().list.find((p) => p.name === 'bamboocss:compiler-sfc')!
    expect(sfc.enforce).toBe('post')
  })

  test('the compiler and css emitter both apply in development and builds', () => {
    expect(plugins().fold.apply).toBeUndefined()
    expect(plugins().css.apply).toBeUndefined()
  })

  /**
   * One instance for the whole build, not one per environment.
   *
   * Vite re-reads the config file once per environment and calls the plugin factory again, so
   * without this a project listing `bamboocss()` in `vite.config.ts` — every project — got a
   * fresh instance per environment: its own compilation session, its own context, its own
   * ts-morph project. Every cross-environment guarantee here is written against a shared
   * session, and none of them held. Nothing else can catch the flag going missing, because a
   * second instance is silently *consistent with itself*.
   */
  test('one instance serves every environment of a build', () => {
    expect(plugins().fold.sharedDuringBuild).toBe(true)
    expect(plugins().css.sharedDuringBuild).toBe(true)
  })

  test('output lifecycle plugins stay flat and follow a reordered output slot', async () => {
    const { fold } = plugins()
    const firstUserPlugin = { name: 'test:first-output' }
    const secondUserPlugin = { name: 'test:second-output' }
    const first = { plugins: [firstUserPlugin] }
    const second = { plugins: [secondUserPlugin] }
    const input = { output: [first, second] }
    const options = hookOf(fold.options)!
    const context = { environment: { name: 'client' } }
    const names = (output: typeof first) => (output.plugins as Array<{ name?: string }>).map((plugin) => plugin.name)

    await options.call(context as never, input as never)
    expect(names(first)).toEqual([
      'bamboocss:output-start:client:0',
      firstUserPlugin.name,
      'bamboocss:output-finalizer:client:0',
    ])
    expect(names(second)).toEqual([
      'bamboocss:output-start:client:1',
      secondUserPlugin.name,
      'bamboocss:output-finalizer:client:1',
    ])

    // Repeated resolution is idempotent, while swapping reused output objects replaces their
    // private slot identity without nesting or moving the user's plugin.
    await options.call(context as never, input as never)
    input.output = [second, first]
    await options.call(context as never, input as never)
    expect(names(second)).toEqual([
      'bamboocss:output-start:client:0',
      secondUserPlugin.name,
      'bamboocss:output-finalizer:client:0',
    ])
    expect(names(first)).toEqual([
      'bamboocss:output-start:client:1',
      firstUserPlugin.name,
      'bamboocss:output-finalizer:client:1',
    ])
  })

  test('the css emitter answers only for its own id', () => {
    const { css } = plugins()
    const resolve = css.resolveId as any

    expect(resolve.call({} as never, VIRTUAL_CSS_ID)).toBe(`\0${VIRTUAL_CSS_ID}`)
    expect(resolve.call({} as never, './styles.css')).toBeNull()
  })

  test('recipe state limits must be positive safe integers', () => {
    expect(() => plugins({ maxRecipeStates: 0 })).toThrow('positive safe integer')
    expect(() => plugins({ maxRecipeStates: 1.5 })).toThrow('positive safe integer')
    expect(() => plugins({ maxRecipeStates: 1 })).not.toThrow()
  })

  /**
   * The option `pruneCss` replaced, rejected rather than ignored.
   *
   * Vite loads `vite.config.ts` through esbuild, which strips types without checking them, so a
   * removed option reaches this function as an ordinary extra key — no type error unless the
   * project separately runs `tsc` over its config, which most do not. Ignoring it would switch
   * pruning and renaming back on for exactly the projects that turned them off on purpose.
   *
   * Asserted on `false`, the only value anyone set: `renameCssAsset: true` was the default and
   * still throws, which is right — the name is gone either way.
   */
  test('the removed renameCssAsset option is rejected, not ignored', () => {
    const removed = { renameCssAsset: false } as unknown as Parameters<typeof bamboocss>[0]

    expect(() => plugins(removed)).toThrow('`renameCssAsset` has been replaced by `pruneCss`')
    expect(() => plugins({ pruneCss: false })).not.toThrow()
    expect(() => plugins({})).not.toThrow()
  })

  test('the compiler cannot be disabled', async () => {
    const plugin = plugins().fold
    const hook = plugin.buildStart
    const handler = typeof hook === 'function' ? hook : hook?.handler

    // With the transform on, `buildStart` resolves a config — and there is none at this
    // cwd, so it rejects. Reaching for one at all is the observation.
    await expect(handler?.call({} as never, {} as never)).rejects.toBeTruthy()
  })
})

describe('a refusal, as the error says it', () => {
  const root = '/project'
  const statement = (subject: string, helper?: string) => ({
    kind: 'statement' as const,
    subject,
    ...(helper && { helper }),
    excerpt: '',
    filePath: '/project/src/theme.ts',
    line: 4,
    column: 3,
  })

  test('a statement, in the helper that uses it', () => {
    expect(describeRefusal(statement('switch', 'tone'), root)).toBe(
      '`tone` uses a `switch` statement at src/theme.ts:4:3, which the compiler does not run',
    )
    expect(describeRefusal(statement('enum', 'tone'), root)).toBe(
      '`tone` uses an `enum` statement at src/theme.ts:4:3, which the compiler does not run',
    )
    expect(describeRefusal(statement('statement', 'tone'), root)).toBe(
      '`tone` uses a statement at src/theme.ts:4:3, which the compiler does not run',
    )
  })

  test("a pattern's `.raw()`, with what to write instead", () => {
    expect(
      describeRefusal(
        {
          kind: 'raw',
          subject: 'flex',
          excerpt: "flex.raw({ direction: 'column' })",
          filePath: '/project/src/layout.ts',
          line: 2,
          column: 23,
        },
        root,
      ),
    ).toBe(
      "`flex.raw({ direction: 'column' })` at src/layout.ts:2:23 asks for the styles `flex` writes, which the " +
        'compiler does not make of a `.raw()` call: call `flex()` for its class and compose that with `cx()`',
    )
  })

  test('a statement in a function with no name', () => {
    expect(describeRefusal(statement('for…of'), root)).toBe(
      'a function it calls uses a `for…of` statement at src/theme.ts:4:3, which the compiler does not run',
    )
  })

  test('a statement run for its effect, quoted', () => {
    expect(describeRefusal({ ...statement('expression', 'make'), excerpt: "styles.color = 'red.300'" }, root)).toBe(
      "`make` runs `styles.color = 'red.300'` for its effect at src/theme.ts:4:3, which the compiler does not run",
    )
  })

  test('a write, quoted', () => {
    expect(
      describeRefusal(
        {
          kind: 'write',
          subject: 'base',
          excerpt: "base.color = 'blue.300'",
          filePath: '/project/src/a.ts',
          line: 3,
          column: 1,
        },
        root,
      ),
    ).toBe(
      "`base` is written after its declaration, by `base.color = 'blue.300'` at src/a.ts:3:1, so it no longer " +
        'holds the value it was declared with',
    )
  })

  test('a recursion on what it is already running with, at the helper', () => {
    expect(describeRefusal({ ...statement('loop', 'nest'), kind: 'recursion' }, root)).toBe(
      '`nest` at src/theme.ts:4:3 is called again while it runs, with arguments the build cannot tell apart from ' +
        'the ones it is already running with, so the compiler cannot see the recursion end',
    )
  })

  // Not "never reaches its base case": one that would end, deeper than the limit, is refused too.
  test('a recursion nested too deep', () => {
    expect(describeRefusal({ ...statement('depth', 'deeper'), kind: 'recursion' }, root)).toBe(
      '`deeper` at src/theme.ts:4:3 recurses more deeply than the compiler follows',
    )
  })

  test('a recursion that makes too many calls, in a function with no name', () => {
    expect(describeRefusal({ ...statement('calls'), kind: 'recursion' }, root)).toBe(
      'a function at src/theme.ts:4:3 makes more helper calls than the compiler follows for one value',
    )
  })

  test('a recursion through another module', () => {
    expect(describeRefusal({ ...statement('module', 'a'), kind: 'recursion' }, root)).toBe(
      '`a` at src/theme.ts:4:3 is called again through another module while it runs, which the compiler does not ' +
        'follow',
    )
  })

  test('outside the project, where it is in full', () => {
    expect(describeRefusal({ ...statement('switch', 'tone'), filePath: '/elsewhere/theme.ts' }, root)).toBe(
      '`tone` uses a `switch` statement at /elsewhere/theme.ts:4:3, which the compiler does not run',
    )
  })

  // As written, under whatever name it was imported as.
  test('a call the compiler replaces, quoted', () => {
    expect(describeRefusal({ ...statement('button'), kind: 'compiled', excerpt: "b({ size: 'sm' })" }, root)).toBe(
      "`b({ size: 'sm' })` at src/theme.ts:4:3 is a call the compiler replaces, so what it returns is not known at " +
        'build time',
    )
  })
})

describe('file filtering', () => {
  const ignored = [
    '/app/node_modules/pkg/index.js',
    '/app/src/styles.css',
    '/app/src/logo.svg',
    '/app/index.html',
    '/app/src/data.json',
    // Virtual modules: no file on disk for the extractor to read, so a class folded
    // here would have nothing emitting a rule for it.
    '\0virtual:generated.tsx',
    '\0plugin-virtual:entry.ts',
    // Queries that make Vite serve a wrapper rather than the module's own source. The query
    // is stripped before the extension is tested, so without this these look like the file
    // itself — and the wrapper's text then overwrote the real file in the parser, breaking
    // every later fold that resolved against it.
    '/app/src/theme.tsx?raw',
    '/app/src/theme.tsx?url',
    '/app/src/heavy.ts?worker',
    '/app/src/heavy.ts?sharedworker',
    '/app/src/heavy.ts?worker&inline',
  ]

  test.each(ignored)('%s is not transformed', async (id) => {
    const plugin = plugins().fold

    // Returns before touching the context, so no config resolution is attempted.
    await expect(callTransform(plugin, SOURCE, id)).resolves.toBeNull()
  })

  /**
   * The queries that must still fold, which is why the rejection above is a deny list.
   *
   * Vite appends `?t=` to a module after an edit, and `?import` when a dynamic import is
   * rewritten. Rejecting an unrecognised query would stop folding the file a user just saved —
   * silently, since a declined transform says nothing and pruning then removes the rules its
   * atoms would have kept — so only the wrappers Vite actually generates are named.
   *
   * `?worker_file` is the trap: it is how the dev server serves a worker's *real* source, and
   * it contains "worker", so it is the obvious thing to add to the list above. Adding it would
   * stop folding every worker module in dev.
   */
  test.each(['?t=1712345678901', '?import', '?worker_file&type=module'])(
    'a %s id is still the module itself',
    async (query) => {
      const cwd = join(dirname(fileURLToPath(import.meta.url)), '../../../sandbox/codegen')
      const plugin = plugins({ cwd, reportSummary: false }).fold
      const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
      await buildStart?.call({} as never, {} as never)

      const result = await callTransform(plugin, SOURCE, `${join(cwd, 'src/query-suffixed.tsx')}${query}`)

      expect(result, 'the module was folded despite its query').not.toBeNull()
    },
  )
})

/**
 * The generated `styled-system` is bamboo's own runtime rather than user source, and it
 * is not in the project's `include`, so handing it to the fold only produces parse
 * errors. Which files those are is decided by `outdir`, which is a user setting — so the
 * question is where the boundary sits, not whether one exists.
 */
describe('generated output', () => {
  // Rooted as the platform roots a path, which on Windows gives `/app` the drive every id there
  // carries: without it, the file stayed `/app/…` while the outdir resolved to `D:\app\…`.
  const ctx = (cwd: string, outdir: string) => ({ config: { cwd: resolve(cwd), outdir } })

  test('the default outdir is recognised', () => {
    expect(isGeneratedOutput(resolve('/app/styled-system/css/css.mjs'), ctx('/app', 'styled-system'))).toBe(true)
    expect(isGeneratedOutput(resolve('/app/src/Button.tsx'), ctx('/app', 'styled-system'))).toBe(false)
  })

  test('a nested outdir is recognised', () => {
    expect(isGeneratedOutput(resolve('/app/src/styled-system/jsx/index.mjs'), ctx('/app', 'src/styled-system'))).toBe(
      true,
    )
  })

  /**
   * The case a bare last-segment match gets wrong. Generating into `src/styles` must not
   * make every directory called `styles` generated — that is where an app is most likely
   * to keep the style calls this transform exists to fold, and the loss would be silent.
   */
  test('a directory sharing the outdir name elsewhere in the tree is user source', () => {
    const config = ctx('/app', 'src/styles')

    expect(isGeneratedOutput(resolve('/app/src/styles/css/css.mjs'), config)).toBe(true)
    expect(isGeneratedOutput(resolve('/app/packages/ui/styles/Button.tsx'), config)).toBe(false)
    expect(isGeneratedOutput(resolve('/app/src/features/styles/theme.ts'), config)).toBe(false)
  })

  test('a sibling whose name merely starts with the outdir is user source', () => {
    // `styled-system-static` sits next to `styled-system` and is not it.
    expect(isGeneratedOutput(resolve('/app/styled-system-static/app.tsx'), ctx('/app', 'styled-system'))).toBe(false)
  })

  // On Windows the cwd keeps the drive letter's case as the shell gave it, where a bundler names a
  // module with a capital: the generated runtime was compiled as the project's own source.
  test('whichever case a Windows drive letter is in', () => {
    const generated = (file: string, cwd: string) =>
      isGeneratedOutput(file, { config: { cwd, outdir: 'styled-system' } }, win32.resolve)
    expect(generated('D:/app/styled-system/css/css.mjs', 'd:\\app')).toBe(true)
    expect(generated('d:\\app\\styled-system\\css\\css.mjs', 'D:\\app')).toBe(true)
    expect(generated('D:/app/src/Button.tsx', 'd:\\app')).toBe(false)
    expect(generated('E:/app/styled-system/css/css.mjs', 'd:\\app')).toBe(false)
  })

  test('an absolute outdir is honoured rather than appended to the cwd', () => {
    expect(isGeneratedOutput(resolve('/generated/css/css.mjs'), ctx('/app', '/generated'))).toBe(true)
    expect(isGeneratedOutput(resolve('/app/generated/css/css.mjs'), ctx('/app', '/generated'))).toBe(false)
  })
})

describe('compiler', () => {
  // A project of its own, outside the checkout: these tests write modules into its `src`, which
  // written into the codegen sandbox's were globbed by `css.test.ts` running beside them. Real, as
  // the plugin knows a file by where it really is: `/var` is a link on macOS, and only the native
  // call expands Windows' short names (`RUNNER~1`).
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-compiler-')))
  mkdirSync(join(cwd, 'src'))
  writeFileSync(
    join(cwd, 'bamboo.config.ts'),
    // Readable, so what a fold wrote can be read for the declaration it carries.
    `export default { include: ['./src/**/*.{js,jsx,ts,tsx}'], outdir: 'styled-system', hash: false }\n`,
  )
  afterAll(() => rmSync(cwd, { recursive: true, force: true }))

  const fold = async (options: Parameters<typeof bamboocss>[0], code: string, file: string) => {
    const plugin = plugins({ cwd, reportSummary: false, ...options }).fold
    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler

    await buildStart?.call({} as never, {} as never)
    const result = await callTransform(plugin, code, join(cwd, file))

    return typeof result === 'object' && result !== null ? result.code : null
  }

  test('keeps utility classes of a compiled join together for CSS splitting', async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const id = join(cwd, 'src/__joined-utilities.tsx')
    const context = { addWatchFile() {}, environment: { name: 'client' }, getModuleInfo: () => null }
    await hookOf(plugin.buildStart)!.call(context as never, {} as never)
    const source = `import { css, cx } from 'styled-system/css'
      export const cls = cx(css({ display: 'flex' }), css({ color: 'red.300' }))`
    const result = await hookOf(plugin.transform)!.call(context as never, source, id, {} as never)
    expect(result).toMatchObject({
      meta: {
        'bamboocss:transform': {
          classNames: [expect.stringMatching(/^_[\w-]{6}:d_flex _[\w-]{6}:c_red\.300$/)],
        },
      },
    })
  })

  test('commits fresh transform artifacts without the cached-metadata replay checks', async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = hookOf(plugin.buildStart)!
    const transform = hookOf(plugin.transform)!
    const id = join(cwd, 'src/__trusted-transform-artifact.tsx')
    const context = {
      addWatchFile() {},
      environment: { name: 'client' },
      getModuleInfo: () => null,
    }

    await buildStart.call(context as never, {} as never)
    const structuredCloneSpy = vi.spyOn(globalThis, 'structuredClone')
    try {
      const result = await transform.call(context as never, SOURCE, id, {} as never)

      expect(structuredCloneSpy).not.toHaveBeenCalled()
      expect(result).toMatchObject({
        meta: {
          'bamboocss:transform': {
            version: 11,
            moduleId: id,
            file: id,
            classNames: [expect.stringMatching(/^_[\w-]{6}:c_red\.300$/)],
            integrity: expect.any(String),
          },
        },
      })
    } finally {
      structuredCloneSpy.mockRestore()
    }
  })

  test('a rebuild from cached transform metadata still says why a call was refused', async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = hookOf(plugin.buildStart)!
    const transform = hookOf(plugin.transform)!
    const buildEnd = hookOf(plugin.buildEnd)!
    const id = join(cwd, 'src/__cached-refusal.tsx')
    const source =
      `import { css } from 'styled-system/css'\n` +
      `const tone = (t) => {\n  switch (t) { case 'a': return { color: 'red.300' } }\n  return {}\n}\n` +
      `export const cls = css(tone('a'))\n`
    const context = { addWatchFile() {}, environment: { name: 'client' }, getModuleInfo: () => null }
    const reason =
      '6: css() — dynamic: `tone` uses a `switch` statement at src/__cached-refusal.tsx:3:3, which the compiler does not run'
    const failure = (end: () => unknown) => {
      try {
        end()
      } catch (error) {
        return (error as Error).message
      }
      throw new Error('the build was expected to fail')
    }

    await buildStart.call(context as never, {} as never)
    const result = await transform.call(context as never, source, id, {} as never)
    const meta = (result as { meta: Record<string, unknown> }).meta

    expect(failure(() => buildEnd.call(context as never))).toContain(reason)

    // Rollup reuses the module's transform rather than calling it again, so the reason now
    // reaches the error only through the sealed metadata. A cached artifact the plugin rejected
    // would fail too, but with its JSON quoted, so the line is matched whole.
    await buildStart.call(context as never, {} as never)
    const rebuilt = {
      ...context,
      getModuleIds: () => [id][Symbol.iterator](),
      getModuleInfo: (candidate: string) => (candidate === id ? { meta } : null),
    }
    const message = failure(() => buildEnd.call(rebuilt as never))

    expect(message).toContain('1 call(s) could not be compiled')
    expect(message).toContain(reason)
  })

  // What the build cannot know about a call is sealed with the call, as a refusal is, and so is
  // which advice it takes after the list.
  test('a rebuild from cached transform metadata still says what a call cannot know', async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = hookOf(plugin.buildStart)!
    const transform = hookOf(plugin.transform)!
    const buildEnd = hookOf(plugin.buildEnd)!
    const id = join(cwd, 'src/__cached-unknown.tsx')
    const source = `import { css } from 'styled-system/css'\nexport const cls = (h) => css({ height: h })\n`
    const context = { addWatchFile() {}, environment: { name: 'client' }, getModuleInfo: () => null }
    const reason =
      '2: css() — dynamic: `h` at src/__cached-unknown.tsx:2:41 is a parameter, so only the caller knows its value'
    const advice = 'A value known only at runtime has no class to compile to.'
    const failure = (end: () => unknown) => {
      try {
        end()
      } catch (error) {
        return (error as Error).message
      }
      throw new Error('the build was expected to fail')
    }

    await buildStart.call(context as never, {} as never)
    const result = await transform.call(context as never, source, id, {} as never)
    const meta = (result as { meta: Record<string, unknown> }).meta
    const fresh = failure(() => buildEnd.call(context as never))

    expect(fresh).toContain(reason)
    expect(fresh).toContain(advice)

    await buildStart.call(context as never, {} as never)
    const rebuilt = {
      ...context,
      getModuleIds: () => [id][Symbol.iterator](),
      getModuleInfo: (candidate: string) => (candidate === id ? { meta } : null),
    }
    const message = failure(() => buildEnd.call(rebuilt as never))

    expect(message).toContain('1 call(s) could not be compiled')
    expect(message).toContain(reason)
    expect(message).toContain(advice)
  })

  test('keeps aggregate reachability exact when module contributions are replaced', async () => {
    const entry = join(cwd, 'src/__aggregate-replacement.tsx')
    const widths = { shared: '93.101px', stale: '93.202px', replacement: '93.303px' }
    const source = (width: string) =>
      `import { css } from 'styled-system/css'\n` + `export const className = css({ width: '[${width}]' })\n`
    const { css, fold: compiler } = plugins({ cwd, reportSummary: false })
    const config = { command: 'build', root: cwd, build: { sourcemap: false } }
    const environment = { name: 'client', config: { build: { emitAssets: true } } }
    const resolvedCss = hookOf(css.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const ids = [entry + '?a', entry + '?b', entry + '?c', resolvedCss]
    const context = {
      addWatchFile() {},
      environment,
      getModuleIds: () => ids.values(),
      getModuleInfo: () => null,
    }

    writeFileSync(
      entry,
      `import 'virtual:bamboo.css'\n` +
        `import { css } from 'styled-system/css'\n` +
        `export const inventory = [\n` +
        `  css({ width: '[${widths.shared}]' }),\n` +
        `  css({ width: '[${widths.stale}]' }),\n` +
        `  css({ width: '[${widths.replacement}]' }),\n` +
        `]\n`,
    )
    try {
      await hookOf(css.configResolved)?.call({} as never, config as never)
      await hookOf(compiler.configResolved)?.call({} as never, config as never)
      await hookOf(css.buildStart)?.call(context as never, {} as never)
      await hookOf(compiler.buildStart)?.call(context as never, {} as never)
      const stylesheet = await hookOf(css.load)?.call(context as never, resolvedCss, {} as never)
      const transform = hookOf(compiler.transform)!

      // Two module IDs share one class. Replacing only one must retain that class; replacing
      // the sole owner of another must retract it. Both replacement paths then share the new
      // class, exercising increments and decrements on either side of one.
      await transform.call(context as never, source(widths.shared), entry + '?a', {} as never)
      await transform.call(context as never, source(widths.shared), entry + '?b', {} as never)
      await transform.call(context as never, source(widths.stale), entry + '?c', {} as never)
      await transform.call(context as never, source(widths.replacement), entry + '?a', {} as never)
      await transform.call(context as never, source(widths.replacement), entry + '?c', {} as never)
      await hookOf(compiler.buildEnd)?.call(context as never, undefined as never)

      const bundle = {
        'style.css': {
          type: 'asset',
          fileName: 'style.css',
          names: [],
          originalFileNames: [],
          source: stylesheet,
        },
      }
      await hookOf(css.generateBundle)?.call({ environment } as never, {} as never, bundle as never, false)
      const emittedCss = Object.values(bundle)
        .map((asset) => String(asset.source))
        .join('\n')

      expect(emittedCss).toContain(widths.shared)
      expect(emittedCss).toContain(widths.replacement)
      expect(emittedCss).not.toContain(widths.stale)
    } finally {
      rmSync(entry, { force: true })
    }
  }, 60_000)

  /**
   * A bundler can name a module by a spelling the inventory does not hold: Rolldown names one a
   * Windows junction reaches by the target the junction stores, which can spell a folder short
   * (`RUNNER~1`) or in a case the disk does not, and a bundler keeping links names it by the link.
   * The inventory holds it as it really is, so the build refused the classes compiled for it as
   * outside the CSS extraction graph.
   */
  test('a module named through a link is in the extraction graph where it really is', async () => {
    const entry = join(cwd, 'src/__linked-entry.tsx')
    const linked = join(cwd, '__linked-src')
    symlinkSync(join(cwd, 'src'), linked, process.platform === 'win32' ? 'junction' : 'dir')
    const source = `import { css } from 'styled-system/css'\nexport const className = css({ width: '[95.101px]' })\n`
    const { css, fold: compiler } = plugins({ cwd, reportSummary: false })
    const config = { command: 'build', root: cwd, build: { sourcemap: false } }
    const environment = { name: 'client', config: { build: { sourcemap: false } } }
    const resolvedCss = hookOf(css.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const id = join(linked, '__linked-entry.tsx')
    const context = {
      addWatchFile() {},
      environment,
      getModuleIds: () => [id, resolvedCss].values(),
      getModuleInfo: () => null,
    }

    writeFileSync(entry, `import 'virtual:bamboo.css'\n${source}`)
    try {
      await hookOf(css.configResolved)?.call({} as never, config as never)
      await hookOf(compiler.configResolved)?.call({} as never, config as never)
      await hookOf(css.buildStart)?.call(context as never, {} as never)
      await hookOf(compiler.buildStart)?.call(context as never, {} as never)
      await hookOf(css.load)?.call(context as never, resolvedCss, {} as never)
      const result = await hookOf(compiler.transform)!.call(context as never, source, id, {} as never)
      expect(typeof result === 'object' && result?.code).toContain('w_[95.101px]')

      // Refused as outside the CSS extraction graph, it throws.
      await hookOf(compiler.buildEnd)!.call(context as never, undefined as never)
    } finally {
      rmSync(entry, { force: true })
      rmSync(linked, { force: true, recursive: true })
    }
  }, 60_000)

  /**
   * Before Vite 7.1.10 an SSR build with `cssCodeSplit` off, a library's default, writes its sheet
   * after Vite's asset plugin deletes what the environment does not emit, so the late pass prunes a
   * sheet that is written. A watch rebuild starting to use a class that sheet pruned failed the
   * guard, though it writes the sheet again with that class's rule.
   */
  test('a rebuild of an environment whose sheet survives Vite discarding its assets writes it again', async () => {
    const entry = join(cwd, 'src/__late-sheet.tsx')
    const widths = { first: '94.101px', later: '94.202px' }
    const source = (width: string) =>
      `import { css } from 'styled-system/css'\n` + `export const className = css({ width: '[${width}]' })\n`
    const { css, fold: compiler } = plugins({ cwd, reportSummary: false })
    const build = { sourcemap: false, ssr: true, cssCodeSplit: false }
    const config = { command: 'build', root: cwd, build }
    const environment = { name: 'ssr', config: { build: { ...build, emitAssets: false } } }
    const resolvedCss = hookOf(css.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const ids = [entry, resolvedCss]
    const context = {
      addWatchFile() {},
      environment,
      getModuleIds: () => ids.values(),
      getModuleInfo: () => null,
    }

    writeFileSync(
      entry,
      `import 'virtual:bamboo.css'\n` +
        `import { css } from 'styled-system/css'\n` +
        `export const inventory = [css({ width: '[${widths.first}]' }), css({ width: '[${widths.later}]' })]\n`,
    )
    try {
      await hookOf(css.configResolved)?.call({} as never, config as never)
      await hookOf(compiler.configResolved)?.call({} as never, config as never)
      const run = async (width: string) => {
        await hookOf(css.buildStart)?.call(context as never, {} as never)
        await hookOf(compiler.buildStart)?.call(context as never, {} as never)
        const stylesheet = await hookOf(css.load)?.call(context as never, resolvedCss, {} as never)
        await hookOf(compiler.transform)!.call(context as never, source(width), entry, {} as never)
        await hookOf(compiler.buildEnd)?.call(context as never, undefined as never)
        const bundle = {
          'style.css': { type: 'asset', fileName: 'style.css', names: [], originalFileNames: [], source: stylesheet },
        }
        await hookOf(css.generateBundle)?.call({ environment } as never, {} as never, bundle as never, false)
        return Object.values(bundle)
          .map((asset) => String(asset.source))
          .join('\n')
      }

      expect(await run(widths.first)).not.toContain(widths.later)
      expect(await run(widths.later)).toContain(widths.later)
    } finally {
      rmSync(entry, { force: true })
    }
  }, 60_000)

  /**
   * Outside a watch, Vite 6 gives `options` no output, so each build prunes its sheet straight into
   * the loss history. What a build pruned is kept on its environment's output too, so a late-sheet
   * SSR rebuild, which reads past its own losses, still answers for the client's: rebuilding the
   * history as the SSR environment finished dropped them, and the rebuild passed.
   */
  test("a rebuild reading past its own late sheet still answers for the client's", async () => {
    const entry = join(cwd, 'src/__late-client-sheet.tsx')
    const widths = { shared: '94.301px', later: '94.302px' }
    const source = (...used: string[]) =>
      `import { css } from 'styled-system/css'\n` +
      used.map((width, index) => `export const c${index} = css({ width: '[${width}]' })\n`).join('')
    const { css, fold: compiler } = plugins({ cwd, reportSummary: false })
    const resolvedCss = hookOf(css.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const environments = {
      client: { name: 'client', config: { build: { sourcemap: false, emitAssets: true } } },
      ssr: { name: 'ssr', config: { build: { sourcemap: false, ssr: true, cssCodeSplit: false, emitAssets: false } } },
    }

    writeFileSync(
      entry,
      `import 'virtual:bamboo.css'\n` +
        `import { css } from 'styled-system/css'\n` +
        `export const inventory = [css({ width: '[${widths.shared}]' }), css({ width: '[${widths.later}]' })]\n`,
    )
    try {
      const config = { command: 'build', root: cwd, build: { sourcemap: false } }
      await hookOf(css.configResolved)?.call({} as never, config as never)
      await hookOf(compiler.configResolved)?.call({} as never, config as never)
      const run = async (environment: (typeof environments)[keyof typeof environments], ...used: string[]) => {
        const context = {
          addWatchFile() {},
          environment,
          getModuleIds: () => [entry, resolvedCss].values(),
          getModuleInfo: () => null,
        }
        await hookOf(css.buildStart)?.call(context as never, {} as never)
        await hookOf(compiler.buildStart)?.call(context as never, {} as never)
        const stylesheet = await hookOf(css.load)?.call(context as never, resolvedCss, {} as never)
        await hookOf(compiler.transform)!.call(context as never, source(...used), entry, {} as never)
        await hookOf(compiler.buildEnd)?.call(context as never, undefined as never)
        const bundle = {
          'style.css': { type: 'asset', fileName: 'style.css', names: [], originalFileNames: [], source: stylesheet },
        }
        await hookOf(css.generateBundle)?.call({ environment } as never, {} as never, bundle as never, false)
      }

      await run(environments.client, widths.shared)
      await run(environments.ssr, widths.shared)
      await expect(run(environments.ssr, widths.shared, widths.later)).rejects.toThrow(
        'already pruned out of a stylesheet emitted by an earlier one',
      )
    } finally {
      rmSync(entry, { force: true })
    }
  }, 60_000)

  /**
   * The loss history is read off the live outputs alone, so a sheet emitted with no generation
   * behind it — a harness's, which never ran `buildEnd` — is given an output of the environment as
   * it stands, for what it lost to be kept on, rather than lost from the history.
   */
  test('what a sheet with no generation behind it pruned still fails a later environment', async () => {
    const entry = join(cwd, 'src/__orphan-sheet.tsx')
    const widths = { kept: '94.401px', lost: '94.402px' }
    const source = (...used: string[]) =>
      `import { css } from 'styled-system/css'\n` +
      used.map((width, index) => `export const c${index} = css({ width: '[${width}]' })\n`).join('')
    const { css, fold: compiler } = plugins({ cwd, reportSummary: false })
    const resolvedCss = hookOf(css.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const environments = {
      client: { name: 'client', config: { build: { sourcemap: false, emitAssets: true } } },
      ssr: { name: 'ssr', config: { build: { sourcemap: false, ssr: true, emitAssets: false } } },
    }
    const context = (environment: (typeof environments)[keyof typeof environments]) => ({
      addWatchFile() {},
      environment,
      getModuleIds: () => [entry, resolvedCss].values(),
      getModuleInfo: () => null,
    })
    const start = async (environment: (typeof environments)[keyof typeof environments], ...used: string[]) => {
      const hooks = context(environment)
      await hookOf(css.buildStart)?.call(hooks as never, {} as never)
      await hookOf(compiler.buildStart)?.call(hooks as never, {} as never)
      const stylesheet = await hookOf(css.load)?.call(hooks as never, resolvedCss, {} as never)
      await hookOf(compiler.transform)!.call(hooks as never, source(...used), entry, {} as never)
      return { hooks, stylesheet }
    }

    writeFileSync(
      entry,
      `import 'virtual:bamboo.css'\n` +
        `import { css } from 'styled-system/css'\n` +
        `export const inventory = [css({ width: '[${widths.kept}]' }), css({ width: '[${widths.lost}]' })]\n`,
    )
    try {
      const config = { command: 'build', root: cwd, build: { sourcemap: false } }
      await hookOf(css.configResolved)?.call({} as never, config as never)
      await hookOf(compiler.configResolved)?.call({} as never, config as never)

      // SSR first, to completion: what the client's sheet keeps is what SSR's output names.
      const first = await start(environments.ssr, widths.kept)
      await hookOf(compiler.buildEnd)?.call(first.hooks as never, undefined as never)

      // The client emits its sheet with no `buildEnd`, so no generation of its own.
      const { stylesheet } = await start(environments.client, widths.kept)
      const bundle = {
        'style.css': { type: 'asset', fileName: 'style.css', names: [], originalFileNames: [], source: stylesheet },
      }
      await hookOf(css.generateBundle)?.call(
        { environment: environments.client } as never,
        {} as never,
        bundle as never,
        false,
      )
      const emitted = Object.values(bundle)
        .map((asset) => String(asset.source))
        .join('\n')
      expect(emitted).toContain(widths.kept)
      expect(emitted).not.toContain(widths.lost)

      const rebuilt = await start(environments.ssr, widths.kept, widths.lost)
      expect(() => hookOf(compiler.buildEnd)?.call(rebuilt.hooks as never, undefined as never)).toThrow(
        `w_\\[${widths.lost.replace('.', '\\.')}\\]`,
      )
    } finally {
      rmSync(entry, { force: true })
    }
  }, 60_000)

  /**
   * No foreign recipe config outlives the edit that changed it, in any environment.
   *
   * The config of an imported recipe is parsed once per declaring module and cached, and both
   * environments transform the same consumers off one shared ts-morph project. An entry that
   * survived a change to its declaring module would leave the second environment folding the
   * previous config while the first folded the new one — one bundle carrying a class the
   * stylesheet no longer emits, with both halves internally consistent.
   *
   * Driven through `watchChange`, which is what a watch rebuild does between environments and
   * the only point early enough: a consumer is transformed before the module it imports.
   */
  test('a changed recipe reaches both environments, with no cached config left behind', async () => {
    const recipePath = join(cwd, 'src/__environment-recipe.tsx')
    const consumerPath = join(cwd, 'src/__environment-recipe-consumer.tsx')
    const consumer = `import { badge } from './__environment-recipe'\n` + `export const className = badge()\n`
    const recipe = (width: string) =>
      `import { cva } from 'styled-system/css'\n` + `export const badge = cva({ base: { width: '[${width}]' } })\n`
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = hookOf(plugin.buildStart)!
    const transform = hookOf(plugin.transform)!
    const watchChange = hookOf(plugin.watchChange)!
    const compile = async (environment: string, width: string) => {
      const context = { addWatchFile() {}, environment: { name: environment } }
      await buildStart.call(context as never, {} as never)
      await transform.call(context as never, recipe(width), recipePath, {} as never)
      return transform.call(context as never, consumer, consumerPath, {} as never)
    }

    writeFileSync(recipePath, recipe('70.101px'))
    writeFileSync(consumerPath, consumer)
    try {
      const client = await compile('client', '70.101px')

      writeFileSync(recipePath, recipe('70.202px'))
      await watchChange.call({} as never, recipePath, { event: 'update' } as never)
      const ssr = await compile('ssr', '70.202px')

      const clientCode = typeof client === 'string' ? client : client?.code
      const ssrCode = typeof ssr === 'string' ? ssr : ssr?.code

      expect(clientCode).toContain('w_[70.101px]')
      expect(ssrCode).toContain('w_[70.202px]')
      expect(ssrCode).not.toContain('w_[70.101px]')
    } finally {
      rmSync(recipePath, { force: true })
      rmSync(consumerPath, { force: true })
    }
  })

  /**
   * A transform's text never becomes the checkout's, in the project both halves now share.
   *
   * The compiler folds what the bundler hands it — after Vite's load and every earlier `pre`
   * plugin — while the stylesheet is extracted from the same ts-morph project, read off disk.
   * Writing the bundler's text under the file's own path made the transform retroactively the
   * canonical source: a `define`-style rewrite, or an environment-conditional `pre` plugin,
   * would silently decide what CSS the next extraction pass emits, and a consumer folding that
   * module would name a class the stylesheet has no rule for.
   *
   * So text that does not match goes to a sibling path, and the checkout still answers for the
   * file. The consumer below is the observable half: it folds the recipe on disk, not the one
   * the transform above was handed.
   */
  test('a transform whose text differs from disk does not displace the checkout', async () => {
    const recipePath = join(cwd, 'src/__canonical-recipe.tsx')
    const consumerPath = join(cwd, 'src/__canonical-recipe-consumer.tsx')
    const consumer = `import { badge } from './__canonical-recipe'\n` + `export const className = badge()\n`
    const recipe = (width: string) =>
      `import { cva } from 'styled-system/css'\n` + `export const badge = cva({ base: { width: '[${width}]' } })\n`
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = hookOf(plugin.buildStart)!
    const transform = hookOf(plugin.transform)!
    const context = { addWatchFile() {}, environment: { name: 'client' } }

    writeFileSync(recipePath, recipe('80.101px'))
    writeFileSync(consumerPath, consumer)
    try {
      await buildStart.call(context as never, {} as never)

      // What an earlier `pre` plugin handed the compiler for this module, which is not what
      // the file holds.
      await transform.call(context as never, recipe('80.202px'), recipePath, {} as never)

      const folded = await transform.call(context as never, consumer, consumerPath, {} as never)
      const foldedCode = typeof folded === 'string' ? folded : folded?.code
      expect(foldedCode, 'the checkout is what the stylesheet was emitted from').toContain('w_[80.101px]')
      expect(foldedCode).not.toContain('w_[80.202px]')
    } finally {
      rmSync(recipePath, { force: true })
      rmSync(consumerPath, { force: true })
    }
  })

  test('watches the Project resolution closure through a re-export bridge', async () => {
    const dependency = join(cwd, 'src/__resolution-watch-dependency.ts')
    const bridge = join(cwd, 'src/__resolution-watch-bridge.ts')
    const unrelated = join(cwd, 'src/__resolution-watch-unrelated.ts')
    const entry = join(cwd, 'src/__resolution-watch-entry.tsx')
    const source =
      `import { css } from 'styled-system/css'\n` +
      `import { shared } from './__resolution-watch-bridge'\n` +
      `import { runtime } from './__resolution-watch-unrelated'\n` +
      `export const className = css(shared)\nexport { runtime }\n`
    writeFileSync(dependency, `export const shared = { color: 'red.300' }\n`)
    writeFileSync(bridge, `export { shared } from './__resolution-watch-dependency'\n`)
    writeFileSync(unrelated, `export const runtime = Math.random()\n`)
    writeFileSync(entry, source)

    const plugin = plugins({ cwd, reportSummary: false }).fold
    const watched: string[] = []
    const context = { addWatchFile: (file: string) => watched.push(slash(file)), environment: { name: 'client' } }

    try {
      await hookOf(plugin.buildStart)?.call(context as never, {} as never)
      const result = await hookOf(plugin.transform)?.call(context as never, source, entry, {} as never)
      const code = typeof result === 'string' ? result : result?.code

      expect(code).toContain('c_red.300')
      expect(watched.sort()).toEqual([bridge, dependency].map(slash).sort())
    } finally {
      rmSync(dependency, { force: true })
      rmSync(bridge, { force: true })
      rmSync(unrelated, { force: true })
      rmSync(entry, { force: true })
    }
  })

  test('watches and invalidates every source read while evaluating an imported helper', async () => {
    const leaf = join(cwd, 'src/__evaluated-helper-leaf.ts')
    const helper = join(cwd, 'src/__evaluated-helper.ts')
    const unrelated = join(cwd, 'src/__evaluated-helper-unrelated.ts')
    const entry = join(cwd, 'src/__evaluated-helper-entry.tsx')
    const source =
      `import { css } from 'styled-system/css'\n` +
      `import { decorate } from './__evaluated-helper'\n` +
      `import { runtime } from './__evaluated-helper-unrelated'\n` +
      `export const className = css(decorate())\nexport { runtime }\n`
    const tone = (color: string) => `export const tone = { color: '${color}' }\n`
    const decorate = () =>
      `import { tone } from './__evaluated-helper-leaf'\n` +
      `export const decorate = () => ({ ...tone, padding: '2' })\n`
    writeFileSync(leaf, tone('red.300'))
    writeFileSync(helper, decorate())
    writeFileSync(unrelated, `export const runtime = Math.random()\n`)
    writeFileSync(entry, source)

    const plugin = plugins({ cwd, reportSummary: false }).fold
    const watched: string[] = []
    const environment = { name: 'client' }
    const context = { addWatchFile: (file: string) => watched.push(slash(file)), environment }
    const transform = hookOf(plugin.transform)!
    const transformed = { id: entry }
    const invalidated: string[] = []
    const graph = {
      getModuleById: (id: string) => (id === entry ? transformed : undefined),
      getModulesByFile: () => undefined,
      invalidateModule: (module: typeof transformed) => invalidated.push(module.id),
    }

    try {
      await hookOf(plugin.buildStart)?.call(context as never, {} as never)
      const first = await transform.call(context as never, source, entry, {} as never)
      const firstCode = typeof first === 'string' ? first : first?.code

      expect(firstCode).toContain('c_red.300')
      expect(watched.sort()).toEqual([helper, leaf].map(slash).sort())
      expect(watched).not.toContain(slash(unrelated))

      writeFileSync(leaf, tone('blue.500'))
      await hookOf(plugin.watchChange)?.call({} as never, leaf, { event: 'update' } as never)
      const update = hookOf(plugin.hotUpdate)?.call(
        { environment: { ...environment, moduleGraph: graph } } as never,
        { file: leaf, modules: [] } as never,
      )

      expect(invalidated, 'the dependency map reaches the compiled importer').toEqual([entry])
      expect(update).toEqual([transformed])

      watched.length = 0
      const second = await transform.call(context as never, source, entry, {} as never)
      const secondCode = typeof second === 'string' ? second : second?.code
      expect(secondCode).toContain('c_blue.500')
      expect(secondCode).not.toContain('c_red.300')
      expect(watched.sort(), 'the authoritative transform retains the evaluated closure').toEqual(
        [helper, leaf].map(slash).sort(),
      )

      invalidated.length = 0
      writeFileSync(leaf, tone('red.300'))
      await hookOf(plugin.watchChange)?.call({} as never, leaf, { event: 'update' } as never)
      const repeatedUpdate = hookOf(plugin.hotUpdate)?.call(
        { environment: { ...environment, moduleGraph: graph } } as never,
        { file: leaf, modules: [] } as never,
      )

      expect(invalidated, 'the next edit still reaches the compiled importer').toEqual([entry])
      expect(repeatedUpdate).toEqual([transformed])
      const third = await transform.call(context as never, source, entry, {} as never)
      const thirdCode = typeof third === 'string' ? third : third?.code
      expect(thirdCode).toContain('c_red.300')
      expect(thirdCode).not.toContain('c_blue.500')

      const localSource =
        `import { css } from 'styled-system/css'\n` +
        `import { decorate } from './__evaluated-helper'\n` +
        `export const className = css({ color: 'green.400' })\nexport { decorate }\n`
      watched.length = 0
      writeFileSync(entry, localSource)
      const local = await transform.call(context as never, localSource, entry, {} as never)
      const localCode = typeof local === 'string' ? local : local?.code
      expect(localCode).toContain('c_green.400')
      expect(watched, 'a changed importer does not retain its old semantic targets').toEqual([])
    } finally {
      rmSync(leaf, { force: true })
      rmSync(helper, { force: true })
      rmSync(unrelated, { force: true })
      rmSync(entry, { force: true })
    }
  })

  test('replays evaluated-helper reads into independent query and environment states', async () => {
    const leaf = join(cwd, 'src/__cached-helper-leaf.ts')
    const helper = join(cwd, 'src/__cached-helper.ts')
    const entry = join(cwd, 'src/__cached-helper-entry.tsx')
    const clientId = `${entry}?client`
    const ssrId = `${entry}?ssr`
    const source =
      `import { css } from 'styled-system/css'\n` +
      `import { decorate } from './__cached-helper'\n` +
      `export const className = css(decorate())\n`
    const tone = (color: string) => `export const tone = { color: '${color}' }\n`
    writeFileSync(leaf, tone('red.300'))
    writeFileSync(
      helper,
      `import { tone } from './__cached-helper-leaf'\n` + `export const decorate = () => ({ ...tone, padding: '2' })\n`,
    )
    writeFileSync(entry, source)

    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = hookOf(plugin.buildStart)!
    const transform = hookOf(plugin.transform)!
    const watchChange = hookOf(plugin.watchChange)!
    const hotUpdate = hookOf(plugin.hotUpdate)!
    const watched = { client: [] as string[], ssr: [] as string[] }
    const context = (name: keyof typeof watched) => ({
      addWatchFile: (file: string) => watched[name].push(slash(file)),
      environment: { name },
    })
    const clientModule = { id: clientId }
    const ssrModule = { id: ssrId }
    const invalidated = { client: [] as string[], ssr: [] as string[] }
    const graph = (name: keyof typeof invalidated, module: typeof clientModule) => ({
      getModuleById: (id: string) => (id === module.id ? module : undefined),
      getModulesByFile: () => undefined,
      invalidateModule: (candidate: typeof module) => invalidated[name].push(candidate.id),
    })

    try {
      await buildStart.call(context('client') as never, {} as never)
      const client = await transform.call(context('client') as never, source, clientId, {} as never)
      await buildStart.call(context('ssr') as never, {} as never)
      const ssr = await transform.call(context('ssr') as never, source, ssrId, {} as never)
      const codeOf = (result: typeof client) => (typeof result === 'string' ? result : result?.code)

      expect(codeOf(client)).toContain('c_red.300')
      expect(codeOf(ssr)).toContain('c_red.300')
      expect(watched.client.sort()).toEqual([helper, leaf].map(slash).sort())
      expect(watched.ssr.sort(), 'the global cache hit replays reads into SSR').toEqual(
        [helper, leaf].map(slash).sort(),
      )

      writeFileSync(leaf, tone('blue.500'))
      await watchChange.call({} as never, leaf, { event: 'update' } as never)
      const clientUpdate = hotUpdate.call(
        { environment: { name: 'client', moduleGraph: graph('client', clientModule) } } as never,
        { file: leaf, modules: [] } as never,
      )
      const ssrUpdate = hotUpdate.call(
        { environment: { name: 'ssr', moduleGraph: graph('ssr', ssrModule) } } as never,
        { file: leaf, modules: [] } as never,
      )

      expect(invalidated.client).toEqual([clientId])
      expect(invalidated.ssr).toEqual([ssrId])
      expect(clientUpdate).toEqual([clientModule])
      expect(ssrUpdate).toEqual([ssrModule])

      watched.client.length = 0
      watched.ssr.length = 0
      const nextClient = await transform.call(context('client') as never, source, clientId, {} as never)
      const nextSsr = await transform.call(context('ssr') as never, source, ssrId, {} as never)
      expect(codeOf(nextClient)).toContain('c_blue.500')
      expect(codeOf(nextSsr)).toContain('c_blue.500')
      expect(watched.client.sort()).toEqual([helper, leaf].map(slash).sort())
      expect(watched.ssr.sort()).toEqual([helper, leaf].map(slash).sort())
    } finally {
      rmSync(leaf, { force: true })
      rmSync(helper, { force: true })
      rmSync(entry, { force: true })
    }
  })

  test('stylesheet ownership is taken from the current environment generation', async () => {
    const entry = join(cwd, 'src/__environment-css-owner.tsx')
    const source =
      `import { css } from 'styled-system/css'\n` + `export const className = css({ width: '[70.303px]' })\n`
    const { css, fold: compiler } = plugins({ cwd, reportSummary: false })
    const config = { command: 'build', root: cwd, build: { sourcemap: false } }
    await hookOf(css.configResolved)?.call({} as never, config as never)
    await hookOf(compiler.configResolved)?.call({} as never, config as never)
    const resolvedCss = hookOf(css.resolveId)!.call({} as never, VIRTUAL_CSS_ID, undefined, {} as never) as string
    const environment = (name: string) => ({ name, config: { build: { emitAssets: true } } })
    const compile = async (name: string, importsCss: boolean) => {
      const currentEnvironment = environment(name)
      const ids = [entry, ...(importsCss ? [resolvedCss] : [])]
      const context = {
        addWatchFile() {},
        environment: currentEnvironment,
        getModuleIds: () => ids.values(),
        getModuleInfo: () => null,
      }
      await hookOf(compiler.buildStart)?.call(context as never, {} as never)
      await hookOf(compiler.transform)?.call(context as never, source, entry, {} as never)
      await hookOf(compiler.buildEnd)?.call(context as never, undefined as never)
    }

    writeFileSync(entry, source)
    try {
      // `server` served the virtual module in an older generation. The completed sibling owns
      // the live stylesheet now, while the server's current graph deliberately does not.
      await hookOf(css.load)?.call(
        { addWatchFile() {}, environment: environment('server') } as never,
        resolvedCss,
        undefined as never,
      )
      await hookOf(css.load)?.call(
        { addWatchFile() {}, environment: environment('client') } as never,
        resolvedCss,
        undefined as never,
      )
      await compile('client', true)
      await compile('server', false)

      const generateBundle = hookOf(css.generateBundle)!
      await expect(
        generateBundle.call({ environment: environment('server') } as never, {} as never, {} as never, false),
      ).resolves.toBeUndefined()
    } finally {
      rmSync(entry, { force: true })
    }
  }, 60_000)

  test('merges recipe and css styles before class allocation', async () => {
    const source = `
      import { css, cva, cx } from 'styled-system/css'
      const badge = cva({ base: { display: 'flex', color: 'red.300' } })
      export const cls = cx(badge(), css({ display: 'flex', color: 'blue.500' }))
    `

    const code = await fold({}, source, 'src/static-composition.tsx')
    const written = /const cls = "([^"]+)"/.exec(withoutMergeCodes(code))?.[1]
    expect(written?.split(' ').sort()).toEqual(['c_blue.500', 'd_flex'])
    expect(code).not.toContain('cx(badge()')
  })

  test('static composition lowers a finite dynamic recipe to a StyleSet lookup', async () => {
    const plugin = plugins({
      cwd,
      reportSummary: false,
    }).fold
    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
    const buildEnd = typeof plugin.buildEnd === 'function' ? plugin.buildEnd : plugin.buildEnd?.handler

    await buildStart?.call({} as never, {} as never)
    const result = await callTransform(
      plugin,
      `
        import { cva } from 'styled-system/css'
        const badge = cva({ variants: { tone: { quiet: { color: 'gray.500' } } } })
        export const className = (tone) => badge({ tone })
      `,
      join(cwd, 'src/static-composition-dynamic.tsx'),
    )

    expect(result?.code).toContain('cvaMap([tone]')
    await expect(Promise.resolve().then(() => buildEnd?.call({} as never, undefined as never))).resolves.toBeUndefined()
  })

  test('the compiler removes a recipe decision table when cx makes every leaf identical', async () => {
    const plugin = plugins({
      cwd,
      reportSummary: false,
    }).fold
    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
    const buildEnd = typeof plugin.buildEnd === 'function' ? plugin.buildEnd : plugin.buildEnd?.handler

    await buildStart?.call({} as never, {} as never)
    const result = await callTransform(
      plugin,
      `
        import { css, cva, cx } from 'styled-system/css'
        const badge = cva({ variants: { tone: { quiet: { color: 'gray.500' } } } })
        export const className = (tone) => cx(badge({ tone }), css({ color: 'blue.500' }))
      `,
      join(cwd, 'src/static-composition-dynamic-cx.tsx'),
    )

    expect(result?.code).not.toContain('cvaMap(')
    expect(withoutMergeCodes(result?.code)).toContain('=> "c_blue.500"')
    expect(result?.code).toContain('c_blue.500')
    await expect(Promise.resolve().then(() => buildEnd?.call({} as never, undefined as never))).resolves.toBeUndefined()
  })

  // Compaction belongs to the core `hash` option, which applies to every build path rather
  // than only this one. The compiler emits the names the stylesheet is written under, so the
  // two cannot disagree — which is what a second, Vite-only renaming layer kept getting wrong.
  test('static composition emits the atom names the stylesheet uses', async () => {
    const code = await fold(
      {},
      `import { css } from 'styled-system/css'\nexport const className = css({ display: 'flex', color: 'blue.500' })`,
      'src/static-composition-names.tsx',
    )

    expect(code).toContain('d_flex')
    expect(code).toContain('c_blue.500')
  })

  test("keeps cx as a tiny joiner, the plugin's, when external arguments cannot be analyzed", async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
    const buildEnd = typeof plugin.buildEnd === 'function' ? plugin.buildEnd : plugin.buildEnd?.handler

    await buildStart?.call({} as never, {} as never)
    const transformed = await callTransform(
      plugin,
      `import { cx } from 'styled-system/css'\nexport const className = (external) => cx(external, 'selected')`,
      join(cwd, 'src/static-composition-dynamic-cx.tsx'),
    )

    // The call stays as written, and joins with the `cx` the plugin serves for this build's classes
    // rather than the one the module imported, which can be another release's or another config's.
    const code = (transformed as { code: string } | null)?.code
    expect(code).toContain(`export const className = (external) => cx(external, 'selected')`)
    expect(code).toContain(`import { cx } from 'virtual:bamboo/compiled'`)
    expect(code).toMatch(/import \{ cx as __bambooCx_*0 \} from 'styled-system\/css'/)
    await expect(Promise.resolve().then(() => buildEnd?.call({} as never, undefined as never))).resolves.not.toThrow()
  })

  test('static composition rejects a runtime css value', async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
    const buildEnd = typeof plugin.buildEnd === 'function' ? plugin.buildEnd : plugin.buildEnd?.handler

    await buildStart?.call({} as never, {} as never)
    await callTransform(
      plugin,
      `import { css } from 'styled-system/css'\nexport const className = (tone) => css({ color: tone })`,
      join(cwd, 'src/static-composition-leaf.tsx'),
    )

    await expect(Promise.resolve().then(() => buildEnd?.call({} as never, undefined as never))).rejects.toThrow(
      'css() — dynamic',
    )
  })

  test('static composition rejects reflective reads of an inline recipe', async () => {
    const plugin = plugins({ cwd, reportSummary: false }).fold
    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
    const buildEnd = typeof plugin.buildEnd === 'function' ? plugin.buildEnd : plugin.buildEnd?.handler

    await buildStart?.call({} as never, {} as never)
    await callTransform(
      plugin,
      `
        import { cva } from 'styled-system/css'
        const badge = cva({ base: { color: 'red.300' } })
        export const className = badge()
        export const raw = badge.raw()
      `,
      join(cwd, 'src/static-composition-reflective-recipe.tsx'),
    )

    await expect(Promise.resolve().then(() => buildEnd?.call({} as never, undefined as never))).rejects.toThrow(
      'badge — runtime-binding',
    )
  })
})

describe('coverage summary', () => {
  const callBuildEnd = async (plugin: { buildEnd?: unknown }) => {
    const hook = plugin.buildEnd as any
    const handler = typeof hook === 'function' ? hook : hook?.handler
    return handler?.call({} as never, undefined as never)
  }

  test('is on by default and off when asked', () => {
    // The option exists so a build can opt out; the default is on, because without it
    // there is no signal that the transform did anything at all.
    expect(() => bamboocss()).not.toThrow()
    expect(() => bamboocss({ reportSummary: false })).not.toThrow()
  })

  test('says nothing before any module is transformed', async () => {
    await expect(callBuildEnd(plugins().fold)).resolves.toBeUndefined()
  })

  test('says nothing when no module was transformed', async () => {
    // A build that folded nothing and declined nothing has no coverage to report, and a
    // "0/0" line would be noise in every project not using the transform.
    await expect(callBuildEnd(plugins().fold)).resolves.toBeUndefined()
  })

  /**
   * `vite build --watch` reuses one plugin instance across rebuilds, so per-file results that
   * are never cleared describe every build since the first rather than the bundle just
   * written.
   *
   * Needs a real config, since a file is only recorded once a module actually folds —
   * `sandbox/codegen` has one. Without it this would pass whether or not the reset exists,
   * because a failed context records nothing either way.
   */
  test('counts are reset per build, so a watch rebuild reports only itself', async () => {
    const cwd = join(dirname(fileURLToPath(import.meta.url)), '../../../sandbox/codegen')
    const plugin = plugins({ cwd }).fold

    const logged: string[] = []
    const info = logger.info
    ;(logger as { info: typeof logger.info }).info = (_type: string, message: string) => {
      logged.push(message)
    }

    const buildStart = typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler

    try {
      await buildStart?.call({} as never, {} as never)
      const folded = await callTransform(plugin, SOURCE, join(cwd, 'src/watch-a.tsx'))
      await callBuildEnd(plugin)

      // The summary only reports when something was counted, so this is what makes the
      // second half meaningful.
      expect(folded).not.toBeNull()
      expect(logged).toHaveLength(1)

      // A second build that transformed nothing must have nothing to report.
      await buildStart?.call({} as never, {} as never)
      await callBuildEnd(plugin)

      expect(logged).toHaveLength(1)
    } finally {
      ;(logger as { info: typeof logger.info }).info = info
    }
  })

  /**
   * The summary still prints in dev, even for a project that configures `builder`.
   *
   * A build defers the summary until every environment of the run has compiled, so a client
   * and an SSR bundle produce one line rather than a partial and a total. Dev satisfies that
   * gate's premise in name only: a resolved config always lists both `client` and `ssr`, so
   * configuring `builder` announces two environments — while the dev server starts `buildStart`
   * and `buildEnd` for the client alone. The remaining environment is one that was never going
   * to start, and waiting for it stopped the summary printing at all, for exactly the framework
   * projects that configure `builder`.
   */
  test('the summary is not deferred in dev, where only one environment ever starts', async () => {
    const cwd = join(dirname(fileURLToPath(import.meta.url)), '../../../sandbox/codegen')
    // Both halves of one `bamboocss()` call, so they share the session the gate reads.
    const { css, fold } = plugins({ cwd })

    const logged: string[] = []
    const info = logger.info
    ;(logger as { info: typeof logger.info }).info = (_type: string, message: string) => {
      logged.push(message)
    }

    const hook = <T>(h: T | { handler: T } | undefined): T | undefined =>
      typeof h === 'function' ? h : (h as { handler: T } | undefined)?.handler

    try {
      // A dev server's resolved config: `builder` configured, and both environments listed —
      // which is what Vite always resolves, in serve as well as build.
      await hook(css.configResolved)?.call(
        {} as never,
        {
          command: 'serve',
          build: { sourcemap: false },
          builder: {},
          environments: { client: {}, ssr: {} },
        } as never,
      )
      await hook(fold.configResolved)?.call({} as never, { command: 'serve' } as never)

      // Only the client ever starts: `perEnvironmentStartEndDuringDev` is off by default.
      await hook(fold.buildStart)?.call({ environment: { name: 'client' } } as never, {} as never)
      const folded = await callTransform(fold, SOURCE, join(cwd, 'src/dev-summary.tsx'))
      await callBuildEnd(fold)

      expect(folded).not.toBeNull()
      expect(logged, 'dev still reports coverage').toHaveLength(1)
    } finally {
      ;(logger as { info: typeof logger.info }).info = info
    }
  })

  /** Runs one module through a fresh compiler and returns what it logged, and how `buildEnd` ended. */
  const summarize = async (source: string, file: string) => {
    const cwd = join(dirname(fileURLToPath(import.meta.url)), '../../../sandbox/codegen')
    const plugin = plugins({ cwd }).fold
    const logged: string[] = []
    const info = logger.info
    ;(logger as { info: typeof logger.info }).info = (_type: string, message: string) => {
      logged.push(message)
    }
    try {
      await hookOf(plugin.buildStart)?.call({} as never, {} as never)
      await callTransform(plugin, source, join(cwd, 'src', file))
      const ended = await callBuildEnd(plugin).then(
        () => 'ended',
        (error: Error) => error.message,
      )
      return { logged, ended }
    } finally {
      ;(logger as { info: typeof logger.info }).info = info
    }
  }

  /**
   * The summary counts calls in the source, and none of these three is a call left uncompiled.
   * Counted as declined against a share compiled, they made the docs site, which compiles every
   * call it can, report "Compiled 208/237 (88%)".
   *
   * `both` compiles its two `css()` calls with the `cx()` around them, and `nested` its
   * `token.value()` with the `css()` around it: six calls compiled in all, counting the `css()`
   * in `forwarded`, whose `cx()` is left to join a class nothing here can read at runtime.
   * `render` calls a parameter that only shares a name, which is nobody's call to count.
   */
  test('counts a call compiled with the one around it, leaves out a function that only shares a name, and names a cx() join apart', async () => {
    const { logged, ended } = await summarize(
      `import { css, cx } from 'styled-system/css'\n` +
        `import { token } from 'styled-system/tokens'\n` +
        `export const both = cx(css({ color: 'red.300' }), css({ margin: '1' }))\n` +
        `export const nested = css({ zIndex: token.value('zIndex.modal') })\n` +
        `export const forwarded = (className) => cx(className, css({ padding: '2' }))\n` +
        `export function render(css) {\n  return css({ color: 'red.300' })\n}\n`,
      'summary-kinds.tsx',
    )

    expect(ended).toBe('ended')
    expect(logged).toEqual([
      'Compiled 6 calls across 1/1 files; 1 cx() call joins classes at runtime: opaque-composition=1',
    ])
  })

  test('says nothing when the only call is a function of the same name', async () => {
    // Analyzed for the import, with nothing of Bamboo's called: this printed
    // "Compiled 0/1 (0%) across 0/1 files — declined: not-imported=1".
    const { logged, ended } = await summarize(
      `import { css } from 'styled-system/css'\nexport function render(css) {\n  return css({ color: 'red.300' })\n}\n`,
      'summary-stranger.tsx',
    )

    expect(ended).toBe('ended')
    expect(logged).toEqual([])
  })

  // What the summary leaves out rests on this: a call the compiler declined fails the build
  // before the summary prints, so nothing the summary counts can be one.
  test('a declined call fails the build before the summary prints', async () => {
    const { logged, ended } = await summarize(
      `import { css } from 'styled-system/css'\nexport const fine = css({ color: 'red.300' })\nexport const sized = (h) => css({ height: h })\n`,
      'summary-declined.tsx',
    )

    expect(ended).toContain('1 call(s) could not be compiled')
    expect(logged).toEqual([])
  })
})
