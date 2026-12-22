import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { parseCompoundEntry } from '../src/compound-class'
import { createFoldFixture } from './fixture'

/**
 * A class string one element of a page carries at most is written as its atoms, in a production
 * build: a compound class costs the stylesheet a selector beside every rule of its atoms, in a sheet
 * every page loads, and saves a few bytes of the one element. The render graph
 * (`native-extractor/src/render.rs`) counts how many times a page runs each function, and the fold
 * follows each class string to the elements it reaches.
 *
 * Only on a page of an app with many: one writing more than 3% of the app's element classes is taken
 * to be a layout or one of a site's few pages, which most views render, and its classes, written into
 * each of them, keep their compounds. So each project here holds `PAGES` more pages, of one class
 * each, unless a test is about that bound.
 */

const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'bamboo-renders-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const head = `import { css, cva, cx } from 'styled-system/css'\n`

let projects = 0

/** How many pages of one class each a project holds beside its own files, by default. */
const PAGES = 150

/**
 * A project of `files`, written to disk, where the graph reads them, and to the fixture's overlay,
 * and of `pages` more pages, on disk only.
 */
const project = (files: Record<string, string>, { pages = PAGES } = {}) => {
  const cwd = join(root, `p${projects++}`)
  const write = (path: string, source: string) => {
    const file = join(cwd, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, source)
  }
  for (const [path, source] of Object.entries(files)) write(path, source)
  const others = Array.from({ length: pages }, (_, index) => `src/pages/P${index}.tsx`)
  for (const [index, path] of others.entries()) {
    write(path, `${head}export default function P${index}() { return <p className={css({ color: 'red' })} /> }`)
  }
  const fixture = createFoldFixture({ cwd })
  fixture.addFiles(files)
  const renders = fixture.ctx.renderGraph([...Object.keys(files), ...others], { packages: [] })
  /** What `path` folds to, as a build with the graph folds it, and the compounds it wrote. */
  const fold = (path: string, { inline = false, source = files[path]! } = {}) => {
    const result = inline
      ? fixture.foldInline(source, path, { renders })
      : fixture.foldCompound(source, path, { renders })
    return { code: result.code, compounds: (result.compounds ?? []).map((entry) => parseCompoundEntry(entry).name) }
  }
  return { fold }
}

/** The class strings a folded module writes as an element's `className`, each as its classes. */
const classNames = (code: string) =>
  [...code.matchAll(/className=\{"([^"]*)"\}|className="([^"]*)"/g)].map((match) => (match[1] ?? match[2]!).split(' '))

describe('a class string one element of a page carries', () => {
  test('is written as its atoms, and one each item of a list carries as a compound', () => {
    const { fold } = project({
      'src/Page.tsx': `${head}import { List } from './List'
export const Page = () => (
  <main>
    <h1 className={css({ color: 'red', fontSize: 'xl' })}>Title</h1>
    <List items={['a', 'b']} />
  </main>
)`,
      'src/List.tsx': `${head}export const List = ({ items }: { items: string[] }) => (
  <ul>
    {items.map((item) => (
      <li key={item} className={css({ color: 'blue', padding: '2' })}>{item}</li>
    ))}
  </ul>
)`,
    })
    const page = fold('src/Page.tsx')
    expect(page.compounds).toEqual([])
    expect(classNames(page.code)).toEqual([[expect.stringContaining('red'), expect.stringContaining('xl')]])

    const list = fold('src/List.tsx')
    expect(list.compounds).toHaveLength(1)
    expect(classNames(list.code)).toEqual([list.compounds])
  })

  test('keeps its compound where a page renders the component twice', () => {
    const { fold } = project({
      'src/Page.tsx': `import { Badge } from './Badge'
export const Page = () => <div><Badge /><Badge /></div>`,
      'src/Badge.tsx': `${head}export const Badge = () => <span className={css({ color: 'green', fontWeight: 'bold' })} />`,
    })
    expect(fold('src/Badge.tsx').compounds).toHaveLength(1)
  })

  test('is written as its atoms where no run reaches two of the elements', () => {
    const { fold } = project({
      'src/Page.tsx': `import { Badge } from './Badge'
export const Page = ({ wide }: { wide: boolean }) => (wide ? <Badge open /> : <Badge open={false} />)`,
      'src/Badge.tsx': `${head}const label = css({ color: 'green', fontWeight: 'bold' })
export const Badge = ({ open }: { open: boolean }) => {
  if (open) return <a className={label} />
  return <b className={label} />
}`,
    })
    expect(fold('src/Badge.tsx').compounds).toEqual([])
  })

  test('keeps its compound where two elements read one binding', () => {
    const { fold } = project({
      'src/Page.tsx': `${head}const label = css({ color: 'green', fontWeight: 'bold' })
export const Page = () => <div><span className={label} /><em className={label} /></div>`,
    })
    expect(fold('src/Page.tsx').compounds).toHaveLength(1)
  })

  test('keeps its compound where it is handed to a prop other than a class', () => {
    const { fold } = project({
      'src/Page.tsx': `${head}import { Card } from './Card'
export const Page = () => <Card titleClass={css({ color: 'green', fontWeight: 'bold' })} />`,
      'src/Card.tsx': `export const Card = ({ titleClass }: { titleClass: string }) => <h2 className={titleClass} />`,
    })
    expect(fold('src/Page.tsx').compounds).toHaveLength(1)
  })

  test('keeps its compound where the component is handed over rather than rendered', () => {
    const { fold } = project({
      'src/Page.tsx': `import { Row } from './Row'
import { Table } from './Table'
export const Page = () => <Table row={Row} />`,
      'src/Row.tsx': `${head}export const Row = () => <tr className={css({ color: 'green', fontWeight: 'bold' })} />`,
      'src/Table.tsx': `export const Table = ({ row: Row }: { row: () => JSX.Element }) => <table><Row /><Row /></table>`,
    })
    expect(fold('src/Row.tsx').compounds).toHaveLength(1)
  })

  test.each([
    { title: 'is written as its atoms where a loader of a glob loads the component', options: '', compounds: 0 },
    { title: 'keeps its compound where an eager glob hands it over', options: ', { eager: true }', compounds: 1 },
  ])('$title', ({ options, compounds }) => {
    const { fold } = project({
      'src/Modals.tsx': `import { lazy } from 'react'
const modals = import.meta.glob(['./modals/*.tsx', '!./modals/*.test.tsx']${options})
export const open = (name: string) =>
  lazy(async () => ({ default: (await modals['./modals/' + name + '.tsx']())[name] }))`,
      'src/Title.tsx': `${head}export const Title = () => <h1 className={css({ color: 'green', fontWeight: 'bold' })} />`,
      'src/modals/Invite.tsx': `${head}import { Title } from '../Title'
export const Invite = () => <div className={css({ color: 'red', padding: '2' })}><Title /></div>`,
      'src/modals/Leave.tsx': `import { Title } from '../Title'
export const Leave = () => <div><Title /></div>`,
    })
    expect(fold('src/modals/Invite.tsx').compounds).toHaveLength(compounds)
    // Both modals render the title, each on a page of its own.
    expect(fold('src/Title.tsx').compounds).toHaveLength(compounds)
  })

  test('keeps its compound in a module changed since the graph read it', () => {
    const source = `${head}export const Page = () => <h1 className={css({ color: 'red', fontSize: 'xl' })} />`
    const { fold } = project({ 'src/Page.tsx': source })
    expect(fold('src/Page.tsx').compounds).toEqual([])
    expect(fold('src/Page.tsx', { source: `${source}\n` }).compounds).toHaveLength(1)
  })

  test('is written as its atoms for a recipe, a cx() and a style read across modules', () => {
    const { fold } = project({
      'src/Page.tsx': `${head}import { title } from './styles'
const button = cva({ base: { color: 'red' }, variants: { size: { sm: { fontSize: 'sm' }, lg: { fontSize: 'lg' } } } })
export const Page = () => (
  <main>
    <h1 className={title} />
    <button className={button({ size: 'sm' })} />
    <p className={cx(css({ color: 'blue' }), css({ padding: '2' }))} />
  </main>
)`,
      'src/styles.ts': `${head}export const title = css({ color: 'green', fontWeight: 'bold' })`,
    })
    const page = fold('src/Page.tsx')
    expect(page.compounds).toEqual([])
    expect(classNames(page.code).map((names) => names.length)).toEqual([2, 2, 2])
  })

  test('is written as its atoms where a component written out renders once', () => {
    const files = {
      'src/Page.tsx': `import { Title } from './Title'
export const Page = () => <main><Title>Hello</Title></main>`,
      'src/List.tsx': `import { Title } from './Title'
export const List = ({ items }: { items: string[] }) => <ul>{items.map((item) => <Title key={item}>{item}</Title>)}</ul>`,
      'src/Title.tsx': `${head}export const Title = ({ children }: { children: string }) => (
  <h1 className={css({ color: 'green', fontWeight: 'bold' })}>{children}</h1>
)`,
    }
    const { fold } = project(files)
    const page = fold('src/Page.tsx', { inline: true })
    expect(page.code).toContain('<h1')
    expect(page.compounds).toEqual([])

    const list = fold('src/List.tsx', { inline: true })
    expect(list.code).toContain('<h1')
    expect(list.compounds).toHaveLength(1)
  })

  test('keeps its compound on a page writing a large share of the classes', () => {
    const files = {
      'src/Page.tsx': `${head}export const Page = () => <h1 className={css({ color: 'red', fontSize: 'xl' })} />`,
    }
    expect(project(files, { pages: 20 }).fold('src/Page.tsx').compounds).toHaveLength(1)
    expect(project(files, { pages: 40 }).fold('src/Page.tsx').compounds).toEqual([])
  })
})
