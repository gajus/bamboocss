import { realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import type { AtomOrigin } from '@bamboocss/core'
import { logger } from '@bamboocss/logger'
import { esc, truncateList } from '@bamboocss/shared'
import { bare } from './class-name'
import type { Plugin, ViteDevServer } from 'vite'
import { createCompilationHost, type CompilationBuilder, type CompilationHost } from './compilation-host'
import type { CssSourceMap } from './css-output-module'
import { extractedFileKey } from './fs-path'
import { createRetryableLazy, loadConfigModule, loadCssOutputModule } from './lazy-modules'
import { emittedSheetFor, remainingEnvironments, type StaticCompilationSession } from './static-session'
import { type UnimportedStylesheetWatch, watchUnimportedStylesheet } from './unimported-stylesheet'

/**
 * What a project imports to get the stylesheet.
 *
 * Spelled with a `.css` extension because that is how vite decides what a module is: the
 * id is all it has for a module with no file behind it, so `virtual:bamboo` would be
 * bundled as javascript and injected as a script.
 */
export const VIRTUAL_CSS_ID = 'virtual:bamboo.css'

/**
 * Rollup's convention for a module with no file: a leading NUL tells every other plugin
 * not to try reading it off disk.
 */
const RESOLVED_ID = `\0${VIRTUAL_CSS_ID}`

/**
 * The queries Vite appends to a CSS module — `?url`, `?raw`, `?inline`, and the
 * `?transform-only` that its own `?url` handling rewrites to.
 *
 * None of them resolved here, so asking the stylesheet for its URL failed as an unresolvable
 * path. Rather than answering each one, the query is carried onto the resolved id and the CSS
 * is served for whatever it is: Vite's CSS pipeline already knows what each means, and
 * answering them here would be a second, worse copy of it.
 *
 * `?url` in particular makes the sheet an asset of its own rather than part of whatever
 * stylesheet the importer belongs to. That is what `?url` means rather than a shortcoming, but
 * it is not what a project concatenating Bamboo's CSS into one global stylesheet wants.
 */
const queryOf = (id: string) => {
  const at = id.indexOf('?')
  return at === -1 ? '' : id.slice(at)
}

/** `?url`, tested the way Vite's asset plugin tests it — the plugin a dev server leaves it to. */
const URL_QUERY = /(?:\?|&)url(?:&|$)/

/** Whether a module id is the stylesheet asked for where it is served: `virtual:bamboo.css?url`. */
export const isStylesheetUrl = (id: string) => {
  const query = queryOf(id)
  return id.slice(0, id.length - query.length) === RESOLVED_ID && URL_QUERY.test(query)
}

/** Whether some chunk of the bundle bundled the stylesheet module itself. */
const bundleHoldsStylesheetModule = (bundle: object) =>
  Object.values(bundle).some(
    (output: { type?: string; modules?: Record<string, unknown> }) =>
      output.type === 'chunk' && Object.keys(output.modules ?? {}).some((id) => id === RESOLVED_ID),
  )

/**
 * Where a dev server serves the stylesheet, spelled the way Vite writes the URL of any module with
 * no file behind it: `/@id/`, then the resolved id with its NUL as `__x00__`, behind the server's
 * `origin` and base.
 *
 * The base is taken decoded, so `encodeURI` applies its escapes exactly once, as Vite does for an
 * asset's URL. Vite 6 and up carry it as `decodedBase`, which is missing from the published types,
 * hence the cast; Vite 5 has only `base`, decoded here instead.
 */
const devStylesheetUrl = (config: ViteDevServer['config'] | undefined) => {
  const join = (a: string, b: string) => (a && b ? `${a.replace(/\/$/, '')}/${b.replace(/^\//, '')}` : a || b)
  const base = (config as { decodedBase?: string } | undefined)?.decodedBase ?? decodeURI(config?.base ?? '/')
  return encodeURI(join(join(config?.server.origin ?? '', base), `@id/__x00__${VIRTUAL_CSS_ID}`))
}

/**
 * Whether the bundler behind this run refuses new keys on the output bundle.
 *
 * Rolldown does, and logs a warning naming this plugin when one is attempted — see
 * `StaticCompilationSession.refusesBundleKeys`.
 *
 * Read off the *resolved config*, which is the only place that answers for the run actually
 * happening. Importing `vite` from this module and testing its `rolldownVersion` looks like
 * the same question and is not: this package declares `vite` as a peer, so in a pnpm project
 * the import resolves to Bamboo's own devDependency — Vite 7, rollup — while the user builds
 * with Vite 8 and rolldown. That version answered "rollup", the assignment went ahead, and the
 * warning this exists to remove was still printed on every build. `build.rolldownOptions` is
 * present only on a rolldown build and belongs to the config the user's Vite handed us.
 *
 * Synchronous on purpose. `configResolved` is not a place to introduce a yield: two test files
 * sharing one sandbox race on temporary sources, and an `await` here widened that window
 * enough to fail a registration assertion.
 */
const bundlerRefusesBundleKeys = (config: { build?: object }) =>
  config.build !== undefined && 'rolldownOptions' in config.build

/**
 * A thrown value Vite can actually report.
 *
 * `catch` binds `unknown`, and anything under compilation — a dependency, a config hook, a
 * bare `throw 'string'` — may throw a primitive. Vite's dev error middleware puts what it is
 * handed into a `WeakSet` to deduplicate it, which throws `TypeError: Invalid value used in
 * weak set` for anything that is not an object, and the real failure is lost behind that.
 *
 * Shared by every hook that can throw while the dev server is serving, so the two cannot
 * drift: a request for the stylesheet reaches `load`, and a request for a module reaches
 * `transform`, and both are answered by the same middleware.
 */
export const asError = (error: unknown, context: string): Error =>
  error instanceof Error ? error : new Error(`bamboocss: ${context}: ${String(error)}`, { cause: error })

interface CssOutputValidator {
  pruneStaticCss(css: string, session: StaticCompilationSession, options?: { prune?: boolean }): string
  cssSourceMap?(css: string, origins: ReadonlyMap<string, AtomOrigin>): CssSourceMap | undefined
}

interface BambooCssPluginOptions {
  configPath?: string
  cwd?: string
  /** Injectable retryable dev-validation boundary for focused lifecycle tests. */
  loadCssOutput?: () => PromiseLike<CssOutputValidator>
  /** Internal state supplied by `bamboocss()`; the CSS emitter is not a standalone mode. */
  session: StaticCompilationSession
  /**
   * The Builder, context and shared AST this run compiles against, supplied by `bamboocss()`.
   *
   * Defaulted so this plugin remains drivable on its own in focused tests. In a real run it
   * is the compiler's host as well, which is the point: the two used to hold separate
   * contexts and separate ts-morph projects over the same files.
   */
  host?: CompilationHost
  /** See `BambooVitePluginOptions.pruneCss`. @default true */
  pruneCss?: boolean
}

/** The plugin-context shape the output hooks read. */
type OutputContext = {
  getModuleInfo?: (id: string) => { isIncluded?: boolean | null } | null
  environment?: {
    name?: string
    config?: {
      consumer?: string
      build?: {
        sourcemap?: StaticCompilationSession['sourcemap']
        ssr?: boolean | string
        ssrEmitAssets?: boolean
        emitAssets?: boolean
        cssCodeSplit?: boolean
      }
      plugins?: ReadonlyArray<{ name: string }>
    }
  }
  emitFile?: (file: { type: 'asset'; name?: string; source: string }) => string
  getFileName?: (referenceId: string) => string
}

/** The chunk shape the split reads: which modules it holds, and what it imports. */
interface OutputChunkShape {
  type: 'chunk'
  fileName: string
  name: string
  isEntry: boolean
  imports: string[]
  modules: Record<string, unknown>
  viteMetadata?: { importedCss?: Set<string> }
}

/**
 * Rollup omits a tree-shaken module. Rolldown can report it with zero length.
 * Only asked about a direct export that has no local readers or other exports
 * under which the same binding might still be needed.
 */
const removedExports = (context: OutputContext, bundle: object) => {
  type Rendered = { renderedLength: number; renderedExports?: string[]; removedExports?: string[] }
  let modules: Map<string, Rendered | null> | undefined
  return (id: string, binding: string) => {
    if (!modules) {
      modules = new Map()
      for (const output of Object.values(bundle) as OutputChunkShape[]) {
        if (output.type !== 'chunk') continue
        for (const key of Object.keys(output.modules ?? {})) {
          // A single chunk cannot vouch for a module another chunk also contains.
          modules.set(key, modules.has(key) ? null : (output.modules[key] as Rendered))
        }
      }
    }
    const info = modules.get(id)
    if (info === undefined) return context.getModuleInfo?.(id)?.isIncluded === false
    if (!info?.renderedExports || info.renderedExports.includes(binding)) return false
    if (info.renderedLength === 0) return true
    // Rollup lists removals. Rolldown lists only the exports it rendered.
    // An empty list on a nonempty module may just be missing metadata.
    return info.removedExports?.includes(binding) ?? info.renderedExports.length > 0
  }
}

/**
 * The chunks whose atoms stay in the entry sheet whatever else uses them: those every page fetching
 * that sheet fetches up front anyway, and those whose own sheet could be linked ahead of it.
 *
 * Up front is an entry's static import closure, and the pages that count are the entries reaching
 * a chunk that carries the entry sheet. An app with one entry splits only what it imports lazily.
 * One with an entry per page — an MPA, or Vike, which makes every page one — also splits what only
 * some pages import. Counting what any entry imports, as this once did, left every page-level
 * chunk's atoms in the one sheet every page downloads.
 *
 * A chunk an entry imports has its sheet after the entry sheet only where it imports the chunk
 * carrying that sheet: Vite's HTML plugin, its preload helper and Vike link a chunk's imports'
 * sheets before its own. One that does not stays, since an atom held back for a class passed in at
 * runtime relies on the entry sheet coming first (`chunkOwnership`).
 *
 * On a server, and where no chunk is known to carry the sheet, what any entry imports still counts.
 * Which sheets a server page links is its framework's call: Vike links a server page's sheet in the
 * client's page too where the hash in its name is none of theirs, so splitting a server's page
 * chunks would hand each page a second copy of its atoms.
 */
const loadedUpFront = (chunks: readonly OutputChunkShape[], sheets: ReadonlySet<string>, browser: boolean) => {
  const byFileName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
  /** A chunk and everything it imports statically, which the browser loads before running it. */
  const closureOf = (fileName: string) => {
    const closure = new Set<string>()
    const pending = [fileName]
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      if (closure.has(next)) continue
      closure.add(next)
      for (const imported of byFileName.get(next)?.imports ?? []) pending.push(imported)
    }
    return closure
  }
  const entries = chunks.filter((chunk) => chunk.isEntry).map((chunk) => closureOf(chunk.fileName))
  const anyEntry = new Set(entries.flatMap((closure) => [...closure]))
  const carriers = browser
    ? chunks
        .filter((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])].some((file) => sheets.has(file)))
        .map((chunk) => chunk.fileName)
    : []
  const loading = entries.filter((closure) => carriers.some((carrier) => closure.has(carrier)))
  if (!loading.length) return anyEntry

  /** How many of the entries loading the sheet import each chunk. */
  const loadedBy = new Map<string, number>()
  for (const closure of loading) {
    for (const fileName of closure) loadedBy.set(fileName, (loadedBy.get(fileName) ?? 0) + 1)
  }
  const importers = new Map<string, string[]>()
  for (const chunk of chunks) {
    for (const imported of chunk.imports) {
      const named = importers.get(imported)
      if (named) named.push(chunk.fileName)
      else importers.set(imported, [chunk.fileName])
    }
  }
  /** The carriers and everything importing one, however indirectly. */
  const afterSheet = new Set<string>()
  const pending = [...carriers]
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (afterSheet.has(next)) continue
    afterSheet.add(next)
    pending.push(...(importers.get(next) ?? []))
  }

  const eager = new Set(carriers)
  for (const fileName of anyEntry) {
    if (loadedBy.get(fileName) === loading.length || !afterSheet.has(fileName)) eager.add(fileName)
  }
  return eager
}

/**
 * Which chunk each atom exclusive to one belongs to, for a sheet of that chunk's own.
 *
 * An atom belongs to a chunk when every module that emits it is in that chunk, and the chunk is
 * not one whose atoms stay in the entry sheet (`loadedUpFront`). An atom two chunks share, or one
 * no compiled module emits — `staticCss` — has no owner and stays where every route finds it.
 *
 * Nor has an atom a `cx()` joins with a class passed in at runtime, as `cx(css({ … }), className)`
 * does. What it competes with is decided at runtime, so co-occurrence cannot say, and two lazy
 * sheets reach the document in the order their chunks first loaded, which is the order the visitor
 * opened routes in. In the entry sheet it comes before every chunk sheet, so a class passed in from
 * any chunk is after it whichever route came first.
 */
const chunkOwnership = (
  bundle: object,
  environment: string,
  session: StaticCompilationSession,
  /** The generated sheets' names, and whether a browser loads this output. */
  { sheets, browser }: { sheets: ReadonlySet<string>; browser: boolean },
) => {
  const classNamesOf = session.classNamesOf
  const joinedClassNamesOf = session.joinedClassNamesOf
  const joinGroupsOf = session.joinGroupsOf
  const ownership = new Map<string, string>()
  /**
   * Which atoms were emitted onto one element together.
   *
   * Collected on the same walk that decides ownership, from the same class strings, because
   * the split has to know which pairs can compete before it may move either of them. Only
   * strings naming more than one class say anything.
   *
   * A `cx()` the compiler leaves as a runtime join of its own calls puts atoms of several class
   * strings on one element, and its module records them as a group, which says the same.
   */
  const coOccurrences = new Map<string, Set<string>>()
  if (!classNamesOf) return { ownership, coOccurrences }
  const none: ReadonlySet<string> = new Set()
  /** The escape-free atoms of each compound, by its name. */
  const ownAtoms = new Map<string, ReadonlySet<string>>()
  const atomsOf = (className: string) => {
    let atoms = ownAtoms.get(className)
    if (atoms === undefined) {
      const named = session.compoundAtoms.get(className)
      atoms = named ? new Set(named.map(bare)) : none
      ownAtoms.set(className, atoms)
    }
    return atoms
  }
  /**
   * Any two of these can reach one element, so they can compete in the cascade, but for a compound
   * and an atom of its own: the compound is named in that atom's rules, so the two set the same
   * declarations wherever either applies. Noted, a compound naming an atom another chunk uses stayed
   * in the entry sheet with it, and that is nearly every compound.
   */
  const noteTogether = (together: readonly string[]) => {
    if (together.length < 2) return
    for (const className of together) {
      const own = atomsOf(className)
      let neighbours: Set<string> | undefined
      for (const neighbour of together) {
        if (neighbour === className || own.has(neighbour) || atomsOf(neighbour).has(className)) continue
        neighbours ??= coOccurrences.get(className) ?? new Set<string>()
        neighbours.add(neighbour)
      }
      if (neighbours) coOccurrences.set(className, neighbours)
    }
  }

  const chunks = Object.values(bundle as Record<string, { type: string }>).filter(
    (output): output is OutputChunkShape => output.type === 'chunk',
  )
  const eager = loadedUpFront(chunks, sheets, browser)

  // `null` marks an atom seen from more than one chunk, or from one whose atoms stay.
  const owners = new Map<string, string | null>()
  /** Atoms a `cx()` in this output joins with a class passed in at runtime. */
  const joined = new Set<string>()
  for (const chunk of chunks) {
    const owner = eager.has(chunk.fileName) ? null : chunk.fileName
    for (const moduleId of Object.keys(chunk.modules)) {
      for (const classNames of classNamesOf(environment, moduleId) ?? []) {
        const together: string[] = []
        for (const token of classNames.split(' ')) {
          if (!token) continue
          // A compound, and the atoms a runtime \`cx\` writes back for it where it overrides one: the
          // module writing it owns them all.
          for (const className of [bare(token), ...(session.compoundAtoms.get(token) ?? []).map(bare)]) {
            together.push(className)
            const previous = owners.get(className)
            if (previous === undefined) owners.set(className, owner)
            else if (previous !== owner) owners.set(className, null)
          }
        }
        noteTogether(together)
      }
      for (const group of joinGroupsOf?.(environment, moduleId) ?? []) {
        noteTogether(group.split(' ').flatMap((token) => (token ? [bare(token)] : [])))
      }
      for (const className of joinedClassNamesOf?.(environment, moduleId) ?? []) joined.add(bare(className))
    }
  }
  for (const className of joined) owners.set(className, null)
  for (const [className, owner] of owners) if (owner !== null) ownership.set(className, owner)
  logger.debug(
    'vite',
    `Split: ${chunks.length} chunk(s), ${eager.size} keeping their atoms, ${owners.size} atom(s) seen, ` +
      `${ownership.size} owned by a chunk, ${joined.size} joined with a class passed in at runtime.`,
  )
  return { ownership, coOccurrences }
}

/**
 * Prune every generated sheet in `bundle` this generation has not pruned yet.
 *
 * Reached twice per output. The early hook, ordered `pre`, reaches a sheet Vite emitted while
 * rendering chunks — every `cssCodeSplit: true` build — before any other plugin's
 * `generateBundle` reads its name, so a framework recording asset names records the final one.
 * That was not a courtesy: `@vitejs/plugin-rsc` snapshots the server build's stylesheet name in
 * a normal-order hook and writes it into a manifest at the end of the run, so a rename in a
 * `post` hook left every server-rendered page linking a stylesheet that no longer existed. The
 * late hook, ordered `post`, reaches what Vite emits from its own `generateBundle` — the single
 * `style.css` of a `cssCodeSplit: false` build. Exactly one of the two opens a projection for a
 * given sheet.
 *
 * Pruning waits for no one; finalizing does. The stylesheet is emitted by the environment that
 * *imports* it, which in an SSR app is the client — and the client builds first, before the
 * server environment has transformed a single module. Two answers were tried before this one.
 * Holding the sheet back until every environment had contributed meant never pruning in any SSR
 * framework, since the client's output is on disk before the server starts. Pruning against the
 * client alone, with a guard that failed the build when a later environment reached a rule it had
 * removed, made a styled component that renders only on the server a build failure — and under
 * React Server Components most components never reach the client graph at all.
 *
 * So while environments remain, the sheet is pruned against what the run knows so far and
 * written under a name hashed from those bytes, and it is recorded as deferred with its unpruned
 * source. When the last environment reaches its output — in its output hook, before it writes, or
 * else as it writes (`bamboocss:output-write-observer`) — that source is pruned again against the
 * union of every environment's reachability. Usually the result is
 * the bytes already on disk, and nothing moves. When a later environment restored a rule, the
 * final bytes go under a new name, every written reference moves with them, and so does any copy
 * of the provisional sheet another output carries. A single-environment build, a run whose
 * sheet-carrying environment builds last, and an in-memory build take the direct path, where the
 * guard in `buildEnd` still fails a later environment that reaches a rule the sheet lost.
 */
const pruneEmittedSheets = async (
  context: OutputContext,
  session: StaticCompilationSession,
  outputOptions: { dir?: string; file?: string },
  bundle: object,
  isWrite: boolean,
  pruneCss: boolean,
  /**
   * Whether this pass may split the sheet per chunk. Only the early one: a chunk sheet has to
   * be attached to its chunk before Vite's own hooks read which stylesheets a chunk imports,
   * for the HTML, the manifest and the preload list to carry it.
   */
  splitCss: boolean,
  /** Whether this is the early pass, which runs before Vite deletes the assets it will not write. */
  early: boolean,
) => {
  // Load the complete parser/remapping closure before opening the output projection. A
  // rejected chunk load therefore publishes no partial reachability or prune state, and the
  // process-wide retryable loader lets a later rebuild recover.
  const { adoptEmittedSheet, containsGeneratedCssAsset, generatedSheetNames, optimizeStaticCssAssets } =
    await loadCssOutputModule()
  let handledNames = session.prunedSheetNames.get(outputOptions)
  if (!handledNames) {
    handledNames = new Set()
    session.prunedSheetNames.set(outputOptions, handledNames)
  }
  const carriesSheet = containsGeneratedCssAsset(bundle as never, session.prunedAssets, handledNames)
  // Vite deletes what an environment that emits no assets — SSR's, unless asked — emits as one,
  // after this early pass and before the late one, which sees only what survived. Such a sheet is
  // pruned and renamed all the same, as its name is how a server bundle links the client's sheet,
  // but what pruning it removes is lost from no written sheet: counted, a class this environment
  // went on to compile failed the guard. A bundler with no environments reads the run's options.
  const build = context.environment?.config?.build ?? session.ssrBuild
  const emitsAssets = build?.emitAssets ?? (!build?.ssr || build?.ssrEmitAssets === true)
  const discarded = early && !emitsAssets
  const consumer = context.environment?.config?.consumer
  const browser = consumer === undefined ? !build?.ssr : consumer === 'client'

  const environmentName = context.environment?.name ?? 'default'
  // A sheet the late pass still finds there was emitted after that deletion, and is written: an
  // SSR build's with `cssCodeSplit` off, before Vite 7.1.10. Such an environment writes it again
  // on a rebuild, which the guard in `buildEnd` has to know before this hook runs.
  if (!early && carriesSheet && !emitsAssets) session.lateSheetEnvironments.add(environmentName)
  // This environment is the candidate completing the run, not one still to compile: it has
  // finished transforming, and what it emits here is what it contributes.
  const pending = remainingEnvironments(session, environmentName)
  const completesRun = !pending.length && session.deferredSheets.length > 0
  if (!carriesSheet && !completesRun) return

  // This bundle now replaces the previously emitted stylesheet, so its prune result also
  // replaces that sheet's loss history. `optimizeStaticCssAssets` repopulates the set from
  // this generation. Opened even for a bundle carrying no sheet when the run completes here:
  // the projection is what makes the reachability below the whole run's.
  const outputProjection = session.beginOutputProjection(
    environmentName,
    outputOptions,
    bundle,
    carriesSheet,
    removedExports(context, bundle),
  )
  try {
    const outputDir = outputOptions.dir ?? (outputOptions.file ? dirname(outputOptions.file) : undefined)
    // Never a discarded copy, which is named after the sheet an environment writes instead.
    const deferred = pruneCss && isWrite === true && outputDir !== undefined && pending.length > 0 && !discarded
    const remaining = truncateList(pending, { unit: 'environment', separator: ', ' })
    const sourcemap = context.environment?.config?.build?.sourcemap ?? session.sourcemap

    // This environment completes the run, so the sheets earlier ones deferred can be finalized
    // now — inside this projection, where reachability is the whole run's, and before any
    // other plugin's hook reads a name out of this bundle or copies a sheet into it.
    if (completesRun) await session.finalizeDeferred?.({ environment: environmentName, bundle, sourcemap })
    if (!carriesSheet) return

    // Splitting needs the chunks to still be open to a new stylesheet each, which is only so
    // when Vite emitted the sheet while rendering chunks — `cssCodeSplit` on, the default.
    //
    // And it needs something to link what it splits off. In the browser that is Vite's own
    // plumbing; a framework rendering pages from a server environment links each chunk's sheets
    // itself, as Astro does from what the chunk imports. `@vitejs/plugin-rsc` does that only for
    // a server module that imports CSS itself, so a server component loaded with `import()` had
    // its utilities moved into a sheet no page linked, and the guard failed the build over the
    // rules the entry sheet then lacked. Its server environment keeps the sheet whole.
    const cssCodeSplit = context.environment?.config?.build?.cssCodeSplit ?? session.cssCodeSplit ?? true
    const unlinkedChunkSheets =
      !browser &&
      (context.environment?.config?.plugins ?? []).some(
        (plugin) => plugin.name === 'rsc' || plugin.name.startsWith('rsc:'),
      )
    const split =
      splitCss &&
      !discarded &&
      !unlinkedChunkSheets &&
      session.splitCss &&
      pruneCss &&
      cssCodeSplit &&
      context.emitFile &&
      context.getFileName
        ? {
            ...chunkOwnership(bundle, environmentName, session, {
              sheets: generatedSheetNames(bundle as never),
              browser,
            }),
            emit: (chunkFileName: string, css: string) => {
              const chunk = (bundle as Record<string, OutputChunkShape | undefined>)[chunkFileName]
              const referenceId = context.emitFile!({
                type: 'asset',
                name: `${chunk?.name ?? 'chunk'}.css`,
                source: css,
              })
              const fileName = context.getFileName!(referenceId)
              // Attached where Vite's own plumbing reads it: the HTML plugin links an entry's
              // sheets, the manifest lists a chunk's, and the preload helper fetches a lazy
              // chunk's before running it.
              chunk?.viteMetadata?.importedCss?.add(fileName)
              const emitted = (bundle as Record<string, object | undefined>)[fileName]
              if (emitted) session.prunedAssets.add(emitted)
            },
          }
        : undefined

    // What this environment's split moves is recorded afresh, so a class an earlier generation
    // moved and this one keeps is not reported as moved if a guard later finds it missing.
    if (early && session.splitClasses) {
      for (const [className, entry] of session.splitClasses) {
        if (entry.environment === environmentName) session.splitClasses.delete(className)
      }
    }

    // What the loss history held before this prune, for one whose losses do not count.
    const before = discarded ? new Set(session.prunedClasses) : undefined
    const { sheets, results } = optimizeStaticCssAssets(bundle as never, session, {
      environment: environmentName,
      prune: pruneCss,
      requiredClasses: outputProjection.requiredClasses,
      // Per environment rather than from the session, which one `configResolved` per
      // environment leaves holding whichever resolved last.
      sourcemap: context.environment?.config?.build?.sourcemap,
      handled: session.prunedAssets,
      handledNames,
      split,
    })
    if (before) {
      for (const className of [...session.prunedClasses]) {
        if (!before.has(className)) session.prunedClasses.delete(className)
      }
    }

    // A discarded copy is what a server's markup links, by its name, so it takes the name of the
    // sheet written under the same original name, or, when none has been yet, is moved to it once
    // one is (`commitWrittenSheets`, as the output is written). Pruned all the same, for the check
    // that every live class has a rule.
    //
    // A sheet this environment writes is recorded too, with what it was pruned from. In a watch, it
    // was pruned against the old output of every environment replacing its output now, and is pruned
    // again from that source as each of them settles (`awaiting`).
    if (sheets && pruneCss && (discarded || emitsAssets)) {
      const named = session.pendingSheets.get(environmentName) ?? []
      const replacing = [...session.replacingEnvironments].filter((name) => name !== environmentName)
      for (const result of results) {
        const emitted = discarded ? emittedSheetFor(session, result.original) : undefined
        if (emitted) {
          adoptEmittedSheet(bundle as never, result.asset, emitted, session, sourcemap)
          handledNames.add(emitted.fileName)
        }
        // Held in memory, it has no file to prune again, and awaits nothing.
        const dir = isWrite === true && outputDir !== undefined ? resolve(outputDir) : undefined
        named.push({
          environment: environmentName,
          browser,
          discarded,
          original: result.original,
          fileName: result.asset.fileName,
          source: emitted?.source ?? result.optimized,
          dir,
          extracted: result.source,
          moved: result.moved,
          sourcemap,
          awaiting: new Set(discarded || dir === undefined ? [] : replacing),
        })
      }
      session.pendingSheets.set(environmentName, named)
    }

    // Said out loud, both ways. Pruning is the difference between the sheet a project
    // measures and the one it extracted, and it used to go missing in silence — a build
    // that quietly stopped pruning looked exactly like one that had nothing to prune.
    if (sheets && !pruneCss) {
      logger.info('vite', 'Reachability pruning is off (`pruneCss: false`). The full extracted stylesheet ships.')
    }

    if (!sheets || !pruneCss || !pending.length) return

    if (deferred) {
      for (const result of results) {
        session.deferredSheets.push({
          environment: environmentName,
          dir: resolve(outputDir!),
          originalFileName: result.original,
          fileName: result.fileName,
          source: result.source,
          provisional: result.optimized,
          sourcemap,
          asset: result.asset,
          bundle: bundle as Record<string, unknown>,
          moved: result.moved,
        })
      }
      logger.debug(
        'vite',
        `Pruned the stylesheet against what the run knows, with ${remaining} still to compile. It is pruned ` +
          `again from source once the last environment reaches its output, and renamed only if that ` +
          `restores a rule.`,
      )
    } else {
      logger.debug(
        'vite',
        `Pruning against the ${JSON.stringify(environmentName)} environment with ${remaining} still to ` +
          `compile. An in-memory build has no file to finalize, so a class only those reach fails the build ` +
          `rather than shipping without its rule.`,
      )
    }
  } finally {
    outputProjection.restore()
  }
}

/**
 * The early half of the stylesheet's output lifecycle. @see `pruneEmittedSheets`
 *
 * A plugin of its own because one plugin carries one `generateBundle`, and this one has to be
 * ordered `pre` while the checks in `bamboocssCss` have to see the finished bundle.
 */
export const bamboocssCssEarly = (options: { session: StaticCompilationSession; pruneCss?: boolean }): Plugin => ({
  name: 'bamboocss:css-early',
  sharedDuringBuild: true,
  /**
   * A watch rebuild renders into the same output options object, so the names pruned by the
   * previous build would otherwise still read as handled, and the sheet a rebuild re-emits
   * under an unchanged name would ship unpruned.
   */
  renderStart(outputOptions) {
    options.session.prunedSheetNames.delete(outputOptions)
  },
  generateBundle: {
    order: 'pre',
    async handler(outputOptions, bundle, isWrite) {
      try {
        await pruneEmittedSheets(
          this as OutputContext,
          options.session,
          outputOptions,
          bundle,
          isWrite,
          options.pruneCss ?? true,
          true,
          true,
        )
      } catch (error) {
        // Nothing else says this output failed: a failure in `generateBundle` reaches no hook.
        options.session.abandonOutput?.((this as OutputContext).environment?.name ?? 'default')
        throw error
      }
    },
  },
})

/** Where a path really is, or the path itself when there is nothing there to resolve. */
const realPath = (path: string) => {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

/** Whether Vite's watcher passes over `path`, as it does everything under `node_modules`. */
const inNodeModules = (path: string) => path.split(/[\\/]/).includes('node_modules')

/** Whether `path` is `root` or inside it. */
const within = (root: string, path: string) => {
  const fromRoot = relative(root, path)
  return fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot)
}

/**
 * Serve bamboo's stylesheet as a virtual module, in dev and in build.
 *
 * This is the integration itself, not an optimisation: without it nothing emits css and
 * the generated `styled-system` runtime names classes no rule exists for.
 *
 * A virtual module rather than a file written to disk, because vite already owns the two
 * things a file would have to reimplement. In dev it injects css over the websocket and
 * replaces it in place, so an edit repaints without reloading; in build it hashes the
 * content into the asset graph and lets the bundler decide where it lands. Writing
 * `styles.css` and asking the project to import it means the build reads a file the same
 * process just wrote, which is a race on any watch rebuild.
 */
/**
 * A path as Vite spells the file a watcher event names, which is what it holds a config file
 * against: with `/` on Windows too. Spelled with `\\` there, no edit to the config ever matched,
 * and the dev server never restarted for one.
 */
const spelledAsVite = (path: string) => (sep === '\\' ? path.replaceAll('\\', '/') : path)

/** What a dev server says when it compiled classes and nothing imported the stylesheet. */
export const unimportedStylesheetWarning = (root: string, compiled: ReadonlySet<string>) => {
  const [first] = compiled
  const name = first === undefined ? 'a module' : spelledAsVite(relative(root, first))
  const which =
    compiled.size === 1
      ? `${name} was compiled to Bamboo class values`
      : `${compiled.size} modules, ${name} among them, were compiled to Bamboo class values`
  const id = JSON.stringify(VIRTUAL_CSS_ID)
  return (
    `bamboocss: ${which}, but nothing has imported ${id}, so ${compiled.size === 1 ? 'it renders' : 'they render'} ` +
    `unstyled. Add \`import ${id}\` once, from a JavaScript or TypeScript module in the application entry graph; ` +
    `\`vite build\` fails until it is there.`
  )
}

export const bamboocssCss = (options: BambooCssPluginOptions): Plugin => {
  const {
    configPath,
    cwd,
    loadCssOutput = loadCssOutputModule,
    session,
    host = createCompilationHost({ configPath, cwd }),
    pruneCss = true,
  } = options

  let builder: CompilationBuilder | undefined
  let server: ViteDevServer | undefined
  /** A dev server's watch for compiled classes with nothing importing the stylesheet. */
  let unimported: UnimportedStylesheetWatch | undefined
  let command: 'build' | 'serve' = 'build'
  /** A dev server's config files, on the resolved config: what Vite restarts for. */
  let configFileDependencies: string[] | undefined
  /** The run's own `build` options, for a bundler with no per-environment config. */
  let ssrBuildOptions: { ssr?: boolean | string; ssrEmitAssets?: boolean } | undefined

  /** Every source, resolver input and expanded config dependency which can change the sheet. */
  const extractedSourceFiles = () => {
    const activeBuilder = builder
    const context = activeBuilder?.context
    if (!context) return []
    return [
      ...new Set(
        [
          ...activeBuilder.getSourceFiles(),
          // By where each really is too, as Vite names a module: one read through a link is
          // compiled, edited and reported under that path, not the inventory's.
          ...activeBuilder.getRealSourceFiles(),
          ...activeBuilder.getResolutionReadFiles(),
          ...activeBuilder.getResolutionConfigurationFiles(),
          ...context.explicitDeps,
        ].map((file) => context.runtime.path.abs(context.config.cwd, file)),
      ),
    ]
  }

  /**
   * The folders `include` and `dependencies` reach outside the dev server's root, added to its
   * watcher.
   *
   * Vite watches its root, and a file outside it only once something has loaded it — the sheet
   * registers every file it was built from, so an edit to one is seen. A file *added* outside it, a
   * new component in a workspace package `include` names as `../ui/src/**`, is one nothing has
   * loaded, in a folder nothing watched: no `add` reached the watcher in `configureServer`, the
   * inventory was never reconciled, and the sheet went on without the file until the server
   * restarted.
   *
   * Asked as each pass begins — just after it has globbed them, so a file landing in the moment
   * between is left to the next — since a config reload can move `include`; again once it has
   * extracted, for the links the glob went through; and as a restarted server is configured, since
   * its watcher is new and may serve the sheet it remembers without a pass. A folder is handed to each watcher once, whether or not it is there yet: the watcher
   * looks for one that is not, and for one deleted and made again, as a package's `dist` is. One a
   * reload no longer names stays watched, its events turned away like any other file's, since
   * unwatching it would also unwatch the modules Vite watches inside it.
   *
   * Outside means outside the root however either is spelled — Vite's own watch follows a link
   * inside the root, and a root handed over through a link still holds its real folders — or
   * under `node_modules`, which that watch passes over: a workspace package `include` names
   * through its link there is watched where it really is. An `include` above the root — `../**` —
   * watches the folder above, which is what it asks to be read.
   */
  const watchedDirectories = new WeakMap<object, { root: string; added: Set<string> }>()
  const watchOutsideRoot = (devServer: ViteDevServer, activeBuilder: CompilationBuilder) => {
    let watched = watchedDirectories.get(devServer.watcher)
    if (!watched) {
      watched = { root: realPath(devServer.config.root), added: new Set() }
      watchedDirectories.set(devServer.watcher, watched)
    }
    for (const directory of activeBuilder.getWatchDirectories()) {
      // By both, so a folder whose link appears — or is pointed elsewhere — once it was watched is
      // handed over again where it now really is.
      const real = realPath(directory)
      const key = `${directory}\0${real}`
      if (watched.added.has(key)) continue
      watched.added.add(key)
      const watchedByVite =
        ((within(devServer.config.root, directory) || within(watched.root, directory)) && !inNodeModules(directory)) ||
        (within(watched.root, real) && !inNodeModules(real))
      // By where it really is: a folder read through a link under `node_modules`, which Vite's
      // watcher ignores, is seen there, and its events name files as Vite names their modules.
      if (!watchedByVite) devServer.watcher.add(real)
    }
  }

  /**
   * Serialised, because both `load` and the watcher can reach it and `Builder` keeps one
   * context. Two overlapping passes would extract into the same encoder and emit the
   * stylesheet twice over.
   */
  let pending: Promise<string> | undefined

  /**
   * Which change the current `pending` was generated for, and the validated sheet it produced.
   *
   * Every environment loads the virtual stylesheet — a react-router dev server loads it once
   * for the client graph and once for SSR — and each load used to run a complete extraction
   * and optimization pass to produce byte-identical CSS. The sheet is a function of the source
   * files alone, and the watcher below is the single point every event that can reach it
   * passes through — Vite's own propagation only arrives via the watch edges `transform` registers,
   * over the same extracted files the watcher checks. A monotonic counter bumped there is
   * therefore enough to know whether a build already reflects the world a load is asking about.
   *
   * Dev only. A production build has no dev watcher to advance the counter, so serving the
   * memo there would hand `vite build --watch` a stale sheet; builds regenerate per load.
   */
  let changeGeneration = 0
  let pendingGeneration = -1
  let servedCss: { generation: number; css: string; map?: CssSourceMap } | undefined
  /**
   * Whether the served stylesheet carries a source map: a dev server with Vite's
   * `css.devSourcemap` on. Off, and the extraction pass records no call sites at all.
   */
  let devSourcemap = false
  /** Each atom's first call site, by class name, from the last pass. @see `Builder.getAtomOrigins` */
  let atomOrigins: ReadonlyMap<string, AtomOrigin> | undefined

  /**
   * Held by the host for its whole length, rather than only around each mutation.
   *
   * Extraction fills the encoder this sheet is emitted from and `toCss` reads it back, with a
   * deliberate macrotask between them. The compiler shares the AST both halves run against,
   * so a transform folding a module in that window would re-prepare a source the extraction
   * pass has already read and `toCss` has not finished reporting on. The host makes compiler
   * work wait instead; a fold is a few milliseconds and this is the one place correctness
   * depends on it.
   */
  /**
   * Every file the loaded config was read from, declared to Vite as a config file.
   *
   * `configResolved` declares the config's import graph, which is all there is to read before the
   * config is loaded. A preset named by path — `presets: ['./preset.ts']` — is bundled on its own as
   * the config loads, so its files are in no import of the config's, and an edit to one reached
   * neither Vite's restart nor this plugin's watcher, which turns away a file no sheet was built
   * from: the server served the old preset until it was restarted by hand. The loaded config knows
   * them, so they are declared once it has loaded, and handed to the watcher, which reaches only
   * its root of itself.
   */
  const declareConfigDependencies = (activeBuilder: CompilationBuilder) => {
    const context = activeBuilder.context
    if (!configFileDependencies || !context) return
    const declared = new Set(configFileDependencies)
    const added: string[] = []
    for (const file of context.conf.dependencies) {
      const path = spelledAsVite(resolve(context.config.cwd, file))
      if (declared.has(path)) continue
      declared.add(path)
      configFileDependencies.push(path)
      added.push(path)
    }
    if (added.length && server) server.watcher.add(added)
  }

  const build = () =>
    host.runCssPass(async (activeBuilder) => {
      builder = activeBuilder
      if (server && activeBuilder.context) watchOutsideRoot(server, activeBuilder)

      // Writes the `styled-system` artifacts, which is what lets this plugin be a project's
      // only codegen. On the first pass it writes all of them; afterwards only what a config
      // change affected. `buildStart` below is what makes the first pass early enough to count.
      await activeBuilder.emit()
      declareConfigDependencies(activeBuilder)

      activeBuilder.extract()

      // A full macrotask yield, not just a microtask: extraction and stylesheet emission are
      // the two largest synchronous blocks this plugin runs, and a dev server is answering
      // module requests on the same loop. Splitting them caps how long any queued response
      // waits at the longer single block instead of their sum. In a build the extra tick is
      // noise.
      await new Promise<void>((settle) => setImmediate(settle))

      if (activeBuilder.context) {
        session.utilityLayer = activeBuilder.context.config.layers?.utilities ?? 'utilities'
        session.extractedFiles.clear()
        for (const file of extractedSourceFiles()) session.extractedFiles.add(extractedFileKey(file))
        // Again, now that extraction has globbed: for the links a pattern's wildcard went through.
        if (server) watchOutsideRoot(server, activeBuilder)
      }

      let graphAtomHashes: Set<string> | undefined
      if (activeBuilder.context) {
        activeBuilder.context.encoder.atomizeObservedRecipes()
        // Captured before baseline/staticCss generation. Graph atoms can be removed when no
        // transformed module emits them; explicit staticCss atoms remain outside this set and
        // continue to act as a safelist.
        graphAtomHashes = new Set(activeBuilder.context.encoder.atomic)
      }

      // The whole stylesheet, so it carries the `@layer` order statement itself.
      const css = activeBuilder.toCss({ layerParams: true })
      atomOrigins = devSourcemap ? activeBuilder.getAtomOrigins?.() : undefined

      session.prunableClasses.clear()
      session.viewTransitionClasses.clear()
      if (graphAtomHashes && activeBuilder.context) {
        const decoder = activeBuilder.context.decoder.collect(activeBuilder.context.encoder)
        for (const atom of decoder.atomic) {
          if (graphAtomHashes.has(atom.hash)) session.prunableClasses.add(atom.className)
        }
        for (const transition of decoder.view_transitions) {
          session.viewTransitionClasses.add(transition.className)
          session.prunableClasses.add(esc(transition.className))
        }
      }

      return css
    })

  const generate = () => {
    // Two loads racing for the same generation — the client and SSR environments after one
    // edit — join one pass instead of chaining a second identical one behind it.
    if (command === 'serve' && pending && pendingGeneration === changeGeneration) return pending
    pendingGeneration = changeGeneration
    pending = Promise.resolve(pending)
      .catch(() => undefined)
      .then(build)
    return pending
  }

  /**
   * The pass that runs before Rollup resolves anything, and the sheet it produced.
   *
   * `emit` writes `styled-system/`, and reaching it through `load` is too late to be what a
   * fresh clone needs: `load` runs when the *virtual module* is requested, and a module's
   * imports are all resolved before any of them is loaded. So `app/root.tsx` importing both
   * `styled-system/css` and `virtual:bamboo.css` has the first resolved while the directory is
   * still absent — the client build carried on and externalised it, the ssr build failed with
   * "Rolldown failed to resolve import", and `vite dev` served an error overlay. `buildStart` is
   * the first hook Rollup calls, and it precedes all of that.
   *
   * Memoised, and consumed by the first `load` rather than regenerated for it. `buildStart` runs
   * once per environment against this one shared instance, and nothing can have invalidated the
   * result in between — the modules that would invalidate it have not been transformed yet.
   * Regenerating would mean a second full extraction on every cold start, to produce the same
   * bytes.
   */
  let prebuilt: Promise<string> | undefined
  let prebuildStarted = false
  const prebuild = async () => {
    // Once per shared plugin instance, not once per environment. `buildStart` fires for each of
    // them against this one instance, so every caller joins the first one's generation. Once it
    // settles the artifacts are already on disk, which is the whole point of running here. A
    // `vite build --watch` rebuild is covered for the same reason, and `emit` re-writes what a
    // config change affected either way.
    if (!prebuildStarted) {
      prebuildStarted = true
      prebuilt = generate()
    }
    // After the cold sheet is consumed, a later load owns generation through `pending`. A
    // concurrent environment's buildStart must join that work as well: resolving imports while
    // `builder.emit()` is still updating generated artifacts races the files this hook exists to
    // put on disk first.
    const attempt = prebuilt ?? pending
    if (!attempt) return
    try {
      await attempt
    } catch (error) {
      // A failed watch generation must be retryable. Guard the reset by identity: several
      // environments can observe the same rejection, and a late observer must not clear a newer
      // attempt another generation has already started.
      if (prebuilt === attempt || (prebuilt === undefined && pending === attempt)) {
        prebuildStarted = false
        prebuilt = undefined
      }
      throw error
    }
  }

  /**
   * The dev config graph is independent of Builder setup and is needed one hook earlier. Keep
   * its module load and graph walk single-flight as well: shared plugins may be resolved for
   * client and SSR concurrently, but both describe the same Vite config.
   */
  const configDependencyLoaders = new Map<string, () => Promise<Set<string>>>()
  const discoverConfigDependencies = (root: string) => {
    const projectRoot = cwd ?? root
    let discover = configDependencyLoaders.get(projectRoot)
    if (!discover) {
      const created = createRetryableLazy(async () => {
        const { findConfig, getConfigDependencies } = await loadConfigModule()
        const configFile = findConfig({ cwd: projectRoot, file: configPath })
        return getConfigDependencies(configFile).deps
      })
      configDependencyLoaders.set(projectRoot, created)
      discover = created
    }
    return discover()
  }

  return {
    name: 'bamboocss:css',

    // Both `serve` and `build`: source compilation and virtual CSS use one representation in
    // both commands.

    /**
     * One instance for every environment of a build, rather than one per environment.
     *
     * Vite re-reads the config file once per environment, so a project that lists this plugin
     * in `vite.config.ts` — every project — got a *fresh* instance per environment, each with
     * its own compilation session, context and ts-morph project. Nothing an environment
     * established could then be seen by the next one, which is the premise the reachability
     * accounting below is built on, and it also meant the whole config load and extraction
     * happened once per environment.
     */
    sharedDuringBuild: true,

    async configResolved(config) {
      command = config.command
      host.setCommand(config.command)
      host.setWatch(config.command === 'build' && config.build.watch != null)
      devSourcemap = config.command === 'serve' && Boolean(config.css?.devSourcemap)
      host.setDevSourcemap(devSourcemap)
      session.sourcemap = config.build.sourcemap
      session.cssCodeSplit = config.build.cssCodeSplit
      session.nestsLayers = config.command === 'build' && !config.build.lib
      session.refusesBundleKeys = bundlerRefusesBundleKeys(config)
      ssrBuildOptions = { ssr: config.build.ssr, ssrEmitAssets: config.build.ssrEmitAssets }
      session.ssrBuild = ssrBuildOptions

      /**
       * Tell Vite that `bamboo.config.ts` is a config file, so editing one restarts the server.
       *
       * Tokens live there, and they are what a designer iterates on most — "restart the dev
       * server to see a colour change" is the wrong instruction for the file most likely to be
       * edited all afternoon. Nothing watched it: `watch` is the CLI's own watcher, and a
       * project running `vite dev` never reaches it.
       *
       * A restart rather than re-emitting the stylesheet. The two plugins share one context now,
       * and the compiler re-derives everything it holds when `Builder.setup` replaces it — so the
       * half-updated state this used to prevent, with the compiler naming classes from the old
       * config against a sheet emitted from the new one, can no longer happen. What a restart
       * still buys is the rest of the server: a changed `outdir`, a preset that adds an entry
       * point, and every module Vite has already transformed against the previous config.
       *
       * Through Vite's own list rather than a watcher of ours. Vite adds these paths to the
       * files it watches, which is what reaches a config *outside* `root` — a monorepo with one
       * config above `apps/web`, or a preset resolved into `node_modules`, neither of which the
       * project watcher covers. It also means the restart is Vite's, with its own concurrency
       * guard and its own error reporting, rather than a second implementation of both.
       *
       * The config's own import graph is resolved the way `Builder` resolves it, minus the
       * tsconfig paths it has not loaded yet at this point. `dependencies` globs are not
       * expanded here: they are declared as an escape hatch for a *config reload*, and turning
       * every file matching one into a full server restart is not what a project asking for
       * that meant.
       */
      // Scoped rather than returned early: everything below this runs in a build, and the
      // environment accounting it sets up is what keeps a two-environment build from pruning
      // a stylesheet the second one still contributes to.
      if (config.command === 'serve') {
        configFileDependencies = config.configFileDependencies
        try {
          const deps = await discoverConfigDependencies(config.root)
          config.configFileDependencies.push(...[...deps].map(spelledAsVite))
        } catch {
          // No config to watch. `load` reports that properly, with the message the CLI uses.
        }
      }

      // `builder` is defined only when the run drives Vite's environment builder — `vite build
      // --app`, or any framework that sets it, which is how react-router, Nuxt and SvelteKit
      // produce a client and an SSR bundle. Absent, exactly one environment is set up and
      // whatever it reaches is the whole build.
      //
      // Read here rather than from the `buildApp` hook alone because a framework builds its
      // environments from inside its own `buildApp`, and hook order between plugins is not
      // ours to rely on. This is known before any of that runs.
      if (config.builder && config.environments) {
        session.expectedEnvironments = new Set(Object.keys(config.environments))
      }
    },

    /**
     * The definitive environment list, for a run that reaches `builder.buildApp()` without
     * configuring `builder` — the shape `vite build` itself takes, where exactly one
     * environment is set up and pruning is therefore safe.
     */
    buildApp: {
      order: 'pre',
      async handler(builder) {
        session.expectedEnvironments = new Set(Object.keys(builder.environments))
      },
    },

    /**
     * Put `styled-system/` on disk before anything resolves an import of it.
     *
     * Normalized rather than rethrown as caught, for the reason the compiler's `buildStart`
     * gives: this evaluates the user's config and its hooks, and in dev anything that is not an
     * object crashes Vite's error middleware instead of being reported.
     */
    async buildStart() {
      try {
        await prebuild()
      } catch (error) {
        throw asError(error, `failed to generate ${VIRTUAL_CSS_ID}`)
      }
    },

    resolveId(id) {
      const query = queryOf(id)
      const base = id.slice(0, id.length - query.length)
      // Both spellings. Vite's own `?url` handling re-imports the *resolved* id with a
      // different query, so declining that leaves it unresolvable and the build fails naming
      // an import nobody wrote.
      if (base !== VIRTUAL_CSS_ID && base !== RESOLVED_ID) return null
      return `${RESOLVED_ID}${query}`
    },

    async load(id) {
      const query = queryOf(id)
      if (id.slice(0, id.length - query.length) !== RESOLVED_ID) return null

      // Here rather than in `build`, which is no longer only reached by a load: `buildStart`
      // generates the sheet whether or not anything imports it. The flag means the virtual
      // module was asked for, and `buildEnd` fails a build that never asked for it, as a dev
      // server says once when it compiled classes and nothing has.
      session.cssLoaded = true
      unimported?.loaded()

      // `?url` asks where the stylesheet is served, not for the stylesheet. A build never gets here
      // with it: Vite's CSS plugin loads it first, emitting the sheet as an asset and exporting that
      // asset's name. A dev server leaves `?url` to its asset plugin, which skips an id with no file
      // behind it, so the CSS itself came back as the module: a parse failure in the SSR runner and
      // a syntax error in the browser. Answered the way that plugin answers for a file, with the URL
      // a `<link>` fetches, which the dev server serves as the stylesheet since the request accepts
      // `text/css`.
      if (command === 'serve' && URL_QUERY.test(query)) {
        return `export default ${JSON.stringify(devStylesheetUrl(server?.config))}`
      }

      const generationAtStart = changeGeneration
      if (command === 'serve' && servedCss?.generation === generationAtStart) {
        // The environment that hit the memo still has to register the extracted files against its
        // own graph, or it would never be invalidated. `transform` does that, after every load.
        return servedCss.map ? { code: servedCss.css, map: servedCss.map } : servedCss.css
      }

      let css: string
      let map: CssSourceMap | undefined
      try {
        // Resolve the dev validator before taking a generation. Once the generation promise
        // settles, validation must remain in the same continuation with no intervening await:
        // Builder serializes its work through `pending`, but the shared session inventory is
        // replaced on every pass. Waiting for the chunk between those two steps would let a
        // concurrent environment validate old bytes against a newer rule inventory. A rejected
        // chunk attempt leaves `prebuilt` untouched for the next request to retry.
        const cssOutput = command === 'serve' ? await loadCssOutput() : undefined
        const validateDevCss = cssOutput?.pruneStaticCss

        // The `buildStart` pass, the first time. Cleared as it is taken, so a reload in dev —
        // which is what an invalidation ends in — regenerates rather than replaying it.
        const first = prebuilt
        prebuilt = undefined
        css = await (first ?? generate())

        // Development cannot tree-shake against a complete Rollup graph because modules arrive
        // lazily. It still performs the complete rule-inventory validation before serving the
        // sheet, uses the exact same global atom names, and omits every recipe rule. Keeping the
        // parser here means an unimported prebuild never pays for the CSS-output closure; the
        // final production reachability removal remains in `generateBundle`.
        if (validateDevCss) css = validateDevCss(css, session, { prune: false })

        // Off the served text, after every rewrite of it above: a map is positions into
        // exactly the bytes the browser parses. Vite inlines it into the module it serves
        // for the stylesheet, and DevTools then names the call site behind each rule.
        if (devSourcemap && atomOrigins?.size) map = cssOutput?.cssSourceMap?.(css, atomOrigins)
      } catch (error) {
        throw asError(error, `failed to generate ${VIRTUAL_CSS_ID}`)
      }

      // Recorded only when no file event raced the pass: a build that started before an edit
      // landed is still the answer to this request — exactly as before — but must not be
      // remembered as current.
      if (command === 'serve' && generationAtStart === changeGeneration) {
        servedCss = { generation: generationAtStart, css, map }
      }

      // Every file the extractor reads is a source for this module, so editing one has to
      // invalidate it, which is what makes `vite build --watch` correct. The dev server registers
      // the same set from `transform` instead, where Vite cannot drop it. The session set was
      // assigned from `extractedSourceFiles()` by the generation just awaited, so reading it back
      // avoids re-globbing the include patterns once per environment per rebuild.
      if (command === 'build' && this.addWatchFile) {
        for (const file of session.extractedFiles) this.addWatchFile(file)
      }

      return map ? { code: css, map } : css
    },

    /**
     * Register every extracted file against the stylesheet, in the graph that just asked for it.
     *
     * In dev this has to happen here rather than in `load`. Vite attaches what `load` registers to
     * the module's node in the graph, and a request for a module the graph has no node for yet runs
     * `load` first and creates the node afterwards, so everything `load` registered is dropped
     * without a word. `vite:css-analysis` then records no importer edges, Vite's own propagation
     * never reaches the sheet in that environment, and the watcher below does not force a reload
     * either, because the edited file does have a module there. The component repaints with a class
     * whose rule never arrives, and stays that way until a restart.
     *
     * A browser's import never meets it, since the importer's analysis creates the node before the
     * sheet is requested. A `transformRequest` that reaches the sheet first does. TanStack Start
     * sends one on every page load when `__root.tsx` imports the stylesheet: its dev-only SSR style
     * collection transforms the sheet in the client environment on the server, before the browser's
     * import has put a node there.
     *
     * By `transform` the node exists, and the context is the one `vite:css-analysis` reads after
     * every plugin has run, so the edges are recorded however the request arrived. From the
     * session's set rather than `extractedSourceFiles()`, which re-globs the include patterns per
     * call; every pass assigns the set from that same expression.
     *
     * Filtered by id, so a bundler that honours hook filters never calls in for any other module.
     * The exact check stays for one that does not.
     */
    transform: {
      filter: { id: /virtual:bamboo\.css/ },
      handler(_code, id) {
        if (command !== 'serve') return
        const query = queryOf(id)
        if (id.slice(0, id.length - query.length) !== RESOLVED_ID) return
        // A `?url` module exports a URL no source edit changes. Vite's import analysis treats the
        // files a JavaScript module registers as its imports, so registering them here would make
        // every extracted file one. The stylesheet behind that URL is `?direct`, which registers
        // them itself.
        if (URL_QUERY.test(query)) return
        if (this.addWatchFile) {
          for (const file of session.extractedFiles) this.addWatchFile(file)
        }
      },
    },

    configureServer(devServer) {
      server = devServer
      if (builder?.context) watchOutsideRoot(devServer, builder)

      // Not under Vitest, whose server runs in `test` mode: it serves test files rather than the
      // application's entry, and a test that leaves the stylesheet out was not written to be styled.
      if (devServer.config.mode !== 'test') {
        unimported = watchUnimportedStylesheet(
          (middleware) => devServer.middlewares.use(middleware),
          (compiled) => devServer.config.logger.warn(unimportedStylesheetWarning(devServer.config.root, compiled)),
        )
        session.noteDevCompile = unimported.compiled
      }

      /**
       * The graph the stylesheet's own module lives in, which is the one that has to reach it.
       *
       * `transform` registers every extracted file with `addWatchFile`, and `vite:css-analysis`
       * turns those into real importer edges — the virtual module ends up a direct importer of
       * each file the extractor read. So an edit to any of them propagates to the stylesheet on
       * Vite's own pass, in whichever environment holds that edge.
       *
       * The client one, because CSS is a client concern: an ssr environment never applies a
       * stylesheet update, and asking whether *any* environment matched would skip the forced
       * reload below for a server-only module whose styles the client still has to be told
       * about. Vite 5 has one graph and no `environments`, where the question is exact.
       */
      const clientGraph: { getModulesByFile: (file: string) => { size: number } | undefined } =
        devServer.environments?.client?.moduleGraph ?? devServer.moduleGraph

      // The extractor's exact read-set decides what matters, rather than a second glob that
      // misses resolver-loaded values outside `include`.
      const invalidate = (file: string, event: 'create' | 'update' | 'delete') => {
        const activeBuilder = builder
        const ctx = activeBuilder?.context
        if (!ctx) return
        const absoluteFile = extractedFileKey(ctx.runtime.path.abs(ctx.config.cwd, file))
        const wasExtracted = session.extractedFiles.has(absoluteFile)
        const changesConfigMembership = event !== 'update' && activeBuilder.isPotentialConfigDependency(absoluteFile)
        // An unknown update/delete cannot have contributed to the current sheet. An addition is
        // different: it may be the first member of an include glob, so only reconciliation can
        // decide. Recording it before invalidation lets the next setup perform that one glob.
        if (
          !wasExtracted &&
          (event !== 'create' || (!activeBuilder.isPotentialSourceFile(absoluteFile) && !changesConfigMembership))
        )
          return
        host.noteSourceChange(absoluteFile, event, { needsConfigReload: changesConfigMembership })

        // Whatever was built no longer reflects the world. Every path that can invalidate the
        // stylesheet module starts at this watcher and this guard, so the bump is complete.
        changeGeneration++

        // The `buildStart` pass predates this edit, so it can no longer stand in for a first
        // load. Before the early return below, which is taken when the stylesheet has never been
        // requested — exactly the state in which that pass is still waiting to be handed over.
        prebuilt = undefined

        // The module an import of the stylesheet loads, and the one a `<link>` to its `?url` loads —
        // the only one a project that links the sheet has.
        const sheets = [RESOLVED_ID, `${RESOLVED_ID}?direct`].flatMap((sheetId) => {
          const sheet = server?.moduleGraph.getModuleById(sheetId)
          return sheet ? [sheet] : []
        })
        if (!sheets.length) return

        // Already Vite's job. Forcing it as well does not merge with that pass — it is a second
        // `updateModules`, so the browser is told twice and refetches the whole stylesheet
        // twice, 36 kB a copy on the app this was measured on. What is left for this watcher is
        // the case it exists for: a file the extractor reads that never became a module, where
        // Vite matches nothing and nothing would repaint at all.
        if (wasExtracted && clientGraph.getModulesByFile(absoluteFile)?.size) return

        for (const sheet of sheets) {
          server?.moduleGraph.invalidateModule(sheet)
          void server?.reloadModule(sheet)
        }
        logger.debug('vite', `styles invalidated by ${absoluteFile}`)
      }

      devServer.watcher.on('change', (file) => invalidate(file, 'update'))
      devServer.watcher.on('add', (file) => invalidate(file, 'create'))
      devServer.watcher.on('unlink', (file) => invalidate(file, 'delete'))
    },

    generateBundle: {
      order: 'post',
      async handler(outputOptions, bundle, isWrite) {
        const context = this as OutputContext
        try {
          await pruneEmittedSheets(context, session, outputOptions, bundle, isWrite, pruneCss, false, false)

          const { containsGeneratedCssAsset } = await loadCssOutputModule()
          const environment = context.environment
          const environmentName = environment?.name ?? 'default'
          const replacesGeneratedStylesheet = containsGeneratedCssAsset(bundle)

          // Opened only to read this environment's own view; nothing here prunes, so the stage
          // an earlier projection recorded is left standing.
          const outputProjection = session.beginOutputProjection(environmentName, outputOptions, bundle, false)
          try {
            // A stylesheet that vanishes between here and disk is the worst shape a failure takes:
            // the build is green, every class in the markup is real, and nothing is styled. The
            // compiler knows it produced classes, so it can also insist something carries them —
            // in the same spirit as the unimported-`virtual:bamboo.css` check, which catches the
            // other way to end up with classes and no rules.
            // Only the environment that served the stylesheet answers for it.
            if (!outputProjection.cssLoaded) return
            if (!session.transformedFiles.size) return

            /**
             * An SSR bundle emits no CSS assets, and is not supposed to.
             *
             * `build.ssrEmitAssets` is off by default, so Vite discards them: the client build is
             * what carries the stylesheet, and a server bundle that imports `virtual:bamboo.css`
             * from shared code — a root component, a layout — still asks this plugin to load it.
             * Which means the environment *served* the sheet and then emitted nothing, and the
             * check below read that as the failure it exists to catch.
             *
             * It fails a build that is entirely correct. Qwik's `vite build --ssr` is the shape
             * that showed it: 7/7 calls compiled, the client bundle carrying the stylesheet, and
             * the server bundle refusing to finish. React Router does not hit it only because its
             * plugin turns `ssrEmitAssets` on.
             *
             * Read per environment where that exists, falling back to the run's own config, so
             * Vite 5's single-config builds are answered by the same question.
             */
            const buildOptions = environment?.config?.build ?? ssrBuildOptions
            if (buildOptions?.ssr && !buildOptions.ssrEmitAssets) return

            /**
             * A server bundle that kept the stylesheet *module* is not missing it.
             *
             * Astro's prerender build turns `ssrEmitAssets` on and still emits no CSS asset: its
             * own CSS plugin reads the stylesheet off the chunk that bundled it and inlines it into
             * each page's HTML. The chunk still lists the module, which is the one thing a plugin
             * that dropped the sheet could not leave behind. A client bundle gets no such pass —
             * a browser is only styled by an asset.
             */
            if (buildOptions?.ssr && bundleHoldsStylesheetModule(bundle)) return

            if (!replacesGeneratedStylesheet) {
              throw new Error(
                `bamboocss: ${session.transformedFiles.size} module(s) were compiled to Bamboo class values, but no ` +
                  `emitted asset carries the generated stylesheet. The build would ship unstyled.\n\n` +
                  `This happens when another plugin, or the bundler itself, drops or replaces the CSS asset after it is ` +
                  `emitted. If you are on Rolldown, report this — the rename that used to cause it is already disabled ` +
                  `there. Otherwise look for a plugin running in \`generateBundle\` that rewrites CSS assets.`,
              )
            }
          } finally {
            outputProjection.restore()
          }
        } catch (error) {
          // Nothing else says this output failed: a failure in `generateBundle` reaches no hook.
          session.abandonOutput?.(context.environment?.name ?? 'default')
          throw error
        }
      },
    },
  }
}
