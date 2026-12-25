// @vitest-environment node
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bamboocss from '@bamboocss/vite'
import { build, createBuilder, type InlineConfig, type Rollup } from 'vite'
import { build as build8, createBuilder as createBuilder8 } from 'vite8'
import { expect, onTestFinished, test, vi } from 'vitest'

type Output = Array<Rollup.OutputChunk | Rollup.OutputAsset>

/**
 * `vite build`'s shape: one environment, which `buildApp` announces. Only such a run drops the rules
 * of an export the bundler removed; a `build()` call announces nothing, and another sharing its
 * plugins may render what it removed.
 */
const buildApp = async (create: typeof createBuilder, config: InlineConfig): Promise<Output> => {
  let bundle: Rollup.OutputBundle | undefined
  const capture = {
    name: 'capture-bundle',
    generateBundle: {
      order: 'post' as const,
      handler(_: unknown, output: Rollup.OutputBundle) {
        bundle = output
      },
    },
  }
  const builder = await create({ ...config, plugins: [...(config.plugins ?? []), capture] }, null)
  await builder.buildApp()
  return Object.values(bundle!)
}

const temporaryRoot = () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-exports-')))
  onTestFinished(() => {
    vi.unstubAllGlobals()
    rmSync(root, { recursive: true, force: true })
  })
  return root
}

// Exercise the tree shaker as well as the fold. A module can lose its last
// style reader without losing its own side effects or a sibling's runtime join.
for (const [version, create, run] of [
  [7, createBuilder, build],
  [8, createBuilder8 as unknown as typeof createBuilder, build8 as unknown as typeof build],
] as const) {
  test(`Vite ${version} keeps only live exported styles and the rules their joins need`, async () => {
    const root = temporaryRoot()
    const write = (file: string, source: string) => writeFileSync(join(root, file), source)
    write('bamboo.config.mjs', `export default { include: ['./*.ts', './*.tsx'], preflight: false, hash: false }`)
    const css = `import { css } from './styled-system/css'\n`
    write(
      'styles.ts',
      css +
        `
      export const unused = css({ width: '[123.91px]', height: '[456.91px]' })
      export const card = css({ width: '[123.92px]', height: '[456.92px]' })
      export const base = css({ width: '[123.93px]', height: '[456.93px]' })
    `,
    )
    write(
      'barrel.ts',
      `export { card as tile, base } from './styles'
      globalThis.loadedStyles = true`,
    )
    write(
      'active.ts',
      css +
        `
      export const live = css({ width: '[123.94px]', height: '[456.94px]' })
      export const sibling = css({ width: '[123.97px]', height: '[456.97px]' })
    `,
    )
    write(
      'entry.tsx',
      `/** @jsx h */
      import 'virtual:bamboo.css'
      import { css, cva, cx } from './styled-system/css'
      import { tile, base } from './barrel'
      import { live } from './active'
      const h = (_, props) => props.className
      const tones = { quiet: css({ width: '[120.12px]', height: '[210.12px]' }), loud: css({ width: '[120.13px]', height: '[210.13px]' }) }
      const badge = cva({ base: { height: '[210.15px]' }, variants: {
        loud: { true: { width: '[120.15px]' } },
        big: { true: { width: '[120.14px]' } }
      } })
      export const byKey = (key) => <i className={cx(tones[key], css({ width: '[120.16px]' }))} />
      export const byRecipe = (loud, big) => <i className={badge({ loud, big })} />
      const styles = {
        local: css({ width: '[123.98px]', height: '[456.98px]' }),
        wider: css({ width: '[123.95px]' }),
      } as const
      export const local = () => <div className={styles.local} />
      export const element = () => <div className={tile} />
      export const alsoMerged = () => <div className={live} />
      export const composed = () => <div className={cx(base, styles.wider)} />
      export const override = css({ width: '[123.96px]' })
      const join = (a, b) => cx(a, b)
      export const merge = (extra) => join(live, extra)
    `,
    )
    const output = await buildApp(create, {
      root,
      configFile: false,
      logLevel: 'silent',
      ...(version === 8 ? { oxc: { jsx: { runtime: 'classic' as const, pragma: 'h' } } } : {}),
      css: { postcss: { plugins: [] } },
      plugins: [bamboocss({ cwd: root, reportSummary: false })] as never,
      build: {
        write: false,
        minify: false,
        lib: { entry: join(root, 'entry.tsx'), formats: ['es'], fileName: 'entry' },
      },
    })
    const sheet = output.map((part) => (part.type === 'asset' ? part.source : '')).join('')
    const js = output.map((part) => (part.type === 'chunk' ? part.code : '')).join('')
    expect(js).not.toMatch(/__bambooCompounds|cxCompound/)
    vi.stubGlobal('loadedStyles', false)
    const entry = (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)) as {
      byKey(key: string): string
      byRecipe(loud: boolean, big: boolean): string
      element(): string
      local(): string
      alsoMerged(): string
      composed(): string
      merge(extra: string): string
      override: string
    }
    expect(Reflect.get(globalThis, 'loadedStyles')).toBe(true)
    for (const value of [entry.element(), entry.local(), entry.composed(), entry.alsoMerged()]) {
      expect(value.split(' ')).toHaveLength(2)
    }
    for (const value of [
      entry.element(),
      entry.local(),
      entry.composed(),
      entry.alsoMerged(),
      entry.byKey('quiet'),
      entry.byKey('loud'),
      entry.byKey('missing'),
      entry.byRecipe(true, true),
      entry.byRecipe(true, false),
      entry.byRecipe(false, false),
    ]) {
      for (const name of value.split(' ')) {
        expect(sheet).toContain(`.${name.replaceAll(/[^\w-]/g, (c) => '\\' + c)}`)
      }
    }
    expect(entry.byRecipe(true, true).split(' ')).toHaveLength(3)
    expect(entry.byRecipe(true, true).split(' ').at(-1)).toBe(entry.byRecipe(false, true).split(' ').at(-1))
    expect(entry.byRecipe(true, true)).not.toBe(entry.byRecipe(true, false))
    expect(entry.byKey('quiet')).not.toBe(entry.byKey('loud'))
    expect(sheet).not.toContain('123.91px')
    expect(sheet).not.toContain('456.91px')
    expect(sheet).not.toContain('123.93px')
    expect(sheet).not.toContain('123.97px')
    expect(sheet).toContain('456.93px')
    const live = entry.alsoMerged()
    expect(entry.merge('')).toBe(live)
    const merged = entry.merge(entry.override).split(' ')
    expect(merged).toHaveLength(2)
    expect(merged).toContain(entry.override)
    for (const atom of merged) expect(sheet).toContain(`.${atom.replaceAll(/[^\w-]/g, (c) => '\\' + c)}`)
  }, 60_000)

  test(`Vite ${version} drops a local style with the last function reading it`, async () => {
    const root = temporaryRoot()
    const write = (file: string, source: string) => writeFileSync(join(root, file), source)
    write('bamboo.config.mjs', `export default { include: ['./*.ts'], preflight: false, hash: false }`)
    write(
      'buttons.ts',
      `import { css, cx } from './styled-system/css'
      const dropped = css({ width: '[123.71px]', height: '[456.71px]' })
      const kept = css({ width: '[123.72px]', height: '[456.72px]' })
      export const unused = (extra) => cx(dropped, extra)
      export const used = (extra) => cx(kept, extra)`,
    )
    write('entry.ts', `import 'virtual:bamboo.css'\nexport { used } from './buttons'`)
    const output = await buildApp(create, {
      root,
      configFile: false,
      logLevel: 'silent',
      css: { postcss: { plugins: [] } },
      plugins: [bamboocss({ cwd: root, reportSummary: false })] as never,
      build: {
        write: false,
        minify: false,
        lib: { entry: join(root, 'entry.ts'), formats: ['es'], fileName: 'entry' },
      },
    })
    const js = output.map((part) => (part.type === 'chunk' ? part.code : '')).join('')
    expect(js).not.toContain('unused')
    const entry = (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)) as {
      used(extra: string): string
    }
    const kept = entry.used('')
    expect(kept.split(' ')).toHaveLength(2)
    const [overridden, other] = kept.split(' ')
    const override = overridden!.replace(/:.*/, ':v_override')
    expect(entry.used(override).split(' ').sort()).toEqual([other, override].sort())
    const sheet = output.map((part) => (part.type === 'asset' ? String(part.source) : '')).join('')
    expect(sheet).toContain('123.72px')
    expect(sheet).toContain('456.72px')
    expect(sheet).not.toContain('123.71px')
    expect(sheet).not.toContain('456.71px')
  }, 60_000)

  test.each(['', 'ui'])(
    `Vite ${version} keeps a rule only for a class the emitted chunks still write, prefix %j`,
    async (prefix) => {
      const root = temporaryRoot()
      const write = (file: string, source: string) => writeFileSync(join(root, file), source)
      write(
        'bamboo.config.mjs',
        `export default { include: ['./*.ts', './*.tsx'], preflight: false, hash: false, prefix: ${JSON.stringify(prefix)} }`,
      )
      write(
        'later.ts',
        `import { css } from './styled-system/css'
      export const later = css({ width: '[123.51px]' })`,
      )
      write(
        'box.tsx',
        `import { css, cx } from './styled-system/css'
      const box = css({ width: '[123.61px]', height: '[456.61px]' })
      export const Box = ({ className, children }) => <div className={cx(box, className)}>{children}</div>`,
      )
      write(
        'entry.tsx',
        `import 'virtual:bamboo.css'
      import { Box } from './box'
      export const Page = () => <main><Box>Save</Box></main>
      export const lazy = () => import('./later').then((module) => module.later)`,
      )
      const output = await buildApp(create, {
        root,
        configFile: false,
        logLevel: 'silent',
        css: { postcss: { plugins: [] } },
        plugins: [bamboocss({ cwd: root, reportSummary: false })] as never,
        build: {
          write: false,
          minify: false,
          lib: { entry: join(root, 'entry.tsx'), formats: ['es'], fileName: 'entry' },
          rollupOptions: { external: [/^react/] },
        },
      })
      const chunks = output.filter((part): part is Rollup.OutputChunk => part.type === 'chunk')
      expect(chunks).toHaveLength(2)
      const js = chunks.find((chunk) => chunk.isEntry)!.code
      expect(js).not.toMatch(/\bBox\b|cxCompound\(/)
      const [, className] = /\(\s*"div",\s*\{\s*className:\s*"([^"]+)"/.exec(js) ?? []
      const atoms = className!.split(' ')
      expect(atoms).toHaveLength(2)
      for (const atom of atoms) expect(atom.startsWith(prefix ? prefix + '-_' : '_')).toBe(true)
      const sheet = output.map((part) => (part.type === 'asset' ? String(part.source) : '')).join('')
      const selectorsSetting = (value: string) =>
        [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
          .filter(([, , body]) => body!.includes(value))
          .flatMap(([, selector]) => selector!.split(',').map((part) => part.trim()))
      const selectors = [...selectorsSetting('123.61px'), ...selectorsSetting('456.61px')]
      expect(selectors.sort()).toEqual(atoms.map((name) => '.' + name.replaceAll(/[^\w-]/g, (c) => '\\' + c)).sort())
      expect(selectorsSetting('123.51px')).toHaveLength(1)
    },
    60_000,
  )

  // A framework building its client and then its server with `build()`, sharing one plugin instance,
  // as Nuxt 4 does: the first announces nothing, so it keeps the rules of every export. The second
  // may render one the first removed, and failed the build where the first had dropped them. A
  // client writing an SSR manifest has its server built apart, where no guard sees what it renders.
  for (const [shape, second] of [
    ['a second build() sharing its plugins', 'ssr'],
    ['a vite build writing an SSR manifest', 'manifest'],
  ] as const) {
    test(`Vite ${version} keeps every export's rules for ${shape}`, async () => {
      const root = temporaryRoot()
      const write = (file: string, source: string) => writeFileSync(join(root, file), source)
      write('bamboo.config.mjs', `export default { include: ['./*.ts', './*.tsx'], preflight: false, hash: false }`)
      write(
        'styles.ts',
        `import { css, cx } from './styled-system/css'
        const joined = css({ width: '[123.83px]', height: '[456.83px]' })
        export const unused = css({ width: '[123.81px]', height: '[456.81px]' })
        export const card = css({ width: '[123.82px]', height: '[456.82px]' })
        export const join = (extra) => cx(joined, extra)`,
      )
      write(
        'entry.tsx',
        `/** @jsx h */
        import 'virtual:bamboo.css'
        import { card } from './styles'
        const h = (_, props) => props.className
        export const element = () => <div className={card} />`,
      )
      write('server.ts', `export const render = () => 'server'`)
      const plugins = [bamboocss({ cwd: root, reportSummary: false })] as never
      const config = (entry: string, ssr: boolean): InlineConfig => ({
        root,
        configFile: false,
        logLevel: 'silent',
        ...(version === 8 ? { oxc: { jsx: { runtime: 'classic' as const, pragma: 'h' } } } : {}),
        css: { postcss: { plugins: [] } },
        plugins,
        build: {
          write: false,
          minify: false,
          ssr: ssr ? join(root, entry) : undefined,
          ssrManifest: second === 'manifest' && !ssr,
          rollupOptions: { input: join(root, entry), preserveEntrySignatures: 'exports-only' },
        },
      })
      const client =
        second === 'manifest'
          ? await buildApp(create, config('entry.tsx', false))
          : ((await run(config('entry.tsx', false))) as Rollup.RollupOutput).output
      const sheet = client.map((part) => (part.type === 'asset' ? String(part.source) : '')).join('')
      expect(sheet).toContain('123.81px')
      expect(sheet).toContain('456.82px')
      // Nor does it drop what only removed code wrote: the server may still write it.
      expect(sheet).toContain('123.83px')
      expect(sheet).toContain('456.83px')
      if (second === 'ssr') await expect(run(config('server.ts', true))).resolves.toBeDefined()
    }, 60_000)
  }
}
