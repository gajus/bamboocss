// @vitest-environment node
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { logger } from '@bamboocss/logger'
import { codegen, loadConfigAndCreateContext } from '@bamboocss/node'
import { createBuilder } from 'vite'
import { expect, test, vi } from 'vitest'
import { bamboocss } from '../src/plugin'

test('only pages using a shared child selector link it, and the report identifies the ones left in the entry', async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-selector-report-')))
  const info = vi.spyOn(logger, 'info').mockImplementation(() => {})
  try {
    const write = (file: string, text: string) => writeFileSync(join(root, file), text)
    mkdirSync(join(root, 'src'))
    write('bamboo.config.mjs', "export default { include: ['src/**/*.ts'], outdir: 'styled-system', preflight: false }")
    write(
      'src/core.ts',
      `import 'virtual:bamboo.css'
import { css } from '../styled-system/css'
console.log(css({ '& > :first-child': { height: '[13px]' }, '& > :is(td, th)': { top: '[31px]' } }))`,
    )
    const pages = ['a', 'b', 'c']
    for (const name of pages) {
      write(name + '.html', `<script type="module" src="/src/${name}.ts"></script>`)
      write(
        'src/' + name + '.ts',
        `import './core'
import { css } from '../styled-system/css'
console.log('${name}', ${name === 'c' ? 'null' : "css({ '& > *': { width: '[37px]' } })"})`,
      )
    }
    await codegen(await loadConfigAndCreateContext({ cwd: root }))
    const read = (file: string) => readFileSync(join(root, 'dist', file), 'utf8')
    const linked = (name: string) =>
      [...read(name + '.html').matchAll(/href="([^"]+\.css)"/g)].map((m) => read(m[1]!)).join('\n')
    for (const enabled of [false, true]) {
      info.mockClear()
      const builder = await createBuilder({
        root,
        configFile: false,
        logLevel: 'silent',
        css: { postcss: { plugins: [] } },
        plugins: [bamboocss({ cwd: root, reportSummary: false, ...(enabled && { reportSelectors: true }) })],
        build: { rollupOptions: { input: pages.map((name) => join(root, name + '.html')) } },
      })
      await builder.buildApp()
      expect(linked('a')).toContain('37px')
      expect(linked('b')).toContain('37px')
      expect(linked('c')).not.toContain('37px')
      expect(linked('c')).toContain('13px')
      expect(linked('c')).not.toContain(':is(td')
      expect(linked('c')).toMatch(/>td,.*>th\{top:31px/)
      const reports = info.mock.calls.filter(([tag]) => tag === 'vite:selectors')
      expect(reports).toHaveLength(enabled ? 1 : 0)
      if (enabled)
        expect(reports[0]![1]).toMatch(/1 universal or positional .*\n +1 +src\/core.ts:3:\d+ .*:first-child/)
    }
  } finally {
    info.mockRestore()
    rmSync(root, { recursive: true, force: true })
  }
}, 120_000)
