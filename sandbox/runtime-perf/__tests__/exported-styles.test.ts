// @vitest-environment node
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bamboocss from '@bamboocss/vite'
import { build, type Rollup } from 'vite'
import { build as build8 } from 'vite8'
import { expect, onTestFinished, test, vi } from 'vitest'

// Exercise the tree shaker as well as the fold. A module can lose its last
// style reader without losing its own side effects or a sibling's runtime join.
for (const [version, run] of [
  [7, build],
  [8, build8],
] as const) {
  test(`Vite ${version} keeps only live export registrations and the rules their joins need`, async () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-exports-')))
    onTestFinished(() => {
      vi.unstubAllGlobals()
      rmSync(root, { recursive: true, force: true })
    })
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
      const size = cva({ variants: { big: { true: { width: '[120.14px]' } } } })
      const badge = cva({ base: { height: '[210.15px]' }, variants: { loud: { true: { width: '[120.15px]' } } } })
      export const byKey = (key) => <i className={cx(tones[key], css({ width: '[120.16px]' }))} />
      export const byRecipe = (loud, big) => <i className={cx(badge({ loud }), size({ big }))} />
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
    const result = (await run({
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
    })) as Rollup.RollupOutput[]
    const output = result[0]!.output
    const sheet = output.map((part) => (part.type === 'asset' ? part.source : '')).join('')
    const js = output.map((part) => (part.type === 'chunk' ? part.code : '')).join('')
    const registered = new Map<string, string[]>()
    vi.stubGlobal('__bambooCompounds', registered)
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
    expect(registered.size).toBe(1)
    for (const name of [entry.element(), entry.local(), entry.composed()]) {
      expect(registered.has(name)).toBe(false)
      expect(sheet).toContain(`.${name}`)
    }
    for (const value of [
      entry.byKey('quiet'),
      entry.byKey('loud'),
      entry.byKey('missing'),
      entry.byRecipe(true, true),
      entry.byRecipe(true, false),
      entry.byRecipe(false, false),
    ]) {
      for (const name of value.split(' ')) {
        expect(registered.has(name)).toBe(false)
        expect(sheet).toContain(`.${name.replaceAll(/[^\w-]/g, (c) => '\\' + c)}`)
      }
    }
    expect(entry.byRecipe(true, true)).toBe(entry.byRecipe(false, true))
    expect(entry.byRecipe(true, true)).not.toBe(entry.byRecipe(true, false))
    expect(entry.byKey('quiet')).not.toBe(entry.byKey('loud'))
    expect(sheet).not.toContain('123.91px')
    expect(sheet).not.toContain('456.91px')
    expect(sheet).not.toContain('123.93px')
    expect(sheet).not.toContain('123.97px')
    expect(sheet).toContain('456.93px')
    const [live] = registered.keys()
    expect(entry.alsoMerged()).toBe(live)
    expect(entry.merge('')).toBe(live)
    const merged = entry.merge(entry.override).split(' ')
    expect(merged).toHaveLength(2)
    expect(merged).toContain(entry.override)
    for (const atom of merged) expect(sheet).toContain(`.${atom.replaceAll(/[^\w-]/g, (c) => '\\' + c)}`)
  }, 60_000)
}
