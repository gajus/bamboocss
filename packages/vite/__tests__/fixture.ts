import { createContext } from '@bamboocss/fixture'
import type { NativeRenderGraph } from '@bamboocss/native-extractor'
import { generateCxRuntime } from '@bamboocss/node'
import { esc } from '@bamboocss/shared'
import type { Config } from '@bamboocss/types'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compiledRuntimeSource } from '../src/compiled-runtime'
import { foldSource, type FoldResult } from '../src/fold'
import { createRuntimeCss } from '../src/runtime-css'
import { createStaticStyleSetCompiler } from '../src/style-set'

export const FILE_PATH = 'app/src/test.tsx'

/** What a module exports, run from text whose only exports are `export { … }` lists. */
export const evaluateModule = <T>(content: string): T => {
  const entries: string[] = []
  const body = content.replaceAll(/export\s*\{([^}]*)\};?/g, (_, list: string) => {
    for (const specifier of list.split(',')) {
      const [local, exported = local] = specifier.trim().split(/\s+as\s+/)
      if (local) entries.push(`${JSON.stringify(exported)}: ${local}`)
    }
    return ''
  })
  return new Function(`${body}\nreturn { ${entries.join(', ')} }`)() as T
}

export interface CompiledRuntime {
  cvaMap: (values: unknown[], table: unknown) => unknown
  cvaJoin: (values: unknown[], segments: unknown) => string
  cxJoin: (table: [string[], ...Array<string | readonly string[]>], selection: number) => string
  splitProps: (props: object, ...keys: unknown[]) => Array<Record<string, unknown>>
  cx: (...args: unknown[]) => string
  cxCompound: (entries: string[]) => void
}

/**
 * What compiled code calls, evaluated from the text the plugin serves as `virtual:bamboo/compiled`
 * rather than imported from its source, since that text is what ships: for a project with `prefix`,
 * none by default, as the fixture's context has none.
 */
export const compiledRuntimeFor = (prefix = '') =>
  evaluateModule<CompiledRuntime>(compiledRuntimeSource(generateCxRuntime(prefix)))

export const compiledRuntime = compiledRuntimeFor()

export const createFoldFixture = (userConfig?: Parameters<typeof createContext>[0]) => {
  const ctx = createContext(userConfig)
  const runtimeCss = createRuntimeCss(ctx)
  const styleCompiler = createStaticStyleSetCompiler(ctx, runtimeCss)

  /**
   * Where a fixture path lives. Relative paths resolve against the project's working
   * directory, as they do everywhere else; nothing is written there — the bytes are an overlay
   * both the extractor and the compiler read instead of disk.
   */
  const pathOf = (filePath: string) => (isAbsolute(filePath) ? filePath : join(ctx.config.cwd, filePath))

  /**
   * The stylesheet pass's reading of a module, which is what gives a folded class a rule.
   * Runs against the overlay, so a later fold of the same path sees the same bytes.
   */
  const extract = (filePath: string, code: string) => {
    ctx.project.overlaySource(filePath, code)
    ctx.parseFile(filePath)
  }

  const compile = (
    code: string,
    filePath: string,
    reportSurvivors: boolean,
    maxRecipeStates?: number,
    compoundClasses?: boolean,
    inline?: boolean,
    solid?: boolean,
    keepsSideEffects?: (file: string) => boolean,
    exportBindings?: boolean,
    renders?: NativeRenderGraph,
    compoundNames?: ReadonlyMap<string, string>,
  ) => {
    const path = pathOf(filePath)
    extract(path, code)
    const [analysis] = ctx.compileModules([{ filename: path, source: code }], {
      references: reportSurvivors,
      compoundClasses,
      inline,
      exportBindings,
      solid,
      renders,
    })
    return foldSource({
      ctx,
      code,
      analysis: analysis!,
      filePath: path,
      styleCompiler,
      maxRecipeStates,
      reportSurvivors,
      compoundClasses,
      keepsSideEffects,
      compoundNames,
    })
  }

  const fold = (code: string, filePath = FILE_PATH, reportSurvivors = false): FoldResult =>
    compile(code, filePath, reportSurvivors)

  /** What `strict` would see: the fold with its output-based survivor check on. */
  const foldStrict = (code: string, filePath = FILE_PATH): FoldResult => fold(code, filePath, true)

  /**
   * Fold as a production build does, writing a compound class where only an element reads a string.
   * `keepsSideEffects` is what the plugin reads off each module's package, `renders` how many times a
   * page runs each function, which it reads off the project, and `compoundNames` the name each
   * compound goes by, which it reads off every module of it. @see FoldOptions.keepsSideEffects
   */
  const foldCompound = (
    code: string,
    filePath = FILE_PATH,
    {
      keepsSideEffects,
      renders,
      compoundNames,
    }: {
      keepsSideEffects?: (file: string) => boolean
      renders?: NativeRenderGraph
      compoundNames?: ReadonlyMap<string, string>
    } = {},
  ): FoldResult =>
    compile(
      code,
      filePath,
      false,
      undefined,
      true,
      undefined,
      undefined,
      keepsSideEffects,
      undefined,
      renders,
      compoundNames,
    )

  /**
   * Fold as a production build does, writing out the components that only style an element where
   * they are used, with compound classes unless `compoundClasses` is `false`. `solid` is what the
   * plugin passes where Solid compiles the JSX: `true` for every module, `false` for some.
   */
  const foldInline = (
    code: string,
    filePath = FILE_PATH,
    {
      compoundClasses = true,
      reportSurvivors = false,
      solid,
      exportBindings = true,
      renders,
    }: {
      compoundClasses?: boolean
      reportSurvivors?: boolean
      solid?: boolean
      exportBindings?: boolean
      renders?: NativeRenderGraph
    } = {},
  ) =>
    compile(
      code,
      filePath,
      reportSurvivors,
      undefined,
      compoundClasses,
      true,
      solid,
      undefined,
      exportBindings,
      renders,
    )

  /** Fold recipes to globally shared utility atoms, as the strict production compiler does. */
  const foldStyleSets = (code: string, filePath = FILE_PATH, maxRecipeStates?: number): FoldResult =>
    compile(code, filePath, false, maxRecipeStates)

  /**
   * Fold several times in a row, as the vite plugin does across a build.
   *
   * Kept as its own name because the tests using it are about state that outlives one module
   * — there is none now, since every analysis reads the project's current bytes, and those
   * tests pin that it stays that way.
   */
  const foldWithCache = fold

  /** Add the modules an entry imports before folding it. */
  const addFiles = (files: Record<string, string>) => {
    for (const [path, source] of Object.entries(files)) extract(pathOf(path), source)
  }

  /** CSS for everything parsed through this fixture so far. */
  const getCss = () => {
    const sheet = ctx.createSheet()
    ctx.appendParserCss(sheet)
    return ctx.getCss(sheet)
  }

  /** CSS backing the classes emitted by `foldStyleSets`. */
  const getStyleSetCss = () => {
    ctx.encoder.atomizeObservedRecipes()
    const sheet = ctx.createSheet()
    ctx.appendParserCss(sheet)
    return ctx.getCss(sheet)
  }

  return {
    ctx,
    fold,
    foldStrict,
    foldCompound,
    foldInline,
    foldStyleSets,
    foldWithCache,
    addFiles,
    getCss,
    getStyleSetCss,
    runtimeCss,
    pathOf,
  }
}

/**
 * The class names a folded call resolved to.
 *
 * A fold emits the attribute form (`c_red.300`); the stylesheet emits the escaped
 * selector form (`.c_red\.300`). `esc` is the forward transform the decoder applies,
 * so applying it here compares the two without needing a fragile inverse.
 */
export const selectorsFor = (className: string) =>
  className
    .split(' ')
    .filter(Boolean)
    .map((name) => `.${esc(name)}`)

export const foldCode = (code: string, userConfig?: Config) => createFoldFixture(userConfig).fold(code).code

/**
 * A Vue single-file component compiled as `@vitejs/plugin-vue` compiles it: for `build`, the
 * template inlined into `setup()`; for `dev`, a render function of its own beside the script.
 */
/** What these tests use of `@vue/compiler-sfc`, a dependency of `@bamboocss/plugin-vue`. */
interface VueSfcCompiler {
  parse(source: string, options: { filename: string }): { descriptor: { template: { content: string } | null } }
  compileScript(descriptor: unknown, options: Record<string, unknown>): { content: string; bindings?: unknown }
  compileTemplate(options: Record<string, unknown>): { code: string }
}

export const compileVueSfc = (source: string, mode: 'build' | 'dev', filename = '/app/src/Comp.vue') => {
  const vue = createRequire(join(dirname(fileURLToPath(import.meta.url)), '../../plugin-vue/package.json'))(
    '@vue/compiler-sfc',
  ) as VueSfcCompiler
  const { descriptor } = vue.parse(source, { filename })
  const inline = mode === 'build'
  const script = vue.compileScript(descriptor, {
    id: 'comp',
    inlineTemplate: inline,
    isProd: inline,
    genDefaultAs: '_sfc_main',
  })
  if (inline) return `${script.content}\nexport default _sfc_main\n`
  const template = vue.compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: 'comp',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  const render = template.code.replace('export function render', 'function _sfc_render')
  return `${script.content}\n${render}\n_sfc_main.render = _sfc_render\nexport default _sfc_main\n`
}
