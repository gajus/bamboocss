import { logger } from '@bamboocss/logger'
import { bare } from './class-name'
import type { StaticCompilationSession } from './static-session'

/** The chunk shape the split reads: which modules it holds, and what it imports. */
export interface OutputChunkShape {
  type: 'chunk'
  fileName: string
  name: string
  isEntry: boolean
  imports: string[]
  dynamicImports?: string[]
  modules: Record<string, unknown>
  viteMetadata?: { importedCss?: Set<string> }
}

/** Which sheets hold the rules of a build's utilities, and which classes an element can carry together. */
export interface SplitPlan {
  /**
   * By escape-free class, the chunks whose sheets hold its rules. A class absent from both maps
   * keeps them in the entry sheet, which every page loads.
   */
  destinations: ReadonlyMap<string, readonly string[]>
  /** Additional destinations worth copying only for rules that reach other elements. */
  broadDestinations?: ReadonlyMap<string, readonly string[]>
  /**
   * The chunks for rules that have to stand together in the sheets of every one of `lists`, or none
   * where the entry sheet serves them better. `lists` come from either map, with one list for each set of chunks.
   */
  combine: (lists: ReadonlyArray<readonly string[]>, broad?: boolean) => readonly string[] | undefined
  /**
   * Each class string the compiler wrote, and each a runtime `cx()` can join of its own calls, space
   * separated: the classes one element can carry.
   */
  together: Iterable<string>
  /** Escape-free classes a `cx()` joins with one passed in at runtime. */
  joined: ReadonlySet<string>
}

/** What imports what among an output's chunks. */
const readGraph = (chunks: readonly OutputChunkShape[]) => {
  const byFileName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
  const closures = new Map<string, ReadonlySet<string>>()
  /** A chunk and everything it imports statically, which the browser loads before running it. */
  const closureOf = (fileName: string) => {
    const known = closures.get(fileName)
    if (known) return known
    const closure = new Set<string>()
    const pending = [fileName]
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (closure.has(next)) continue
      closure.add(next)
      for (const imported of byFileName.get(next)?.imports ?? []) pending.push(imported)
    }
    closures.set(fileName, closure)
    return closure
  }
  const entries = chunks.filter((chunk) => chunk.isEntry).map((chunk) => closureOf(chunk.fileName))
  /** What each `import()` loads at once. */
  const lazy = () => [...new Set(chunks.flatMap((chunk) => chunk.dynamicImports ?? []))].map(closureOf)
  /** The chunks importing each statically, and those loading it with `import()`. */
  const importers = new Map<string, string[]>()
  const loaders = new Map<string, string[]>()
  const note = (by: Map<string, string[]>, imported: string, importer: string) => {
    const known = by.get(imported)
    if (known) known.push(importer)
    else by.set(imported, [importer])
  }
  for (const chunk of chunks) {
    for (const imported of chunk.imports) note(importers, imported, chunk.fileName)
    for (const loaded of chunk.dynamicImports ?? []) note(loaders, loaded, chunk.fileName)
  }
  const linked = new Set(entries.flatMap((closure) => [...closure]))
  const isEntry = (fileName: string) => byFileName.get(fileName)?.isEntry === true
  return { entries, lazy, linked, importers, loaders, closureOf, isEntry }
}

type ChunkGraph = ReturnType<typeof readGraph>

/**
 * The chunks whose classes keep their rules in the entry sheet, and the pages loading that sheet, as
 * the chunks each imports.
 *
 * A page is an entry, and those that count are the entries reaching a chunk that carries the entry
 * sheet. What every one of them imports is loaded with the sheet on every page, so its rules belong
 * there. An app with one entry splits only what it imports lazily. One with an entry per page — an MPA,
 * or Vike, which makes every page one — also splits what only some pages import. Counting what any
 * entry imports, as this once did, left every page-level chunk's rules in the one sheet every page
 * downloads.
 *
 * Whatever links the entry sheet for such a page links the sheets of the other chunks it imports the
 * same way: Vite's HTML plugin, its preload helper and Vike each walk the page's static imports. An
 * entry that does not import the sheet says nothing of the kind. React Router links the sheets of its
 * route entries, and nothing links those of the entry starting its client. So what such an entry
 * imports keeps its rules in the entry sheet too.
 *
 * On a server, and where no chunk is known to carry the sheet, what any entry imports counts. Which
 * sheets a server page links is its framework's call: Vike links a server page's sheet in the client's
 * page too where the hash in its name is none of theirs, so splitting a server's page chunks would
 * hand each page a second copy of its rules.
 */
const loadedWithSheet = (
  chunks: readonly OutputChunkShape[],
  { entries, linked, importers }: ChunkGraph,
  sheets: ReadonlySet<string>,
  /** `ordered` where a chunk's sheet has to come after the entry sheet, for what only that decides. */
  { browser, ordered }: { browser: boolean; ordered: boolean },
) => {
  const carriers = browser
    ? chunks
        .filter((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])].some((file) => sheets.has(file)))
        .map((chunk) => chunk.fileName)
    : []
  const pages = entries.filter((closure) => carriers.some((carrier) => closure.has(carrier)))
  if (!pages.length) return { eager: linked, pages }

  const eager = new Set(carriers)
  for (const file of pages[0]!) if (pages.every((closure) => closure.has(file))) eager.add(file)
  for (const closure of entries) if (!pages.includes(closure)) for (const file of closure) eager.add(file)
  if (ordered) {
    // A chunk's sheet comes after the entry sheet only where it imports the chunk carrying that one: a
    // chunk's imports' sheets are linked before its own.
    const after = new Set<string>()
    const pending = [...carriers]
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (after.has(next)) continue
      after.add(next)
      pending.push(...(importers.get(next) ?? []))
    }
    for (const file of linked) if (!after.has(file)) eager.add(file)
  }
  return { eager, pages }
}

/**
 * Which chunks' sheets hold the rules of each class.
 *
 * A class every page's code writes, or one no compiled module writes, as `staticCss` asks for, keeps
 * its rules in the entry sheet. Any other has them in a sheet of each chunk writing it, as often as
 * there are such chunks: a page loads the ones it needs, where one sheet would hand every page the
 * rules of all of them. The cutoff for copying depends on whether the selector reaches beyond the
 * element with the class. `splitStaticCss` keeps the arrival order of copies from deciding a winner.
 *
 * What renders the pages decides how far that goes (`StaticCompilationSession.renderedBy`):
 *
 * - Where only a browser does, a chunk's sheet is loaded before the chunk runs, however it is loaded,
 *   so each chunk has the rules of the classes it writes.
 * - Where a server does too, markup can carry the classes of a chunk only `import()` loads before
 *   anything links that chunk's sheet: Vike and React Router link those of what a page imports
 *   statically. So a class several chunks write has its rules in the sheets a page rendering any of
 *   them links: the chunk's own for the pages importing it, and for those that come to it by an
 *   `import()`, the sheets of the chunks they import that lead there. A class one such chunk writes
 *   alone goes with it, as it always has.
 * - Where the run has not said, as two `build()` calls sharing the plugin do not, a server built later
 *   can render a class anywhere. So does a server's own output, whose sheets its framework links by
 *   rules of its own. Then only a class one chunk alone writes leaves the entry sheet, and not one a
 *   `cx()` joins with a class passed in at runtime.
 *
 * A class that code only another environment holds puts on a page, a component of a server's shell,
 * can be on any page, so its rules stay in the entry sheet.
 */
export const planSplit = (
  chunks: readonly OutputChunkShape[],
  environment: string,
  session: StaticCompilationSession,
  {
    sheets,
    browser,
    renderedBy,
  }: {
    /** The generated sheets' names. */
    sheets: ReadonlySet<string>
    /** Whether a browser loads this output. */
    browser: boolean
    /** @see StaticCompilationSession.renderedBy */
    renderedBy?: StaticCompilationSession['renderedBy']
  },
): SplitPlan => {
  const destinations = new Map<string, readonly string[]>()
  const together = new Set<string>()
  const joined = new Set<string>()
  const { classNamesOf, joinedClassNamesOf, joinGroupsOf } = session
  if (!classNamesOf) return { destinations, combine: () => undefined, together, joined }

  const by = browser ? renderedBy : undefined
  const graph = readGraph(chunks)
  const { eager, pages } = loadedWithSheet(chunks, graph, sheets, { browser, ordered: by === undefined })
  // For what another environment renders on these pages, which a run may build before this one or after.
  const bundled = session.bundledModules.get(environment)
  if (bundled) {
    const loaded = chunks.filter((chunk) => eager.has(chunk.fileName))
    const withSheet = new Set(loaded.flatMap(({ modules }) => Object.keys(modules ?? {})))
    session.bundledModules.set(environment, { ...bundled, withSheet })
  }

  /** The chunks writing each class, or `null` for one whose rules stay in the entry sheet. */
  const writers = new Map<string, Set<string> | null>()
  for (const { fileName, modules } of chunks) {
    const stays = eager.has(fileName)
    const write = (name: string) => {
      const className = bare(name)
      const known = writers.get(className)
      if (known === null) return
      if (stays) writers.set(className, null)
      else if (known) known.add(fileName)
      else writers.set(className, new Set([fileName]))
    }
    for (const moduleId of Object.keys(modules ?? {})) {
      for (const classNames of classNamesOf(environment, moduleId) ?? []) {
        together.add(classNames)
        for (const token of classNames.split(' ')) if (token) write(token)
      }
      for (const group of joinGroupsOf?.(environment, moduleId) ?? []) together.add(group)
      for (const className of joinedClassNamesOf?.(environment, moduleId) ?? []) joined.add(bare(className))
    }
  }
  const beyond = by && session.writtenBeyond?.(environment)
  if (beyond) {
    for (const className of beyond.classes) if (writers.has(className)) writers.set(className, null)
    for (const classNames of beyond.together) together.add(classNames)
    for (const className of beyond.joined) joined.add(bare(className))
  }

  /**
   * The chunks loading `fileName` with `import()`, at once or among what that loads, and not always
   * beside it. Not those loading an entry, as a client's router does each page's: a server renders that
   * page with its own sheets linked, and never inside another.
   */
  const lazilyFrom = (fileName: string) => {
    const found = new Set<string>()
    const seen = new Set<string>()
    const pending = [fileName]
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (seen.has(next)) continue
      seen.add(next)
      const loaders = graph.isEntry(next) ? undefined : graph.loaders.get(next)
      for (const loader of loaders ?? []) if (!graph.closureOf(loader).has(fileName)) found.add(loader)
      pending.push(...(graph.importers.get(next) ?? []))
    }
    return found
  }
  /**
   * The chunks to hold the rules of what `fileName` writes for every page that can render it to have
   * them linked: itself for the pages importing it, and for those that come to it by an `import()` the
   * chunks they import that lead there. None where one of them is loaded with the entry sheet, as every
   * page then leads there, or where nothing says how it is loaded.
   */
  const homes = new Map<string, readonly string[] | undefined>()
  const homesOf = (fileName: string) => {
    if (homes.has(fileName)) return homes.get(fileName)
    const seen = new Set<string>()
    const found = new Set<string>()
    const pending = [fileName]
    let known = true
    for (let next = pending.pop(); next !== undefined && known; next = pending.pop()) {
      if (seen.has(next)) continue
      seen.add(next)
      const loaders = lazilyFrom(next)
      if (eager.has(next) || (!graph.linked.has(next) && !loaders.size)) known = false
      if (graph.linked.has(next)) found.add(next)
      pending.push(...loaders)
    }
    const result = known ? [...found] : undefined
    homes.set(fileName, result)
    return result
  }

  /** What a browser loads at once beside the entry sheet: a page's chunks, or an `import()`'s. */
  const loads = by === 'browser' ? [...pages, ...graph.lazy()] : pages
  /** How many of those hold each chunk. */
  const loadedBy = new Map<string, number>()
  for (const closure of loads) for (const file of closure) loadedBy.set(file, (loadedBy.get(file) ?? 0) + 1)
  /**
   * `files` less each that another of them is always loaded with, since it imports it: the sheets of
   * what a chunk imports are linked with its own. Of chunks importing each other, the first stays.
   */
  const apart = (files: readonly string[]) => {
    const all = new Set(files)
    return files.filter((file) => {
      for (const imported of graph.closureOf(file)) {
        if (imported !== file && all.has(imported) && (imported < file || !graph.closureOf(imported).has(file))) {
          return false
        }
      }
      return true
    })
  }
  /** One list per set of chunks, by their names in order. */
  const lists = new Map<string, { usual?: readonly string[]; broad?: readonly string[] }>()
  const broadDestinations = new Map<string, readonly string[]>()
  /**
   * Keep ordinary utilities in the entry sheet once most loads would fetch a copy. Descendant
   * and sibling selectors also cost matching time on pages without their carrier. Keep those
   * local while the total copies across loads are fewer than one per load. A page loading two
   * copies counts twice. Only an announced graph can copy.
   */
  const listOf = (files: Iterable<string>) => {
    const sorted = [...new Set(files)].sort()
    const key = sorted.join('\0')
    const known = lists.get(key)
    if (known) return known
    const list = sorted.length > 1 ? apart(sorted) : sorted
    const copies = list.reduce((sum, file) => sum + (loadedBy.get(file) ?? 0), 0)
    const result =
      list.length === 1 || copies * 2 <= loads.length
        ? { usual: list, broad: list }
        : by && copies < loads.length
          ? { broad: list }
          : {}
    lists.set(key, result)
    return result
  }

  /** The chunks a class's rules are needed with, by its writers, or none. */
  const neededWith = (className: string, writing: ReadonlySet<string>): Iterable<string> | undefined => {
    if (by === 'browser') return writing
    if (writing.size === 1 && !joined.has(className)) return writing
    if (by === undefined) return undefined
    const found = new Set<string>()
    for (const fileName of writing) {
      const homed = homesOf(fileName)
      if (!homed) return undefined
      for (const home of homed) found.add(home)
    }
    return found
  }

  for (const [className, writing] of writers) {
    const files = writing && neededWith(className, writing)
    const list = files && listOf(files)
    if (list?.usual) destinations.set(className, list.usual)
    else if (list?.broad) broadDestinations.set(className, list.broad)
  }
  logger.debug(
    'vite',
    `Split: ${chunks.length} chunk(s), ${eager.size} loaded with the entry sheet, ${writers.size} class(es) written, ` +
      `${destinations.size} of them by other chunks alone, ${joined.size} joined with a class passed in at runtime.`,
  )
  return {
    destinations,
    broadDestinations,
    combine(each, broad) {
      const [first, ...rest] = new Set(each)
      if (!rest.length) return first
      if (by === undefined) return undefined
      const list = listOf([first!, ...rest].flat())
      return broad ? list.broad : list.usual
    },
    together,
    joined,
  }
}
