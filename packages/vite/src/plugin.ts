import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

import { logger } from '@bamboocss/logger'
import type { ImportMapOutput } from '@bamboocss/types'
import { emittedModuleCandidates, specifierAfterComments, truncateList } from '@bamboocss/shared'
import type { Plugin } from 'vite'
import { bamboocssCompiledRuntime } from './compiled-runtime'
import { asError, bamboocssCss, bamboocssCssEarly, bamboocssCssSettled, isStylesheetUrl, VIRTUAL_CSS_ID } from './css'
import { extractedFileKey, normalizeFsPath } from './fs-path'
import { bare } from './class-name'
import { createCompilationHost, type CompilationGeneration } from './compilation-host'
import type { FoldRefusal, FoldUnknown } from '@bamboocss/native-extractor'
import { MAX_CX_COMBINATIONS } from './combinations'
import { compoundEntry, compoundLostIn, parseCompoundEntry, shortCompoundNames } from './compound-class'
import type { FoldResult, SkipReason, SkippedCall } from './fold'
import { loadCssOutputModule, loadFoldModule, loadNodeModule } from './lazy-modules'
import { createSideEffectsCheck } from './side-effects'
import { writtenClasses } from './written-classes'
import type { StaticStyleSetCompiler } from './style-set'
import {
  commitWrittenSheets,
  createStaticCompilationSession,
  emittedSheetFor,
  remainingEnvironments,
  selectorClassName,
  writtenOutputKey,
  type DeferredSheet,
  type EmittedSheet,
  type StaticCompilationSession,
} from './static-session'

export interface BambooVitePluginOptions {
  /** Path to `bamboo.config.ts`. Resolved the same way the CLI resolves it. */
  configPath?: string
  cwd?: string
  /**
   * Report every call site the compiler rejected, and why, per file.
   *
   * @default false
   */
  reportSkipped?: boolean
  /**
   * Print a coverage summary when the build finishes: how many calls compiled, in how many
   * files, and how many `cx()` calls join classes at runtime.
   *
   * On by default. Without it there is no signal that the transform did anything, and
   * no way to tell a project where everything folds from one where nothing does.
   *
   * @default true
   */
  reportSummary?: boolean
  /**
   * Maximum complete selections compiled for one runtime `cva`/`sva` call. This bounds
   * build time and memory for the exact compound-variant decision table. @default 65536
   */
  maxRecipeStates?: number
  /**
   * Remove rules for atoms no compiled module can emit. Builds only; dev never prunes.
   *
   * Off ships the whole extracted stylesheet: every rule the source graph produced, including
   * ones nothing reaches. Larger, and never wrong *by pruning*. Bamboo still refuses a sheet
   * which lacks a compiler-owned rule named by live JavaScript; disabling pruning cannot make
   * that mixed-generation output styled.
   *
   * The pruned sheet is also renamed to a hash of its own bytes, and that is not a separate
   * setting because it cannot safely be one. Rollup and Rolldown expand `[hash]` before
   * `generateBundle`, where pruning has to run, so the name Vite assigned describes the sheet
   * as it was *before* pruning. Leaving that name on pruned bytes is how a stale stylesheet
   * outlives a deploy — a change to reachability alone, which is what upgrading Bamboo is,
   * leaves identical source CSS under an identical name with different content, and a CDN
   * holding that key keeps serving the old one. So the bytes and the name move together or
   * neither does.
   *
   * Reach for this if something downstream derives an artifact from the stylesheet's *content*
   * during `generateBundle` before Bamboo runs — subresource integrity is the clear case, since
   * an `integrity` attribute is a digest of the bytes and no amount of reference rewriting can
   * carry it across an edit — or to rule pruning out while diagnosing a missing rule. Where the
   * consumer can be moved after Bamboo instead (`order: 'post'`, `writeBundle`, `closeBundle`),
   * do that and keep the pruning.
   *
   * @default true
   */
  pruneCss?: boolean
  /**
   * Give each chunk that not every page loads a stylesheet of the utilities it uses, and keep
   * the rest in the entry sheet: a lazily loaded chunk, and where every page is an entry of its
   * own, as in an MPA or under Vike, a chunk only some pages import. Builds only, and only where
   * Vite's own `build.cssCodeSplit` is on. A server environment splits only what it imports
   * lazily, and keeps the sheet whole under `@vitejs/plugin-rsc` and Astro, which link a server
   * chunk's stylesheets only where a module of it imports CSS itself.
   *
   * A rule several chunks use is copied into each of their sheets, so that a page downloads what
   * its own chunks use rather than what every page's do. It stays in the entry sheet where every
   * page uses it, or where most pages would download a copy. Precedence does not depend on which
   * sheet a rule is in, since it lives in the cascade sublayers, and the few rules whose order
   * within one does decide something stand together in each sheet that holds any of them.
   *
   * Where a server renders the pages, a rule several chunks use goes only into sheets the page
   * links with its markup. A build that does not say whether one does, as calling Vite's `build()`
   * does not, copies nothing: a rule goes with the one chunk using it, or stays.
   *
   * @default true
   */
  splitCss?: boolean
  /**
   * Write one class for the atoms of each class string, in production builds: `<div className={css({ … })}>`
   * gets one class however many declarations it has.
   *
   * The compiler names the string by one compound class, and the stylesheet adds that class to every
   * rule its atoms have. An element then matches the same rules, in the same cascade sublayers and
   * the same order, and renders the same; the markup and the compiled code carry one name where they
   * carried one per declaration. A compound the runtime `cx` may meet — handed to a component,
   * exported, joined with a class passed in — is registered with it, and it merges the compound as
   * its atoms, writing it back whole where nothing overrode one. One only an element reads is not.
   * A component that takes an element's `className` back off it, through `cloneElement`, and joins
   * it with `cx()` is the one reader the build cannot see: turn this off where one does.
   *
   * The dev server always writes atoms, which match the same rules, and so does a build with
   * `pruneCss: false`, since compounds are given their rules by the pass that turns off.
   *
   * @default true
   */
  compoundClasses?: boolean
  /**
   * Write a component that only styles an element out where it is used, in production builds:
   * `<Button className={className}>` becomes the `<button>` it renders, with one class composed from
   * the styles of every component down to it and the class it is given.
   *
   * A component is written out when it is a function of its props returning one element whose
   * attributes are literals, props, conditions over props and functions its module declares; whose
   * class is composed as `cx()` composes one — styles the build knows exactly, literal classes,
   * props, conditions over them, and calls of a `cva()` or a recipe of the config selecting variants
   * by literals and props; and which holds text, props, conditions over them, the `children` prop
   * once, and intrinsic elements of the same kind, which are written out around what the element
   * holds. A function of the module is named only where the element is in that module and nothing
   * shadows it. A variant the element passes a literal for is decided, and one it passes an
   * expression for is looked up. Nested ones are written out the same way, across modules, down to an
   * intrinsic element, and so are React's `memo()` and `forwardRef()` of one, a `ref` going to the
   * element `forwardRef()` gives it. Anything else keeps the component: another component among what
   * it writes around its children, a hook or any other call, a statement before the `return`, a
   * `ref` a component does not give on that way, a `memo()` with a comparison of its own, a spread
   * of the element's props, or a component of a package installed in `node_modules`. A workspace
   * package linked there, such as a design system imported as `@acme/ds`, is read where the link
   * leads, as the project's own modules are.
   *
   * With React, an element is written out only where it reaches the page itself: a child of an
   * intrinsic element, or of one written out to one, or what a component returns, through
   * conditions, arrays, fragments and the callbacks of `.map()` and `Array.from()`. One handed to
   * another component, as a child, a prop, a variable or what a helper returns, keeps its
   * component, since that component can tell them apart: by `child.type`, or by cloning it with
   * props of its own. And what the element passes is written where the component reads it only
   * where that changes nothing: read once, or read again where reading it runs nothing.
   *
   * With Solid, where its plugin compiles every module's JSX, an element is written out wherever it
   * is: what it makes is DOM, which no component can tell apart from the element's. A prop whose
   * expression calls anything, such as a signal, is a getter there, run each time the component
   * reads the prop and only then, so it is written where each read is, however many there are. A
   * component destructuring its props reads each once, where it is made, so it is written out only
   * where nothing it destructures is read reactively. Where Solid's plugin shares the build with
   * React's, React's rules hold, and that one too.
   *
   * The dev server keeps every component, and so does a build with Vue's JSX plugin in it: a Vue
   * component's root element takes the `class` and attributes the component does not declare, which
   * writing it out would lose. With Solid, `bamboocss()` has to come before Solid's plugin, which
   * compiles away the JSX this reads; the build warns where it does not.
   *
   * @default true
   */
  inlineComponents?: boolean
}

const DEFAULT_EXTENSIONS = /\.(?:[cm]?[jt]sx?|tsrx)$/
/** Sources a framework plugin compiles to JavaScript, which the post plugin folds. MDX is one too. */
const SFC_EXTENSIONS = /\.(?:vue|svelte|astro|mdx)$/i
/**
 * Framework script submodules. Vue spells `lang.ts` as a bare query key; Svelte uses
 * `lang=ts`; both set `type=script`. The compiler must see that JS, not the wrapping SFC —
 * folding the SFC uses parser:before offsets that do not match the file Vite emits.
 */
const SFC_SCRIPT_QUERY = /[?&](?:type=script(?:&|$)|lang\.tsx?(?:&|$)|lang=tsx?(?:&|$)|lang\.jsx?(?:&|$))/i
const SFC_JSX_QUERY = /[?&](?:lang\.tsx|lang=tsx|lang\.jsx|lang=jsx)(?:&|$)/i
const SFC_SCRIPT_TAG = /<script[\s>/]/i
/**
 * What MDX compiles a document to: its content as a function, whichever JSX runtime it calls,
 * declared at the start of a line. A document that reaches this uncompiled, with no MDX plugin
 * ahead of it, fails in Vite whichever this answers.
 */
const COMPILED_MDX = /^(?:export default )?function (?:_createMdxContent|MDXContent)\b/m
const NODE_MODULES = /node_modules/
const TRANSFORM_META_KEY = 'bamboocss:transform'
const TRANSFORM_ARTIFACT_VERSION = 10 as const

/**
 * Queries that make Vite serve something other than the module's own source.
 *
 * `./theme.tsx?raw` is a module whose text is `export default "…"`, and `?url`, `?worker` and
 * `?sharedworker` are wrappers of the same kind. The query has to be stripped before the
 * extension is tested — otherwise nothing matches `.tsx` — and stripping it is what made these
 * look like the file itself. The transform then handed the wrapper's text to ts-morph *under
 * the real file's path*, overwriting the parsed module every fold reads for that path.
 *
 * That is not theoretical: a module folding `css(shared)` against a sibling the entry also
 * imported as `?raw` failed the build with "1 call(s) could not be compiled" — the compiler
 * had read `export default "…"` and found no `shared` to resolve. The advice it prints, to
 * make the value statically analyzable, is unfollowable, because the source already was.
 *
 * Whether it bites depends on which of the two ids Rollup transforms last, so the same project
 * can build and then stop building because an import moved.
 *
 * A deny list rather than an allow list of benign queries: dev ids carry `?t=` after an edit
 * and `?import` when a dynamic import is rewritten, and rejecting an unrecognised one of those
 * would silently stop folding a module rather than loudly refuse it.
 *
 * Exactly these four, matching Vite's own `SPECIAL_QUERY_RE`. The list was drafted wider —
 * `?inline`, `?no-inline`, `?worklet`, `?init` — and every one of those was wrong: Vite has no
 * `worklet` query at all, `?init` is `.wasm` only and that extension is already rejected below,
 * and `inline`/`no-inline` merely pick base64-versus-file for something that *already* matched
 * `raw`/`url`, so `./a.tsx?inline` is served as the module's own source. Rejecting an id that
 * carries real source is the expensive direction: the transform declines, its atoms never reach
 * the reachability set, pruning removes their rules, and the runtime still returns the class
 * names — unstyled elements, no error. Only names verified against Vite belong here.
 *
 * Note `?worker_file`, which is how dev serves a worker's *real* source, is deliberately absent
 * and must stay absent. It contains "worker" and is the obvious next entry; adding it would
 * stop folding every worker module in dev, silently, by the mechanism above.
 *
 * Tested against the whole id rather than a split-off query, so it cannot disagree with
 * `queryOf` in `css.ts` about where the query starts.
 */
const WRAPPED_MODULE_QUERY = /[?&](?:raw|url|worker|sharedworker)(?:&|=|$)/

export const shouldTransform = (id: string) => {
  // Rollup marks a virtual module by prefixing its id with a NUL. Those have no file
  // on disk, so the CSS extractor never reads them and a class folded here could have
  // no rule behind it — besides which, the id is not a path ts-morph should be given.
  if (id.startsWith('\0')) return false
  if (WRAPPED_MODULE_QUERY.test(id)) return false

  const [filePath] = id.split('?')
  if (!filePath) return false
  if (NODE_MODULES.test(filePath)) return false
  return DEFAULT_EXTENSIONS.test(filePath) || SFC_EXTENSIONS.test(filePath)
}

/**
 * Path ts-morph should parse for this transform.
 *
 * A `.vue` / `.svelte` / `.astro` id is either a raw SFC (skip — offsets would not match), a
 * `type=script` submodule, or the framework's compiled JS stored under the SFC path. The last
 * two are JavaScript or TypeScript: parsing them as the SFC would run `parser:before` and fold
 * the wrong bytes. A sibling `.ts`/`.tsx` path preserves JSX parsing and skips those hooks.
 *
 * Returns `null` when the module is still a raw SFC and must be left to the framework plugin.
 * Astro frontmatter is `---`, not `<script>`, so a tag check alone would parse the template.
 *
 * An `.mdx` id is the document or MDX's JavaScript for it, which is JSX calls and the document's
 * own imports and exports — parsed as TSX, since MDX can be told to keep JSX as it is.
 */
/** The module specifiers that reach bamboo — the `styled-system` paths and any `importMap` — per context. */
const entrypointNeedles = new WeakMap<object, string[]>()

/**
 * Whether a module's text names a bamboo entrypoint at all.
 *
 * A textual test on purpose: it runs before the module is parsed, on modules outside the
 * extraction inventory, to decide whether parsing is worth it. The outdir's own name is among
 * the needles, so a relative import of the generated `styled-system` counts too.
 */
export const namesEntrypoint = (ctx: { imports: { outdir: string; value: ImportMapOutput<string> } }, code: string) => {
  let needles = entrypointNeedles.get(ctx)
  if (!needles) {
    const outdirName = ctx.imports.outdir.split('/').filter(Boolean).at(-1)
    needles = [
      ...new Set([outdirName ?? '', ...Object.values(ctx.imports.value).flat()].filter((needle) => needle.length > 0)),
    ]
    entrypointNeedles.set(ctx, needles)
  }
  return needles.some((needle) => code.includes(needle))
}

/**
 * A module specifier in an import, export-from, dynamic import or require — or, where one would
 * be, the opening of a comment, which `specifierAfterComments` reads past.
 *
 * Looked ahead at rather than consumed, so a false start costs nothing. A keyword that ends a
 * string or a quoted word — `"import"` as a key, `'… copy from'`, a comment's `the "import"
 * below` — stands before that string's closing quote, which reads as a specifier opening. Taken
 * for one, it swallowed everything up to the next quote, the opening of the real specifier lines
 * later, and that import was never read. Now the false start leaves a specifier naming nothing,
 * and the scan goes on from the keyword. No specifier spans a line, so none read here does.
 */
const MODULE_SPECIFIER = /\b(?:from|import|require)\s*\(?\s*(?=['"]([^'"\n]+)['"]|\/[*/])/g
/** Extra spellings to try when the specifier has no emitted JavaScript extension. */
const SPECIFIER_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '/index.ts',
  '/index.tsx',
  '/index.js',
]

/** What `importsSourceModule` answers a specifier from. */
export interface SourceResolution {
  /** Whether a path is a module the inventory covers — or one the compiler holds an overlay of. */
  isSourceModule: (filePath: string) => boolean
  /** Where a tsconfig `paths` mapping sends a specifier, when one matches. */
  resolveAlias: (specifier: string) => string | undefined
  /** The tsconfig `baseUrl`, absolute, which a bare specifier is tried against too. */
  baseUrl: string | undefined
  /** Whether the inventory holds files of a package, by name. */
  isSourcePackage: (name: string) => boolean
}

/** The package a bare specifier names: its scope and name, or its first segment. */
const packageNameOf = (specifier: string) => {
  const segments = specifier.split('/')
  return specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0]!
}

/**
 * Whether a module imports a module the extraction inventory covers.
 *
 * Answered from `include`, the filesystem and the compiler's overlays — no parse — which is
 * what makes it affordable to ask of every module. A specifier is followed the ways the native
 * evaluator follows one (`resolve` in `evaluator.rs`), since a call the compiler can fold is one
 * whose import that evaluator reaches: a relative or absolute path tried against the file names
 * a bundler would, a tsconfig `paths` mapping through `resolveAlias` — supplied from the fold
 * chunk so the tsconfig-path resolver stays out of the public entry — the `baseUrl`, and a
 * package by name, when the inventory holds its files. A workspace design system imported as
 * `@acme/ds` is compiled from source, so a module calling it has to be compiled too; a published
 * package ships its own output. A subpath import (`#…`) resolves through the importer's
 * `package.json`, which this does not read, so one counts.
 *
 * A specifier is read past a comment in front of it, as extraction's scan reads it, and past a
 * quoted word ending in a keyword (see `MODULE_SPECIFIER`), and one spelled with an escape counts,
 * since it names a file only once decoded. Each was missed: the module was skipped, and a recipe
 * call in it shipped uncompiled, to throw when it was loaded. `specifier-scan-oracle.test.ts`
 * judges this scan against a parser.
 *
 * The bundler is not asked. The specifiers here are read out of text, which cannot tell a type
 * from a value, and a type-only one is an import nothing else resolves: Vite fails the build
 * resolving `import type { Simplify } from 'type-fest'`, a package with no JavaScript, and in dev
 * pre-bundles a package with some for a browser that never loads it.
 */
export const importsSourceModule = (resolution: SourceResolution, filePath: string, code: string) => {
  const { isSourceModule, resolveAlias, baseUrl, isSourcePackage } = resolution
  const directory = dirname(filePath)
  const covered = (base: string) => {
    const emitted = emittedModuleCandidates(base)
    return emitted ? emitted.some(isSourceModule) : SPECIFIER_SUFFIXES.some((suffix) => isSourceModule(base + suffix))
  }
  for (const match of code.matchAll(MODULE_SPECIFIER)) {
    // No string caught: a comment opens where the specifier would be, where the match ends.
    const specifier = match[1] ?? specifierAfterComments(code, match.index + match[0].length)
    if (specifier === undefined) continue
    // Left to the analysis, which decodes the string as the parser does.
    if (specifier.includes('\\')) return true
    if (specifier.startsWith('.') || specifier.startsWith('/')) {
      if (covered(specifier.startsWith('/') ? specifier : resolve(directory, specifier))) return true
      continue
    }
    // A protocol — `node:`, `virtual:`, a URL — names no file the evaluator could follow.
    if (specifier.includes(':')) continue
    const aliased = resolveAlias(specifier)
    if (aliased && covered(resolve(aliased))) return true
    if (specifier.startsWith('#')) {
      // The evaluator reads the importer's `imports` only where no `paths` mapping matched.
      if (!aliased) return true
      continue
    }
    if (baseUrl && covered(resolve(baseUrl, specifier))) return true
    if (isSourcePackage(packageNameOf(specifier))) return true
  }
  return false
}

export const compilerParsePath = (id: string, code: string): string | null => {
  const [filePath, query = ''] = id.split('?')
  if (!filePath) return null
  // TSRX is TypeScript with JSX plus template syntax. Give the compiler a synthetic TSX path
  // so it parses JSX while leaving the original module ID intact for Vite and extraction.
  if (/\.tsrx$/i.test(filePath)) return `${filePath}.__bamboo__.tsx`
  if (!SFC_EXTENSIONS.test(filePath)) return filePath
  if (/\.mdx$/i.test(filePath)) return COMPILED_MDX.test(code) ? `${filePath}.__bamboo__.tsx` : null
  const normalizedQuery = `?${query}`
  if (SFC_SCRIPT_QUERY.test(normalizedQuery)) {
    return `${filePath}.__bamboo__.${SFC_JSX_QUERY.test(normalizedQuery) ? 'tsx' : 'ts'}`
  }
  // A framework plugin's output opens as a module does. Its strings and templates can carry any
  // tag the markup did — a JSON-LD `<script>` in `<svelte:head>`, an inline Astro script, a
  // `<template>` element — so where a tag appears says nothing about it, and compiled code holding
  // one was skipped as an uncompiled component: its `css()` calls reached the browser and threw.
  if (COMPILED_OPENING.test(openingOf(code))) return `${filePath}.__bamboo__.ts`
  const trimmed = code.trimStart()
  if (/\.astro$/i.test(filePath) && (trimmed.startsWith('---') || trimmed.startsWith('<'))) return null
  if (SFC_SCRIPT_TAG.test(code) || /<(?:template|style)[\s>/]/i.test(code)) return null
  if (trimmed.startsWith('<')) return null
  return `${filePath}.__bamboo__.ts`
}

/** How a module opens: an import, an export or a declaration, as no component's markup can. */
const COMPILED_OPENING = /^(?:(?:import|export|const|let|var|function|class)\b|async\s+function\b|['"]use strict['"])/

/** `code` from its first token: past whitespace, a byte-order mark and any comments. */
const openingOf = (code: string) => {
  let index = 0
  while (index < code.length) {
    if (/\s/.test(code[index]!)) {
      index++
    } else if (code.startsWith('//', index)) {
      const end = code.indexOf('\n', index)
      if (end === -1) return ''
      index = end + 1
    } else if (code.startsWith('/*', index)) {
      const end = code.indexOf('*/', index + 2)
      if (end === -1) return ''
      index = end + 2
    } else {
      break
    }
  }
  return code.slice(index, index + 20)
}

/**
 * Is this file part of the generated `styled-system` rather than the user's source?
 *
 * Resolved to a path and compared as a prefix, rather than by looking for the outdir's
 * last segment somewhere in the file's path. `outdir` is a user setting: a project that
 * generates into `src/styles` would otherwise have *every* directory named `styles`
 * treated as generated, and folding would quietly stop happening in the one place an app
 * is most likely to keep its style calls.
 *
 * `resolve` rather than `join`, so an absolute `outdir` is honoured rather than appended
 * to the cwd. Compared with `/` and the drive letter in one case: on Windows the cwd keeps the
 * case the shell gave it, `d:\app`, where a bundler names a module `D:/app/…`, and the
 * generated runtime was compiled as the project's own source. `resolvePath` is the platform's,
 * and a parameter so the Windows spelling can be checked anywhere.
 */
export const isGeneratedOutput = (
  filePath: string,
  ctx: { config: { cwd: string; outdir: string } },
  resolvePath: (...paths: string[]) => string = resolve,
) => {
  const { cwd, outdir } = ctx.config
  if (!outdir) return false

  const slashed = (value: string) =>
    value
      .replaceAll('\\', '/')
      .replace(/^[a-z]:\//, (drive) => drive.toUpperCase())
      .replace(/\/$/, '')

  const root = slashed(resolvePath(cwd, outdir))
  const file = slashed(filePath)

  return file === root || file.startsWith(`${root}/`)
}

/** 1-indexed line of a source offset, for an error a user can navigate to. */
const lineAt = (code: string, offset: number) => code.slice(0, offset).split('\n').length

export { normalizeFsPath } from './fs-path'

/**
 * A file as a message names it: relative to the project when it is inside it, and spelled with
 * `/` either way, as Vite and tsc print a path and as `include` is written. `relative` answers
 * with `\` on Windows, so a message there named `src\theme.ts` where Vite's own named `src/theme.ts`.
 */
const displayPath = (root: string, file: string) => {
  const path = relative(root, file)
  return (path && !path.startsWith('..') && !isAbsolute(path) ? path : file).replaceAll('\\', '/')
}

/**
 * Why the compiler refused a call, as a sentence: what the code does, and where it is.
 *
 * Located relative to the project when it is inside it. The helper is often in another module,
 * so the location is the part that says where to look. @see FoldRefusal
 */
export const describeRefusal = (refusal: FoldRefusal, root: string) => {
  const at = `${displayPath(root, refusal.filePath)}:${refusal.line}:${refusal.column}`
  if (refusal.kind === 'write') {
    return (
      `\`${refusal.subject}\` is written after its declaration, by \`${refusal.excerpt}\` at ${at}, so it no ` +
      `longer holds the value it was declared with`
    )
  }
  if (refusal.kind === 'recursion') {
    const called = `${refusal.helper ? `\`${refusal.helper}\`` : 'a function'} at ${at}`
    if (refusal.subject === 'loop') {
      return (
        `${called} is called again while it runs, with arguments the build cannot tell apart from the ones it is ` +
        `already running with, so the compiler cannot see the recursion end`
      )
    }
    if (refusal.subject === 'module') {
      return `${called} is called again through another module while it runs, which the compiler does not follow`
    }
    // Whether it would have ended is not something the limit can say, so the message does not either.
    return refusal.subject === 'calls'
      ? `${called} makes more helper calls than the compiler follows for one value`
      : `${called} recurses more deeply than the compiler follows`
  }
  if (refusal.kind === 'compiled') {
    return `\`${refusal.excerpt}\` at ${at} is a call the compiler replaces, so what it returns is not known at build time`
  }
  if (refusal.kind === 'raw') {
    return (
      `\`${refusal.excerpt}\` at ${at} asks for the styles \`${refusal.subject}\` writes, which the compiler does ` +
      `not make of a \`.raw()\` call: call \`${refusal.subject}()\` for its class and compose that with \`cx()\``
    )
  }
  const helper = refusal.helper ? `\`${refusal.helper}\`` : 'a function it calls'
  if (refusal.subject === 'expression') {
    return `${helper} runs \`${refusal.excerpt}\` for its effect at ${at}, which the compiler does not run`
  }
  const statement =
    refusal.subject === 'statement'
      ? 'a statement'
      : `${refusal.subject === 'enum' ? 'an' : 'a'} \`${refusal.subject}\` statement`
  return `${helper} uses ${statement} at ${at}, which the compiler does not run`
}

/** A binding's name alone, as opposed to a read off one, `props.tone`. */
const BINDING_NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u

/**
 * Why each kind of value is not known at build time, after the value and where it is written:
 * `value` is `` `h` at src/bar.tsx:4:20 ``, and `is` is "is" for a binding's name and "reads" for a
 * read off one, as `props.tone` reads a parameter where `h` is one. @see FoldUnknown
 */
const UNKNOWN_REASONS: Record<
  FoldUnknown['kind'],
  (parts: { value: string; is: string; at: string; unknown: FoldUnknown; name: string }) => string
> = {
  parameter: ({ value, is }) => `${value} ${is} a parameter, so only the caller knows its value`,
  lookup: ({ value }) => `${value} reads a property by a key known only at runtime`,
  default: ({ value }) => `${value} comes from a destructuring default, which is a fallback rather than its value`,
  loop: ({ value, is }) => `${value} ${is} a loop's variable, which takes its value only as the loop runs`,
  global: ({ value, is }) => `${value} ${is} a global, which only the runtime knows`,
  import: ({ value, is }) => `${value} ${is} an import whose value is not known at build time`,
  call: ({ value }) => `${value} is a call the build cannot evaluate`,
  write: ({ value }) =>
    `${value} is written after its declaration, so it no longer holds the value it was declared with`,
  spread: ({ value }) =>
    `${value} spreads what the build cannot enumerate, so it cannot tell which properties the call sets`,
  'spread-choice': ({ value }) => `${value} is a choice inside a spread, which does not compile`,
  key: ({ value }) => `${value} is a computed key the build cannot evaluate`,
  method: ({ value }) => `${value} is a method or an accessor, which runs only when it is read`,
  proto: ({ value }) => `${value} sets the object's prototype rather than a property`,
  choice: ({ value, name }) =>
    name === 'css'
      ? `${value} is a choice inside a value, where none compiles`
      : `${value} is a choice, which \`${name}()\` does not compile`,
  and: ({ value }) =>
    `${value} chooses with \`&&\`, which gives its left operand where that is falsy, so it does not compile`,
  test: ({ unknown, at }) =>
    `the test \`${unknown.excerpt}\` at ${at} reads a Bamboo import or a recipe, which the compiled call no longer holds`,
  choices: ({ unknown }) => `its ${unknown.count} choices give more combinations of answers than one call compiles to`,
  value: ({ value }) => `${value} is not known at build time`,
}

/** Every kind the native analysis names, for a transform artifact replayed from metadata. */
const UNKNOWN_KINDS = new Set(Object.keys(UNKNOWN_REASONS) as Array<FoldUnknown['kind']>)

/**
 * What to do about each kind of value the build cannot know: said once after the list, for each
 * group of kinds the list holds, since what changes the call is the same for every call there.
 */
const UNKNOWN_ADVICE: Array<[kinds: Array<FoldUnknown['kind']>, advice: string]> = [
  [
    ['parameter', 'default', 'loop', 'global', 'import', 'call', 'write', 'value'],
    `A value known only at runtime has no class to compile to. Where it is one of a few, choose between them: ` +
      `\`css({ p: compact ? '2' : '4' })\` compiles to its test picking a class string, and a recipe's variants pick ` +
      `among many. Anything else — a width, an offset, a color from data — belongs in the \`style\` attribute, or in ` +
      `a CSS variable a declaration reads, \`css({ width: 'var(--width)' })\`, where a condition still has to ` +
      `override it.`,
  ],
  [
    ['lookup'],
    `A lookup by a key known only at runtime is a choice among the map's values: declare them as a recipe's ` +
      `variant, \`cva({ variants: { size: { sm: { … }, lg: { … } } } })\`, and call the recipe with the key, which ` +
      `compiles to a lookup of class strings.`,
  ],
  [
    ['spread'],
    `A spread has to resolve to an object the build can read, or it cannot tell which properties the call sets.`,
  ],
  [
    ['spread-choice'],
    `A choice inside a spread does not compile: pass it as an argument of its own, ` +
      `\`css(base, active ? on : off)\`, which does.`,
  ],
  [
    ['key', 'method', 'proto'],
    `An object's keys have to be known at build time: a computed key has to evaluate, a method or an accessor ` +
      `runs only when it is read, and \`__proto__\` sets the prototype rather than a property.`,
  ],
  [
    ['choice'],
    `A choice compiles in a \`css()\` call, as the whole value of a property or as a whole argument. Inside ` +
      `another value — an array, a template literal, an operand — or in any other call's arguments it does not: ` +
      `lift it to the property, or choose between whole calls, \`compact ? flex({ gap: '2' }) : flex({ gap: '4' })\`.`,
  ],
  [
    ['and'],
    `A choice written with \`&&\` gives its left operand where that is falsy, which no class string stands for: ` +
      `write it as a ternary, \`active ? 'red.300' : undefined\`.`,
  ],
  [
    ['test'],
    `A choice compiles to its test, copied into the compiled call, which holds no Bamboo import or recipe for it ` +
      `to read: test a value of the program's own instead.`,
  ],
  [
    ['choices'],
    `One \`css()\` call compiles to at most ${MAX_CX_COMBINATIONS} combinations of its choices' answers. Give some ` +
      `of the choices a \`css()\` call of their own, joined with \`cx()\`, or make them a recipe's variants, which ` +
      `are decided apart where each styles declarations of its own.`,
  ],
]

/**
 * What the build cannot know about a call, as a sentence: the value, where it is written, and why
 * it is not known at build time.
 *
 * Where a read the call makes leads to a declaration, that is where it points, which can be
 * elsewhere in the module: `const tone = props.tone` above the call reading `tone`.
 */
export const describeUnknown = (unknown: FoldUnknown, root: string, name: string) => {
  const at = `${displayPath(root, unknown.filePath)}:${unknown.line}:${unknown.column}`
  const reason = UNKNOWN_REASONS[unknown.kind] ?? UNKNOWN_REASONS.value
  return reason({
    value: `\`${unknown.excerpt}\` at ${at}`,
    is: BINDING_NAME.test(unknown.excerpt) ? 'is' : 'reads',
    at,
    unknown,
    name,
  })
}

/**
 * What a skipped call's line says after its reason: the detail the fold gave, or the code the
 * evaluator refused, or what the build cannot know. A `keyframes()` call's detail says why its stops
 * have to be known, and what is not known follows it.
 */
const describeSkip = (entry: SkippedCall, root: string) => {
  if (entry.refusal) return entry.detail ?? describeRefusal(entry.refusal, root)
  const unknown = entry.unknown && describeUnknown(entry.unknown, root, entry.name)
  if (entry.detail) return unknown ? `${entry.detail}: ${unknown}` : entry.detail
  return unknown
}

/** Classes only ever passed through a `cx()` as written in a module's folded calls. */
const literalOnly = (folded: FoldResult['folded']) => {
  const literal = new Set<string>()
  const named = new Set<string>()
  for (const entry of folded) {
    const passed = new Set(entry.literalClassNames ?? [])
    for (const className of entry.classNames.flatMap((names) => names.split(/\s+/))) {
      if (className) (passed.has(className) ? literal : named).add(className)
    }
  }
  return [...literal].filter((className) => !named.has(className)).sort()
}

/** No module keeps its side effects: what a plugin nothing configured assumes. @see FoldOptions.keepsSideEffects */
const keepsNone = () => false

/** A module's text as the naming pre-pass read it, and what the native analysis made of it. */
type PreparedAnalysis = {
  source: string
  analysis: ReturnType<CompilationGeneration['context']['compileModules']>[number]
}

/** A module the naming pre-pass folds as it is on disk: a script, not a single-file component. */
const SCRIPT_MODULE = /\.[cm]?[jt]sx?$/

const ASTRO_FILE = /\.astro$/i

/** No class at all, where a sheet has no compound of what the client writes. */
const NO_CLASSES: ReadonlySet<string> = new Set()

/** A script Astro bundles: one written with no attribute. Any other goes to the page as it is. */
const ASTRO_SCRIPT = /<script\s*>([\s\S]*?)<\/script\s*>/g

/** How many modules one native call of the naming pre-pass reads, through one evaluator. */
const NAMING_BATCH = 500

const formatSkipped = (id: string, skipped: SkippedCall[], root: string) => {
  const counts = new Map<string, number>()
  for (const entry of skipped) {
    counts.set(entry.reason, (counts.get(entry.reason) ?? 0) + 1)
  }
  const summary = Array.from(counts.entries())
    .map(([reason, count]) => `${reason}=${count}`)
    .join(' ')
  const reasons = skipped.flatMap((entry) => {
    const detail = describeSkip(entry, root)
    return detail ? [`\n  ${entry.name}(): ${detail}`] : []
  })
  return `${id}: ${summary}${reasons.join('')}`
}

/**
 * Vite integration for Bamboo CSS.
 *
 * Three plugins. The first emits the stylesheet as a virtual module. The second compiles
 * JavaScript and TypeScript with `enforce: 'pre'` so it sees source close to what the CSS
 * extractor reads off disk. The third compiles Vue, Svelte, Astro and MDX with `enforce: 'post'`
 * so it folds the framework's compiled JavaScript — a `pre` hook that skipped the raw SFC
 * would never run again on the same id. Script submodules (`type=script`) are SFC paths and
 * therefore fold in the post plugin, after the framework has extracted them.
 */
export const bamboocss = (options: BambooVitePluginOptions = {}): Plugin[] => {
  const {
    configPath,
    cwd,
    reportSkipped = false,
    reportSummary = true,
    maxRecipeStates,
    pruneCss = true,
    splitCss = true,
    compoundClasses = true,
    inlineComponents = true,
  } = options
  /** What a refusal's location is shown relative to. */
  const root = resolve(cwd ?? process.cwd())

  if (maxRecipeStates !== undefined && (!Number.isSafeInteger(maxRecipeStates) || maxRecipeStates < 1)) {
    throw new Error('bamboocss: `maxRecipeStates` must be a positive safe integer.')
  }

  // Thrown rather than ignored, because ignoring it silently restores the behaviour the
  // setting existed to decline. Vite loads `vite.config.ts` through esbuild, which strips
  // types without checking them, so a removed option is not a type error to anyone who does
  // not separately run `tsc` over their config — it is a key that stops doing anything. A
  // project that set this because a renamed asset breaks something downstream would have
  // pruning *and* renaming quietly switched back on by upgrading.
  if ('renameCssAsset' in options) {
    throw new Error(
      'bamboocss: `renameCssAsset` has been replaced by `pruneCss`. Use `pruneCss: false` for what ' +
        '`renameCssAsset: false` did — it always disabled the pruning as well, since pruned bytes under the ' +
        "unpruned sheet's name is what lets a CDN serve a stale stylesheet. The new name says which of the two " +
        'it is really about.',
    )
  }

  const staticSession = createStaticCompilationSession()
  staticSession.splitCss = splitCss
  staticSession.compoundClasses = compoundClasses && pruneCss

  /**
   * One Builder, one resolved config, one context and one ts-morph project for the run.
   *
   * Created here rather than by either plugin because both need it and neither may own it:
   * the compiler used to load a second config of its own, which is why a token edit could
   * leave it naming classes from the old one against a sheet emitted from the new one.
   */
  const host = createCompilationHost({ configPath, cwd })

  type Survivor = {
    file: string
    line: number
    name: string
    reason: SkipReason
    detail?: string
    /** `detail` is code the evaluator refused, which the error explains after the list. */
    refused?: true
    /** `detail` is what the build cannot know, of this kind, which the error says what to do about. */
    unknown?: FoldUnknown['kind']
  }
  interface TransformArtifactPayload {
    version: typeof TRANSFORM_ARTIFACT_VERSION
    moduleId: string
    file: string
    folded: number
    skipped: Array<[reason: SkipReason, count: number]>
    survivors: Array<Omit<Survivor, 'file'>>
    transformedFile: boolean
    classNames: string[]
    /** Of `classNames`, the ones only ever passed through a `cx()` as written: not Bamboo's. */
    literalClassNames: string[]
    /** Atoms a `cx()` here joins with a class the build cannot see. @see FoldResult.joinedClassNames */
    joinedClassNames: string[]
    /** What each runtime join of this module's own calls puts on one element. @see FoldResult.joinGroups */
    joinGroups: string[]
    /** The compounds the module writes, each its name and then its atoms. @see FoldResult.compounds */
    compounds: string[]
    /** Of those, the ones it registers with the runtime `cx`. @see FoldResult.mergeable */
    mergeable: string[]
    dependencies: string[]
    signature?: { input: string; output: string; path: string }
  }
  interface TransformArtifact extends TransformArtifactPayload {
    integrity: string
  }

  // An output-only optimization for fresh transforms. Cached, externally supplied
  // metadata cannot authorize removing a rule. The sealed artifact always records
  // the full contribution, including every registration the module could execute.
  const exportRegistrations = new WeakMap<TransformArtifactPayload, NonNullable<FoldResult['exportRegistrations']>>()

  // Private to this plugin instance and deliberately absent from transform metadata. A later
  // plugin may read and even replace the serializable artifact, but it cannot mint a valid tag
  // for changed reachability, diagnostics, dependency edges or signatures.
  const transformArtifactIntegrityKey = randomBytes(32)
  const serializeTransformArtifact = (environment: string, artifact: TransformArtifactPayload) =>
    JSON.stringify([
      TRANSFORM_META_KEY,
      environment,
      artifact.version,
      artifact.moduleId,
      artifact.file,
      artifact.folded,
      artifact.skipped.map(([reason, count]) => [reason, count]),
      artifact.survivors.map(({ line, name, reason, detail, refused, unknown }) => [
        line,
        name,
        reason,
        detail ?? null,
        refused ?? false,
        unknown ?? null,
      ]),
      artifact.transformedFile,
      [...artifact.classNames],
      [...artifact.literalClassNames],
      [...artifact.joinedClassNames],
      [...artifact.joinGroups],
      [...artifact.compounds],
      [...artifact.mergeable],
      [...artifact.dependencies],
      artifact.signature ? [artifact.signature.input, artifact.signature.output, artifact.signature.path] : null,
    ])
  const transformArtifactIntegrity = (environment: string, artifact: TransformArtifactPayload) =>
    createHmac('sha256', transformArtifactIntegrityKey)
      .update(serializeTransformArtifact(environment, artifact))
      .digest('base64url')
  const sealTransformArtifact = (environment: string, artifact: TransformArtifactPayload): TransformArtifact => {
    // Transform metadata becomes writable input to every later plugin. Detach its collections
    // from the trusted contribution before exposing it so an in-place metadata mutation cannot
    // rewrite the state already applied to this plugin instance. This controlled copy replaces
    // the more expensive structured clone, schema walk and HMAC verification fresh artifacts
    // previously paid on their way into trusted state.
    const detached = {
      ...artifact,
      skipped: artifact.skipped.map(([reason, count]) => [reason, count] as [SkipReason, number]),
      survivors: artifact.survivors.map((survivor) => ({ ...survivor })),
      classNames: [...artifact.classNames],
      literalClassNames: [...artifact.literalClassNames],
      joinedClassNames: [...artifact.joinedClassNames],
      joinGroups: [...artifact.joinGroups],
      compounds: [...artifact.compounds],
      mergeable: [...artifact.mergeable],
      dependencies: [...artifact.dependencies],
      ...(artifact.signature ? { signature: { ...artifact.signature } } : {}),
    }
    return { ...detached, integrity: transformArtifactIntegrity(environment, detached) }
  }

  const skipReasons = new Set<SkipReason>([
    'dynamic',
    'raw-call',
    'recipe-call',
    'unsupported-kind',
    'not-imported',
    'no-call-expression',
    'overlapping',
    'unresolved-token',
    'runtime-binding',
    'compile-failed',
    'opaque-composition',
    'unknown-condition',
    'empty-value',
  ])
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
  const isNonNegativeInteger = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0
  const isPositiveInteger = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0
  const isTransformArtifact = (value: unknown): value is TransformArtifact => {
    if (!isRecord(value) || value.version !== TRANSFORM_ARTIFACT_VERSION) return false
    if (typeof value.moduleId !== 'string' || typeof value.file !== 'string') return false
    if (!isNonNegativeInteger(value.folded) || typeof value.transformedFile !== 'boolean') return false
    if (typeof value.integrity !== 'string' || !/^[\w-]{43}$/.test(value.integrity)) return false
    if (!Array.isArray(value.classNames) || !value.classNames.every((entry) => typeof entry === 'string')) return false
    if (
      !Array.isArray(value.literalClassNames) ||
      !value.literalClassNames.every((entry) => typeof entry === 'string')
    ) {
      return false
    }
    if (!Array.isArray(value.joinedClassNames) || !value.joinedClassNames.every((entry) => typeof entry === 'string')) {
      return false
    }
    if (!Array.isArray(value.joinGroups) || !value.joinGroups.every((entry) => typeof entry === 'string')) return false
    if (!Array.isArray(value.compounds) || !value.compounds.every((entry) => typeof entry === 'string')) return false
    if (!Array.isArray(value.mergeable) || !value.mergeable.every((entry) => typeof entry === 'string')) return false
    if (!Array.isArray(value.dependencies) || !value.dependencies.every((entry) => typeof entry === 'string'))
      return false
    if (
      !Array.isArray(value.skipped) ||
      !value.skipped.every(
        (entry) =>
          Array.isArray(entry) &&
          entry.length === 2 &&
          typeof entry[0] === 'string' &&
          skipReasons.has(entry[0] as SkipReason) &&
          isPositiveInteger(entry[1]),
      )
    ) {
      return false
    }
    if (
      !Array.isArray(value.survivors) ||
      !value.survivors.every(
        (entry) =>
          isRecord(entry) &&
          Number.isSafeInteger(entry.line) &&
          (entry.line as number) >= 1 &&
          typeof entry.name === 'string' &&
          typeof entry.reason === 'string' &&
          skipReasons.has(entry.reason as SkipReason) &&
          (entry.detail === undefined || typeof entry.detail === 'string') &&
          (entry.refused === undefined || entry.refused === true) &&
          (entry.unknown === undefined || UNKNOWN_KINDS.has(entry.unknown as FoldUnknown['kind'])),
      )
    ) {
      return false
    }
    if (value.signature === undefined) return true
    return (
      isRecord(value.signature) &&
      typeof value.signature.input === 'string' &&
      typeof value.signature.output === 'string' &&
      value.signature.path === value.file
    )
  }

  const hasValidTransformArtifactIntegrity = (environment: string, artifact: TransformArtifact) => {
    const expected = Buffer.from(transformArtifactIntegrity(environment, artifact))
    const actual = Buffer.from(artifact.integrity)
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  }

  const cachedArtifactError = (id: string, environment: string, value: unknown, snapshotProblem?: string) => {
    let problem: string
    if (snapshotProblem) {
      problem = snapshotProblem
    } else if (!isRecord(value) || value.version !== TRANSFORM_ARTIFACT_VERSION) {
      problem =
        isRecord(value) && (typeof value.version === 'number' || typeof value.version === 'string')
          ? `uses version ${JSON.stringify(value.version)}; expected schema version ${TRANSFORM_ARTIFACT_VERSION}`
          : `is malformed and has no valid version; expected schema version ${TRANSFORM_ARTIFACT_VERSION}`
    } else if (!isTransformArtifact(value)) {
      problem = `is malformed for schema version ${TRANSFORM_ARTIFACT_VERSION}`
    } else if (value.moduleId !== id || value.file !== id.split('?')[0]) {
      problem = `does not belong to this module id and physical file`
    } else if (!hasValidTransformArtifactIntegrity(environment, value)) {
      problem = `failed its schema version ${TRANSFORM_ARTIFACT_VERSION} integrity check`
    } else {
      problem = `could not be validated for schema version ${TRANSFORM_ARTIFACT_VERSION}`
    }
    return new Error(
      `bamboocss: cached transform metadata for ${JSON.stringify(id)} in the ${JSON.stringify(environment)} ` +
        `environment ${problem}.\n\n` +
        `Bamboo cannot safely rebuild from this entry because cached JavaScript may still name CSS classes whose ` +
        `rules would be dropped. Restart Vite to invalidate its in-memory transform cache. If this persists, clear ` +
        `Vite's cache directory and rebuild.`,
    )
  }

  /**
   * One contribution per live bundler module ID, inside one Vite environment.
   *
   * Reporting groups these by physical file later, but ownership cannot: query variants share
   * one parser path while carrying independent transform output, diagnostics, dependencies and
   * cache entries. Replacing `dual.tsx?a` must not erase `dual.tsx?b`, fresh or cached. Nor can a
   * client transform replace the SSR contribution for the same ID: an upstream environment-aware
   * plugin is allowed to hand Bamboo different code in each graph.
   */
  interface EnvironmentTransformState {
    transformArtifactsByModule: Map<string, TransformArtifactPayload>
    /** Selector-form class tokens retained by at least one live module ID. */
    usedClassCounts: Map<string, number>
    /** Resolved source files with at least one transform artifact that emitted Bamboo classes. */
    transformedFileCounts: Map<string, number>
    dependentsByDependency: Map<string, Set<string>>
    dependenciesByModule: Map<string, Set<string>>
    filesByModule: Map<string, string>
    foldSignatures: Map<string, { input: string; output: string; path: string }>
    /**
     * Exact bytes and parser identity used by the last successful dev transform.
     *
     * SFC source on disk is not what Bamboo folds: Vue, Svelte, Astro and MDX hand the post
     * plugin compiled JavaScript. Retaining that input lets the unchanged-output HMR check
     * re-fold the same module without reading and parsing the raw template.
     */
    foldInputsByModule: Map<string, { code: string; input: string; parsePath: string }>
    transformedModulesThisRun: Set<string>
    unchangedFolds: Map<string, boolean>
    changedRun: number
    cssLoaded: boolean
  }

  type EnvironmentContext = {
    environment?: {
      name?: string
      config?: { consumer?: string; build?: { emitAssets?: boolean; ssr?: unknown } }
    }
  }
  // The configured name is Vite's stable identity across hook contexts. Vite 5 has no
  // environment object and runs one graph, which deliberately shares the `default` state.
  const transformStateByEnvironment = new Map<string, EnvironmentTransformState>()
  /** States currently materialized in the shared CSS session's reachability projection. */
  const projectedTransformStates = new Set<EnvironmentTransformState>()
  const projectedUsedClassCounts = new Map<string, number>()
  const projectedTransformedFileCounts = new Map<string, number>()
  let projectedCssLoadedCount = 0

  interface FoldMemoEntry {
    result: FoldResult
    /** Whether the fold ran the survivor scan, which `transform`'s artifact requires. */
    reportedSurvivors: boolean
  }
  /**
   * One fold per file content per change event, shared across environments and hooks.
   *
   * A single edit folds the same bytes repeatedly: `hotUpdate` provisionally re-folds every
   * dependent once per environment to decide what to invalidate, then `transform` folds the
   * edited module for the client graph, again for SSR, and once more for each update a
   * framework re-drives — react-router's server-change trigger calls `reloadModule` per pass.
   * All of them read the same shared ts-morph project under the same config, so the result is
   * a function of the bytes alone and the repeats were pure cost: on the app this was measured
   * on, four transforms of a 46 kB route module per edit, ~10 ms each.
   *
   * `watchChange` clears it, which is the exact validity window: entries are correct until a
   * file event changes what a fold could resolve, and `watchChange` is the one hook Vite calls
   * for every such event before any update work begins.
   *
   * Keyed by path *and* content digest, not path alone, because one physical file is served
   * as more than one module shape in the same event — react-router clips a route module down
   * to its route exports for the client graph while SSR gets the full file — and a last-write
   * key would make the two shapes evict each other on every pass.
   *
   * Dev only, like the verdict memo it sits beside: a build transforms each module once per
   * environment with no bracketing events, and holding every module's fold for the length of a
   * build is memory a one-shot pass has no reason to spend.
   */
  const foldMemoByContent = new Map<string, FoldMemoEntry>()
  const foldMemoKey = (filePath: string, inputDigest: string) => `${filePath}\0${inputDigest}`
  interface TransformEpoch {
    id: number
    state: EnvironmentTransformState
    /** Atoms this immutable JavaScript generation owns in its extraction generation. */
    ownedClasses: ReadonlySet<string>
  }
  interface LiveOutputSlot {
    epoch: TransformEpoch
    prunedClasses?: Set<string>
  }
  interface OutputStage {
    cssDigest?: string
    prunedClasses?: Set<string>
  }
  /** The immutable generation currently occupying each configured output on disk. */
  const liveOutputSlotsByEnvironment = new Map<string, Map<number, LiveOutputSlot>>()
  interface PreparedEnvironmentGeneration {
    state: EnvironmentTransformState
    epoch: TransformEpoch
    buildSerial: number
    outputTokens: Set<number>
    stagedOutputs: Map<number, OutputStage>
    /**
     * What its output pass pruned out of the sheet it is about to write, once it has: until then
     * there is no sheet of this generation to judge, and one pruned while a sibling replaces its
     * output is held for it.
     */
    prunedLosses?: Set<string>
  }
  interface PendingOutputCycle {
    expectedTokens: Set<number>
    successfulTokens: Set<number>
    candidatesBySlot: Map<number, LiveOutputSlot>
    lastBuildSerial: number
    lastOutputSlot: number
    mode: 'memory' | 'write'
  }
  /** Graphs which passed `buildEnd`, but whose output has not succeeded yet. */
  const preparedGenerations = new Map<string, PreparedEnvironmentGeneration>()
  /** Success accumulated across hosts which run one buildStart/buildEnd pair per output. */
  const pendingOutputCycles = new Map<string, PendingOutputCycle>()
  /** Last configured output whose render phase actually began, for missing-marker recovery. */
  const lastStartedOutputSlotByEnvironment = new Map<string, number>()
  const nextBuildSerialByEnvironment = new Map<string, number>()
  const observedBuildSerialByEnvironment = new Map<string, number>()
  const buildSerialByState = new WeakMap<EnvironmentTransformState, number>()
  /** Output finalizers installed by the `options` hook for the next generation. */
  const outputTokensByEnvironment = new Map<string, Set<number>>()
  const OUTPUT_FINALIZER = Symbol('bamboocss-output-finalizer')
  const OUTPUT_START_MARKER = Symbol('bamboocss-output-start-marker')
  const DIRECT_OUTPUT_TOKEN = 0
  let nextOutputToken = 0
  let nextEpochId = 0
  interface OutputIdentity {
    environment: string
    outputSlot: number
    outputToken: number
  }
  const outputIdentityByBundle = new WeakMap<object, OutputIdentity>()
  const outputIdentityByOptions = new WeakMap<object, OutputIdentity>()
  const outputStageByBundle = new WeakMap<object, OutputStage>()
  /**
   * The same stages by the output's options, for a pass that is handed another bundle object.
   * Rolldown hands a watching build one options object generation after generation, so each entry
   * says the epoch it was recorded in: one an earlier generation recorded is not this one's, and its
   * pruned classes — some of which this generation restored — are no part of its loss history.
   */
  const outputStageByOptions = new WeakMap<object, { stage: OutputStage; epoch: number }>()
  const environmentOf = (context: unknown) => (context as EnvironmentContext).environment
  const environmentName = (context: unknown) => environmentOf(context)?.name ?? 'default'
  /**
   * Whether an environment's output runs in a browser or on a server, as Vite resolved it — off
   * its `ssr` flag where there is no `consumer`, as on Vite 5, whose one config says it for the run.
   */
  const consumerOf = (context: unknown): 'client' | 'server' => {
    const config = environmentOf(context)?.config
    if (config?.consumer === 'client' || config?.consumer === 'server') return config.consumer
    if (config?.build) return config.build.ssr ? 'server' : 'client'
    return defaultConsumer
  }
  /** Each environment's consumer, as its last generation began, for a sibling's guard to read. */
  const consumerByEnvironment = new Map<string, 'client' | 'server'>()
  const newEnvironmentState = (): EnvironmentTransformState => ({
    transformArtifactsByModule: new Map(),
    usedClassCounts: new Map(),
    transformedFileCounts: new Map(),
    dependentsByDependency: new Map(),
    dependenciesByModule: new Map(),
    filesByModule: new Map(),
    foldSignatures: new Map(),
    foldInputsByModule: new Map(),
    transformedModulesThisRun: new Set(),
    unchangedFolds: new Map(),
    changedRun: 0,
    cssLoaded: false,
  })
  const cloneEnvironmentState = (state: EnvironmentTransformState): EnvironmentTransformState => ({
    transformArtifactsByModule: new Map(state.transformArtifactsByModule),
    usedClassCounts: new Map(state.usedClassCounts),
    transformedFileCounts: new Map(state.transformedFileCounts),
    dependentsByDependency: new Map(
      [...state.dependentsByDependency].map(([dependency, dependents]) => [dependency, new Set(dependents)]),
    ),
    dependenciesByModule: new Map(
      [...state.dependenciesByModule].map(([moduleId, dependencies]) => [moduleId, new Set(dependencies)]),
    ),
    filesByModule: new Map(state.filesByModule),
    foldSignatures: new Map(state.foldSignatures),
    foldInputsByModule: new Map(state.foldInputsByModule),
    transformedModulesThisRun: new Set(state.transformedModulesThisRun),
    unchangedFolds: new Map(state.unchangedFolds),
    changedRun: state.changedRun,
    cssLoaded: state.cssLoaded,
  })
  const environmentState = (context: unknown) => {
    const identity = environmentName(context)
    let state = transformStateByEnvironment.get(identity)
    if (!state) {
      state = newEnvironmentState()
      transformStateByEnvironment.set(identity, state)
    }
    return state
  }

  const allSurvivors = (states: Iterable<EnvironmentTransformState>) =>
    [...states].flatMap((state) =>
      [...state.transformArtifactsByModule.values()].flatMap((artifact) =>
        artifact.survivors.map((survivor) => ({ file: artifact.file, ...survivor })),
      ),
    )
  const createSurvivorError = (entries: Survivor[]) => {
    const byFile = new Map<string, Survivor[]>()
    for (const entry of entries) {
      const list = byFile.get(entry.file) ?? []
      list.push(entry)
      byFile.set(entry.file, list)
    }

    const named = (entry: Survivor) =>
      entry.reason === 'runtime-binding' || entry.reason === 'compile-failed' ? entry.name : `${entry.name}()`
    const detail = truncateList(
      Array.from(byFile.entries(), ([file, fileEntries]) =>
        [
          `  ${file}`,
          ...fileEntries.map(
            (entry) => `    ${entry.line}: ${named(entry)} — ${entry.reason}${entry.detail ? `: ${entry.detail}` : ''}`,
          ),
        ].join('\n'),
      ),
      { unit: 'file', separator: '\n' },
    )
    const threw = entries.some((entry) => entry.reason === 'compile-failed')

    return new Error(
      `bamboocss: ${entries.length} call(s) could not be compiled.\n\n` +
        `${detail}\n\n` +
        (threw
          ? `\`compile-failed\` is a module the compiler threw on — see the error logged for it above. ` +
            `Nothing was established about its calls either way.\n\n`
          : '') +
        (entries.some((entry) => entry.refused)
          ? `Code the compiler refused is code it will not run rather than guess at: a helper's body may declare ` +
            `values, branch with \`if\` and return, and a value a style reads must not be written after its ` +
            `declaration.\n\n`
          : '') +
        UNKNOWN_ADVICE.filter(([kinds]) =>
          entries.some((entry) => entry.unknown !== undefined && kinds.includes(entry.unknown)),
        )
          .map(([, advice]) => `${advice}\n\n`)
          .join('') +
        (entries.some((entry) => entry.reason === 'unknown-condition')
          ? `\`unknown-condition\` is a key nested in a style object that is neither a property nor a ` +
            `condition. The stylesheet drops it, so the class named for it would have no rule and the styles ` +
            `under it would never apply. A nested key is a condition (\`_hover\`, \`md\`) or a selector ` +
            `written with \`&\` (\`'& svg'\`, \`'&:has(svg)'\`).\n\n`
          : '') +
        (entries.some((entry) => entry.reason === 'empty-value')
          ? `\`empty-value\` is a declaration whose value is an empty string. CSS has no empty value, so the ` +
            `stylesheet drops the declaration and the class named for it would have no rule. An empty ` +
            `\`content\` is written \`'""'\`; anything else meant no declaration at all, which is the property ` +
            `left out, or \`undefined\` where it is chosen.\n\n`
          : '') +
        (entries.some((entry) => entry.reason === 'runtime-binding')
          ? `\`runtime-binding\` is a Bamboo value read rather than called. An inline \`cva\`/\`sva\` ` +
            `declaration is erased, so its binding is \`undefined\` at runtime: calling it compiles, including ` +
            `from another module, but reading the value itself — \`const alias = badge\`, \`badge.raw(...)\`, ` +
            `re-exporting it — has nothing behind it. The location given is the read to change, not the ` +
            `declaration.\n\n`
          : '') +
        (entries.some((entry) => entry.reason !== 'unknown-condition')
          ? `Bamboo emits no runtime styling fallback or recipe layer: what a call styles has to be known at ` +
            `build time, as values written out, choices between them, or a recipe's variants.\n\n`
          : '') +
        `Set \`BAMBOO_DIAGNOSTIC_LIMIT=all\` to list every finding rather than the first few.`,
    )
  }

  /**
   * Which modules folded a value read out of which other module, for dev invalidation.
   *
   * `addWatchFile` reports the same edges, and in a build that is enough — Rollup discards a
   * module whose watched file changed. Vite's dev server does not: a module that *statically
   * imports* the changed one is only **soft**-invalidated, which by design keeps its cached
   * transform result and rewrites nothing but the timestamps on its import specifiers. That
   * cached result is where the compiled class string lives, so the edit never reaches it.
   *
   * The recipe case is the one users meet, because it is the one where the class is compiled
   * into somebody else's module: an inline `cva` declaration is erased, and each *call site*
   * becomes a literal in the module that calls it. Editing the recipe then updates the class
   * in a module Vite has decided not to re-transform, so the browser and the SSR render keep
   * the old class — with no error, and with Vite and Bamboo both logging as if the edit landed.
   * A restart applies it, which is what makes it read as "recipes do not hot-reload".
   *
   * `css(sharedObject)` across modules fails identically; it is rarer only because a consumer
   * that folds *nothing but* recipe calls has its import erased, and an erased import is not a
   * static one, so Vite hard-invalidates it and the bug hides. Import one more value from the
   * same module — the shape any real `ui.ts` has — and the import survives, and so does the
   * stale class.
   *
   * Keyed by dependency, since "what changed" is the question asked, and tracked in the other
   * direction as well so a re-transform can retract edges the module no longer has.
   */
  const recordFoldDependencies = (
    state: EnvironmentTransformState,
    moduleId: string,
    file: string,
    dependencies: readonly string[],
  ) => {
    const { dependenciesByModule, dependentsByDependency, filesByModule } = state
    const normalizedFile = normalizeFsPath(file)
    const next = new Set(
      dependencies
        .map((dependency) => normalizeFsPath(dependency))
        .filter((dependency) => dependency !== normalizedFile),
    )
    const previous = dependenciesByModule.get(moduleId)
    filesByModule.set(moduleId, file)

    for (const dependency of previous ?? []) {
      if (next.has(dependency)) continue
      const dependents = dependentsByDependency.get(dependency)
      if (!dependents?.delete(moduleId)) continue
      if (!dependents.size) dependentsByDependency.delete(dependency)
    }

    if (!next.size) {
      dependenciesByModule.delete(moduleId)
      return
    }
    dependenciesByModule.set(moduleId, next)
    for (const dependency of next) {
      const dependents = dependentsByDependency.get(dependency)
      if (dependents) dependents.add(moduleId)
      else dependentsByDependency.set(dependency, new Set([moduleId]))
    }
  }

  /**
   * What each cross-file consumer was last handed, and what it last compiled to.
   *
   * Editing a shared module re-transforms everything that folded a value out of it, and most of
   * those re-transforms recompute the bytes they already had: an edit to one export changes the
   * consumers reading *that* export, not the ones reading something else from the same file.
   * `foldDependentModules` uses this to tell those two apart.
   *
   * Digests, not text. Retaining every consumer's source and compiled output for the life of the
   * process is the same order of memory as the ts-morph project already holding it; two 44-byte
   * strings per entry is not, and it does not grow with module size. The set is bounded the way
   * `dependenciesByModule` is — an entry exists only while a module's fold actually reads another
   * file, which most modules never do — so a project that folds nothing across a boundary pays
   * neither the bytes nor the hashing.
   *
   * The *input* digest is what makes the output digest safe to act on. The check below re-folds
   * a consumer from disk, and disk is the right text only if that is what the last transform was
   * handed: a module built by another plugin's `load`, or one edited in the same save, fails
   * that comparison and is treated as changed. `path` is the spelling `transform` used, because
   * the fold keys on it and Windows spells it more than one way.
   */
  const digest = (text: string) => createHash('sha256').update(text).digest('base64')

  /** Fingerprint the generated Bamboo assets after every plugin which may rewrite the bundle. */
  const bambooCssDigest = (bundle: object) => {
    const assets: string[] = []
    for (const output of Object.values(bundle)) {
      // Stylesheets only, as the pruning pass that took the first digest reads them. A manifest
      // that embeds the stylesheet's text — Qwik's `q-manifest.json`, written in a later
      // `generateBundle` — is a new asset quoting the sheet, not a rewrite of it.
      if (!isRecord(output) || output.type !== 'asset') continue
      if (typeof output.fileName !== 'string' || !output.fileName.endsWith('.css')) continue
      const { source } = output
      if (typeof source !== 'string' && !(source instanceof Uint8Array)) continue
      const text = typeof source === 'string' ? source : Buffer.from(source).toString()
      if (!text.includes('--made-with-bamboo')) continue
      assets.push(text)
    }
    if (!assets.length) return undefined
    // Rolldown resolves asset placeholders between input and output plugin hooks. The bytes are
    // the safety boundary; a host-only file-name change does not alter which classes the sheet
    // backs and must not look like a downstream CSS rewrite.
    return digest(JSON.stringify(assets.sort()))
  }

  const adjustContributionCount = (counts: Map<string, number>, value: string, delta: 1 | -1) => {
    const next = (counts.get(value) ?? 0) + delta
    if (next < 0) throw new Error(`bamboocss: internal contribution count underflow for ${JSON.stringify(value)}`)
    if (next > 0) counts.set(value, next)
    else counts.delete(value)
    return next
  }

  /** Update the projection index for one module contribution without scanning its siblings. */
  const adjustTransformContribution = (
    state: EnvironmentTransformState,
    artifact: TransformArtifactPayload,
    delta: 1 | -1,
  ) => {
    if (artifact.transformedFile) {
      adjustContributionCount(state.transformedFileCounts, resolve(artifact.file), delta)
    }
    for (const classNames of artifact.classNames) {
      for (const token of classNames.split(' ')) {
        if (token) adjustContributionCount(state.usedClassCounts, selectorClassName(token), delta)
      }
    }
    // A compound the runtime `cx` may meet is written back as its atoms where it overrides one, so
    // they keep rules of their own.
    if (artifact.mergeable.length > 0) {
      const mergeable = new Set(artifact.mergeable)
      for (const entry of artifact.compounds) {
        const { name, atoms } = parseCompoundEntry(entry)
        if (!mergeable.has(name)) continue
        for (const atom of atoms) adjustContributionCount(state.usedClassCounts, selectorClassName(atom), delta)
      }
    }
  }

  const replaceTransformArtifact = (state: EnvironmentTransformState, artifact: TransformArtifactPayload) => {
    const previous = state.transformArtifactsByModule.get(artifact.moduleId)
    if (previous) adjustTransformContribution(state, previous, -1)
    state.transformArtifactsByModule.set(artifact.moduleId, artifact)
    adjustTransformContribution(state, artifact, 1)
  }

  const deleteTransformArtifact = (state: EnvironmentTransformState, moduleId: string) => {
    const previous = state.transformArtifactsByModule.get(moduleId)
    if (!previous) return false
    adjustTransformContribution(state, previous, -1)
    return state.transformArtifactsByModule.delete(moduleId)
  }

  const adjustProjectedTransformState = (state: EnvironmentTransformState, delta: 1 | -1) => {
    for (const className of state.usedClassCounts.keys()) {
      const next = adjustContributionCount(projectedUsedClassCounts, className, delta)
      if (next === 1 && delta === 1) staticSession.usedClasses.add(className)
      else if (next === 0) staticSession.usedClasses.delete(className)
    }
    for (const file of state.transformedFileCounts.keys()) {
      const next = adjustContributionCount(projectedTransformedFileCounts, file, delta)
      if (next === 1 && delta === 1) staticSession.transformedFiles.add(file)
      else if (next === 0) staticSession.transformedFiles.delete(file)
    }
    if (state.cssLoaded) projectedCssLoadedCount += delta
    if (projectedCssLoadedCount < 0) throw new Error('bamboocss: internal stylesheet contribution count underflow')
  }

  /**
   * Re-derive the two global sets CSS pruning consumes from environment-owned artifacts.
   *
   * A watch run may rebuild one environment or several at once. The candidate being judged
   * replaces its own previous contribution; every sibling contributes its committed generation,
   * even when a replacement for that sibling is already in flight. Its old JavaScript remains
   * the live output until the replacement succeeds, so pruning against a half-filled candidate
   * would remove rules that output still names.
   */
  const contributionStates = (
    candidateEnvironment?: string,
    candidateState?: EnvironmentTransformState,
  ): EnvironmentTransformState[] => {
    const states: EnvironmentTransformState[] = []
    const seenEpochs = new Set<number>()
    let candidateIncluded = false
    for (const [environment, slots] of liveOutputSlotsByEnvironment) {
      if (environment === candidateEnvironment && candidateState) {
        states.push(candidateState)
        candidateIncluded = true
      } else {
        for (const { epoch } of slots.values()) {
          if (seenEpochs.has(epoch.id)) continue
          seenEpochs.add(epoch.id)
          states.push(epoch.state)
        }
      }
    }
    if (candidateEnvironment && candidateState && !candidateIncluded) states.push(candidateState)
    return states
  }

  const rebuildStaticTransformContributions = (
    candidateEnvironment?: string,
    candidateState?: EnvironmentTransformState,
  ) => {
    // Epoch states are detached and immutable. A candidate state enters this projection only
    // synchronously after cache replay and every transform has finished, then leaves before the
    // hook returns or becomes a detached epoch. Diffing identities is therefore sufficient:
    // unchanged states require no aggregate reads, and only a replaced environment is removed
    // and added when output projection temporarily swaps its candidate into the live union.
    const nextStates = new Set(contributionStates(candidateEnvironment, candidateState))
    for (const state of projectedTransformStates) {
      if (!nextStates.has(state)) adjustProjectedTransformState(state, -1)
    }
    for (const state of nextStates) {
      if (!projectedTransformStates.has(state)) adjustProjectedTransformState(state, 1)
    }
    projectedTransformStates.clear()
    for (const state of nextStates) projectedTransformStates.add(state)
    staticSession.cssLoaded = projectedCssLoadedCount > 0
  }

  /**
   * The classes the compiler named itself in `states` that extraction never produced.
   *
   * Each needs a rule as much as any other, and its call was never seen by the pass that writes
   * rules: a single-file component's template the compiler reads compiled while the stylesheet
   * reads a conversion of its source, and the conversion missed the call — a Svelte `{@const}`,
   * an Astro client `<script>`. Those classes shipped with no rule and no error. Literal classes
   * a `cx()` passes through are somebody else's, and stay out.
   */
  const compiledButNotExtracted = (states: Iterable<EnvironmentTransformState>, extracted: ReadonlySet<string>) => {
    const unextracted = new Set<string>()
    for (const state of states) {
      for (const artifact of state.transformArtifactsByModule.values()) {
        const literal = new Set(artifact.literalClassNames)
        for (const entry of artifact.classNames) {
          for (const className of entry.split(/\s+/)) {
            if (!className || literal.has(className)) continue
            // A compound has a rule wherever each of its atoms has one, and needs one as an atom does.
            const atoms = staticSession.compoundAtoms.get(className)
            if (atoms) {
              unextracted.add(className)
              for (const atom of atoms) if (!extracted.has(bare(atom))) unextracted.add(atom)
            } else if (!extracted.has(bare(className))) unextracted.add(className)
          }
        }
      }
    }
    return unextracted
  }

  /**
   * Snapshot which reported classes Bamboo owns for this JavaScript generation: those it
   * extracted, and those its compiler named without extraction having seen the call.
   *
   * Fold artifacts also report literal classes passed through helpers such as `cx('external',
   * css(...))`. Intersecting with the extraction inventory keeps those useful reachability facts
   * without later demanding that Bamboo provide a rule it never owned.
   */
  const ownedClassesForState = (state: EnvironmentTransformState) => {
    const extracted = new Map([...staticSession.prunableClasses].map((className) => [bare(className), className]))
    const owned = new Set<string>()
    for (const className of state.usedClassCounts.keys()) {
      const extractedClass = extracted.get(bare(className))
      if (extractedClass !== undefined) owned.add(extractedClass)
    }
    for (const className of compiledButNotExtracted([state], new Set(extracted.keys()))) owned.add(className)
    return owned
  }

  const createTransformEpoch = (state: EnvironmentTransformState): TransformEpoch => {
    const detachedState = cloneEnvironmentState(state)
    return {
      id: ++nextEpochId,
      state: detachedState,
      ownedClasses: ownedClassesForState(detachedState),
    }
  }

  /** Apply the same candidate-replaces-its-environment rule as the reachability projection. */
  const requiredClassesForProjection = (candidateEnvironment: string, candidateOwnedClasses: ReadonlySet<string>) => {
    const required = new Set<string>()
    let candidateIncluded = false
    const seenEpochs = new Set<number>()
    for (const [environment, slots] of liveOutputSlotsByEnvironment) {
      if (environment === candidateEnvironment) {
        for (const className of candidateOwnedClasses) required.add(className)
        candidateIncluded = true
        continue
      }
      for (const { epoch } of slots.values()) {
        if (seenEpochs.has(epoch.id)) continue
        seenEpochs.add(epoch.id)
        for (const className of epoch.ownedClasses) required.add(className)
      }
    }
    if (!candidateIncluded) {
      for (const className of candidateOwnedClasses) required.add(className)
    }
    return required
  }

  const currentRequiredClasses = () => {
    const prunable = new Set([...staticSession.prunableClasses].map(bare))
    const required = new Set([...staticSession.usedClasses].filter((className) => prunable.has(bare(className))))
    for (const className of compiledButNotExtracted(transformStateByEnvironment.values(), prunable)) {
      required.add(className)
    }
    return required
  }

  /**
   * What an environment's live outputs' sheets pruned out.
   *
   * The loss history the guard reads, computed from the outputs whenever it is read and kept
   * nowhere. A set kept beside them was also the set a prune records into, and went stale where
   * the two roles crossed: the finalization of a run in an output another plugin then rejected put
   * back a set still holding the sheet's provisional losses, which only that output being written
   * rebuilt — so the environment's next rebuild failed naming a class the sheet on disk holds.
   */
  const liveLossesOf = (environment: string) =>
    [...(liveOutputSlotsByEnvironment.get(environment)?.values() ?? [])].flatMap((slot) => [
      ...(slot.prunedClasses ?? []),
    ])

  /**
   * Prune again, from source, the sheets the run wrote pruned against what it knew, now that every
   * environment has contributed.
   *
   * Reached from the output hook of whichever environment completes the run, before it writes:
   * the first point at which the union of every environment's reachability exists, with the
   * earlier environments' references to the sheet on disk and its own still in its bundle. Its
   * write hook reaches it too, should the output hook not have. A run that never completes — an
   * environment declared and never built — leaves the sheets as they were written, without a rule
   * reached only by an environment that compiled after them, and says so as the process exits.
   */
  const finalizeDeferredSheetsIfComplete = async (
    /** An environment proving it completes the run from inside its own output hook. */
    candidate?: string,
    /** Its bundle, whose references are still in memory. */
    bundle?: object,
    sourcemap?: StaticCompilationSession['sourcemap'],
  ) => {
    if (!staticSession.deferredSheets.length) return
    if (remainingEnvironments(staticSession, candidate).length) return
    await finalizeSheets(
      staticSession.deferredSheets.splice(0),
      'once every environment had compiled',
      bundle,
      sourcemap,
    )
  }

  /**
   * Prune sheets on disk again from their source, against the run's reachability as it is now,
   * renaming each whose bytes move and every written reference with it. What each lost replaces its
   * environment's losses outright: a class an earlier prune removed and this one kept is no longer
   * lost.
   */
  const finalizeSheets = async (
    sheets: DeferredSheet[],
    /** When, for the log: what made the sheet ready to be pruned again. */
    when: string,
    /** The bundle being generated as this runs, whose references are not on disk yet. */
    bundle?: object,
    sourcemap?: StaticCompilationSession['sourcemap'],
    /**
     * Whether a class live output names that the sheet's source has no rule for fails the run: so
     * for a sheet pruned against the extraction that is current. One extracted rounds ago predates
     * a class added since, which its own environment's next build answers for, not this prune.
     */
    validate = true,
  ) => {
    const { finalizeDeferredSheets } = await loadCssOutputModule()

    // Recorded into a set of its own, so the prune of the pass this runs in keeps its own.
    const outer = staticSession.prunedClasses
    staticSession.prunedClasses = new Set()
    let finalized: ReturnType<typeof finalizeDeferredSheets>
    let lost: Set<string>
    try {
      finalized = finalizeDeferredSheets(sheets, staticSession, {
        prune: pruneCss,
        requiredClasses: validate ? currentRequiredClasses() : new Set(),
        outputs: staticSession.writtenOutputs,
        bundle,
        sourcemap,
      })
    } finally {
      lost = staticSession.prunedClasses
      staticSession.prunedClasses = outer
    }

    // The losses belong to the sheet's environment, so a later rebuild of another environment
    // alone can notice that a class it compiles is already gone from the file.
    for (const sheet of finalized) {
      for (const slot of liveOutputSlotsByEnvironment.get(sheet.environment)?.values() ?? []) {
        slot.prunedClasses = new Set(lost)
      }
    }

    for (const sheet of finalized) {
      // The sheet as it is on disk now: what it lost, and when it was written, for the next time it
      // is pruned again.
      for (const emitted of [...staticSession.emittedSheets.values()].flat()) {
        if (emitted.original !== sheet.originalFileName || emitted.fileName !== sheet.fileName) continue
        emitted.lost = lost
        emitted.moved = sheet.moved
        if (!sheet.renamed) continue
        // What a discarded copy is named after moves with the sheet, as every written reference to
        // the sheet has, an alias's among them.
        emitted.fileName = sheet.renamed
        emitted.source = sheet.final
        emitted.writtenAt = statSync(join(emitted.dir ?? sheet.dir, sheet.renamed), { throwIfNoEntry: false })?.mtimeMs
      }
      if (!sheet.renamed) continue
      for (const alias of [...staticSession.sheetAliases.values()].flat()) {
        if (alias.current === sheet.fileName) alias.current = sheet.renamed
      }
      // A first build's sheet held for the run, pruned again before the run completes: what its
      // finalization prunes from source is the file under the new name, or it finds none and leaves
      // the sheet without what the run's last environment reaches.
      for (const held of staticSession.deferredSheets) {
        if (held.dir !== sheet.dir || held.fileName !== sheet.fileName) continue
        held.fileName = sheet.renamed
        held.provisional = sheet.final
        held.moved = sheet.moved
      }
      logger.info(
        'vite',
        `Pruned ${sheet.originalFileName} again ${when}, which restored a rule the earlier prune removed or ` +
          `moved to a chunk's sheet: ${sheet.before} → ${sheet.after} bytes, now ${sheet.renamed}.`,
      )
    }
  }

  /**
   * Prune again, in a watch, each written sheet an environment it awaited has settled for — its
   * output written, or its replacement failed or given up on (`EmittedSheet`'s `awaiting`).
   *
   * Each settlement prunes again, rather than the last of them: an environment whose output another
   * plugin rejected goes on replacing it, reported by no hook, and a sheet waiting for every awaited
   * one stayed without the rule a sibling's written output needs. Pruned against a replacement still
   * in flight, the sheet is pruned again as that one settles too.
   */
  const settleAwaiting = async (
    /** The bundle whose `writeBundle` this runs in, so a sheet of its own renamed now is renamed in it too. */
    bundle?: Record<string, unknown>,
  ) => {
    if (!watching) return
    const due: EmittedSheet[] = []
    /** Of those, the ones a rule comes back to from a chunk's sheet. @see WrittenBeyond */
    const takingBack = new Set<EmittedSheet>()
    for (const sheet of [...staticSession.emittedSheets.values()].flat()) {
      if (sheet.dir === undefined || sheet.extracted === undefined) continue
      let settled = false
      for (const environment of sheet.awaiting ?? []) {
        if (staticSession.replacingEnvironments.has(environment)) continue
        sheet.awaiting!.delete(environment)
        settled = true
      }
      if (sheet.moved?.size) {
        const beyond = staticSession.writtenBeyond?.(sheet.environment).classes
        if (beyond?.size && [...sheet.moved.values()].some(({ className }) => beyond.has(className)))
          takingBack.add(sheet)
      }
      if (settled || takingBack.has(sheet)) due.push(sheet)
    }
    if (!due.length) return
    const { pruneStaticCss } = await loadCssOutputModule()
    // What live output uses: a rule only counts as coming back for a class something still names.
    const used = new Set([...staticSession.usedClasses].map(bare))

    // One at a time, so a sheet that fails to be pruned again leaves the others, and the record of
    // its own name, as they are.
    for (const sheet of due) {
      // A newer output of the environment, of the same name, may have written its file and not yet
      // been observed: renamed from under it, that output would link a sheet that is not there, and
      // its own commit takes the sheet over. Not one never written — rejected, or still to write —
      // nor a file only written again since, which is this sheet still, and is pruned again.
      const written = statSync(join(sheet.dir!, sheet.fileName), { throwIfNoEntry: false })
      if (!written) continue
      const newer = (staticSession.pendingSheets.get(sheet.environment) ?? []).some(
        (pending) => !pending.copy && pending.dir === sheet.dir && pending.fileName === sheet.fileName,
      )
      if (newer && written.mtimeMs !== sheet.writtenAt) continue

      // Only a sheet a rule comes back to — one for a class live output names — pruned from its
      // source as the run reaches it now. One it would only lose rules from, or none it can restore
      // — a class added to what is extracted since its source was, which its own environment's next
      // build writes — stays as it is, as does one whose only change is a rule nothing names.
      const outer = staticSession.prunedClasses
      staticSession.prunedClasses = new Set()
      let lost: Set<string>
      try {
        pruneStaticCss(sheet.extracted!, staticSession, { prune: pruneCss, requiredClasses: new Set() })
      } finally {
        lost = staticSession.prunedClasses
        staticSession.prunedClasses = outer
      }
      const restores = !sheet.lost || [...sheet.lost].some((className) => !lost.has(className) && used.has(className))
      if (!restores && !takingBack.has(sheet)) continue

      const asset = bundle
        ? Object.values(bundle as Record<string, { type?: string; fileName?: string; source?: unknown }>).find(
            (output) => output.type === 'asset' && output.fileName === sheet.fileName,
          )
        : undefined
      // Held for the run too, its asset and bundle are a framework's to copy, and move with it.
      const held = asset
        ? undefined
        : staticSession.deferredSheets.find((entry) => entry.dir === sheet.dir && entry.fileName === sheet.fileName)
      try {
        await finalizeSheets(
          [
            {
              environment: sheet.environment,
              dir: sheet.dir!,
              originalFileName: sheet.original,
              fileName: sheet.fileName,
              source: sheet.extracted!,
              provisional: sheet.source,
              sourcemap: sheet.sourcemap ?? staticSession.sourcemap,
              moved: sheet.moved,
              ...(asset ? { asset: asset as { fileName: string; source: string }, bundle } : {}),
              ...(held?.asset ? { asset: held.asset, bundle: held.bundle } : {}),
            },
          ],
          'once the environments it awaited had settled',
          asset ? bundle : undefined,
          sheet.sourcemap ?? staticSession.sourcemap,
          false,
        )
        sheet.lost = lost
      } catch (error) {
        logger.warn(
          'vite',
          `Could not prune ${sheet.fileName} again once the environments it awaited had settled: ${String(error)}`,
        )
      }
    }
  }
  /** `settleAwaiting` from a hook that cannot wait for it: a rollback, an output given up on. */
  const settleAwaitingLater = () => {
    void settleAwaiting().catch((error: unknown) =>
      logger.warn('vite', `Could not prune the stylesheet again once a replacement settled: ${String(error)}`),
    )
  }

  const observeEnvironmentBuildStart = (environment: string) => {
    const serial = (nextBuildSerialByEnvironment.get(environment) ?? 0) + 1
    nextBuildSerialByEnvironment.set(environment, serial)
    observedBuildSerialByEnvironment.set(environment, serial)
  }

  /** Open a replacement without discarding the generation a failed rebuild can fall back to. */
  const beginEnvironmentGeneration = (environment: string) => {
    // A previous watch generation can fail in a downstream `generateBundle` hook. Neither
    // Rollup nor Rolldown calls `renderError` or `closeBundle` for that watcher result, so the
    // next generation is also the cleanup boundary for its unpublished candidate.
    preparedGenerations.delete(environment)
    // What its last output pass named is that output's: written, it was committed then.
    staticSession.pendingSheets.delete(environment)
    const state = newEnvironmentState()
    // Real Vite builds are numbered by the private head plugin before any user buildStart can
    // throw. Direct hook harnesses do not install that plugin, so allocate their serial here.
    const observedSerial = observedBuildSerialByEnvironment.get(environment)
    const buildSerial = observedSerial ?? (nextBuildSerialByEnvironment.get(environment) ?? 0) + 1
    if (observedSerial === undefined) nextBuildSerialByEnvironment.set(environment, buildSerial)
    else observedBuildSerialByEnvironment.delete(environment)
    buildSerialByState.set(state, buildSerial)
    transformStateByEnvironment.set(environment, state)
    staticSession.participatingEnvironments.add(environment)
    // A replacement is in progress, but every existing output slot still names a detached,
    // complete contribution. Whole-run guards may judge that conservative live union; only a
    // cold environment with no observable output is incomplete.
    if (liveOutputSlotsByEnvironment.get(environment)?.size) {
      staticSession.completedEnvironments.add(environment)
      // Only in a watch. A run building an environment twice — the RSC plugin builds two of them
      // twice — finalizes in the output of the environment completing it, as a first build does: the
      // plugin writes the names its hooks recorded, which a later rename would leave stale.
      if (watching) staticSession.replacingEnvironments.add(environment)
    } else {
      staticSession.completedEnvironments.delete(environment)
    }
    // Until this candidate proves complete, the output on disk is still described by the
    // committed generation. A concurrently finishing sibling must prune against that stable
    // view, never against a half-transformed replacement.
    rebuildStaticTransformContributions()
    return state
  }

  /** Collapse an environment to a generation which replaced all of its observable outputs. */
  const completeEnvironmentGeneration = (environment: string, state: EnvironmentTransformState) => {
    // A watcher serializes generations for one environment. Keep the identity check anyway:
    // if a host ever overlaps them, an older buildEnd must not publish over its replacement.
    if (transformStateByEnvironment.get(environment) !== state) return
    // Kept detached from the effective state: watchChange may retract deleted modules before
    // the next buildStart. Those mutations belong to the candidate being prepared, not to the
    // output snapshot rollback must retain if that candidate fails.
    const epoch = createTransformEpoch(state)
    liveOutputSlotsByEnvironment.set(environment, new Map([[DIRECT_OUTPUT_TOKEN, { epoch }]]))
    staticSession.completedEnvironments.add(environment)
    staticSession.replacingEnvironments.delete(environment)
    rebuildStaticTransformContributions()
    settleAwaitingLater()
  }

  const prepareEnvironmentGeneration = (environment: string, state: EnvironmentTransformState) => {
    if (transformStateByEnvironment.get(environment) !== state) return
    preparedGenerations.set(environment, {
      state,
      epoch: createTransformEpoch(state),
      buildSerial: buildSerialByState.get(state) ?? 0,
      outputTokens: new Set(outputTokensByEnvironment.get(environment) ?? []),
      stagedOutputs: new Map(),
    })
    // `buildEnd` validated the candidate, but the previous output is still the one users have.
    // Do not leave its reachability projected while rendering or a concurrently finishing
    // sibling could prune against JavaScript which has not been emitted.
    rebuildStaticTransformContributions()
  }

  /**
   * An environment whose output is written with no finalizer, completed as one whose `options` was
   * given no output is: at once, its outputs unstaged. Vite 6 builds the outputs it writes from
   * `rollupOptions.output` before `options` runs, so the finalizer installed there is not on the
   * object written, and Rollup reads an output's plugins before `outputOptions`, too late to add
   * one. The generation it prepared waited for that finalizer for good: the deferred sheet was
   * never finalized, a class only a later environment reached shipped with no rule, and the build
   * passed.
   */
  const completeUnobservedOutputs = (environment: string) => {
    outputTokensByEnvironment.delete(environment)
    const generation = preparedGenerations.get(environment)
    if (!generation) return
    preparedGenerations.delete(environment)
    completeEnvironmentGeneration(environment, generation.state)
  }

  const sameTokens = (left: Set<number>, right: Set<number>) =>
    left.size === right.size && [...left].every((token) => right.has(token))

  /** The first configured output is an observable boundary even when its later hooks throw. */
  const beginOutputCycle = (environment: string, outputSlot: number) => {
    const previousSlot = lastStartedOutputSlotByEnvironment.get(environment)
    // Rolldown can keep dispatching later outputs after an earlier one failed in an input
    // `buildEnd`, before that output reached this marker. In that case the next marker can be
    // slot one again with no intervening slot zero. A repeated or backwards slot is therefore
    // just as much an aggregate-cycle boundary as observing slot zero normally.
    if (outputSlot === 0 || (previousSlot !== undefined && outputSlot <= previousSlot)) {
      pendingOutputCycles.delete(environment)
    }
    lastStartedOutputSlotByEnvironment.set(environment, outputSlot)
  }

  const completeOutputCycle = (environment: string, cycle: PendingOutputCycle) => {
    // Candidate slots are authoritative. Rolldown builds configured outputs separately, so an
    // edit or deletion between them can legitimately give each one a different immutable epoch.
    // Relabelling every slot as the last epoch would erase classes still named by earlier output.
    liveOutputSlotsByEnvironment.set(environment, new Map(cycle.candidatesBySlot))
    pendingOutputCycles.delete(environment)
    preparedGenerations.delete(environment)
    staticSession.completedEnvironments.add(environment)
    staticSession.replacingEnvironments.delete(environment)
    rebuildStaticTransformContributions()
  }

  const publishPreparedOutput = (environment: string, outputToken: number, outputSlot: number, wasWritten: boolean) => {
    const generation = preparedGenerations.get(environment)
    if (!generation || transformStateByEnvironment.get(environment) !== generation.state) return
    if (!generation.outputTokens.has(outputToken)) return
    const mode = wasWritten ? 'write' : 'memory'
    let cycle = pendingOutputCycles.get(environment)
    const serialContinues =
      cycle !== undefined &&
      outputSlot > cycle.lastOutputSlot &&
      (generation.buildSerial === cycle.lastBuildSerial ||
        generation.buildSerial === cycle.lastBuildSerial + (outputSlot - cycle.lastOutputSlot))
    // Seeing the same output slot/token again means a later aggregate generation started after
    // an earlier one stopped part-way through. Discard its unpublished bookkeeping; the live
    // output slots already retain exactly the subset which reached disk.
    if (
      !cycle ||
      cycle.mode !== mode ||
      !sameTokens(cycle.expectedTokens, generation.outputTokens) ||
      cycle.successfulTokens.has(outputToken) ||
      !serialContinues
    ) {
      cycle = {
        expectedTokens: new Set(generation.outputTokens),
        successfulTokens: new Set(),
        candidatesBySlot: new Map(),
        lastBuildSerial: generation.buildSerial,
        lastOutputSlot: outputSlot,
        mode,
      }
      pendingOutputCycles.set(environment, cycle)
    }

    const stage = generation.stagedOutputs.get(outputToken)
    const candidateSlot: LiveOutputSlot = {
      epoch: generation.epoch,
      ...(stage?.prunedClasses ? { prunedClasses: new Set(stage.prunedClasses) } : {}),
    }
    cycle.successfulTokens.add(outputToken)
    cycle.candidatesBySlot.set(outputSlot, candidateSlot)
    cycle.lastBuildSerial = generation.buildSerial
    cycle.lastOutputSlot = outputSlot
    const allOutputsSucceeded = cycle.successfulTokens.size === cycle.expectedTokens.size

    // `writeBundle` begins after this one output's files have replaced their predecessors. Its
    // token is a real output slot: repeated partial failures overwrite that slot rather than
    // accumulating epochs which no file names any more. Unwritten slots continue to reference
    // their old epochs, so the projection is the exact conservative union of live JavaScript.
    if (wasWritten) {
      const slots = liveOutputSlotsByEnvironment.get(environment) ?? new Map<number, LiveOutputSlot>()
      slots.set(outputSlot, candidateSlot)
      liveOutputSlotsByEnvironment.set(environment, slots)
      // Even a mixed generation is a stable, exact description of the files currently on disk.
      // Counting that union complete prevents a downstream failure (which has no rollback hook)
      // from wedging every later sibling guard and coverage report indefinitely.
      staticSession.completedEnvironments.add(environment)
      rebuildStaticTransformContributions()
    }

    if (!allOutputsSucceeded || !wasWritten) return
    completeOutputCycle(environment, cycle)
  }

  const closePreparedMemoryOutputs = (environment: string) => {
    const cycle = pendingOutputCycles.get(environment)
    if (!cycle || cycle.mode !== 'memory' || cycle.successfulTokens.size !== cycle.expectedTokens.size) return
    completeOutputCycle(environment, cycle)
  }

  /** Restore the still-live output contribution when the replacement generation fails. */
  const rollbackEnvironmentGeneration = (environment: string, state: EnvironmentTransformState) => {
    if (transformStateByEnvironment.get(environment) !== state) return
    preparedGenerations.delete(environment)
    // Rolldown may continue with a later configured output after this one fails in `buildEnd`,
    // before any output-plugin `renderStart` marker could announce a new aggregate cycle. Do not
    // let that later slot combine with successes retained from an earlier partial generation.
    // Live slots were published independently at their filesystem boundaries and remain the
    // authoritative rollback view.
    pendingOutputCycles.delete(environment)
    const slots = liveOutputSlotsByEnvironment.get(environment)
    const liveEpochs = new Map<number, TransformEpoch>()
    for (const { epoch } of slots?.values() ?? []) liveEpochs.set(epoch.id, epoch)
    const latestLive = [...liveEpochs.values()].sort((a, b) => a.id - b.id).at(-1)
    if (latestLive) {
      transformStateByEnvironment.set(environment, cloneEnvironmentState(latestLive.state))
      staticSession.completedEnvironments.add(environment)
    } else {
      transformStateByEnvironment.delete(environment)
      staticSession.completedEnvironments.delete(environment)
    }
    staticSession.replacingEnvironments.delete(environment)
    rebuildStaticTransformContributions()
    // A sheet awaiting this replacement is settled with it, failed as it is: pruned again against
    // the output it fell back to, which the earlier prune already saw, it comes to the same bytes.
    settleAwaitingLater()
  }

  // Its old output stays on disk, so the environment is replacing nothing now, and what its output
  // pass named is never written.
  staticSession.abandonOutput = (environment) => {
    staticSession.replacingEnvironments.delete(environment)
    staticSession.pendingSheets.delete(environment)
    settleAwaitingLater()
  }

  staticSession.finalizeDeferred = ({ environment, bundle, sourcemap }) =>
    finalizeDeferredSheetsIfComplete(environment, bundle, sourcemap)

  // What each module's compiled calls emit, for the split: chunk membership is the bundler's,
  // the class strings are the compiler's, and the output hook has to join the two.
  // Which modules named a class, for a report of one with no rule. Walked only then.
  staticSession.compiledIn = (className) => {
    const files = new Set<string>()
    for (const state of transformStateByEnvironment.values()) {
      for (const artifact of state.transformArtifactsByModule.values()) {
        // Named as written, or as an atom of a compound written.
        const named =
          artifact.classNames.some((entry) => entry.split(/\s+/).includes(className)) ||
          artifact.compounds.some((entry) => parseCompoundEntry(entry).atoms.includes(className))
        if (!named) continue
        files.add(displayPath(root, artifact.file))
      }
    }
    return [...files].sort()
  }

  staticSession.classNamesOf = (environment, moduleId) =>
    transformStateByEnvironment.get(environment)?.transformArtifactsByModule.get(moduleId)?.classNames

  staticSession.joinedClassNamesOf = (environment, moduleId) =>
    transformStateByEnvironment.get(environment)?.transformArtifactsByModule.get(moduleId)?.joinedClassNames

  staticSession.joinGroupsOf = (environment, moduleId) =>
    transformStateByEnvironment.get(environment)?.transformArtifactsByModule.get(moduleId)?.joinGroups

  staticSession.registeredCompoundsOf = (environment, moduleId) =>
    transformStateByEnvironment.get(environment)?.transformArtifactsByModule.get(moduleId)?.mergeable

  /**
   * Every class an artifact counts as used, into `classNames`: what it writes, and each compound it
   * registers with the atoms a `cx` may write back for it.
   */
  const countClasses = (
    artifact: Pick<TransformArtifactPayload, 'classNames' | 'compounds' | 'mergeable'>,
    classNames: Set<string>,
  ) => {
    for (const entry of artifact.classNames) {
      for (const token of entry.split(/\s+/)) if (token) classNames.add(token)
    }
    if (!artifact.mergeable.length) return classNames
    const mergeable = new Set(artifact.mergeable)
    for (const entry of artifact.compounds) {
      const { name, atoms } = parseCompoundEntry(entry)
      if (!mergeable.has(name)) continue
      classNames.add(name)
      for (const atom of atoms) classNames.add(atom)
    }
    return classNames
  }

  /** Every class the artifacts of `state` count as used. */
  const classesCounted = (state: EnvironmentTransformState) => {
    const classNames = new Set<string>()
    for (const artifact of state.transformArtifactsByModule.values()) countClasses(artifact, classNames)
    return classNames
  }

  /**
   * The artifacts of the modules an environment's output holds: of the output being judged, where it
   * is that environment's, and otherwise of the ones made. `undefined` before it has made any.
   */
  const outputArtifacts = (environment: string) => {
    const judged = preparedGenerations.get(environment)?.epoch.state
    const slots = liveOutputSlotsByEnvironment.get(environment)?.values() ?? []
    const states =
      judged && projectedTransformStates.has(judged)
        ? [judged]
        : [...new Set([...slots].map(({ epoch }) => epoch.state))]
    if (!states.length) return undefined
    const held = staticSession.bundledModules.get(environment)?.held
    return states
      .flatMap((state) => [...state.transformArtifactsByModule.values()])
      .filter(({ moduleId }) => !held || held.has(moduleId))
  }

  /**
   * A server renders the components the browser loads, on pages that link the sheets of the chunks
   * holding them. What it puts on a page beside those is what its own code renders: a shell around
   * the page, a server component. So of another environment's output, this takes the files this one's
   * does not hold, and of the ones it does, those the first reach (`RenderGraph::reached`), as far as
   * a file every page loads, which loads the rest in both. A second browser output is on pages of its
   * own, which none of this one's chunks are on.
   */
  staticSession.writtenBeyond = (environment) => {
    const styles = staticSession.projectStyles
    const classes = new Set<string>()
    const together = new Set(styles?.together)
    const joined = new Set(styles?.joined)
    const registered = new Set(styles?.registered)
    const bundled = staticSession.bundledModules.get(environment)
    const filesOf = (moduleIds: Iterable<string> = []) =>
      new Set([...moduleIds].map((id) => extractedFileKey(id.split('?')[0]!)))
    const own = filesOf(bundled?.held)
    const withSheet = filesOf(bundled?.withSheet)
    /** What this output's modules write, by file. */
    let written: Map<string, TransformArtifactPayload[]> | undefined
    const writtenIn = (file: string) => {
      if (!written) {
        written = new Map()
        const current = transformStateByEnvironment.get(environment)?.transformArtifactsByModule.values() ?? []
        for (const artifact of outputArtifacts(environment) ?? current) {
          const key = extractedFileKey(artifact.file)
          const known = written.get(key)
          if (known) known.push(artifact)
          else written.set(key, [artifact])
        }
      }
      return written.get(file) ?? []
    }
    const sameStyles = (a: TransformArtifactPayload, b: TransformArtifactPayload) =>
      a.classNames.join('\0') === b.classNames.join('\0') && a.mergeable.join('\0') === b.mergeable.join('\0')

    for (const [other, { held }] of staticSession.bundledModules) {
      const artifacts = other === environment ? undefined : outputArtifacts(other)
      if (!artifacts) continue
      const files = filesOf(held)
      const reached = new Set<string>()
      if (consumerByEnvironment.get(environment) !== 'server' && consumerByEnvironment.get(other) !== 'server') {
        for (const file of files) reached.add(file)
      } else {
        const only = [...files].filter((file) => !own.has(file))
        const shared = [...files].filter((file) => own.has(file) && !withSheet.has(file))
        for (const file of only) reached.add(file)
        for (const file of renders?.reached(only, shared) ?? []) reached.add(extractedFileKey(file))
      }
      for (const artifact of artifacts) {
        const file = extractedFileKey(artifact.file)
        const mine = reached.has(file) ? [] : writtenIn(file)
        if (mine.some((each) => sameStyles(each, artifact))) continue
        // A file both hold, compiled to other classes for the one than for the other.
        const known = new Set<string>()
        for (const each of mine) countClasses(each, known)
        for (const className of countClasses(artifact, new Set()))
          if (!known.has(className)) classes.add(bare(className))
        for (const each of [...artifact.classNames, ...artifact.joinGroups]) together.add(each)
        for (const className of artifact.joinedClassNames) joined.add(className)
        for (const name of artifact.mergeable) registered.add(name)
      }
    }
    return { classes, together, joined, registered }
  }

  /**
   * The environment's contribution as its bundle left it: each module's, less the classes only code
   * the bundler removed wrote.
   *
   * What a module's transform wrote is counted before tree shaking. A component written out at every
   * element using it goes, and so does a module-scope style's registration with its initializer, an
   * export nothing imports and a branch a constant decides. A class only that code wrote is on no
   * element, and an atom only a registration the bundler removed named is one no runtime `cx` can
   * write back. So a class counts only where the emitted chunks still write it. @see writtenClasses
   *
   * Tree shaking can also remove a registration with the exported constant it belongs to, which the
   * bundler reports: that export's class strings go, and only that module's, so an element in another
   * module which wrote the same compound, or a join needing the same atoms, still has its rules.
   *
   * A watch, a shared sheet or several outputs can have other live consumers. So can a run that has
   * not said it builds one environment only, as `vite build` says through `buildApp`: two `build()`
   * calls sharing this plugin, as a framework building its client and then its server makes,
   * announce nothing, and the second can render what the first dropped. So can a server built apart,
   * by `vite build --ssr`, which no guard here sees: a client build writing an SSR manifest for one
   * keeps every rule its transforms counted.
   */
  const renderedState = (
    state: EnvironmentTransformState,
    removedExport: (id: string, binding: string) => boolean,
    bundle: object,
  ) => {
    if (
      watching ||
      ssrManifest ||
      staticSession.participatingEnvironments.size > 1 ||
      staticSession.expectedEnvironments?.size !== 1
    )
      return state
    const generation = host.current()
    const codes = Object.values(bundle as Record<string, { type?: string; code?: unknown }>).flatMap((output) =>
      output.type === 'chunk' && typeof output.code === 'string' ? [output.code] : [],
    )
    const written = generation
      ? writtenClasses(
          codes,
          classesCounted(state),
          generation.context.utility.prefix,
          new Set(staticSession.compoundNames?.values()),
        )
      : () => true
    let projected: EnvironmentTransformState | undefined
    for (const [id, artifact] of state.transformArtifactsByModule) {
      const removed = new Set<string>()
      for (const [name, binding] of exportRegistrations.get(artifact) ?? []) {
        if (removedExport(id, binding)) removed.add(name)
      }
      let changed = false
      const classNames: string[] = []
      for (const entry of artifact.classNames) {
        const tokens = removed.has(entry) ? [] : entry.split(/\s+/).filter(Boolean)
        const kept = tokens.filter(written)
        if (kept.length === tokens.length && tokens.length) classNames.push(entry)
        else {
          changed = true
          if (kept.length) classNames.push(kept.join(' '))
        }
      }
      // A compound's atoms are a runtime `cx`'s to write back only while its registration, which names
      // them all, is in the bundle.
      const atomsOf = new Map(
        artifact.mergeable.length
          ? artifact.compounds.map((entry) => {
              const { name, atoms } = parseCompoundEntry(entry)
              return [name, atoms] as const
            })
          : [],
      )
      const mergeable = artifact.mergeable.filter(
        (name) => !removed.has(name) && written(name) && (atomsOf.get(name) ?? []).every(written),
      )
      if (!changed && mergeable.length === artifact.mergeable.length) continue
      projected ??= {
        ...state,
        transformArtifactsByModule: new Map(state.transformArtifactsByModule),
        usedClassCounts: new Map(state.usedClassCounts),
        transformedFileCounts: new Map(state.transformedFileCounts),
      }
      replaceTransformArtifact(projected, { ...artifact, classNames, mergeable })
    }
    return projected ?? state
  }

  staticSession.beginOutputProjection = (
    environment,
    outputOptions,
    bundle,
    replacesGeneratedStylesheet,
    exportRemoved,
  ) => {
    const generation = preparedGenerations.get(environment)
    if (!generation || transformStateByEnvironment.get(environment) !== generation.state) {
      const currentState = transformStateByEnvironment.get(environment)
      // Unstaged — a hook harness, or a Vite 6 build outside a watch, whose `options` is given no
      // output — what this output prunes is kept on the environment's live output, as a staged
      // output's stage is once written, so the guard can tell it from another environment's.
      const outer = staticSession.prunedClasses
      const own = replacesGeneratedStylesheet ? new Set<string>() : undefined
      if (own) staticSession.prunedClasses = own
      let restored = false
      return {
        cssLoaded: currentState?.cssLoaded ?? staticSession.cssLoaded,
        requiredClasses: requiredClassesForProjection(
          environment,
          currentState ? ownedClassesForState(currentState) : currentRequiredClasses(),
        ),
        restore() {
          if (restored || !own) return
          restored = true
          staticSession.prunedClasses = outer
          if (!own.size) return
          let slots = liveOutputSlotsByEnvironment.get(environment)
          // An output with no generation behind it — a harness's that never ran `buildEnd` — is
          // given one of the environment as it stands, for what its sheet lost to be kept on.
          if (!slots?.size) {
            slots = new Map([
              [DIRECT_OUTPUT_TOKEN, { epoch: createTransformEpoch(currentState ?? newEnvironmentState()) }],
            ])
            liveOutputSlotsByEnvironment.set(environment, slots)
            rebuildStaticTransformContributions()
          }
          for (const slot of slots.values()) {
            slot.prunedClasses = new Set([...(slot.prunedClasses ?? []), ...own])
          }
        },
      }
    }

    // A set of the prune's own to record into, which `restore` keeps as this output's stage.
    const outer = staticSession.prunedClasses
    staticSession.prunedClasses = new Set()
    const original = generation.epoch.state
    const rendered =
      generation.outputTokens.size === 1 && replacesGeneratedStylesheet && exportRemoved
        ? renderedState(original, exportRemoved, bundle)
        : original
    rebuildStaticTransformContributions(environment, rendered)
    const requiredClasses = requiredClassesForProjection(
      environment,
      rendered === original ? generation.epoch.ownedClasses : ownedClassesForState(rendered),
    )

    let restored = false
    return {
      cssLoaded: generation.epoch.state.cssLoaded,
      requiredClasses,
      restore() {
        if (restored) return
        restored = true
        // Merged with what an earlier projection over this same output recorded. The early
        // prune and the late pass each open one, and the loss history has to describe the
        // bundle as both left it. The digest is always taken now: the late pass is the last
        // Bamboo sees of the bundle, and a plugin between the two that reshaped the sheet — the
        // RSC plugin empties assets in its scan builds — is not the after-the-fact rewrite the
        // finalizer's comparison exists to catch. A sheet that is gone by then digests to
        // nothing, and the late pass's own check answers for whether it had to be there.
        const byOptions = outputStageByOptions.get(outputOptions)
        const previous =
          outputStageByBundle.get(bundle) ?? (byOptions?.epoch === generation.epoch.id ? byOptions.stage : undefined)
        if (replacesGeneratedStylesheet) {
          generation.prunedLosses = new Set([...(generation.prunedLosses ?? []), ...staticSession.prunedClasses])
        }
        const stage: OutputStage = replacesGeneratedStylesheet
          ? {
              cssDigest: bambooCssDigest(bundle),
              prunedClasses: new Set([...(previous?.prunedClasses ?? []), ...staticSession.prunedClasses]),
            }
          : previous
            ? { cssDigest: bambooCssDigest(bundle), prunedClasses: new Set(previous.prunedClasses ?? []) }
            : {}
        outputStageByBundle.set(bundle, stage)
        outputStageByOptions.set(outputOptions, { stage, epoch: generation.epoch.id })
        staticSession.prunedClasses = outer
        rebuildStaticTransformContributions()
      },
    }
  }

  /** Aggregate environment-owned coverage once the participating generation is complete. */
  const reportTransformCoverage = (states: Iterable<EnvironmentTransformState>) => {
    // Equivalent coverage for one full module ID is counted once across environments,
    // preserving the source-coverage contract. If environment-aware transforms disagree on
    // counts or diagnostics, both contributions remain visible; query variants are distinct IDs.
    const perFile = new Map<string, { folded: number; skipped: Map<string, number> }>()
    const reportedCoverageByModule = new Map<string, Set<string>>()
    for (const state of states) {
      for (const artifact of state.transformArtifactsByModule.values()) {
        const coverageKey = JSON.stringify([artifact.file, artifact.folded, artifact.skipped])
        const reported = reportedCoverageByModule.get(artifact.moduleId)
        if (reported?.has(coverageKey)) continue
        if (reported) reported.add(coverageKey)
        else reportedCoverageByModule.set(artifact.moduleId, new Set([coverageKey]))

        const entry = perFile.get(artifact.file) ?? { folded: 0, skipped: new Map<string, number>() }
        entry.folded += artifact.folded
        for (const [reason, count] of artifact.skipped) {
          entry.skipped.set(reason, (entry.skipped.get(reason) ?? 0) + count)
        }
        perFile.set(artifact.file, entry)
      }
    }

    // A call the compiler declined has already failed the build, in dev as well, before this
    // runs, so nothing skipped here is a failure, and none of it is a call left uncompiled by
    // mistake. One nested in a call that compiled (`overlapping`) went with that call: it is
    // counted as compiled. One that only shares a name (`not-imported`) is somebody else's
    // function: it is not counted. Anything else is a `cx()` joining a class the build cannot
    // read, the one runtime surface there is on purpose, so it is named apart. The three were
    // counted as declined against a share of calls compiled, which made the docs site, where
    // every call that can compile does, read "Compiled 208/237 (88%)".
    let compiled = 0
    let filesWithFolds = 0
    const joins = new Map<string, number>()
    for (const entry of perFile.values()) {
      compiled += entry.folded + (entry.skipped.get('overlapping') ?? 0)
      if (entry.folded) filesWithFolds++
      for (const [reason, count] of entry.skipped) {
        if (reason === 'overlapping' || reason === 'not-imported') continue
        joins.set(reason, (joins.get(reason) ?? 0) + count)
      }
    }

    const joined = Array.from(joins.values()).reduce((sum, count) => sum + count, 0)
    if (!compiled && !joined) return

    const reasons = Array.from(joins.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => `${reason}=${count}`)
      .join(' ')

    logger.info(
      'vite:transform',
      `Compiled ${compiled} ${compiled === 1 ? 'call' : 'calls'} across ${filesWithFolds}/${perFile.size} files` +
        (joined ? `; ${joined} cx() ${joined === 1 ? 'call joins' : 'calls join'} classes at runtime: ${reasons}` : ''),
    )
  }

  /**
   * Note what each compound a module writes stands for. A name is a hash of its atoms, so two
   * strings sharing one would have the stylesheet give one the other's rules: that fails the build,
   * however unlikely (`compound-class.ts`), rather than style an element wrong.
   */
  const registerCompounds = (entries: readonly string[]) => {
    for (const entry of entries) {
      const { name, atoms } = parseCompoundEntry(entry)
      const known = staticSession.compoundAtoms.get(name)
      if (!known) {
        staticSession.compoundAtoms.set(name, atoms)
        continue
      }
      if (known.length === atoms.length && known.every((atom, index) => atom === atoms[index])) continue
      throw new Error(
        `bamboocss: two class strings share the compound class name ${JSON.stringify(name)}: ` +
          `${JSON.stringify(known.join(' '))} and ${JSON.stringify(atoms.join(' '))}. ` +
          'Set `compoundClasses: false` in the Vite plugin options to write their atoms instead, and report this.',
      )
    }
  }

  /** Apply every per-build fact established by one trusted or validated transform artifact. */
  const commitTransformArtifact = (state: EnvironmentTransformState, artifact: TransformArtifactPayload) => {
    const { file, moduleId } = artifact
    registerCompounds(artifact.compounds)
    replaceTransformArtifact(state, artifact)

    recordFoldDependencies(state, moduleId, file, artifact.dependencies)
    if (artifact.signature) state.foldSignatures.set(moduleId, artifact.signature)
    else {
      state.foldSignatures.delete(moduleId)
      state.foldInputsByModule.delete(moduleId)
    }
  }

  /** Snapshot and authenticate transform metadata owned by Rollup's external cache. */
  const applyCachedTransformArtifact = (
    state: EnvironmentTransformState,
    value: unknown,
    expectedModuleId: string,
    environment: string,
  ) => {
    // Snapshot before inspecting even the version. Metadata belongs to another plugin and may
    // carry accessors or a Proxy: validating it and then reading it again would let those reads
    // return signed values for the HMAC and different class/dependency facts for state. A
    // structured clone reads the external graph once and gives every subsequent operation the
    // same detached plain data. Non-cloneable metadata is not serializable cache metadata and
    // therefore fails closed too.
    let snapshot: unknown
    try {
      snapshot = structuredClone(value)
    } catch {
      throw cachedArtifactError(
        expectedModuleId,
        environment,
        undefined,
        `could not be snapshotted as serializable schema version ${TRANSFORM_ARTIFACT_VERSION} data`,
      )
    }

    if (
      !isTransformArtifact(snapshot) ||
      snapshot.moduleId !== expectedModuleId ||
      snapshot.file !== expectedModuleId.split('?')[0] ||
      !hasValidTransformArtifactIntegrity(environment, snapshot)
    ) {
      throw cachedArtifactError(expectedModuleId, environment, snapshot)
    }
    commitTransformArtifact(state, snapshot)
  }

  /**
   * Replay transform metadata for modules Rollup reused from its cache.
   *
   * `buildStart` has to clear reachability because a watch rebuild may have a different graph,
   * but Rollup does not call `transform` again for an unchanged module. The transform result is
   * still present on that module as serializable metadata, and `buildEnd` is the common Rollup
   * and Rolldown point where the complete graph can be enumerated while CSS generation is still
   * ahead of us. Replaying here restores the exact state pruning and the finished-build guards
   * would have observed after a clean build.
   *
   * Freshly transformed module IDs are skipped inside this environment only. Besides avoiding
   * duplicate work, that makes a failed transform authoritative: an older cached artifact must
   * not overwrite the diagnostic and signature retraction established by the failing pass.
   */
  const replayCachedTransformArtifacts = (
    pluginContext: EnvironmentContext & {
      getModuleIds?: () => IterableIterator<string>
      getModuleInfo?: (id: string) => { meta?: Record<string, unknown> } | null
    },
  ) => {
    if (!pluginContext.getModuleIds || !pluginContext.getModuleInfo) return
    const state = environmentState(pluginContext)

    for (const id of pluginContext.getModuleIds()) {
      // Suppression is environment/module-scoped, not file-scoped. `dual.tsx?a` and
      // `dual.tsx?b` share the parser's filesystem identity but have independent cache entries;
      // client and SSR independently cache even the same full ID.
      if (state.transformedModulesThisRun.has(id)) continue

      const meta = pluginContext.getModuleInfo(id)?.meta
      // Most graph modules are not Bamboo transform candidates. No key is the ordinary case;
      // a present key is Bamboo claiming ownership and therefore must be safe to replay.
      if (!meta || !Object.prototype.hasOwnProperty.call(meta, TRANSFORM_META_KEY)) continue
      const artifact = meta[TRANSFORM_META_KEY]
      applyCachedTransformArtifact(state, artifact, id, environmentName(pluginContext))
    }
  }

  /**
   * How many dependents in a row may come back changed before the check gives up for this event.
   *
   * The check costs a re-fold — ~0.2 ms per dependent measured on a twenty-consumer fan-out — and
   * it is paid on the awaited path, before Vite is told anything. That is linear in the number of
   * consumers and does not bound itself: a shared module with three hundred of them adds ~59 ms to
   * every edit, including the edits where nothing *can* be suppressed because the change moved the
   * recipe base and every consumer really did recompile.
   *
   * The trade is worth it whenever anything is suppressible. Measured on the same fan-out, a
   * suppressed consumer saves ~2.3 ms of re-transform for the ~0.23 ms its check costs, so the
   * check pays for itself at about one consumer in ten. What does not pay is the case where the
   * answer is going to be "changed" for all of them, and that case announces itself: a run of
   * consumers that all came back changed. Stopping after eight bounds it. On a three-hundred
   * consumer fan-out, an edit to the recipe base — where nothing can be suppressed — costs 3.6 ms
   * here rather than the 59 ms checking every one of them would, stacked onto an edit already
   * spending 600 ms re-transforming. A single unchanged consumer resets the run, so the same
   * fan-out editing a value no fold reads still checks all three hundred: 49 ms spent against
   * 520 ms of re-transform not done, and a 715 ms edit reduced to 183 ms.
   *
   * Giving up is always the safe direction — an unchecked dependent is treated as changed, which
   * is what this path did before any of this existed — so the bound can only cost the
   * optimisation, never correctness. It costs it where the optimisation was worth least: for the
   * run to reach eight, the consumers seen so far have to be uniformly changed.
   */
  const CHANGED_RUN_LIMIT = 8
  /**
   * Whether re-folding `dependent` now produces exactly the bytes it produced last time.
   *
   * Only the fold can answer that. The consumer's own source has not changed, so whether its
   * compiled output moves depends entirely on what the edited module resolves to *this* time,
   * and there is no cheaper way to learn that than to resolve it. Doing it here rather than
   * waiting for the re-transform is the whole point: the decision is needed before the update is
   * announced, and for a consumer that turns out to be unchanged this fold *replaces* the
   * re-transform rather than adding to it.
   *
   * Conservative in every failure — no recorded signature, a file that will not read, a parse
   * that returns nothing, a fold that throws — because "changed" is what this path did before,
   * and a wrong "unchanged" is a stale class string in the browser.
   */
  const foldOutputUnchanged = (state: EnvironmentTransformState, dependent: string) => {
    const memoized = state.unchangedFolds.get(dependent)
    if (memoized !== undefined) return memoized

    // Nothing is memoized about a pass that was never run. Two states make the re-fold below
    // the wrong thing to run rather than merely expensive, and this hook is synchronous, so
    // neither can be waited out: a stylesheet pass owns the shared AST, or a config reload has
    // published a context the derivations here are not from. "Changed" is what this path did
    // before the check existed, so losing the suppression costs a re-transform, not correctness.
    if (host.isCssPassActive()) return false
    if (!compilerStateIsCurrent()) return false

    // Memoized like any other verdict, not merely returned. Each environment owns its own
    // signature and counter because an upstream plugin may have handed them different source.
    const unchanged = state.changedRun < CHANGED_RUN_LIMIT && refoldMatchesSignature(state, dependent)
    state.changedRun = unchanged ? 0 : state.changedRun + 1
    state.unchangedFolds.set(dependent, unchanged)
    return unchanged
  }

  const refoldMatchesSignature = (state: EnvironmentTransformState, dependent: string) => {
    const signature = state.foldSignatures.get(dependent)
    if (!signature || !ctx || !foldSourceImpl || !styleCompiler) return false

    try {
      const retained = state.foldInputsByModule.get(dependent)
      const code = retained?.input === signature.input ? retained.code : readFileSync(signature.path, 'utf8')
      const parsePath = retained?.input === signature.input ? retained.parsePath : signature.path
      const inputDigest = digest(code)
      if (inputDigest !== signature.input) return false

      const memoKey = foldMemoKey(parsePath, inputDigest)
      let result = foldMemoByContent.get(memoKey)?.result
      if (!result) {
        // `reportSurvivors: false` — it reaches only `skipped`, and `code` is what is compared.
        // The entry is marked so `transform`, whose artifact needs the survivor scan, re-folds.
        result = compileWith(code, parsePath, false)
        foldMemoByContent.set(memoKey, { result, reportedSurvivors: false })
      }

      const unchanged = digest(result.code) === signature.output

      /**
       * Edges re-recorded exactly on the way to suppressing a module. A changed provisional
       * fold may add newly observed edges, but never retracts the last recoverable ones.
       *
       * The first is necessary: *which* files a module folds from can move while the bytes it
       * emits do not — a value now re-exported through a different module, say — and suppressing
       * the announcement means no transform will run to notice. Leaving the old edges would make
       * the next edit to the new dependency reach nobody.
       *
       * A changed result is only a provisional check on the way to a real transform, which
       * records the exact answer. If that pass throws, the additive update has kept every old
       * edge while also making a fix in a newly observed dependency able to retry it.
       */
      if (unchanged) {
        recordFoldDependencies(state, dependent, signature.path, result.dependencies)
      } else {
        recordFoldDependencies(state, dependent, signature.path, [
          ...(state.dependenciesByModule.get(dependent) ?? []),
          ...result.dependencies,
        ])
      }

      return unchanged
    } catch {
      return false
    }
  }

  /**
   * Modules to re-transform because `file` changed, hard-invalidated on the way out.
   *
   * Invalidating is the fix. It drops the stale compiled result, which is the defect itself,
   * and it has to happen here rather than being left to `updateModules`: Vite *soft*-
   * invalidates an importer that statically imports the changed module, and a soft invalidation
   * keeps the cached transform — the very place the compiled class string lives.
   *
   * Doing it here also survives another plugin filtering the list afterwards — a framework's
   * own `hotUpdate` decides what its route modules do, and the stale bytes have to go either
   * way.
   *
   * *Naming* those modules back to Vite is a different question, and the answer is almost
   * always no. `addWatchFile` makes every consumer a direct importer of the dependency in the
   * module graph, so `propagateUpdate` walks to all of them from the changed file by itself and
   * sends exactly the same update. Returning them as well does not merge into that pass: a
   * framework plugin downstream reads the list and re-drives HMR per entry — react-router's
   * `react-router-server-change-trigger-client-hmr` calls `reloadModule` once per module, in
   * both its client and its ssr pass — and each of those is a separate `updateModules`, a
   * separate `hmr update`, and a separate refetch of the whole module by the browser.
   *
   * Measured on a five-route react-router app, one `css()` edit in a shared `ui.ts`: eight
   * `hmr update` messages, `root.tsx` and `dashboard.tsx` fetched five times each, 554 kB over
   * the socket for a one-line edit. Dropping the redundant half takes it to four messages and
   * 367 kB with the same modules re-transformed and the same edit applied.
   *
   * So the list is returned only when Vite has matched nothing for the file and would otherwise
   * do nothing at all — a dependency the fold read that never became a module of its own. That
   * one can end in a page reload, which is the honest outcome: its compiled classes really did
   * change, and a reload is what Vite does with any update nothing accepts.
   */
  const foldDependentModules = <Module extends { id?: string | null; isSelfAccepting?: boolean }>(
    state: EnvironmentTransformState,
    file: string,
    modules: readonly Module[],
    graph: {
      getModuleById?: (id: string) => Module | undefined
      getModulesByFile: (file: string) => Set<Module> | undefined
      invalidateModule: (module: Module) => void
    },
    verify = true,
  ) => {
    const dependents = state.dependentsByDependency.get(normalizeFsPath(file))
    if (!dependents?.size) return

    const added: Module[] = []
    // Copied before it is walked. Re-folding a dependent below can re-record its edges, which
    // writes to this very set — deleting the entry being visited and, when the dependency is
    // still among its edges, appending it again for the walk to revisit. The verdict memo makes
    // that revisit harmless today, so the copy protects this walk from an in-place edge update.
    for (const dependent of [...dependents]) {
      /**
       * A consumer whose compiled bytes this edit does not move is left entirely alone.
       *
       * Announcing one tells the browser to refetch a module it already has verbatim: a round
       * trip, and behind it — in a framework that re-drives HMR per entry, as react-router does
       * with `reloadModule` in both its client and its ssr pass — a router revalidation.
       *
       * Skipping the *invalidation* follows from the same fact, and is where the cost actually
       * sits. Vite only soft-invalidates a module that statically imports the changed one, which
       * keeps its cached transform result and re-serves it for the price of rewriting import
       * timestamps; hard-invalidating turns that into a full re-transform through every plugin
       * in the chain. On a fan-out of twenty consumers of one shared module, editing a runtime
       * value no fold reads took the transforms Bamboo runs for that edit from 22 to 2.
       *
       * How much that is worth depends on whether the consumer's import statement *survives* the
       * fold. When it imports nothing from the module but the value being folded, the binding
       * goes dead, esbuild drops the statement, and the only edge left is the non-static one
       * `addWatchFile` created — which Vite hard-invalidates by itself, so declining to here
       * saves nothing and the re-fold is pure cost. Import one more thing from the same module,
       * which is the shape a real shared `ui.ts` has, and the statement stays, the consumer is a
       * static importer, and Bamboo's invalidation is the only reason it re-transforms at all.
       *
       * Safe by what "identical" means. The invalidation exists to drop a compiled class string
       * that no longer matches the source it was compiled from; when recompiling produces the
       * same string, there is nothing stale to drop. Whichever way the module is reached next —
       * Vite's own propagation, a later request, or nothing at all — the bytes it yields are the
       * bytes this fold just computed.
       *
       * Nor can it mask an update Vite would have sent by itself. This only ever withholds a
       * name Bamboo added; `modules` is passed through untouched. A consumer that also *imports*
       * the edited module for a runtime value is still reached by `propagateUpdate` exactly as
       * it would be with no plugin here at all — that direction was never this list's to decide.
       */
      if (verify && foldOutputUnchanged(state, dependent)) continue
      const exact = graph.getModuleById?.(dependent)
      const dependentFile = state.filesByModule.get(dependent) ?? dependent
      const candidates = exact ? [exact] : (graph.getModulesByFile(normalizeFsPath(dependentFile)) ?? [])
      for (const module of candidates) {
        if (modules.includes(module) || added.includes(module)) continue
        graph.invalidateModule(module)
        added.push(module)
      }
    }
    if (!added.length) return
    /**
     * Gated on whether Vite's own pass will actually *reach* these modules, not merely on whether
     * it has something to propagate from.
     *
     * `propagateUpdate` stops at the first self-accepting module and never walks its importers.
     * So when every module Vite matched for the changed file accepts itself — which is what React
     * Fast Refresh makes of any file exporting a component — the consumers that folded a value out
     * of it are hard-invalidated here and then never announced to anybody. The browser keeps
     * running the module it already has, with the class string compiled from the *previous*
     * contents, until something else forces a reload. Editing a component that a sibling folds
     * from is the ordinary way to meet that.
     *
     * A module that does not accept itself does propagate outward, and `addWatchFile` has made
     * each consumer a direct importer, so Vite sends the same update by itself; naming them again
     * is the duplication measured in the doc comment above. Hence `some` rather than `length`:
     * one non-self-accepting module is enough for the walk to arrive. An empty list keeps its old
     * meaning — nothing to duplicate, so this is the only announcement there will be.
     *
     * Only a module the walk goes on from counts: one with an id, which Vite has analyzed. The
     * stylesheet watches every file it extracts, and `vite:css-analysis` records each as an id-less
     * asset node beside the file's own module, one that accepts nothing and whose only importer is
     * the stylesheet, so the walk from it ends there. Counted, it deferred every edit to a file the
     * stylesheet extracts, which is every file a fold reads, and the consumers were never told. A
     * module whose `isSelfAccepting` is still `undefined` was never loaded where the update goes,
     * and Vite stops its walk there as well.
     */
    if (modules.some((module) => module.id && module.isSelfAccepting === false)) return
    return [...modules, ...added]
  }

  let ctx: CompilationGeneration['context'] | undefined
  let foldSourceImpl: (typeof import('./fold'))['foldSource'] | undefined
  let bindingExportStatementImpl: (typeof import('./fold'))['bindingExportStatement'] | undefined
  let resolveTsPathImpl: (typeof import('./fold-module'))['resolveTsPathPattern'] | undefined
  let styleCompiler: StaticStyleSetCompiler | undefined
  let command: 'build' | 'serve' = 'build'
  /**
   * Vue's JSX is in the build. A Vue component's root element takes the `class` and attributes the
   * component does not declare, and a component's children reach it as slots rather than as a
   * `children` prop, so one written out where it is used would not render what it rendered.
   * @see BambooVitePluginOptions.inlineComponents
   */
  let vueJsx = false
  /**
   * Solid's JSX is in the build: `true` where nothing else's is, so it compiles every module's, and
   * `false` where React's is too. An element's props are getters, which a component destructuring
   * them reads once. @see BambooVitePluginOptions.inlineComponents
   */
  let solidJsx: boolean | undefined
  /**
   * A library build, whose modules' exports are its API: one an element written out in another
   * module names a function of is given none to import it by. @see NativeFoldOptions.exportBindings
   */
  let libraryBuild = false
  /** The build's root, and the folders its environments write to, which the render graph reads around. */
  let viteRoot: string | undefined
  let outDirs: string[] = []
  /**
   * How many times a page runs each function of the project, read once for each build, at its
   * first compile, by when the inventory has been scanned, for a production build to write a class
   * string one element of a page carries as its atoms rather than as a compound class.
   * @see FoldCall.once
   */
  let renders: ReturnType<CompilationGeneration['context']['renderGraph']> | undefined
  /** A rebuild has started that has compiled nothing yet, which is when `renders` is read again. */
  let rendersStale = false
  /** The files in the module graph of a server environment whose pages link its sheet, by key. */
  const pageModules = new Set<string>()
  /**
   * The first of the sheets linked by the pages importing each file, by the file's key: the server that
   * wrote it, and the classes it has that the client may write in that file. A later sheet has all an
   * earlier one does. @see classesHeldFor
   */
  const linkedSheets = new Map<string, { environment: string; holds: ReadonlySet<string> }>()
  /** What each of those sheets holds for the client. @see StaticCompilationSession.classesToCome */
  const classesAhead = new Set<string>()
  /**
   * The name each compound of the build goes by where it is shorter than its hash, read at the run's
   * first compile off the folds of every module of the inventory, and kept through every rebuild: an
   * environment a rebuild leaves alone still writes the names it was given.
   * @see shortCompoundNames
   */
  let compoundNames: ReadonlyMap<string, string> | undefined
  /**
   * The analyses `nameCompounds` read the inventory's modules to, which the first compile of each
   * reuses where it reads the same text: a batch reads what its modules import once, where a compile
   * each reads it again for each (5.3 s against 12.3 s for 10,028 modules of a production app). Kept
   * while no overlay has moved and until the first `buildEnd`, before which nothing on disk changes:
   * a rebuild compiles a module whose text stood still because what it imports did not.
   */
  let prepared: { revision: number; analyses: Map<string, PreparedAnalysis> } | undefined
  /**
   * The build writes an SSR manifest: what a client build does whose server bundle another
   * `vite build --ssr` makes, apart from it, rendering what this one cannot see.
   */
  let ssrManifest = false
  /** @see FoldOptions.keepsSideEffects — for the build's own `treeshake`, as `configResolved` reads it. */
  let keepsSideEffects: ((file: string) => boolean) | undefined
  /** Said once per plugin instance: `configResolved` runs for each environment of a build. */
  let solidOrderWarned = false
  let defaultEmitAssets = true
  let defaultConsumer: 'client' | 'server' = 'client'
  /** A build that watches, whose environments rebuild while their siblings' outputs stay live. */
  let watching = false
  let exitWarningInstalled = false

  /** Which context the published derivations below were built from. */
  let derivedGeneration = -1

  /**
   * Whether the compiler state below still describes the context the host is on.
   *
   * Only `ensureCompilerState` re-derives, and only an awaited hook may call it — so the two
   * synchronous entry points, the speculative prefold and the unchanged-dependent check, can
   * be reached after a stylesheet pass has published a config reload they have not seen. Both
   * decline rather than fold against a style compiler from the previous config.
   */
  const compilerStateIsCurrent = () => {
    const current = host.current()
    return current !== undefined && current.id === derivedGeneration
  }

  const ensureContext = async () => {
    ctx = (await host.ensureGeneration()).context
  }

  /**
   * Load the fold chunk and derive everything that depends on the resolved context.
   *
   * Keyed on context *identity* rather than derived once. `Builder.setup` replaces its context
   * on a config reload, and the style-set compiler is a closure over the previous one — a stale
   * one names classes from the old config while the stylesheet is emitted from the new one,
   * and nothing downstream can see the difference.
   *
   * Published as a set, and only once every part of the attempt has succeeded, so a failed
   * chunk load leaves no half-compiler visible to HMR.
   */
  const ensureCompilerState = async () => {
    const [initialGeneration, fold] = await Promise.all([host.ensureGeneration(), loadFoldModule()])
    // The fold chunk can be the slower half of the pair. A stylesheet pass may replace the
    // context while it loads, so ask the host once more after both have settled; it waits for
    // an active pass and returns the generation transforms can actually acquire.
    const currentGeneration = await host.ensureGeneration()
    const generation = currentGeneration.id === initialGeneration.id ? initialGeneration : currentGeneration
    if (derivedGeneration === generation.id && foldSourceImpl) {
      ctx = generation.context
      return
    }

    const derivedStyleCompiler = fold.createStaticStyleSetCompiler(
      generation.context,
      fold.createRuntimeCss(generation.context),
    )

    ctx = generation.context
    foldSourceImpl = fold.foldSource
    bindingExportStatementImpl = fold.bindingExportStatement
    resolveTsPathImpl = fold.resolveTsPathPattern
    styleCompiler = derivedStyleCompiler
    derivedGeneration = generation.id
  }

  /**
   * The name each compound the inventory's modules write goes by, from a fold of every one of them:
   * the fewest characters of its hash no other's starts with, behind the project's tag.
   *
   * Every process building part of the app folds the same modules alike and names each compound
   * alike, a server bundle built apart by `vite build --ssr` among them, so a fold here takes only
   * what is the same in each: the modules as they are on disk, and no environment's options. A
   * module this cannot read, or one its transform reads otherwise, writes what it names by their
   * hashes, as does a library, whose compounds another build's pages carry beside their own.
   */
  const nameCompounds = (): ReadonlyMap<string, string> => {
    if (libraryBuild || !ctx || !foldSourceImpl || !styleCompiler) return new Map()
    const scripts = host.sources().files.filter((file) => SCRIPT_MODULE.test(file))
    /** What each module writes of each compound, by the compound's name. */
    const compounds = new Map<string, string>()
    // What the modules put on elements, for a sheet split before the run's last environment compiles.
    const several = (staticSession.expectedEnvironments?.size ?? 0) > 1
    const styles =
      several && staticSession.renderedBy && staticSession.splitCss
        ? { together: new Set<string>(), joined: new Set<string>(), registered: new Set<string>() }
        : undefined
    const written = new Set<string>()
    const analyses = new Map<string, PreparedAnalysis>()
    // What a build's compile asks for, so that it can take the analysis rather than read it again.
    const options = compileOptions(true, true)
    const fold = (sources: { filename: string; source: string }[]) => {
      ctx!.compileModules(sources, options).forEach((analysis, index) => {
        const { filename, source } = sources[index]!
        analyses.set(filename, { source, analysis })
        try {
          const result = foldSourceImpl!({
            ctx: ctx!,
            code: source,
            analysis,
            filePath: filename,
            styleCompiler: styleCompiler!,
            maxRecipeStates,
            reportSurvivors: false,
            compoundClasses: true,
            keepsSideEffects: keepsNone,
          })
          for (const entry of result.compounds ?? []) compounds.set(parseCompoundEntry(entry).name, entry)
          if (!styles) return
          for (const { classNames } of result.folded) for (const each of classNames) written.add(each)
          for (const each of result.joinGroups ?? []) styles.together.add(each)
          for (const each of result.joinedClassNames ?? []) styles.joined.add(each)
          for (const each of result.mergeable ?? []) styles.registered.add(each)
        } catch {
          // Its transform says why, and names by their hashes whatever it writes.
        }
      })
    }
    for (let start = 0; start < scripts.length; start += NAMING_BATCH) {
      const sources: { filename: string; source: string }[] = []
      for (const filename of scripts.slice(start, start + NAMING_BATCH)) {
        try {
          sources.push({ filename, source: readFileSync(filename, 'utf8') })
        } catch {
          // Gone since the inventory was scanned.
        }
      }
      try {
        fold(sources)
      } catch {
        // One module stopped the batch: each on its own, so the rest are named.
        for (const source of sources) {
          try {
            fold([source])
          } catch {
            // Its transform says why.
          }
        }
      }
    }
    prepared = { revision: ctx.project.overlayRevision, analyses }
    const names = shortCompoundNames(compounds.keys(), ctx.utility.prefix)
    if (styles) {
      // By the names the modules will write.
      const nameOf = (className: string) => names.get(className) ?? className
      const named = (each: ReadonlySet<string>) =>
        new Set([...each].map((classNames) => classNames.split(' ').map(nameOf).join(' ')))
      const classes = new Set([...named(written)].flatMap((classNames) => classNames.split(' ')).filter(Boolean))
      for (const [name, entry] of compounds) {
        const { atoms } = parseCompoundEntry(entry)
        registerCompounds([compoundEntry(nameOf(name), atoms)])
        if (styles.registered.has(name)) for (const atom of atoms) classes.add(atom)
      }
      staticSession.projectStyles = {
        classes,
        together: named(new Set([...written, ...styles.together])),
        joined: named(styles.joined),
        registered: named(styles.registered),
      }
    }
    return names
  }

  /** The render graph of the project's files, read at the first need of one and again in each rebuild. */
  const readRenders = (context: CompilationGeneration['context']) => {
    if (!renders || rendersStale) {
      const { files, packages } = host.sources()
      renders = context.renderGraph(files, { packages, library: libraryBuild, beyond: filesBeyond(context) })
      rendersStale = false
    }
    return renders
  }

  /**
   * The classes the client's build of an Astro site may write a compound of in `file`, and any other
   * build nothing, where it may write each.
   *
   * The sheet a page links is written before the client compiles what runs on it. So the client writes
   * a compound where that sheet has it, as it has each a server wrote, and its atoms elsewhere, which
   * `classesToCome` had the sheet hold. It goes by the first sheet of those whose pages import the file:
   * a button a server renders on one page can be part of an app only the browser runs on another, whose
   * sheet was written before any server had compiled the button.
   */
  const classesHeldFor = (file: string, consumer: string | undefined) =>
    staticSession.linksServerSheets && consumer === 'client'
      ? (linkedSheets.get(extractedFileKey(file))?.holds ?? NO_CLASSES)
      : undefined

  /**
   * The atoms the client's build will write that the servers built so far have not, as one of them
   * writes its sheet: of what its pages import and no server compiled, a `client:only` component or the
   * scripts of an `.astro` file, and of what a framework leaves out of a server's code, the event
   * handlers of a Vue or a Svelte component and the effects of the latter.
   *
   * They are read off the file rather than off what the framework's compiler makes of it. That can part
   * a join: Vue writes a component's own `cx(base, css({ … }))` as `cx(unref(base), …)`, which is left
   * to run. So a join is read as its parts, whose atoms hold those of whatever it comes to.
   *
   * Nothing here says a script an integration injects is on a page: `buildEnd` fails over one whose
   * classes the sheet lacks.
   */
  staticSession.classesToCome = (environment) => {
    if (!ctx) return classesAhead
    const held = new Set(staticSession.usedClasses)
    const read = (code: string | undefined, file: string, holds: ReadonlySet<string>) => {
      if (!code) return
      try {
        const {
          folded,
          compounds = [],
          mergeable = [],
        } = compileWith(code, file, false, undefined, {
          holds,
          parts: true,
        })
        countClasses({ classNames: folded.flatMap((call) => call.classNames), compounds, mergeable }, classesAhead)
      } catch {
        // Its transform says why.
      }
    }
    for (const file of readRenders(ctx).imported([...pageModules])) {
      const key = extractedFileKey(file)
      if (linkedSheets.has(key)) continue
      // All the client compiles of an `.astro` file is its scripts, which no server does.
      const holds = pageModules.has(key) && !ASTRO_FILE.test(file) ? held : NO_CLASSES
      linkedSheets.set(key, { environment, holds })
      if (ASTRO_FILE.test(file)) {
        const scripts = ctx.project.getSourceText(file)?.matchAll(ASTRO_SCRIPT) ?? []
        ;[...scripts].forEach(([, code], index) => read(code, `${file}.${index}.ts`, holds))
      } else if (holds === NO_CLASSES || /\.(?:vue|svelte)$/i.test(file)) {
        read(SCRIPT_MODULE.test(file) ? ctx.project.getSourceText(file) : ctx.parsedSourceText(file), file, holds)
      }
    }
    // Those a server compiled from outside the inventory, which the graph does not hold.
    for (const key of pageModules) if (!linkedSheets.has(key)) linkedSheets.set(key, { environment, holds: held })
    return classesAhead
  }

  /** What a compile asks the native analysis for. */
  const compileOptions = (writeCompounds: boolean, references: boolean) => ({
    compoundClasses: writeCompounds,
    renders: writeCompounds ? renders : undefined,
    references,
    inline: inlineComponents && command === 'build' && !vueJsx,
    exportBindings: inlineComponents && command === 'build' && !vueJsx && !libraryBuild,
    solid: solidJsx,
  })

  /** The analysis `nameCompounds` made of a module, where a compile asking alike reads the same text. */
  const takePrepared = (parsePath: string, code: string, writeCompounds: boolean, references: boolean) => {
    if (!prepared || !writeCompounds || !references) return undefined
    if (prepared.revision !== ctx!.project.overlayRevision) {
      prepared = undefined
      return undefined
    }
    const held = prepared.analyses.get(parsePath)
    if (!held) return undefined
    prepared.analyses.delete(parsePath)
    return held.source === code ? held.analysis : undefined
  }

  /**
   * The root's other files, beside the inventory, for the render graph to read those that reach
   * into it: an entry outside `include` renders what it imports or globs as many times as it does,
   * as a benchmark's harness renders each case a thousand times, and a component only it renders is
   * no page.
   *
   * Less the folders the config writes to, and the one holding such a folder with its siblings,
   * `dist` of `dist/client` and `dist/server`, taken to hold bundles alone. That only spares reading
   * bundles, a production app's 18 MB of server bundles 76 ms, and changes no count: the graph keeps
   * a file whose text names the inventory by a relative path, an alias, a `#` import or a glob,
   * which a bundle never does, so builds of one app writing to folders apart, which read each
   * other's bundles, keep the same files. @see NativeRenderGraphOptions.beyond
   */
  const filesBeyond = (context: CompilationGeneration['context']): string[] => {
    const cwd = viteRoot ?? context.config.cwd
    const output = new Set<string>()
    for (const outDir of outDirs) {
      const written = relative(cwd, outDir).split('\\').join('/')
      const folders = written.split('/')
      if (!written || written === '.' || folders[0] === '..' || isAbsolute(written)) continue
      output.add(folders.length > 1 ? folders.slice(0, -1).join('/') : written)
    }
    return context.runtime.fs.glob({
      include: ['**/*.{js,jsx,ts,tsx,mjs,mts,cjs,cts,vue,svelte,astro,mdx}'],
      exclude: ['**/node_modules/**', ...[...output].map((folder) => `${folder}/**`)],
      cwd,
    })
  }

  /**
   * Compile one module's text.
   *
   * The text is the bundler's: after every `enforce: 'pre'` plugin and Vite's own load. Every
   * *other* module a value is resolved through is read the way extraction reads it, so the
   * compiler and the stylesheet never disagree about a dependency. Nothing is installed
   * anywhere — the analysis is a pure function of these bytes and the project's files, which
   * is what lets a transform of a rewritten module run without displacing the checkout.
   *
   * `owe` is handed the statement exporting what modules writing out this one's components import
   * from it (`FoldAnalysis.bindingExports`) before the fold runs, which a build writes even where the
   * fold then fails: those modules were folded by their own reading of this one, which did not.
   */
  const compileWith = (
    code: string,
    parsePath: string,
    reportSurvivors: boolean,
    owe?: (statement: string) => void,
    /**
     * The classes it may write a compound of, with atoms for any other, and whether to leave each `cx()`
     * as its `parts`. @see classesHeldFor
     */
    { holds, parts = false }: { holds?: ReadonlySet<string>; parts?: boolean } = {},
  ): FoldResult => {
    if (!ctx || !foldSourceImpl || !styleCompiler) throw new Error('bamboo: the compiler is not initialized')
    // A single-file component's script exists nowhere on disk: the framework plugin hands it
    // over compiled. Held as an overlay under its synthetic path so a module importing a recipe
    // from the component resolves the same text this pass folds.
    if (parsePath.includes('.__bamboo__.')) ctx.project.overlaySource(parsePath, code)
    // A build writes components out where they are used; the dev server keeps them, as it keeps atoms.
    // @see BambooVitePluginOptions.inlineComponents
    const writeCompounds = compoundClasses && pruneCss && command === 'build' && holds?.size !== 0
    if (writeCompounds) readRenders(ctx)
    if (writeCompounds && !compoundNames) {
      compoundNames = nameCompounds()
      staticSession.compoundNames = compoundNames
    }
    const analysis =
      takePrepared(parsePath, code, writeCompounds, reportSurvivors) ??
      ctx.compileModules([{ filename: parsePath, source: code }], compileOptions(writeCompounds, reportSurvivors))[0]
    if (!analysis) throw new Error(`bamboo: no analysis for ${parsePath}`)
    if (analysis.errors.length && analysis.calls.length === 0 && analysis.imports.length === 0) {
      throw new Error(`bamboo: could not parse ${parsePath}:\n${analysis.errors.join('\n')}`)
    }
    if (owe && bindingExportStatementImpl && analysis.bindingExports?.length) {
      owe(bindingExportStatementImpl(analysis.bindingExports))
    }
    const result = foldSourceImpl({
      ctx,
      code,
      analysis: parts ? { ...analysis, calls: analysis.calls.filter(({ kind }) => kind !== 'cx') } : analysis,
      filePath: parsePath,
      styleCompiler,
      maxRecipeStates,
      reportSurvivors,
      // A dev server writes atoms: they match the same rules, and its stylesheet is served before
      // anything is compiled. @see BambooVitePluginOptions.compoundClasses
      // Nor where `pruneCss` is off: the output pass that gives a compound its rules is the one it
      // turns off, and it is the way out of a sheet pruned before a later environment compiled.
      compoundClasses: writeCompounds,
      compoundNames: writeCompounds ? compoundNames : undefined,
      holdsCompound: holds && ((name) => holds.has(name)),
      keepsSideEffects: writeCompounds ? (keepsSideEffects ?? keepsNone) : undefined,
    })
    const dependencies = result.dependencies.filter((dependency) => !isGeneratedOutput(dependency, ctx!))
    return dependencies.length === result.dependencies.length ? result : { ...result, dependencies }
  }

  type OutputOptionsWithPlugins = { plugins?: unknown }
  type InputOptionsWithOutput = { output?: OutputOptionsWithPlugins | OutputOptionsWithPlugins[] }
  type TaggedOutputFinalizer = Plugin & {
    [OUTPUT_FINALIZER]: OutputIdentity
  }
  type TaggedOutputStartMarker = Plugin & {
    [OUTPUT_START_MARKER]: { environment: string; outputSlot: number }
  }

  const outputFinalizerTag = (value: unknown) => {
    if (!value || typeof value !== 'object') return undefined
    return (value as Partial<TaggedOutputFinalizer>)[OUTPUT_FINALIZER]
  }
  const outputStartMarkerTag = (value: unknown) => {
    if (!value || typeof value !== 'object') return undefined
    return (value as Partial<TaggedOutputStartMarker>)[OUTPUT_START_MARKER]
  }
  const findOutputFinalizer = (
    value: unknown,
    environment: string,
    outputSlot: number,
  ): TaggedOutputFinalizer | undefined => {
    if (Array.isArray(value)) {
      for (const entry of value) {
        const found = findOutputFinalizer(entry, environment, outputSlot)
        if (found) return found
      }
      return undefined
    }
    const identity = outputFinalizerTag(value)
    return identity?.environment === environment && identity.outputSlot === outputSlot
      ? (value as TaggedOutputFinalizer)
      : undefined
  }
  /** Whether an output's `plugins` hold a finalizer installed for `environment`, in any slot. */
  const carriesOutputFinalizer = (value: unknown, environment: string): boolean =>
    Array.isArray(value)
      ? value.some((entry) => carriesOutputFinalizer(entry, environment))
      : outputFinalizerTag(value)?.environment === environment
  const findOutputStartMarker = (
    value: unknown,
    environment: string,
    outputSlot: number,
  ): TaggedOutputStartMarker | undefined => {
    if (Array.isArray(value)) {
      for (const entry of value) {
        const found = findOutputStartMarker(entry, environment, outputSlot)
        if (found) return found
      }
      return undefined
    }
    const identity = outputStartMarkerTag(value)
    return identity?.environment === environment && identity.outputSlot === outputSlot
      ? (value as TaggedOutputStartMarker)
      : undefined
  }
  const stripOutputLifecyclePlugins = (value: unknown): unknown[] => {
    if (Array.isArray(value)) return value.flatMap(stripOutputLifecyclePlugins)
    return value == null || outputFinalizerTag(value) || outputStartMarkerTag(value) ? [] : [value]
  }
  const createOutputStartMarker = (environment: string, outputSlot: number): TaggedOutputStartMarker => {
    return Object.assign(
      {
        name: `bamboocss:output-start:${environment}:${outputSlot}`,
        renderStart: {
          order: 'pre' as const,
          sequential: true,
          handler() {
            beginOutputCycle(environment, outputSlot)
          },
        },
      },
      { [OUTPUT_START_MARKER]: { environment, outputSlot } },
    ) as TaggedOutputStartMarker
  }
  const createOutputFinalizer = (environment: string, outputSlot: number): TaggedOutputFinalizer => {
    const outputToken = ++nextOutputToken
    const finalizeOutput = (outputOptions: unknown, bundle: unknown, isWrite: boolean) => {
      // Appended after every configured output plugin: this is both the last view of the
      // bundle and the point where one output has finished generating successfully.
      if (!bundle || typeof bundle !== 'object') return
      const identity = { environment, outputSlot, outputToken }
      outputIdentityByBundle.set(bundle, identity)
      if (outputOptions && typeof outputOptions === 'object') outputIdentityByOptions.set(outputOptions, identity)
      const generation = preparedGenerations.get(environment)
      const byOptions =
        outputOptions && typeof outputOptions === 'object' ? outputStageByOptions.get(outputOptions) : undefined
      const stage =
        outputStageByBundle.get(bundle) ??
        (byOptions && byOptions.epoch === generation?.epoch.id ? byOptions.stage : undefined)
      if (stage?.cssDigest && bambooCssDigest(bundle) !== stage.cssDigest) {
        throw new Error(
          `bamboocss: an output plugin changed or removed the generated stylesheet after Bamboo finalized ` +
            `its reachability. The cached prune history would no longer describe the emitted CSS. Preserve ` +
            `the Bamboo asset in later \`generateBundle\` hooks, or run that transformation before Bamboo.`,
        )
      }
      if (generation && stage) generation.stagedOutputs.set(outputToken, stage)
      if (isWrite) return
      // Held in memory, the output has nothing to write: what it carries counts as it finishes
      // generating, for a copy another environment discards to take its name from.
      const files = Object.values(bundle as Record<string, { fileName: string }>).map((output) => output.fileName)
      commitWrittenSheets(
        staticSession,
        { environment, files, slot: outputSlot },
        bundle as never,
        stage?.prunedClasses,
      )
      publishPreparedOutput(environment, outputToken, outputSlot, false)
    }
    return Object.assign(
      {
        name: `bamboocss:output-finalizer:${environment}:${outputSlot}`,
        generateBundle: {
          order: 'post' as const,
          handler(outputOptions: unknown, bundle: unknown, isWrite: boolean) {
            try {
              finalizeOutput(outputOptions, bundle, isWrite)
            } catch (error) {
              staticSession.abandonOutput?.(environment)
              throw error
            }
          },
        },
      },
      { [OUTPUT_FINALIZER]: { environment, outputSlot, outputToken } },
    ) as TaggedOutputFinalizer
  }

  const installOutputFinalizers = (inputOptions: InputOptionsWithOutput, environment: string) => {
    if (!inputOptions.output) {
      outputTokensByEnvironment.delete(environment)
      return
    }

    const outputs = Array.isArray(inputOptions.output) ? inputOptions.output : [inputOptions.output]
    const outputTokens = new Set<number>()
    const installed = outputs.map((output, outputSlot) => {
      const existing = findOutputFinalizer(output.plugins, environment, outputSlot)
      const existingStart = findOutputStartMarker(output.plugins, environment, outputSlot)
      if (existing && existingStart) {
        outputTokens.add(existing[OUTPUT_FINALIZER].outputToken)
        return output
      }

      // Mutate the nested output object deliberately. Rollup's watcher copies its top-level input
      // options before running this hook, while retaining the original output objects it later
      // passes to `write`; replacing only the copied top-level property would install a finalizer
      // which never runs. Vite resolves a distinct output object per environment.
      const finalizer = existing ?? createOutputFinalizer(environment, outputSlot)
      const startMarker = existingStart ?? createOutputStartMarker(environment, outputSlot)
      outputTokens.add(finalizer[OUTPUT_FINALIZER].outputToken)
      output.plugins = [startMarker, ...stripOutputLifecyclePlugins(output.plugins), finalizer]
      return output
    })

    inputOptions.output = Array.isArray(inputOptions.output) ? installed : installed[0]
    outputTokensByEnvironment.set(environment, outputTokens)
  }

  const compiler: Plugin = {
    name: 'bamboocss:compiler',
    enforce: 'pre',

    /** See the same declaration on the css plugin: one instance per build, not per environment. */
    sharedDuringBuild: true,

    options(inputOptions) {
      installOutputFinalizers(inputOptions as typeof inputOptions & InputOptionsWithOutput, environmentName(this))
      return inputOptions
    },

    outputOptions(outputOptions) {
      const environment = environmentName(this)
      if (
        outputTokensByEnvironment.get(environment)?.size &&
        !carriesOutputFinalizer(outputOptions.plugins, environment)
      ) {
        completeUnobservedOutputs(environment)
      }
      return null
    },

    configResolved(config) {
      command = config.command
      const names = (config.plugins ?? []).map((plugin) => plugin?.name ?? '')
      const build = config.build as
        | { rollupOptions?: { treeshake?: unknown }; rolldownOptions?: { treeshake?: unknown }; ssrManifest?: unknown }
        | undefined
      keepsSideEffects = createSideEffectsCheck(build?.rolldownOptions?.treeshake ?? build?.rollupOptions?.treeshake)
      ssrManifest = Boolean(build?.ssrManifest)
      libraryBuild = Boolean(config.build?.lib)
      viteRoot = config.root
      // Vite 6 resolves each environment's options, with a folder of its own where it names one.
      const environments = (config as { environments?: Record<string, { build?: { outDir?: string } }> }).environments
      outDirs = [config.build?.outDir, ...Object.values(environments ?? {}).map((each) => each.build?.outDir)]
        .filter((folder): folder is string => Boolean(folder))
        .map((folder) => resolve(config.root, folder))
      staticSession.linksServerSheets = command === 'build' && names.some((name) => name.startsWith('astro:'))
      vueJsx = names.includes('vite:vue-jsx')
      // React's plugins (`vite:react-babel`, `vite:react-swc`) and Preact's name it.
      solidJsx = names.includes('solid') ? !names.some((name) => /react/i.test(name)) : undefined
      // Both are `enforce: 'pre'`, so they transform in the order they are listed, and Solid's
      // compiler replaces the JSX a build reads to write a component out.
      if (inlineComponents && config.command === 'build' && !solidOrderWarned) {
        const solid = names.indexOf('solid')
        if (solid !== -1 && solid < names.indexOf('bamboocss:compiler')) {
          solidOrderWarned = true
          logger.warn(
            'vite',
            `Solid's plugin is listed before bamboocss(), so it compiles the JSX first and this build writes no ` +
              `component out where it is used. List bamboocss() before it.`,
          )
        }
      }
      // Before any hook can reach `ensureGeneration`. `Builder.setup` reads it as `dev`, and
      // that is the one input a later setter could not correct: the context would already be
      // built, and the class names in the bundle already named from it.
      host.setCommand(config.command)
      watching = config.command === 'build' && config.build.watch != null
      host.setWatch(watching)
      defaultEmitAssets = config.build?.emitAssets ?? (!config.build?.ssr || config.build?.ssrEmitAssets === true)
      defaultConsumer = config.build?.ssr ? 'server' : 'client'

      // A sheet written for a run that never completes stays pruned against what the run knew when
      // it was written, without a rule only an environment that compiled after it reaches, and
      // would ship so in silence.
      // There is no whole-run hook to say it from: `buildApp` runs before the default
      // environment loop, not after it.
      if (config.command === 'build' && !exitWarningInstalled) {
        exitWarningInstalled = true
        process.once('beforeExit', () => {
          // A server's copy linked before any environment wrote the sheet, which none then did.
          const unwritten = [...staticSession.sheetAliases.values()]
            .flat()
            .filter((alias) => emittedSheetFor(staticSession, alias.original)?.fileName !== alias.current)
          if (unwritten.length) {
            logger.warn(
              'vite',
              `${truncateList(
                unwritten.map((alias) => `${JSON.stringify(alias.environment)} links ${alias.current}`),
                { unit: 'output', separator: ', ' },
              )}: a copy of the stylesheet its environment discards, which no environment writing the sheet ` +
                `wrote after it, so nothing serves that name. Build the environment that writes the stylesheet ` +
                `after the one linking it, in the same run.`,
            )
          }
          if (!staticSession.deferredSheets.length) return
          logger.warn(
            'vite',
            `The stylesheet was pruned against an incomplete run: ` +
              `${truncateList(remainingEnvironments(staticSession), { unit: 'environment', separator: ', ' })} never ` +
              `completed, so a rule reached only by an environment that compiled after the sheet was written was ` +
              `never restored. Build every declared environment, or set ` +
              `\`bamboocss({ pruneCss: false })\` to ship the full extracted stylesheet.`,
          )
        })
      }
      // `closeBundle` has only pre/normal/post ordering. Another post-enforced user plugin may be
      // declared after Bamboo, so placing the committer last in Bamboo's own returned array would
      // not make it last globally. At this point Vite has assembled its complete input-plugin
      // list (including internal build plugins), while environment plugin lists are derived only
      // after this hook. Move the private committer to the actual tail so its post/sequential
      // close hook observes every earlier close hook succeeding in both Vite 7 and Vite 8.
      const plugins = config.plugins as Plugin[] | undefined
      if (plugins) {
        for (const finalizer of [outputWriteObserver, memoryOutputCommitter]) {
          const index = plugins.indexOf(finalizer)
          if (index !== -1) plugins.splice(index, 1)
        }
        // The filesystem observer must run before a peer pre/sequential write hook can reject;
        // the in-memory committer must run after every peer close hook has succeeded.
        plugins.unshift(outputWriteObserver)
        plugins.push(memoryOutputCommitter)
        const emitting = plugins.findIndex((plugin) => plugin?.name === 'vite:css-post')
        if (staticSession.linksServerSheets && emitting !== -1 && !plugins.includes(settledSheets)) {
          plugins.splice(emitting + 1, 0, settledSheets)
        }
      }
    },

    async buildStart() {
      // Open a transactional generation for this environment only.
      //
      // Each Vite environment owns an independent watcher. A client edit can start another
      // client build without starting SSR at all; the SSR bundle and its cached class literals
      // remain live. Clearing every environment when the client name repeated therefore made
      // the next client stylesheet prune rules that the untouched SSR JavaScript still named.
      //
      // The replacement becomes the effective graph immediately, retracting stale facts while
      // fresh transforms and cached metadata replay fill it. Its last-good state remains aside:
      // untouched siblings still contribute, and a failed replacement can restore the output
      // the application is still running.
      //
      // Starting is not completing. Concurrent watcher rebuilds can both reach this hook before
      // either graph has loaded; the fast environment must not run whole-run guards while the
      // other is paused here with `cssLoaded: false`.
      const environment = environmentName(this)
      consumerByEnvironment.set(environment, consumerOf(this))
      const state = beginEnvironmentGeneration(environment)
      // Read again as this build first compiles: a rebuild may follow an edit to any module. One that
      // compiles nothing still splits its sheet by the last. @see writtenBeyond
      rendersStale = true

      // Normalized here too. `ensureContext` loads and evaluates the user's config file and
      // its hooks, so what it throws is entirely outside this plugin's control — and in dev
      // it reaches Vite's error middleware, which crashes on anything that is not an object.
      try {
        await ensureContext()
      } catch (error) {
        rollbackEnvironmentGeneration(environment, state)
        throw asError(error, 'failed to load the bamboo config')
      }
    },

    /**
     * Take a changed module out of the parser's hands before the rebuild reads it.
     *
     * `addWatchFile` below registers the modules a fold read, so editing one re-transforms
     * its consumers. That is only half of it. The consumer is transformed *before* the
     * module it imports — that is how a bundler discovers imports at all — so by the time
     * the changed module's own `transform` refreshes it in the ts-morph project, the fold
     * that reads it has already run against the previous contents and baked a stale class
     * into the bundle. Rollup calls this hook before any of that, which is the only point
     * where refreshing is early enough.
     *
     * Both entry points clear the box-node cache, which is the part that matters: a
     * resolution memoized against the old contents outlives the file itself.
     *
     * A created file is handled as an edit. `reloadSourceFile` cannot re-read one the
     * parser has never held, and does not need to — it clears the cache, and the extractor
     * adds a newly-reachable module from disk on next use. What the shared path *is* needed
     * for is an editor's atomic save, which arrives as a delete followed by a create while
     * the parser still holds the file.
     */
    watchChange(id, change) {
      // Ahead of both guards below. This is the one hook Vite calls for *every* file event, on
      // every version in the peer range, and it runs before the update hooks — which makes it
      // the only point that reliably brackets a content change. A verdict about what a consumer
      // folds to must not outlive one, whatever the changed file happened to be.
      // Vite dev calls this once by default, then `hotUpdate` once per environment. Bracket the
      // physical edit for every environment so none reuses a verdict from the previous event.
      foldMemoByContent.clear()
      for (const state of transformStateByEnvironment.values()) {
        state.unchangedFolds.clear()
        state.changedRun = 0
      }

      // Split the same way `transform` does. Nothing observed puts a query on a watch id,
      // but handing ts-morph a path the rest of the plugin spells differently is the kind
      // of asymmetry that only shows up as a fold that quietly stopped refreshing.
      const [filePath] = id.split('?')
      if (!filePath) return
      // Updates never change glob membership, and included JSON/resolver configuration files
      // affect extraction even though this compiler does not transform their bytes. Creation
      // and deletion need relevance filtering, which the CSS plugin's configureServer watcher
      // performs against the source inventory and resolution/config inputs. Compiler mutations
      // below still dirty their exact path without claiming that glob membership changed.
      if (change.event === 'update') host.noteSourceChange(filePath, change.event)

      if (!ctx) return
      if (!shouldTransform(id)) return

      if (change.event === 'delete') {
        // Through the Builder rather than the Project. It snapshots the resolution ledger
        // before the first mutation of an event, which is the graph the next extraction pass
        // needs to find this file's dependents — removing the target retracts it.
        host.removeSource(filePath)
        // A component's compiled script, held under its synthetic path. @see `compileWith`
        for (const extension of ['ts', 'tsx']) ctx.project.removeOverlay(`${filePath}.__bamboo__.${extension}`)
        // Only as consumers. Their edges as a *dependency* are the other modules' to retract,
        // on the re-transform this deletion is about to cause. Every query variant owns its
        // own contribution even though all of them share this physical path.
        const deleted = normalizeFsPath(filePath)
        for (const state of transformStateByEnvironment.values()) {
          for (const [moduleId, moduleFile] of [...state.filesByModule]) {
            if (normalizeFsPath(moduleFile) !== deleted) continue
            recordFoldDependencies(state, moduleId, moduleFile, [])
            state.foldSignatures.delete(moduleId)
            state.foldInputsByModule.delete(moduleId)
            deleteTransformArtifact(state, moduleId)
            state.filesByModule.delete(moduleId)
          }
        }
        return
      }

      // Raw SFC bytes are not what the fold parses; the script transform hands it the script.
      if (SFC_EXTENSIONS.test(filePath)) return

      host.reloadSource(filePath)

      /**
       * Fold the edited file before the browser asks for it.
       *
       * The first transform after an edit is the one fold the memo cannot already hold — the
       * bytes are new — and it sits on the repaint path: the websocket round trip plus the
       * module refetch land ~15-30ms after this hook, and the fold costs ~5-13ms of that
       * budget on a route-sized module. Folding one macrotask later, after the update hooks
       * have run and the broadcast is out, has the memo hot before the request arrives.
       *
       * `setImmediate` is the load-bearing part: this hook is awaited before Vite announces
       * anything, so the work must not run inline. Content-keyed like every memo entry, so a
       * racing save cannot poison anything — the entry states what these exact bytes fold to,
       * and a later event's `watchChange` clears the memo before that event's transforms run.
       * Failures are swallowed here; the real transform runs the same fold and owns the
       * diagnostics.
       */
      if (command === 'serve') {
        setImmediate(() => {
          if (!ctx || !foldSourceImpl || !styleCompiler) return
          // Speculative work only, so it declines rather than waits or re-derives. A stylesheet
          // pass may have published a config reload these derivations predate; the transform
          // that follows runs the same fold from an awaited hook, and pays for it there.
          if (host.isCssPassActive() || !compilerStateIsCurrent()) return
          try {
            const code = readFileSync(filePath, 'utf8')
            const memoKey = foldMemoKey(filePath, digest(code))
            if (foldMemoByContent.has(memoKey)) return
            foldMemoByContent.set(memoKey, { result: compileWith(code, filePath, true), reportedSurvivors: true })
          } catch {
            // The transform that follows runs the same fold and reports with full context.
          }
        })
      }
    },

    /**
     * Re-transform whatever folded a value out of the file that just changed.
     *
     * Dev only — `hotUpdate` does not run in a build, where Rollup's own invalidation already
     * covers this — and additive: the modules Vite matched are returned alongside, so this
     * decides nothing about them.
     *
     * `handleHotUpdate` below stands in on Vite 5, which has no `hotUpdate`. Not quite the
     * same thing: Vite 5 calls that hook for an update and not for a file appearing or being
     * deleted, so a recipe file *created* while the server runs leaves its consumers stale
     * there. Vite 6 and up call `hotUpdate` for all three, and never call `handleHotUpdate`
     * when a plugin has both — including its deprecation warning — so exactly one of the two
     * runs on any supported version.
     *
     * `environment` optional-chained for the same reason `addWatchFile` is in `transform`:
     * a harness driving the hook need not supply a full plugin context, and a `TypeError`
     * here is swallowed into an HMR error payload that a middleware-mode server sends
     * nowhere.
     */
    hotUpdate({ file, modules }) {
      const graph = this.environment?.moduleGraph
      if (!graph) return
      /**
       * The provisional re-folds exist to spare the *browser*: an announced client module is a
       * refetch round trip, and behind a framework that re-drives HMR per entry, a router
       * revalidation — that is what deciding "unchanged" before Vite is told anything buys.
       *
       * A server graph has none of that economy. Its modules are re-transformed by this same
       * process the next time something renders, nothing is announced by invalidating quietly,
       * and the verification runs on the awaited path *before* the client's update can be
       * broadcast — on a react-router app, re-folding every SSR consumer of a shared style
       * module added ~15ms to each edit's repaint for work whose only reader was the next
       * `.data` revalidation. Invalidate outright there and let the next render pay lazily,
       * off the repaint path. `verify` stays on when the consumer kind is unknown — a harness
       * without environment config keeps the conservative shape.
       */
      const consumer = (this.environment as { config?: { consumer?: string } } | undefined)?.config?.consumer
      return foldDependentModules(environmentState(this), file, modules, graph, consumer !== 'server')
    },

    handleHotUpdate({ file, modules, server }) {
      // Read through a cast because we compile against Vite 7's types, where a dev server
      // always has `environments`, so narrowing on its absence leaves `never`. The peer range
      // is `>=5`, so the Vite 5 shape this exists for does reach here.
      const legacy = server as unknown as {
        environments?: unknown
        moduleGraph: Parameters<typeof foldDependentModules<(typeof modules)[number]>>[3]
      }
      // Guarded rather than trusted: `server.moduleGraph` on Vite 6 and up is a compatibility
      // layer over the per-environment graphs, and this hook should not be the one touching it.
      if (legacy.environments) return
      return foldDependentModules(environmentState(this), file, modules, legacy.moduleGraph)
    },

    async transform(code, id) {
      return compileModule.call(this, code, id, false)
    },
    buildEnd(buildError) {
      prepared = undefined
      const environment = environmentName(this)
      const state = environmentState(this)
      if (buildError) {
        rollbackEnvironmentGeneration(environment, state)
        return
      }

      try {
        replayCachedTransformArtifacts(this)

        let writesOwnSheet = false
        let linksOwnSheet = false
        if (typeof this.getModuleIds === 'function') {
          const moduleIds = [...this.getModuleIds()]
          // `load` writes the shared flag, but only the finished module graph can attribute it to
          // an environment. Keep that ownership so a later partial rebuild can preserve a client
          // stylesheet while replacing SSR, or retract the client flag if its import disappears.
          state.cssLoaded = moduleIds.some((id) => id.split('?')[0] === `\0${VIRTUAL_CSS_ID}`)

          // A sheet this environment writes itself — one it emits, or one Vite writes all the same
          // (`lateSheetEnvironments`) — supersedes the one it wrote last. An SSR graph may load CSS
          // while Vite deliberately suppresses its assets, so use Vite's resolved per-environment
          // decision rather than the `ssr` flag.
          writesOwnSheet =
            state.cssLoaded &&
            ((this.environment?.config?.build?.emitAssets ?? defaultEmitAssets) ||
              staticSession.lateSheetEnvironments.has(environment))
          // `?url`: what the markup links is this environment's own copy.
          linksOwnSheet = moduleIds.some(isStylesheetUrl)
          if (staticSession.linksServerSheets && consumerOf(this) === 'server') {
            for (const id of moduleIds) if (!id.startsWith('\0')) pageModules.add(extractedFileKey(id.split('?')[0]!))
          }
        }

        // This candidate is complete enough to judge, but is not published until every
        // applicable guard below succeeds. Other environments contribute their last-good
        // generation even while a replacement for one of them is in flight.
        const states = contributionStates(environment, state)
        rebuildStaticTransformContributions(environment, state)

        const survivors = allSurvivors(states)
        if (survivors.length) {
          throw createSurvivorError(survivors)
        }

        // A class this environment compiled is already gone from a stylesheet another one
        // finalized.
        //
        // This is the safety net the prune gate in `css.ts` leans on. That gate prunes against
        // whatever the *emitting* environment compiled rather than waiting for the whole run,
        // because waiting meant never pruning in any SSR framework — the client emits the
        // stylesheet and finishes before the server environment starts. The cost of not waiting
        // is that a class only a later environment reaches can be pruned out from under it.
        //
        // Left alone that build is green, the markup carries real class names, and the elements
        // render unstyled — the one failure shape that survives every other check here. So it
        // fails instead, naming the classes.
        //
        // A styled component that renders only on the server is what trips this; anything the
        // client also renders is compiled in both environments and never lands here.
        //
        // An output's losses are only ever recorded by a prune that already ran, and a prune keeps
        // everything marked used, so an intersection can only mean a marker that arrived after.
        //
        // Not while a written sheet is waiting to be finalized: that sheet was pruned against
        // an incomplete run on purpose, and the finalization once the last environment reaches
        // its output is what restores a rule this environment reached. The guard is for the runs that
        // have no finalization coming — an in-memory build, or one that never announced its
        // environments.
        //
        // A sheet this environment writes itself answers for nothing it lost before: the new one
        // keeps every rule this generation reaches. A browser environment's is the sheet its pages
        // load, so nothing is read for it. A server environment's is not, unless the markup links
        // that copy through `?url`: its pages are styled by the browser environments' sheets, and
        // a class one of those lost stays lost to them whatever this one writes — it passed, the
        // page unstyled until the browser's environment built again.
        //
        // In a watch, an environment replacing its output, or one whose written sheet is still to be
        // pruned again (`EmittedSheet`'s `awaiting`), has a sheet that is pruned with this
        // environment's output in view once that is written — `standAside` makes sure of it, whatever
        // that sheet is, written or about to be — so what it lost is not this guard's to read. All but
        // a replacement whose output pass has already pruned its sheet with no sibling replacing:
        // that sheet is final, and what it lost is read in place of what its old output lost.
        const standAside = (other: string, pending: boolean) => {
          for (const sheet of [...staticSession.emittedSheets.values()].flat()) {
            if (sheet.environment === other && sheet.dir !== undefined) (sheet.awaiting ??= new Set()).add(environment)
          }
          if (!pending) return
          for (const sheet of staticSession.pendingSheets.get(other) ?? []) {
            if (!sheet.copy && sheet.dir !== undefined) (sheet.awaiting ??= new Set()).add(environment)
          }
        }
        const lostTo = (other: string): Iterable<string> => {
          if (!watching || other === environment) return liveLossesOf(other)
          // Held for the run to complete, as a first build's sheet is, it is finalized then — against
          // this environment's old output if the run completes before this one is written, so it is
          // pruned again once it is.
          if (staticSession.deferredSheets.some((sheet) => sheet.environment === other)) {
            if (staticSession.replacingEnvironments.has(environment)) standAside(other, false)
            return []
          }
          if (staticSession.replacingEnvironments.has(other)) {
            const generation = preparedGenerations.get(other)
            const named = (staticSession.pendingSheets.get(other) ?? []).filter((sheet) => !sheet.copy)
            const final =
              generation?.prunedLosses !== undefined &&
              named.length > 0 &&
              named.every((sheet) => !sheet.awaiting?.size)
            // The sheet on disk is pruned again with this output in view all the same, should the
            // replacement never be written.
            standAside(other, !final)
            return final ? generation.prunedLosses! : []
          }
          const written = [...staticSession.emittedSheets.values()]
            .flat()
            .filter((sheet) => sheet.environment === other && sheet.dir !== undefined)
          if (!written.some((sheet) => sheet.awaiting?.size)) return liveLossesOf(other)
          standAside(other, false)
          return []
        }
        const consumer = consumerByEnvironment.get(environment) ?? consumerOf(this)
        // A compound is lost to a sheet that was given others and not it: it has no rules there.
        const isLostTo = (record: ReadonlySet<string>, className: string) =>
          record.has(bare(className)) ||
          (staticSession.compoundAtoms.has(className) && compoundLostIn(record, className))
        // Astro's pages link the sheet of the server that renders them, whole since it was written, so
        // one server answers for no other's. Its client answers for what it compiled itself, which the
        // first sheet of the pages importing it has to hold, or some sheet where none is known to.
        // @see classesToCome
        if (staticSession.linksServerSheets && consumer === 'client' && !writesOwnSheet) {
          const writing = new Set<string>()
          for (const sheet of [...staticSession.emittedSheets.values()].flat()) {
            if (!sheet.browser) writing.add(sheet.environment)
          }
          const losses = new Map([...writing].map((other) => [other, new Set(lostTo(other))]))
          const unstyled = new Map<string, string[]>()
          for (const artifact of losses.size ? state.transformArtifactsByModule.values() : []) {
            const first = losses.get(linkedSheets.get(extractedFileKey(artifact.file))?.environment ?? '')
            const records = first ? [first] : [...losses.values()]
            const classNames = [...countClasses(artifact, new Set())].filter((className) =>
              records.every((lost) => isLostTo(lost, className)),
            )
            if (classNames.length) unstyled.set(displayPath(root, artifact.file), classNames)
          }
          if (unstyled.size) {
            throw new Error(
              `bamboocss: ${unstyled.size} file(s) of the client's build use classes that no stylesheet of the ` +
                `site has rules for, and elements carrying them would render unstyled:\n\n` +
                `${truncateList(
                  [...unstyled].map(
                    ([file, classNames]) =>
                      `  ${file} (${truncateList(classNames, { unit: 'class', separator: ', ' })})`,
                  ),
                  { unit: 'file', separator: '\n' },
                )}\n\n` +
                `An Astro page links the stylesheet its server build wrote before the client's build compiled ` +
                `these. Bamboo reads ahead what your pages import for the browser, but not a script an ` +
                `integration injects.\n\n` +
                `Import each file from a \`<script>\` of a page or a layout, or set ` +
                `\`bamboocss({ pruneCss: false })\` to ship the whole extracted stylesheet.`,
            )
          }
        }
        const environments = staticSession.linksServerSheets
          ? []
          : !writesOwnSheet
            ? [...liveOutputSlotsByEnvironment.keys()]
            : consumer === 'client' || linksOwnSheet
              ? []
              : [...liveOutputSlotsByEnvironment.keys()].filter(
                  (other) => other !== environment && consumerByEnvironment.get(other) !== 'server',
                )
        const records = environments.map((other) => new Set(lostTo(other)))
        const lost =
          !watching && staticSession.deferredSheets.length
            ? []
            : [...staticSession.usedClasses].filter((className) =>
                records.some((record) => isLostTo(record, className)),
              )
        if (lost.length) {
          throw new Error(
            `bamboocss: ${lost.length} class(es) in use as the ${JSON.stringify(environment)} environment finished ` +
              `were already pruned out of a stylesheet emitted by an earlier one, and elements carrying them would ` +
              `render unstyled with it.\n\n` +
              `${truncateList(
                lost.map((className) => `  ${className}`),
                { unit: 'class', separator: '\n' },
              )}\n\n` +
              `The stylesheet emitted last was pruned without them, before this environment compiled them. A run ` +
              `prunes a sheet it wrote again once its last environment reaches its output, and does not when its ` +
              `output is held in memory (\`build.write: false\`), which has no file to finalize; when it built ` +
              `environments one at a time without announcing them — \`builder\` in the Vite config, which every ` +
              `framework building more than one sets; or when this environment built again after the sheet was ` +
              `pruned against its last output: a rebuild of it alone, or one of every environment at once in a ` +
              `watch that this one finished first, where the one emitting the sheet may yet write one holding them.\n\n` +
              `Write the build's output and configure \`builder\` so the run announces its environments, restart ` +
              `a watch this was a rebuild of, or set \`bamboocss({ pruneCss: false })\` to ship the whole ` +
              `extracted stylesheet.`,
          )
        }

        // The symbolic compiler names classes from Vite's live module graph, while CSS is
        // extracted from Bamboo's configured `include`. A strict build must prove those two
        // graphs agree: otherwise a perfectly folded class can have no rule behind it.
        // `getModuleInfo` distinguishes a real Rollup build from unit harnesses that call the
        // hook directly without the companion CSS plugin.
        //
        // Both are statements about the finished run rather than about one environment, and both
        // read state the environment that *serves* the stylesheet fills in: `cssLoaded` and
        // `extractedFiles` are written when the virtual module is loaded. Asked of an
        // environment that builds before that one, they are not merely early but wrong — a
        // framework building its server bundle first failed with "virtual:bamboo.css was not
        // imported" for a client bundle that imports it on the next line.
        const remaining = remainingEnvironments(staticSession, environment)
        if (typeof this.getModuleInfo === 'function' && !remaining.length) {
          if (!staticSession.cssLoaded) {
            // Whether or not anything compiled to a class: the sheet also holds the tokens a
            // compiled `token()` reads, preflight and global styles. It used to say classes were
            // compiled either way.
            const compiled = staticSession.transformedFiles.size
            throw new Error(
              `bamboocss: ${JSON.stringify(VIRTUAL_CSS_ID)} was not imported, so the build has no Bamboo ` +
                `stylesheet${compiled ? `, and the class values ${compiled} module(s) were compiled to have no rules` : ''}. ` +
                `Add \`import ${JSON.stringify(VIRTUAL_CSS_ID)}\` once, from a JavaScript or ` +
                `TypeScript module in the application entry graph.\n\n` +
                `It has to be a JS import. \`@import\` from a stylesheet does not reach it: the id names a virtual ` +
                `module resolved by this plugin, and Vite resolves CSS \`@import\` before plugin resolution, so it ` +
                `fails as an unresolvable path. A project that ships one preloaded stylesheet imports this from its ` +
                `entry module instead, and lets Vite emit the CSS asset.`,
            )
          }

          // A module the bundler names by a spelling of its own is looked up again as it really is,
          // as the inventory holds what it read through a link: Rolldown names one a Windows junction
          // reaches by the target the junction stores, which can spell a folder short (`RUNNER~1`)
          // or in a case the disk does not, and a bundler keeping links names it by the link.
          const extracted = (file: string) => {
            if (staticSession.extractedFiles.has(extractedFileKey(file))) return true
            try {
              return staticSession.extractedFiles.has(extractedFileKey(realpathSync.native(file)))
            } catch {
              return false
            }
          }
          const outsideExtraction = [...staticSession.transformedFiles].filter((file) => !extracted(file))
          if (outsideExtraction.length) {
            throw new Error(
              `bamboocss: ${outsideExtraction.length} statically compiled module(s) are outside the CSS extraction graph:\n\n` +
                `${truncateList(
                  outsideExtraction.map((file) => `  ${file}`),
                  { unit: 'file', separator: '\n' },
                )}\n\n` +
                `Add them to \`include\` in bamboo.config, or no CSS rule can back their emitted classes.`,
            )
          }
        }

        // Once per run, not once per environment. Coverage describes the source, and a build
        // with a client and an SSR bundle would otherwise print a partial line and then a second
        // one superseding it — the same shape as the reachability judgements above, and gated on
        // the same condition.
        //
        // Builds only, which the judgements above do not have to say because `generateBundle`
        // never runs in dev. This does run there, on server close, and dev satisfies the gate's
        // premise in name only: a resolved config always lists both `client` and `ssr`
        // environments, so a project configuring `builder` announces two — while dev starts only
        // the client one, since `perEnvironmentStartEndDuringDev` is off by default. The
        // remaining environment is one that was never going to start, and gating on it stopped
        // the summary printing at all for exactly the framework projects this all exists for.
        if (reportSummary && (command !== 'build' || !remaining.length)) reportTransformCoverage(states)

        if (command === 'serve' || !outputTokensByEnvironment.get(environment)?.size) {
          // Dev has no output phase. The second branch preserves the direct hook-harness contract;
          // a real Vite build always supplies at least one resolved output to `options`.
          completeEnvironmentGeneration(environment, state)
        } else {
          prepareEnvironmentGeneration(environment, state)
        }
      } catch (error) {
        rollbackEnvironmentGeneration(environment, state)
        throw error
      }
    },

    renderError() {
      // Rendering fails before Bamboo's CSS hook and output finalizer. Unlike a later
      // `generateBundle` failure, both supported hosts do report this phase explicitly.
      const environment = environmentName(this)
      const state = transformStateByEnvironment.get(environment)
      if (state) rollbackEnvironmentGeneration(environment, state)
    },
  }

  const compilerSfc: Plugin = {
    name: 'bamboocss:compiler-sfc',
    enforce: 'post',
    sharedDuringBuild: true,
    async transform(code, id) {
      return compileModule.call(this, code, id, true)
    },
  }

  async function compileModule(this: any, code: string, id: string, sfcOnly: boolean) {
    if (!shouldTransform(id)) return null
    const [pathForFilter] = id.split('?')
    if (!pathForFilter) return null
    if (SFC_EXTENSIONS.test(pathForFilter) !== sfcOnly) return null

    try {
      await ensureCompilerState()
    } catch (error) {
      throw asError(error, 'failed to initialize the bamboo compiler')
    }
    if (!ctx || !foldSourceImpl || !styleCompiler) return null

    const [filePath] = id.split('?')

    // The generated styled-system is bamboo's own runtime, not user code. It is not in
    // the project's `include`, and folding it would be meaningless.
    if (isGeneratedOutput(filePath, ctx)) return null

    // Only a module the extraction inventory covers can have a rule behind what this compiles,
    // so a module `include` does not reach — or `exclude` drops, as a project's generated
    // GraphQL artifacts are — is left alone. Two exceptions keep what such a module can still
    // legitimately do: one naming a bamboo entrypoint has calls the build-end check for classes
    // without rules exists to report; and one importing a module the inventory covers may be
    // calling a recipe that module declares, whose rules exist whatever calls them.
    //
    // The same test decides for a module the inventory holds under different text — a framework
    // plugin's rewrite of an included file, such as the export-name stubs a router derives from
    // its page modules, or every component when plugin-react's babel pass runs ahead of this
    // plugin. A stub that names nothing bamboo compiles to nothing.
    //
    // And for one it holds as it is: an included module that names no entrypoint and imports no
    // module the inventory covers has no call the compiler could fold, so parsing it finds
    // nothing. Parsing one cost about 0.25 ms, and 0.43 ms once it imported packages, which on
    // an app where most modules hold no styles was most of the compiler's time.
    const { baseUrl } = ctx.project.resolutionOptions
    if (
      !namesEntrypoint(ctx, code) &&
      !importsSourceModule(
        {
          isSourceModule: (path) =>
            ctx!.project.sourceIsOverridden(path) || (host.isSourceFile(path) && existsSync(path)),
          resolveAlias: (specifier) => {
            const mappings = ctx!.conf.tsOptions?.pathMappings
            return mappings ? resolveTsPathImpl?.(mappings, specifier) : undefined
          },
          // Against the working directory, as the native evaluator joins it.
          baseUrl: baseUrl === undefined ? undefined : resolve(ctx.config.cwd, baseUrl),
          isSourcePackage: (name) => host.isSourcePackage(name),
        },
        filePath,
        code,
      )
    ) {
      const where = !host.isSourceFile(filePath)
        ? 'outside `include`'
        : ctx.project.getSourceText(filePath) === code
          ? 'included'
          : 'rewritten before bamboo'
      logger.debug('vite:transform', `Skipped ${filePath}: ${where}, and it reaches nothing bamboo`)
      return null
    }

    const parsePath = compilerParsePath(id, code)
    if (parsePath === null) return null

    const state = environmentState(this)
    state.transformedModulesThisRun.add(id)
    let inputDigest: string | undefined
    /** What the module exports for the modules writing out its components, where it has any. */
    let owedExports: string | undefined

    let result: FoldResult
    try {
      /**
       * Serialized against the stylesheet pass, which may be replacing the context this folds
       * against. Synchronous throughout, so waiting once at the top is sufficient.
       */
      const compiled = await host.runCompilerWork(() => {
        if (!ctx || !foldSourceImpl || !styleCompiler) return null

        const memoKey = command === 'serve' ? foldMemoKey(parsePath, (inputDigest ??= digest(code))) : undefined
        const memoized = memoKey ? foldMemoByContent.get(memoKey) : undefined
        // These exact bytes were already folded this change event — for the other environment,
        // or by a framework re-driving the same update.
        if (memoized?.reportedSurvivors) return memoized.result

        const folded = compileWith(code, parsePath, true, (statement) => (owedExports = statement), {
          holds: classesHeldFor(filePath, consumerOf(this)),
        })
        if (memoKey) foldMemoByContent.set(memoKey, { result: folded, reportedSurvivors: true })
        return folded
      })

      if (!compiled) return null
      result = compiled
    } catch (error) {
      logger.caughtError('vite:transform', `Failed to compile ${filePath}`, error)

      // Fold dependencies are deliberately left as they were. A throw establishes nothing
      // about what this module reads, and keeping the last known edges is the recoverable
      // direction: fixing the *dependency* then re-transforms this module, which is how a
      // user gets out of the failure. Retracting would cost that, to save nothing.
      const previousDependencies = [...(state.dependenciesByModule.get(id) ?? [])]
      const failedArtifact: TransformArtifactPayload = {
        version: TRANSFORM_ARTIFACT_VERSION,
        moduleId: id,
        file: filePath,
        folded: 0,
        skipped: [['compile-failed', 1]],
        survivors: [{ line: 1, name: 'compiler', reason: 'compile-failed' }],
        transformedFile: false,
        classNames: [],
        literalClassNames: [],
        joinedClassNames: [],
        joinGroups: [],
        compounds: [],
        mergeable: [],
        dependencies: previousDependencies,
      }
      commitTransformArtifact(state, failedArtifact)
      // The signature is not, for the reason the edges are. It is a claim about output this
      // pass did not produce, and acting on a stale one suppresses a real update.
      state.foldSignatures.delete(id)
      state.foldInputsByModule.delete(id)
      if (command === 'serve') {
        // Normalized, never rethrown as caught. `catch` binds `unknown`, and anything under
        // the fold — a config hook, a dependency, a bare `throw 'string'` — may throw a
        // primitive. Vite's dev error middleware puts what it is given into a `WeakSet` to
        // dedupe it, which throws `TypeError: Invalid value used in weak set` on anything
        // that is not an object. The real failure is then lost behind a message about weak
        // sets, in the one mode where the user is watching the terminal for it.
        throw asError(error, `failed to compile ${filePath}`)
      }
      // Appended, so nothing written before it moves, and the map is the one it had.
      return owedExports ? { code: code + owedExports, map: null } : null
    }

    const skippedHere = new Map<SkipReason, number>()
    for (const entry of result.skipped) {
      skippedHere.set(entry.reason, (skippedHere.get(entry.reason) ?? 0) + 1)
    }

    const survivorsHere: Array<Omit<Survivor, 'file'>> = []
    for (const entry of result.skipped) {
      if (entry.reason === 'not-imported' || entry.reason === 'overlapping') {
        continue
      }
      // `cx` is the one intentional runtime surface: with unknown external inputs it is a
      // small class-string merge — the last class per property and conditions — not a styling
      // engine. Bamboo only promises semantic StyleSet composition when every argument is
      // analyzable; nested Bamboo calls are still compiled independently before this runtime merge.
      //
      // `opaque-composition` is the subset where the join also carries atoms Bamboo compiled.
      // It is reported apart so `reportSkipped` and the coverage summary can name it, and it
      // passes for the same reason the rest of `cx` passes: forwarding a `className` prop is
      // how components are written, and there is usually no other shape available.
      if (entry.name === 'cx' && (entry.reason === 'dynamic' || entry.reason === 'opaque-composition')) continue
      // Every skipped entry indexes the module being folded: each module reports only about
      // its own text, so there is no foreign offset to translate.
      const detail = describeSkip(entry, root)
      survivorsHere.push({
        line: lineAt(code, entry.start),
        name: entry.name,
        reason: entry.reason,
        ...(detail && { detail }),
        ...(entry.refusal && !entry.detail && { refused: true as const }),
        ...(entry.unknown && !entry.refusal && { unknown: entry.unknown.kind }),
      })
    }

    // A read of another module's exported style compiles nothing here: the class has its rules
    // through that module's atoms, so it is no call to count and leaves this module outside the
    // extraction graph — a story or decorator outside `include` may read one. @see FoldedCall.imported
    const compiledHere = result.folded.filter((entry) => !entry.imported)
    const artifact: TransformArtifactPayload = {
      version: TRANSFORM_ARTIFACT_VERSION,
      moduleId: id,
      file: filePath,
      folded: compiledHere.length,
      skipped: [...skippedHere],
      survivors: survivorsHere,
      transformedFile: compiledHere.some((entry) => entry.kind === 'class' || entry.kind === 'slots'),
      classNames: [...new Set(result.folded.flatMap((entry) => entry.classNames))],
      literalClassNames: literalOnly(result.folded),
      joinedClassNames: result.joinedClassNames ?? [],
      joinGroups: result.joinGroups ?? [],
      compounds: result.compounds ?? [],
      mergeable: result.mergeable ?? [],
      dependencies: [...result.dependencies],
      ...(result.dependencies.length
        ? { signature: { input: (inputDigest ??= digest(code)), output: digest(result.code), path: filePath } }
        : {}),
    }
    // This payload was created from the fold result inside this plugin instance. Apply it
    // directly; only artifacts replayed from writable transform metadata need the defensive
    // snapshot, schema walk, ownership check and HMAC verification above.
    if (result.exportRegistrations) exportRegistrations.set(artifact, result.exportRegistrations)
    commitTransformArtifact(state, artifact)
    if (command === 'serve' && artifact.transformedFile) staticSession.noteDevCompile?.(filePath)
    // Retained when disk cannot answer what this module was compiled from: a dev server, or an
    // SFC submodule whose file holds template source. Deliberately keyed on what
    // `compilerParsePath` asked for.
    if (artifact.signature && (command === 'serve' || parsePath !== filePath)) {
      state.foldInputsByModule.set(id, { code, input: artifact.signature.input, parsePath })
    } else {
      state.foldInputsByModule.delete(id)
    }

    if (reportSkipped && result.skipped.length) {
      logger.info('vite:transform', formatSkipped(filePath, result.skipped, root))
    }

    // A folded literal can depend on a module this one only imports. Register the
    // edge so editing that module invalidates this one, instead of leaving a stale
    // class string behind. Optional-chained because not every harness that drives a
    // transform hook supplies the full Rollup plugin context.
    for (const dependency of result.dependencies) {
      this.addWatchFile?.(dependency)
    }

    if (command === 'serve' && artifact.survivors.length) {
      // Retracted rather than kept: this module is about to fail to load, so what the browser
      // ends up holding is an error and not the output just digested. Comparing against it on
      // a later edit would call a module unchanged that never landed to begin with.
      state.foldSignatures.delete(id)
      state.foldInputsByModule.delete(id)
      throw createSurvivorError(artifact.survivors.map((survivor) => ({ file: filePath, ...survivor })))
    }

    const meta = { [TRANSFORM_META_KEY]: sealTransformArtifact(environmentName(this), artifact) }
    // Unchanged, rather than nothing folded: a module that only joins classes at runtime folds no
    // call and still has its `cx` import rebound to the plugin's.
    if (result.map === null) {
      // A real bundler needs a transform result in order to retain metadata for this module,
      // including the zero-fold entry that makes coverage's file denominator accurate. Tiny
      // hook harnesses in this package deliberately omit the module graph and retain the old
      // `null` contract; they have nowhere that metadata could be replayed from.
      const hasModuleGraph = typeof (this as unknown as { getModuleInfo?: unknown }).getModuleInfo === 'function'
      return hasModuleGraph ? { code, map: null, meta } : null
    }

    logger.debug('vite:transform', `Compiled ${compiledHere.length} call(s) in ${filePath}`)

    return { code: result.code, map: result.map, meta }
  }

  const settledSheets = bamboocssCssSettled({ session: staticSession, pruneCss })

  const outputWriteObserver: Plugin = {
    name: 'bamboocss:output-write-observer',
    enforce: 'pre',
    sharedDuringBuild: true,
    buildStart: {
      order: 'pre',
      sequential: true,
      handler() {
        // Number the generation before any peer can abort its input buildStart. Rolldown may
        // continue with a later configured output after such an abort; the resulting serial gap
        // keeps that output from completing a pending cycle left by an earlier generation.
        observeEnvironmentBuildStart(environmentName(this))
      },
    },
    writeBundle: {
      order: 'pre',
      sequential: true,
      async handler(outputOptions, bundle) {
        const environment = environmentName(this)

        // Recorded before publishing, so a finalization this very output completes can rewrite
        // the references it wrote. By `fileName` rather than by key: the CSS plugin renames an
        // asset in place, and Rolldown refuses a re-keyed bundle.
        const identity = outputIdentityByBundle.get(bundle) ?? outputIdentityByOptions.get(outputOptions)
        const outputDir = outputOptions.dir ?? (outputOptions.file ? dirname(outputOptions.file) : undefined)
        if (outputDir) {
          const written = {
            environment,
            dir: resolve(outputDir),
            files: Object.values(bundle).map((output) => output.fileName),
            slot: identity?.environment === environment ? identity.outputSlot : undefined,
          }
          // In place of what the same output wrote last, which a watch would otherwise list once a
          // round, every finalization reading each file again.
          const previous =
            written.slot === undefined
              ? -1
              : staticSession.writtenOutputs.findIndex(
                  (output) =>
                    output.environment === environment && output.dir === written.dir && output.slot === written.slot,
                )
          if (previous === -1) staticSession.writtenOutputs.push(written)
          else staticSession.writtenOutputs[previous] = written
          // The sheets it carries, and the discarded copies it links, are only now on disk.
          const stage = outputStageByBundle.get(bundle) ?? outputStageByOptions.get(outputOptions)?.stage
          commitWrittenSheets(staticSession, written, bundle as never, stage?.prunedClasses)
          for (const sheet of staticSession.emittedSheets.get(writtenOutputKey(written)) ?? []) {
            sheet.writtenAt = statSync(join(written.dir, sheet.fileName), { throwIfNoEntry: false })?.mtimeMs
          }
        }

        // Reaching any write hook proves the bundler has already replaced every file for this
        // output. Publish immediately: a later writeBundle rejection cannot put the old bytes
        // back, so retaining the old contribution would make Bamboo disagree with the disk in
        // the opposite direction. Generate/render failures never enter this phase.
        if (identity?.environment === environment) {
          publishPreparedOutput(identity.environment, identity.outputToken, identity.outputSlot, true)
        }

        await finalizeDeferredSheetsIfComplete()
        // A sheet that awaited this output, or this sheet, awaiting one already written.
        await settleAwaiting(bundle as Record<string, unknown>)
        // A link one output makes to a discarded copy, whichever of the two was written last.
        if (staticSession.sheetAliases.size) (await loadCssOutputModule()).moveSheetAliases(staticSession)
      },
    },
  }

  const memoryOutputCommitter: Plugin = {
    name: 'bamboocss:output-memory-committer',
    // Kept out of the compiler's `pre` bucket. A normal user plugin declared after Bamboo can
    // reject `closeBundle`; Vite orders this post plugin after it, and the sequential hook then
    // cannot publish an in-memory generation the caller never received.
    enforce: 'post',
    sharedDuringBuild: true,
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        // `closeBundle` belongs to the input plugin driver; Rollup and Rolldown do not invoke
        // it on configured output plugins. Vite closes a successful `write: false` result after
        // all configured outputs have generated. Running last and sequentially means an earlier
        // input close hook which rejects prevents publication, while a generate failure leaves
        // the token set incomplete and is therefore a no-op here.
        closePreparedMemoryOutputs(environmentName(this))
        await settleAwaiting()
      },
    },
  }

  // The css plugin first: it owns the extraction the compiler's context reads from, and Vite
  // preserves array order within one `enforce` bucket.
  return [
    bamboocssCss({ configPath, cwd, host, session: staticSession, pruneCss }),
    bamboocssCssEarly({ session: staticSession, pruneCss }),
    compiler,
    compilerSfc,
    // `cx` for this project's classes, from the context the compiler folds against: its prefix is
    // what the classes compiled code joins carry.
    bamboocssCompiledRuntime(async () => {
      const [{ generateCxRuntime }, generation] = await Promise.all([loadNodeModule(), host.ensureGeneration()])
      return generateCxRuntime(generation.context.utility.prefix)
    }),
  ]
}
