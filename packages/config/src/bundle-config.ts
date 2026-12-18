import { logger } from '@bamboocss/logger'
import { BambooError } from '@bamboocss/shared'
import type { Config } from '@bamboocss/types'
import { build, type Plugin } from 'esbuild'
import findUp from 'escalade/sync'
import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import Module, { createRequire, SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { types } from 'node:util'
import { findConfig } from './find-config'
import { resolveSolutionAliases, type SolutionAliases } from './tsconfig-utils'
import type { BundleConfigResult, ConfigFileOptions } from './types'

const require = createRequire(import.meta.url)

/**
 * What each bundled file's `__dirname`, `__filename` and `import.meta` paths are rewritten to.
 *
 * Bundling puts every file the config imports into one module, so without this they would all
 * see the bundle's location — and a CommonJS bundle has no `import.meta` at all, which is why
 * `fileURLToPath(import.meta.url)` in a config used to fail. Each file is handed its own values
 * instead, under names nothing else uses.
 */
const DIRNAME = '__bamboo_injected_dirname'
const FILENAME = '__bamboo_injected_filename'
const IMPORT_META_URL = '__bamboo_injected_import_meta_url'

/**
 * A real `require` for an ES module bundle, resolving from the file bundled.
 *
 * The bundle inlines the CommonJS packages a config imports, as the CommonJS one always has, and
 * esbuild can only turn their `require()` of a built-in into a call that throws `Dynamic require
 * of "fs" is not supported` unless a `require` is in scope. It resolves from the file, not from
 * the temporary bundle: `require.resolve('./tokens.json')` and a dynamic `require` resolve where
 * they did when the CommonJS bundle was compiled as the file. esbuild renames a config's own
 * top-level `require` around this one, so `createRequire(import.meta.url)` in a config still works.
 */
const requireBanner = (file: string) =>
  `import { createRequire as __bamboo_createRequire } from 'node:module';` +
  `var require = __bamboo_createRequire(${JSON.stringify(pathToFileURL(file).href)});`

/**
 * Bundle a config — or a preset named by a string — and evaluate it, much as Vite loads
 * `vite.config.ts`.
 *
 * An ES module — `.mjs`/`.mts`, or a `.js`/`.ts` under `"type": "module"` — is bundled as ESM and
 * imported from a temporary file, so top-level `await` and `import.meta` work. Anything else is
 * bundled as CommonJS and compiled in place of the file, as before. Either way everything the file
 * imports is inlined, so the two load the same packages the same way.
 *
 * An error the config throws is the error reported. Loading used to fall back to `node-eval` on
 * any failure, which ran the config a second time and replaced the real error with that
 * fallback's own, `Please pass in filename to use require`.
 */
/**
 * The files a load that failed had read: the module it was bundling, and, once that bundled, the
 * modules it imports. A config watch follows what the config is built from, and a load that
 * throws builds nothing to say what that is — while the file that broke it, a preset the edit
 * swapped in, is the one about to be fixed.
 */
const filesRead = new WeakMap<object, string[]>()

const withFilesRead = <E>(error: E, files: Iterable<string>): E => {
  if (error && typeof error === 'object') filesRead.set(error, [...(filesRead.get(error) ?? []), ...files])
  return error
}

/** What a load that threw `error` had read, so a watch can follow it. Empty for any other error. */
export const filesReadBy = (error: unknown): string[] =>
  error && typeof error === 'object' ? [...(filesRead.get(error) ?? [])] : []

export async function bundle<T extends Config = Config>(filepath: string, cwd: string, options: BundleOptions = {}) {
  // A path, or a package name — a string preset is loaded through here too — resolved from `cwd`.
  const file = resolveFile(filepath, cwd)
  const esm = isEsmFile(file)
  let bundled: Awaited<ReturnType<typeof bundleFile>>
  try {
    bundled = await bundleFile(file, cwd, esm, options)
  } catch (error) {
    throw withFilesRead(error, [file])
  }
  const { code, dependencies } = bundled

  let config: T
  // Where the bundle ran from, as the stack names it: a temporary file, or the file itself.
  const loaded = { path: file }
  try {
    const mod = await (esm ? importBundled(file, code, loaded) : requireBundled(file, code))
    // A promise is settled here, so what it rejects with is reported as the module's error. What it
    // holds is read as it would be held without one: a module as a module — `module.exports =
    // import('./config.mjs')`, `export default import('./real')` — and anything else as it is.
    const exported = await settle(exportOf(mod))
    // A module with no default export is its exports, copied, as they always were: a namespace
    // cannot be written to. Anything else is itself, a CommonJS module's `module.exports` included.
    config = isModule(exported) ? { ...exported } : exported
    if (options.writable) config = writableOf(config)
  } catch (error) {
    const reason = reasonOf(error)
    // Where it was raised is said if it can be, and never in place of what was raised.
    const where = await locate(
      error,
      loaded.path,
      async () => {
        // Bundled again for its source map, which nothing but an error reads. Code that differs from
        // what ran — a file saved since — would be read through a map that is not its own.
        const bundled = await bundleFile(file, cwd, esm, { ...options, sourcemap: true })
        return bundled.code === code ? bundled : undefined
      },
      cwd,
    ).catch(() => [])
    const at = where.map((place) => `\n    at ${place}`).join('')
    const note = esm ? interopNote(reason) : ''
    throw withFilesRead(
      new BambooError('CONFIG_ERROR', `💥 Failed to load ${file}: ${reason}${at}${note}`, { cause: error }),
      [file, ...dependencies],
    )
  }

  return {
    config,
    dependencies,
  }
}

/**
 * A default import called, and not a function: what esbuild writes for `createPreset()` reads
 * `(0, import_my_preset.default)()`, and V8 names the callee as it reads it.
 */
const DEFAULT_IMPORT_CALL = /\(0\s*,\s*import_[\w$]+\.default\) is not a function/

/**
 * Why a default import of a CommonJS package is not the function it compiled as its default, said
 * where the load fails. Under `"type": "module"` the import is the whole `module.exports`, as Node
 * reads it, and esbuild reads it as Node does; a package tsc compiled from ES modules holds its
 * default export as `exports.default` beside `__esModule`, so it is `.default` on the import. The
 * load is left to fail, as it would in Node: reading `exports.default` instead, as Babel's interop
 * does, would run the config's code differently from how Node runs the same code. Said in the
 * message rather than a hint, so the dev server's overlay says it as well.
 */
function interopNote(reason: string): string {
  if (!DEFAULT_IMPORT_CALL.test(reason)) return ''
  return (
    '\n\nIn a "type": "module" project, a default import of a CommonJS package is its whole `module.exports`, ' +
    'as Node reads it. A package compiled to CommonJS from ES modules holds its default export as ' +
    '`exports.default`, so call `.default` on the import, `createPreset.default()` for ' +
    "`import createPreset from '…'`, or import the package's ES module build if it ships one."
  )
}

/**
 * What a module holds: its default export when it has one, whatever it is, `undefined` included,
 * and otherwise its exports, as `module.exports` is in a CommonJS one. What is not an object is
 * refused by `bundleConfig` for a config and `getResolvedConfig` for a preset.
 */
function exportOf(mod: any) {
  if (typeof mod !== 'object' || mod === null) return mod
  return 'default' in mod ? mod.default : mod
}

/**
 * Whether a value is a module, not a value one exports: a namespace; the object esbuild holds a
 * bundled module's exports in, each a getter; esbuild's wrapper of a CommonJS module, `default`
 * the module and every other key a getter of it; or a CommonJS module compiled from one, as tsc
 * writes it, `__esModule` beside its `default`.
 */
function isModule(value: unknown) {
  if (typeof value !== 'object' || value === null) return false
  if (Object.prototype.toString.call(value) === '[object Module]') return true
  const descriptors = Object.getOwnPropertyDescriptors(value)
  if (!('default' in descriptors)) return false
  if (typeof descriptors.default.get === 'function' || (value as { __esModule?: unknown }).__esModule === true) {
    return true
  }
  return Object.keys(descriptors).every((key) => key === 'default' || typeof descriptors[key].get === 'function')
}

/**
 * What a module export amounts to: a promise settled, as often as it resolves to another, and a
 * module read as the module it is, as often as it holds another — a promise of a module, a module
 * whose default export is a promise, a package compiled to CommonJS from an ES module.
 */
export async function settle(value: any) {
  for (let depth = 0; ; depth++) {
    if (depth === 16) {
      throw new Error('Its export settles to a promise or a module sixteen times over: does it import itself?')
    }
    if (typeof value?.then === 'function') {
      value = await value
      continue
    }
    if (!isModule(value)) return value
    const inner = exportOf(value)
    if (inner === value) return value
    value = inner
  }
}

/**
 * What the loader writes into `config`: `outdir` and `validation` where it holds none, as read —
 * through a getter, if it is one — and `presets`, always.
 */
const writtenKeys = (config: any) => [...['outdir', 'validation'].filter((key) => config[key] == null), 'presets']

/**
 * How many proxies up a prototype chain the loader looks. A proxy's `getPrototypeOf` may make one
 * with no end, a new proxy every level, which was walked until memory ran out.
 */
const PROXY_LIMIT = 100

/**
 * `object` and what it inherits, nearest first, to the end of its chain: only a proxy can make one
 * with no end, so only proxies count against `PROXY_LIMIT`, and a cycle one makes is walked once
 * around. A chain of plain objects ends, however long — cut short at a hundred levels, as it was, a
 * key held further up was lost, and the loader wrote its default over the config's own.
 */
function* prototypeChain(object: object) {
  const walked = new Set<object>()
  let proxies = 0
  for (let from: object | null = object; from !== null && !walked.has(from); from = Object.getPrototypeOf(from)) {
    if (types.isProxy(from) && ++proxies > PROXY_LIMIT) return
    walked.add(from)
    yield from
  }
}

/**
 * Whether `object[key] = value` would succeed, as assignment decides it: through a setter, into a
 * writable property, or by adding one to an object that takes one. A proxy's `set` trap is not seen.
 */
function assignable(object: object, key: string) {
  for (const from of prototypeChain(object)) {
    const descriptor = Object.getOwnPropertyDescriptor(from, key)
    if (!descriptor) continue
    if (descriptor.get || descriptor.set) return descriptor.set !== undefined
    if (!descriptor.writable) return false
    return from === object || Object.isExtensible(object)
  }
  return Object.isExtensible(object)
}

/**
 * The config, as an object the loader can write its defaults into: itself, unless a key it writes
 * cannot be — the config frozen, the key a getter, or read-only where it is inherited — and then a
 * copy of every key it has, its own and those it inherits, each as enumerable as it was, so that
 * `for…in` reads the keys it did and a read by name the rest. Each is read as the config reads it,
 * and only when the copy's key is: a getter, or a proxy's `get`, that nothing reads is not run. A
 * write over a getter is the property an assignment would have made, which `for…in` reads — a
 * class's `get outdir()` dropped the default written over it — and one over a value keeps it as
 * enumerable as it was.
 */
function writableOf(value: any) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
  if (writtenKeys(value).every((key) => assignable(value, key))) return value
  const copy = {}
  const define = (key: PropertyKey, enumerable: boolean, enumerableWritten: boolean) =>
    Object.defineProperty(copy, key, {
      get: () => Reflect.get(value, key),
      set: (next: unknown) =>
        Object.defineProperty(copy, key, {
          value: next,
          writable: true,
          enumerable: enumerableWritten,
          configurable: true,
        }),
      enumerable,
      configurable: true,
    })
  const seen = new Set<PropertyKey>()
  // Keys a proxy's `ownKeys` lists and gives no descriptor for: no property, so they hide none it
  // inherits — and V8's `for…in` reads one it inherits however enumerable — and with none, a read by
  // name asks its `get`, as for any key, where `for…in` reads nothing.
  const listed = new Set<PropertyKey>()
  for (const from of prototypeChain(value)) {
    if (from === Object.prototype) break
    for (const key of Reflect.ownKeys(from)) {
      // One it holds hides one of the same name it inherits.
      if (seen.has(key)) continue
      const descriptor = Object.getOwnPropertyDescriptor(from, key)
      if (!descriptor) {
        listed.add(key)
        continue
      }
      seen.add(key)
      const enumerable = listed.has(key) || Boolean(descriptor.enumerable)
      // Written over one it inherits, it is a property of its own, as an assignment makes one.
      define(key, enumerable, from !== value || Boolean(descriptor.get || descriptor.set || enumerable))
    }
  }
  // Written, it is the property an assignment makes through the proxy's `set`, which `for…in` reads.
  for (const key of listed) if (!seen.has(key)) define(key, false, true)
  return copy
}

/**
 * Write one of the loader's defaults into the config, failing where it is left holding nothing the
 * loader can use — refused, by a `Proxy` whose trap returns false, as an assignment fails in an ES
 * module, or not kept, by one returning true without storing it, as a read-only store does. The
 * loader's CommonJS build is not strict, where the refusal was dropped in silence, and the store
 * that did not keep it went unseen in either: the config loaded without the default. One left
 * holding a value `usable` takes — what its trap stored, wrapped or changed as it was, or the
 * config's own — loads with that, as it did there: by default a value of the type written. Any
 * non-null one was taken, so a `presets: ''` loaded with no presets, and `false` failed on a list
 * naming no key.
 */
export function writeDefault(
  config: Record<PropertyKey, any>,
  key: string,
  value: unknown,
  usable = (held: unknown) => held != null && typeof held === typeof value,
) {
  const taken = Reflect.set(config, key, value)
  const held = config[key]
  if (usable(held)) return
  const holds = held == null ? 'none' : 'none it can load with'
  throw new BambooError(
    'CONFIG_ERROR',
    taken
      ? `💥 The config did not keep \`${key}\`, which the loader writes into it, and holds ${holds}: a ` +
          `\`Proxy\` whose trap returns \`true\` without storing the write does, as a read-only store does. Have ` +
          `the trap store the write, or export a plain object.`
      : `💥 The config refused \`${key}\`, which the loader writes into it, and holds ${holds}: a \`Proxy\` ` +
          `whose trap returns false for the write does. Have the trap take the write and return \`true\`, or ` +
          `export a plain object.`,
  )
}

/** Extensions a path to TypeScript is written without, or with the `.js` it compiles to. */
const TYPESCRIPT = [
  ['', ['.ts', '.mts', '.cts', '.tsx']],
  ['.js', ['.ts', '.tsx']],
  ['.mjs', ['.mts']],
  ['.cjs', ['.cts']],
] as const

/**
 * `filepath` resolved from `cwd`, as Node resolves it, or a path to TypeScript as a bundler does:
 * `require.resolve` tries `.js`, `.json` and `.node`, so `presets: ['./my-preset']` beside a
 * `my-preset.ts` — or `'./my-preset.js'`, as an ES module written in TypeScript names it — failed,
 * where 1.56.7 loaded it.
 */
function resolveFile(filepath: string, cwd: string) {
  try {
    return require.resolve(filepath, { paths: [cwd] })
  } catch (error) {
    if (!filepath.startsWith('.') && !isAbsolute(filepath)) throw error
    const path = resolve(cwd, filepath)
    for (const [suffix, extensions] of TYPESCRIPT) {
      if (suffix && !path.endsWith(suffix)) continue
      const base = path.slice(0, path.length - suffix.length)
      for (const candidate of [
        ...extensions.map((extension) => base + extension),
        ...(suffix ? [] : extensions.map((extension) => join(base, `index${extension}`))),
      ]) {
        if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate
      }
    }
    throw error
  }
}

/** Whether Node would load `file` as an ES module. */
function isEsmFile(file: string): boolean {
  if (/\.m[jt]s$/.test(file)) return true
  if (/\.c[jt]s$/.test(file)) return false

  const manifest = findUp(dirname(file), (_dir, names) => names.includes('package.json') && 'package.json')
  if (!manifest) return false
  try {
    return JSON.parse(readFileSync(manifest, 'utf8')).type === 'module'
  } catch {
    return false
  }
}

async function bundleFile(file: string, cwd: string, esm: boolean, options: BundleOptions & { sourcemap?: boolean }) {
  // esbuild reads each file under the tsconfig it finds walking up from it, which for one beside a
  // solution-style root declares no `paths`, so a config's alias imports resolved nowhere. See
  // `resolveSolutionAliases`.
  const aliases = options.projectReferences ? await resolveSolutionAliases(file, cwd) : undefined
  const injections = new Map<string, Injection>()
  const result = await build({
    absWorkingDir: cwd,
    entryPoints: [file],
    outfile: 'out.js',
    write: false,
    platform: 'node',
    target: [`node${process.versions.node}`],
    format: esm ? 'esm' : 'cjs',
    mainFields: ['module', 'main'],
    bundle: true,
    // Only to say where an error came from: see `locate`. Bundled for it a second time, which says
    // nothing the first did not.
    sourcemap: options.sourcemap ? 'external' : false,
    sourcesContent: false,
    ...(options.sourcemap && { logLevel: 'silent' as const }),
    metafile: true,
    define: {
      __dirname: DIRNAME,
      __filename: FILENAME,
      'import.meta.url': IMPORT_META_URL,
      'import.meta.dirname': DIRNAME,
      'import.meta.filename': FILENAME,
    },
    ...(esm && { banner: { js: requireBanner(file) } }),
    plugins: [injectFileScopeVariables(injections), ...(aliases ? [resolveAliases(aliases)] : [])],
  })

  const output = (extension: string) => result.outputFiles.find((file) => file.path.endsWith(extension))
  return {
    code: output('.js')?.text ?? '',
    map: output('.map')?.text,
    injections,
    // The tsconfigs consulted too: an alias that moves, or a reference that appears, changes what
    // the config imports.
    dependencies: [
      ...(result.metafile ? Object.keys(result.metafile.inputs) : []),
      ...(aliases?.files() ?? []).map((path) => relative(cwd, path)),
    ],
  }
}

/**
 * Resolve the bare imports of the files esbuild reads under a solution-style root through the
 * aliases of their projects, each candidate as esbuild resolves a path — extensions, index files.
 * One none of them reach is left to esbuild, which looks in `node_modules`, as TypeScript does.
 */
function resolveAliases(aliases: SolutionAliases): Plugin {
  return {
    name: 'bamboo:solution-aliases',
    setup(build) {
      // Never a relative specifier: TypeScript reads `paths` for bare ones alone. Nor an absolute
      // one — every candidate is, so resolving one does not come back here.
      build.onResolve({ filter: /^[^.]/ }, async (args) => {
        if (args.namespace !== 'file' || !args.importer || isAbsolute(args.path)) return undefined
        for (const candidate of aliases.candidates(args.path, args.importer) ?? []) {
          const resolved = await build.resolve(candidate, {
            importer: args.importer,
            kind: args.kind,
            resolveDir: args.resolveDir,
          })
          if (resolved.errors.length) continue
          const { external, namespace, path, sideEffects, suffix } = resolved
          return { external, namespace, path, sideEffects, suffix }
        }
        return undefined
      })
    },
  }
}

interface BundleOptions {
  /**
   * Resolve the file's alias imports through a solution-style tsconfig's referenced projects. For
   * the config, which is the project's; not for a preset, which is a package's, and whose own
   * tsconfig esbuild finds from where it is.
   */
  projectReferences?: boolean
  /**
   * Copy what the file exports where the loader cannot write its defaults into it (`writableOf`):
   * for the config, which it writes into; not for a preset, which it does not, and which a hook may
   * know by what it is.
   */
  writable?: boolean
}

/**
 * What has to stay at the top of a file: a hashbang, then a directive prologue such as
 * `'use strict'`, comments around it included — a published package often opens with a licence
 * comment. Code in front of a directive turns it into an ordinary string, and a module that
 * relied on strict mode would run sloppy.
 *
 * A string is a directive only as a statement of its own, so one has to end at a `;`, or at a
 * line break that is not followed by something continuing it: `'a,b'` then `.split(',')` on the
 * next line is one expression, and splitting it would change what it means.
 */
const PROLOGUE =
  /^(?:#!.*\n)?(?:(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n|$))*(?:'[^'\\\n]*'|"[^"\\\n]*")[ \t]*(?:;|(?=\r?\n\s*(?![\s.,([`+\-*/%&|^?:<>=!]))))*/

/** Whether a file reads anything the injected variables stand in for. */
const NEEDS_SCOPE = /__dirname|__filename|import\.meta/

/**
 * Where a file had the variables put into a line of its own, so that a column the source map
 * reports there can be told back: esbuild maps the code it was handed, not the file.
 */
interface Injection {
  /** Zero-based. */
  line: number
  column: number
  length: number
}

/** Give each bundled file that reads them its own `__dirname`, `__filename` and `import.meta`. */
const injectFileScopeVariables = (injections: Map<string, Injection>): Plugin => ({
  name: 'bamboo:inject-file-scope-variables',
  setup(build) {
    build.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async (args) => {
      const contents = await readFile(args.path, 'utf8')
      // Handed back as read, so esbuild does not read it again: most of what a config inlines
      // reads none of them.
      if (!NEEDS_SCOPE.test(contents)) return { contents, loader: loaderFor(args.path) }
      const prologue = PROLOGUE.exec(contents)?.[0] ?? ''
      // A semicolon after a directive, so one written without cannot join it to what follows —
      // not a line break, which would move every line after it from where the file has it.
      const variables =
        (prologue && !prologue.endsWith('\n') ? ';' : '') +
        `var ${DIRNAME} = ${JSON.stringify(dirname(args.path))};` +
        `var ${FILENAME} = ${JSON.stringify(args.path)};` +
        `var ${IMPORT_META_URL} = ${JSON.stringify(pathToFileURL(args.path).href)};`
      const lineStart = prologue.lastIndexOf('\n') + 1
      injections.set(args.path, {
        line: prologue.split('\n').length - 1,
        column: prologue.length - lineStart,
        length: variables.length,
      })
      return {
        contents: `${prologue}${variables}${contents.slice(prologue.length)}`,
        loader: loaderFor(args.path),
      }
    })
  },
})

function loaderFor(file: string) {
  if (/\.[cm]?ts$/.test(file)) return 'ts' as const
  if (file.endsWith('.tsx')) return 'tsx' as const
  if (file.endsWith('.jsx')) return 'jsx' as const
  return 'js' as const
}

/**
 * Where an ES module bundle is written to be imported: `.bamboo` in the nearest `node_modules`.
 *
 * Not beside the config, where a watcher or an `include` glob would see it come and go — both
 * leave `node_modules` alone — and a module runner such as vitest's hands a file under it to
 * Node rather than resolving it itself. Without one — Yarn PnP, say — the system's temporary
 * directory, rather than a `node_modules` made for the purpose. The banner's `require` resolves
 * from the file bundled, wherever this is; what resolves from here is an `import()` whose
 * specifier esbuild could not read, and `import.meta.resolve`.
 */
function bundleDirFor(file: string): string {
  const modules = findUp(dirname(file), (_dir, names) => names.includes('node_modules') && 'node_modules')
  return modules ? join(modules, '.bamboo') : tmpdir()
}

/**
 * Import an ES module bundle from a temporary file.
 *
 * The name is unique to the load, so a changed config is never answered from Node's module
 * cache, and starts with the file's own name, so a stack through it reads as that file's. The
 * cost, shared with Vite's own config loader, is that a long session keeps each version it
 * loaded: ES modules cannot be evicted. A watching build reloads only a config whose files
 * changed (`Builder.setup`), as a dev server does, so it keeps a version per edit, not per
 * rebuild.
 */
async function importBundled(file: string, code: string, loaded: { path: string }) {
  const name = `${basename(file)}.timestamp-${Date.now()}-${Math.random().toString(16).slice(2, 10)}.mjs`
  const dir = bundleDirFor(file)
  let temp = join(dir, name)
  try {
    writeTemp(temp, code)
    sweepStale(dir)
  } catch {
    temp = join(tmpdir(), name)
    writeTemp(temp, code)
  }
  loaded.path = temp
  try {
    return await import(pathToFileURL(temp).href)
  } finally {
    try {
      unlinkSync(temp)
    } catch {
      // Already gone: nothing is left to clean up.
    }
  }
}

function writeTemp(file: string, code: string) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, code)
}

const STALE_BUNDLE = /\.timestamp-\d+-[0-9a-f]+\.mjs$/
const swept = new Set<string>()

/**
 * Remove the bundles a load left in `dir` without finishing — a process stopped while a config
 * awaited something — once they are an hour old, so as not to take one a running load has yet to
 * import. Once per directory a process: a stopped load is the only way one is left behind.
 */
function sweepStale(dir: string) {
  if (swept.has(dir)) return
  swept.add(dir)
  const before = Date.now() - 3_600_000
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  for (const name of names) {
    if (!STALE_BUNDLE.test(name)) continue
    const path = join(dir, name)
    try {
      if (statSync(path).mtimeMs < before) unlinkSync(path)
    } catch {
      // Taken by another process's sweep, or not this one's to remove: the rest still are.
    }
  }
}

/**
 * Compile a CommonJS bundle as the file itself, so its `require` resolves from there: a module of
 * its own, rather than a hook on `require.extensions` matched by path, which missed the file where
 * the loader and `realpathSync.native` spelled it differently — a Windows `subst` drive, a
 * junction — and compiled the source as JavaScript.
 */
function requireBundled(file: string, code: string) {
  const module = new Module(file) as Module & { _compile(code: string, filename: string): void }
  module.filename = file
  module.paths = (Module as unknown as { _nodeModulePaths(from: string): string[] })._nodeModulePaths(dirname(file))
  module._compile(code, file)
  return module.exports
}

/**
 * Where in the source an error raised while the bundle ran came from: the first frame of its stack
 * the bundle's source map traces back, and if that is in an installed package — a preset's own
 * check of what it was given — the first after it that is not, the code that called into it: the
 * config's, or a file it imports. The stack names the bundle at the bundle's lines: a temporary
 * file, deleted by the time anyone reads the error, or the file the CommonJS bundle was compiled
 * as, at lines it does not have.
 *
 * Where V8 says an error is from is where it was created: an error made in one place and thrown
 * in another is placed where it was made.
 */
async function locate(
  error: unknown,
  bundled: string,
  rebundle: () => Promise<{ map?: string; injections: Map<string, Injection> } | undefined>,
  cwd: string,
): Promise<string[]> {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return []
  // As V8 writes a frame: an ES module by its URL, a CommonJS one by its path, either of which may
  // hold a space, then a line and a column, and a closing parenthesis if the frame named a function.
  // The message comes first, and may name the bundle itself, or hold a stack of its own. V8 writes
  // it after the error's name, as `Error.prototype.toString` does whatever a class makes of that;
  // a header written otherwise — a name or message changed since — has the message on its first
  // line, where a frame cannot be.
  //
  // The bundle as a frame may spell it: by its URL or its path, under the links above it as a
  // module loader resolves them, and with Windows' short folder names (`RUNNER~1`) expanded or not.
  // On Windows, too, with either separator, and in either case. Compared as written, no frame there
  // named the bundle, and the error said nowhere it came from.
  const fold =
    process.platform === 'win32'
      ? (value: string) => value.replaceAll('\\', '/').toLowerCase()
      : (value: string) => value
  const spellings = new Set([bundled])
  for (const real of [realpathSync, realpathSync.native]) {
    try {
      spellings.add(join(real(dirname(bundled)), basename(bundled)))
    } catch {
      // Its folder is gone as well: named as it was written.
    }
  }
  const names = [...spellings].flatMap((path) => [pathToFileURL(path).href, path]).map(fold)
  const frames = framesOf(error, error.stack)
  const positions: Array<[number, number]> = []
  for (const frame of frames.split('\n')) {
    const text = fold(frame.trim())
    if (!text.startsWith('at ')) continue
    const name = names.find((name) => text.includes(`${name}:`))
    const position = name && /^:(\d+):(\d+)\)?$/.exec(text.slice(text.lastIndexOf(`${name}:`) + name.length))
    if (position) positions.push([Number(position[1]) - 1, Number(position[2]) - 1])
  }
  if (!positions.length) return []
  const { map, injections } = (await rebundle()) ?? {}
  if (!map || !injections) return []
  const sourceMap = new SourceMap(JSON.parse(map))
  const found: string[] = []
  for (const [line, column] of positions) {
    const entry = sourceMap.findEntry(line, column)
    // Code esbuild wrote, a helper of its own, maps to nothing on its line.
    if (!('originalSource' in entry) || !entry.originalSource || entry.generatedLine !== line) continue
    // esbuild names each source relative to where the bundle would have been written: `cwd`.
    const source = resolve(cwd, entry.originalSource)
    const injected = injections.get(source)
    const shifted = injected?.line === entry.originalLine && entry.originalColumn >= injected.column
    const original = shifted ? Math.max(injected.column, entry.originalColumn - injected.length) : entry.originalColumn
    const installed = source.split(/[\\/]/).includes('node_modules')
    if (found.length && installed) continue
    found.push(`${source}:${entry.originalLine + 1}:${original + 1}`)
    if (!installed) break
  }
  return found
}

/** What of `stack` follows the message it opens with — see `locate`. */
function framesOf(error: Error, stack: string) {
  let header = ''
  try {
    header = Error.prototype.toString.call(error)
  } catch {
    // A proxy whose traps throw.
  }
  if (header && stack.startsWith(header)) return stack.slice(header.length)
  const message = error.message ? stack.indexOf(error.message) : -1
  const firstLine = stack.indexOf('\n')
  if (message >= 0 && (firstLine === -1 || message <= firstLine)) return stack.slice(message + error.message.length)
  return stack
}

/** An error's message, or what any other thrown value says of itself, whatever reading it throws. */
function reasonOf(error: unknown): string {
  try {
    if (error instanceof Error) return String(error.message)
  } catch {
    // A proxy whose traps throw, a revoked one, a message read through a getter that throws.
  }
  return describe(error)
}

/** What a thrown value says of itself — one with no `toString`, `Object.create(null)`, included. */
function describe(value: unknown): string {
  try {
    return String(value)
  } catch {
    // No `toString`, or one that throws.
  }
  try {
    return Object.prototype.toString.call(value)
  } catch {
    // A proxy whose traps throw.
  }
  return typeof value
}

export async function bundleConfig(options: ConfigFileOptions): Promise<BundleConfigResult> {
  const { cwd, file } = options

  const filePath = findConfig({ cwd, file })

  logger.debug('config:path', filePath)

  const result = await bundle(filePath, cwd, { projectReferences: true, writable: true })

  if (typeof result.config !== 'object' || result.config === null) {
    throw new BambooError('CONFIG_ERROR', `💥 Config must export or return an object.`)
  }

  if (result.config.outdir == null) writeDefault(result.config, 'outdir', 'styled-system')
  // Held or not, it loads: a `validation` it does not hold is read as `'warn'`, the default written.
  if (result.config.validation == null) writeDefault(result.config, 'validation', 'warn', () => true)

  return {
    ...result,
    config: result.config,
    path: filePath,
  }
}
