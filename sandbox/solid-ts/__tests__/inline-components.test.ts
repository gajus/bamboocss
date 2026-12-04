import { rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import bamboocss from '@bamboocss/vite'
import solid from '@solidjs/vite-plugin'
import { Window } from 'happy-dom'
import { build, type Rollup } from 'vite'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

/**
 * Components written out where they are used, through Solid's own compiler: the page renders the
 * same on the server, and updates the same in the browser as a signal changes, with them written
 * out and kept. Each `Tab` is given props that call a signal, which Solid compiles to getters read
 * where the component reads them; each `Badge` is handed to `<Show>` and `<For>`; `Chip` splits its
 * props with `splitVariantProps`, which copies their getters, and is given a variant and an
 * attribute that call a signal, and a child that is a string: happy-dom makes no text node for
 * the number 0, which Solid sets as `textContent`, and then has none to update; and `Label`
 * destructures what it reads reactively, so it reads it once and is kept.
 * @see BambooVitePluginOptions.inlineComponents
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const files = {
  components: join(root, 'src/__inline-components.tsx'),
  page: join(root, 'src/__inline-page.tsx'),
  server: join(root, 'src/__inline-server.tsx'),
  client: join(root, 'src/__inline-client.tsx'),
}

beforeAll(() => {
  writeFileSync(
    files.components,
    `import { css, cva, cx } from '../styled-system/css'
const chip = cva({ base: { display: 'inline-block' }, variants: { tone: { even: { color: 'green' }, odd: { color: 'purple' } } } })
export const Tab = (props) => (
  <li role="presentation" class={css({ display: 'block', margin: '[16.16px]' })}>
    <button type="button" role="tab" disabled={props.disabled} aria-selected={props.isActive ? 'true' : 'false'} tabindex={props.isActive ? 0 : -1} class={cx(css({ borderStyle: 'none' }), props.isActive ? css({ color: 'red' }) : css({ color: 'blue' }))}>
      {props.children}
    </button>
  </li>
)
export const Badge = (props) => <span class={css({ fontWeight: 'bold' })}>{props.children}</span>
export const Label = ({ title, children }) => <em title={title} class={css({ fontStyle: 'italic' })}>{children}</em>
export const Chip = (props) => {
  const [variants, rest] = chip.splitVariantProps(props)
  return <b {...rest} class={cx(chip(variants), props.class)} />
}
`,
  )
  writeFileSync(
    files.page,
    `import 'virtual:bamboo.css'
import { For, Show } from 'solid-js'
import { css } from '../styled-system/css'
import { Badge, Chip, Label, Tab } from './__inline-components'
const LABELS = ['Overview', 'Specs', 'Q&A']
const isDisabled = (n, t) => t === 2 && n % 2 === 0
export const Page = (props) => (
  <main>
    <ul role="tablist" class={css({ display: 'flex' })}>
      {Array.from({ length: 3 }, (_, t) => (
        <Tab isActive={t === props.i() % 3} disabled={isDisabled(props.i(), t)}>
          {LABELS[t]}
        </Tab>
      ))}
    </ul>
    <Show when={props.i() % 2 === 0} fallback={<Badge>odd {props.i()}</Badge>}>
      <For each={LABELS.slice(0, (props.i() % 3) + 1)}>{(label) => <Badge>{label}</Badge>}</For>
    </Show>
    <Label title={\`#\${props.i()}\`}>{props.i()}</Label>
    <Chip tone={props.i() % 2 === 0 ? 'even' : 'odd'} title={\`chip \${props.i()}\`}>{\`#\${props.i()}\`}</Chip>
  </main>
)
`,
  )
  writeFileSync(
    files.server,
    `import { renderToString } from '@solidjs/web'
import { Page } from './__inline-page'
export const render = (n) => renderToString(() => <Page i={() => n} />)
`,
  )
  writeFileSync(
    files.client,
    `import { render } from '@solidjs/web'
import { createSignal, flush } from 'solid-js'
import { Page } from './__inline-page'
export const mount = (container) => {
  const [i, setI] = createSignal(0)
  const dispose = render(() => <Page i={i} />, container)
  return {
    set: (n) => {
      setI(n)
      flush()
    },
    dispose,
  }
}
`,
  )
})

afterAll(() => {
  for (const file of Object.values(files)) rmSync(file, { force: true })
})

/** The page built by Solid's plugin after `bamboocss()`, for the server or, bundled whole, the browser. */
const bundle = async (entry: string, ssr: boolean, inlineComponents: boolean) => {
  const result = (await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [bamboocss({ cwd: root, reportSummary: false, inlineComponents }), solid({ ssr })],
    build: ssr
      ? { write: false, minify: false, ssr: entry, rollupOptions: { output: { format: 'es' } } }
      : { write: false, minify: false, lib: { entry, formats: ['es'], fileName: 'client' } },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[]
  const { output } = Array.isArray(result) ? result[0]! : result
  return output.map((file) => ('code' in file ? file.code : '')).join('\n')
}

const sandboxRequire = createRequire(join(root, 'package.json'))

/** A data: URL resolves no bare specifier: Solid is the sandbox's, its server build where Node resolves one. */
const load = async (js: string) => {
  const linked = js.replace(
    /(from\s*|import\s*)(["'])((?:solid-js|@solidjs\/web)(?:\/[\w-]+)?)\2/g,
    (_, keyword: string, quote: string, specifier: string) =>
      `${keyword}${quote}${pathToFileURL(sandboxRequire.resolve(specifier)).href}${quote}`,
  )
  return (await import(`data:text/javascript;base64,${Buffer.from(linked).toString('base64')}`)) as Record<
    string,
    unknown
  >
}

const unclassed = (markup: string) => markup.replaceAll(/ class="[^"]*"/g, '')

/**
 * And without Solid's hydration keys and markers, which a component's boundaries place: each build
 * hydrates the markup it rendered itself, and an element written out where a component was
 * inserted needs no marker to insert it at.
 */
const unmarked = (markup: string) =>
  unclassed(markup)
    .replaceAll(/ _hk=\w+/g, '')
    .replaceAll(/<!--.*?-->/g, '')

test('on the server, the page renders the same with its components written out', async () => {
  const written = await bundle(files.server, true, true)
  const kept = await bundle(files.server, true, false)
  // Nothing renders `Tab`, `Badge` or `Chip` any more; `Label` reads what it destructures once, and is kept.
  expect(written).not.toMatch(/\b(Tab|Badge|Chip)\b/)
  expect(written).toMatch(/\bLabel\b/)
  expect(kept).toMatch(/\bTab\b/)
  const pages = async (js: string) => {
    const { render } = (await load(js)) as { render: (n: number) => string }
    return [0, 1, 2, 3].map((n) => unmarked(render(n)))
  }
  const rendered = await pages(written)
  expect(rendered).toEqual(await pages(kept))
  expect(rendered[1]).toContain('aria-selected="true" tabindex="0">Specs')
  expect(rendered[1]).toContain('<span>odd 1</span>')
  expect(rendered[1]).toContain('<b title="chip 1">#1</b>')
}, 120_000)

test('in the browser, it updates as the signal changes, as the components did', async () => {
  const written = await bundle(files.client, false, true)
  const kept = await bundle(files.client, false, false)
  expect(written).not.toMatch(/\b(Tab|Badge|Chip)\b/)
  const window = new Window()
  const saved = { window: globalThis.window, document: globalThis.document }
  Object.assign(globalThis, { window, document: window.document })
  try {
    const updates = async (js: string) => {
      const { mount } = (await load(js)) as {
        mount: (container: unknown) => { set: (n: number) => void; dispose: () => void }
      }
      const container = window.document.createElement('div')
      window.document.body.appendChild(container)
      // What Solid's development build says of the page, such as a read it does not track.
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      try {
        const page = mount(container)
        const seen: string[] = []
        const chips: string[] = []
        for (const n of [0, 1, 2, 3, 0]) {
          page.set(n)
          seen.push(unmarked(container.innerHTML))
          chips.push(container.querySelector('b')!.className)
        }
        page.dispose()
        const said = [...warn.mock.calls, ...error.mock.calls].map((args) => args.map(String).join(' '))
        // Whether the chip's class is the one it had first, which its variant decides.
        return { seen, said, toned: chips.map((name) => name === chips[0]) }
      } finally {
        warn.mockRestore()
        error.mockRestore()
      }
    }
    const page = await updates(written)
    expect(page).toEqual(await updates(kept))
    // It did update: the active tab moved, and the fallback came and went.
    expect(page.seen[1]).toContain('aria-selected="true" tabindex="0">Specs')
    expect(page.seen[1]).toContain('<span>odd 1</span>')
    expect(page.seen[2]).not.toContain('odd')
    // `Label` reads what it destructures once, and still shows the first title.
    expect(page.seen[3]).toContain('<em title="#0">')
    // The chip's attribute and its variant's class follow the signal.
    expect(page.seen[3]).toContain('<b title="chip 3">#3</b>')
    expect(page.toned).toEqual([true, false, true, false, true])
  } finally {
    Object.assign(globalThis, saved)
    await window.happyDOM.close()
  }
}, 120_000)
