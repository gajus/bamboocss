import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bench, describe } from 'vitest'
import type { NativeRenderGraph, NativeRenderGraphOptions } from '../index'

/**
 * What a production build pays, once, to count how many times a page runs each function of the
 * project (`render.rs`). Cold, it reads and parses every module of the inventory; warm, as a watch
 * rebuild finds them, it reads and hashes them and parses none.
 *
 * The project: 200 pages, each rendering a list of its own items and four of 100 shared components,
 * which render one another, as an app's pages do. 1,400 modules, on disk where the graph reads them.
 */
const require = createRequire(import.meta.url)
const native = require('../index.cjs') as {
  renderGraph(files: string[], options: NativeRenderGraphOptions): NativeRenderGraph
  __poisonCaches(): void
}

const root = mkdtempSync(join(tmpdir(), 'bamboo-render-graph-bench-'))
const files: string[] = []
const write = (path: string, source: string) => {
  const file = join(root, path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, source)
  files.push(file)
}
const head = `import { css } from 'styled-system/css'\n`
for (let index = 0; index < 100; index++) {
  const next = (index + 1) % 100
  write(
    `src/components/C${index}.tsx`,
    `${head}import { C${next} } from './C${next}'
export function C${index}({ depth = 0 }: { depth?: number }) {
  return <div className={css({ padding: '${index % 8}' })}>{depth < 2 ? <C${next} depth={depth + 1} /> : null}</div>
}\n`,
  )
}
for (let index = 0; index < 200; index++) {
  for (let item = 0; item < 5; item++) {
    write(
      `src/pages/p${index}/Item${item}.tsx`,
      `${head}export const Item${item} = ({ label }: { label: string }) => <li className={css({ color: 'red.${item}00' })}>{label}</li>\n`,
    )
  }
  const shared = [0, 1, 2, 3].map((offset) => (index * 7 + offset * 13) % 100)
  write(
    `src/pages/p${index}/Page.tsx`,
    `${head}${shared.map((c) => `import { C${c} } from '../../components/C${c}'`).join('\n')}
${[0, 1, 2, 3, 4].map((item) => `import { Item${item} } from './Item${item}'`).join('\n')}
export default function Page({ items }: { items: string[] }) {
  return (
    <main className={css({ display: 'grid' })}>
      ${shared.map((c) => `<C${c} />`).join('\n      ')}
      <ul>{items.map((label) => <Item0 key={label} label={label} />)}</ul>
      <Item1 label="a" /><Item2 label="b" /><Item3 label="c" /><Item4 label="d" />
    </main>
  )
}\n`,
  )
}
const options: NativeRenderGraphOptions = { cwd: root, paths: [], packages: [] }

describe('render graph', () => {
  bench(
    'cold: read and parse 1,400 modules',
    () => {
      native.__poisonCaches()
      native.renderGraph(files, options)
    },
    { warmupIterations: 3, time: 3000 },
  )

  bench(
    'warm: read and hash 1,400 modules',
    () => {
      native.renderGraph(files, options)
    },
    { warmupIterations: 3, time: 3000 },
  )
})
