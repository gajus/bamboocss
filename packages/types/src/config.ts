import type { Conditions, ExtendableConditions } from './conditions'
import type { BambooHooks } from './hooks'
import type { PatternConfig } from './pattern'
import type { Keys, LiteralUnion, PathIn, RequiredBy } from './shared'
import type { StaticCssOptions } from './static-css'
import type {
  ExtendableGlobalFontface,
  ExtendableGlobalStyleObject,
  GlobalFontface,
  GlobalStyleObject,
  SystemStyleObject,
} from './system-types'
import type { ExtendableTheme, Theme } from './theme'
import type { ExtendableUtilityConfig, UtilityConfig } from './utility'

/**
 * A `tsconfig.json` as the config loader reads it. Bamboo uses `baseUrl` and `paths`, to resolve
 * an import the way TypeScript does; any other compiler option is kept as it was written.
 *
 * Written out rather than imported from `pkg-types`: a project installing this package does not
 * get `pkg-types`, whose own type imports `typescript` besides.
 */
interface TSConfig {
  compilerOptions?: {
    baseUrl?: string
    paths?: Record<string, string[]>
    [option: string]: unknown
  }
  compileOnSave?: boolean
  exclude?: string[]
  extends?: string | string[]
  files?: string[]
  include?: string[]
  references?: { path: string }[]
  typeAcquisition?: {
    disableFilenameBasedTypeAcquisition?: boolean
    enable?: boolean
    exclude?: string[]
    include?: string[]
  }
}

// Exported by a declaration, not by `export interface`: shipped as a declaration file, this module
// would otherwise hold no export declaration and export every declaration in it, the private
// ones below included.
export type { TSConfig }

export type CascadeLayer = 'reset' | 'base' | 'tokens' | 'recipes' | 'utilities'

export type CascadeLayers = Record<CascadeLayer, string>

export interface Patterns {
  [pattern: string]: PatternConfig
}

/**
 * Everything emitted at the document level rather than against a class.
 *
 * These were four top-level keys — `globalCss`, `globalFontface`, `globalPositionTry` and
 * `globalVars`. Grouping them is not only tidier: `globalVars` was the one of the four that
 * `PresetCore` never listed, so it kept its `extend` wrapper in the *resolved* config while
 * its three siblings lost theirs. One key cannot disagree with itself that way.
 */
export interface GlobalCore {
  /**
   * The global styles for your project.
   */
  css: GlobalStyleObject
  /**
   * The global fontface for your project.
   */
  fontface?: GlobalFontface
  /**
   * The global custom position try fallback option
   */
  positionTry?: GlobalPositionTry
  /**
   * The css variables for your project.
   */
  vars?: GlobalVarsDefinition
}

interface ExtendableGlobal {
  css?: ExtendableGlobalStyleObject
  fontface?: ExtendableGlobalFontface
  positionTry?: ExtendableGlobalPositionTry
  vars?: ExtendableGlobalVars
}

export interface PresetCore {
  /**
   * The css selectors or media queries shortcuts.
   * @example `{ hover: "&:hover" }`
   */
  conditions: Conditions
  /**
   * Styles, fontfaces, position-try fallbacks and css variables emitted at the document level.
   */
  global: GlobalCore
  /**
   * Used to generate css utility classes for your project.
   */
  staticCss: StaticCssOptions
  /**
   * The theme configuration for your project.
   */
  theme: Theme
  /**
   * The css utility definitions.
   */
  utilities: UtilityConfig
  /**
   * Common styling or layout patterns for your project.
   */
  patterns: Record<string, PatternConfig>
}

interface ExtendablePatterns {
  [pattern: string]: PatternConfig | Patterns | undefined
  extend?: Patterns | undefined
}

interface ExtendableStaticCssOptions extends StaticCssOptions {
  extend?: StaticCssOptions | undefined
}

export type CssPropertySyntax =
  | '*'
  | '<length>'
  | '<number>'
  | '<percentage>'
  | '<length-percentage>'
  | '<color>'
  | '<image>'
  | '<url>'
  | '<integer>'
  | '<angle>'
  | '<time>'
  | '<resolution>'
  | '<transform-function>'
  | '<length> | <percentage>'

export interface CssPropertyDefinition {
  /**
   * Controls whether the custom property registration specified by @property inherits by default.
   * @see https://developer.mozilla.org/en-US/docs/Web/CSS/@property/inherits
   */
  inherits: boolean
  /**
   * Sets the initial value for the property.
   * @see https://developer.mozilla.org/en-US/docs/Web/CSS/@property/initial-value
   */
  initialValue?: string
  /**
   * Describes the allowable syntax for the property.
   * @see https://developer.mozilla.org/en-US/docs/Web/CSS/@property/syntax
   */
  syntax: LiteralUnion<CssPropertySyntax>
}

export interface GlobalVarsDefinition {
  [key: string]: string | CssPropertyDefinition
}

interface ExtendableGlobalVars {
  [key: string]: string | CssPropertyDefinition | GlobalVarsDefinition | undefined
  extend?: GlobalVarsDefinition
}

export interface GlobalPositionTry {
  [key: string]: SystemStyleObject
}

interface ExtendableGlobalPositionTry {
  [key: string]: SystemStyleObject | GlobalPositionTry | undefined
  extend?: GlobalPositionTry | undefined
}

export interface ExtendableOptions {
  /**
   * The css selectors or media queries shortcuts.
   * @example `{ hover: "&:hover" }`
   */
  conditions?: ExtendableConditions
  /**
   * Styles, fontfaces, position-try fallbacks and css variables emitted at the document level.
   */
  global?: ExtendableGlobal
  /**
   * Used to generate css utility classes for your project.
   */
  staticCss?: ExtendableStaticCssOptions
  /**
   * The theme configuration for your project.
   */
  theme?: ExtendableTheme
  /**
   * The css utility definitions.
   */
  utilities?: ExtendableUtilityConfig
  /**
   * Common styling or layout patterns for your project.
   */
  patterns?: ExtendablePatterns
}

export interface ImportMapInput {
  css?: string | string[]
  recipes?: string | string[]
  patterns?: string | string[]
  tokens?: string | string[]
}

export interface ImportMapOutput<T = string> {
  css: T[]
  recipe: T[]
  pattern: T[]
  tokens: T[]
}

type ImportMapOption = string | ImportMapInput

interface FileSystemOptions {
  /**
   * Whether to clean the output directory before generating the css.
   * @default false
   */
  clean?: boolean
  /**
   * The output directory.
   * @default 'styled-system'
   */
  outdir?: string
  /**
   * Allows you to customize the import paths for the generated outdir.
   * @default
   * ```js
   * {
   *    css: 'styled-system/css',
   *    recipes: 'styled-system/recipes',
   *    patterns: 'styled-system/patterns',
   *    tokens: 'styled-system/tokens',
   * }
   * ```
   */
  importMap?: ImportMapOption | Array<ImportMapOption>
  /**
   * List of files glob to watch for changes.
   * @default []
   */
  include?: string[]
  /**
   * List of files glob to ignore.
   * @default []
   */
  exclude?: string[]
  /**
   * List of globs or files that will trigger a config reload when changed.
   *
   * We automatically track the config file and (transitive) files imported by the config file as much as possible, but sometimes we might miss some.
   * Use this option as a workaround.
   */
  dependencies?: string[]
  /**
   * The current working directory.
   * @default 'process.cwd()'
   */
  cwd?: string
  /**
   * The log level for the built-in logger.
   * @default 'info'
   */
  logLevel?: 'debug' | 'info' | 'warn' | 'error' | 'silent'
  /**
   * Show only the log types matching this pattern, at debug level.
   *
   * Log types are namespaced — `vite:transform`, `tokens:unresolved`, `prune:tokens`,
   * `config` — so `'prune:*'` follows one subsystem without raising `logLevel` and
   * un-silencing everything else.
   *
   * The matcher already existed and was reachable only through the `BAMBOO_DEBUG`
   * environment variable, which put it out of reach of a checked-in config.
   *
   * @example 'vite:*, prune:tokens'
   */
  logFilter?: string
}

export interface PreflightOptions {
  /**
   * A selector the reset is confined to, so it does not style the whole document.
   */
  scope?: string
  /**
   * Where the scope is written. `parent` gives `.app table`, `element` gives `table.app`.
   * @default 'parent'
   */
  level?: 'element' | 'parent'
  /**
   * Whether to drop the parts of the reset that style elements your source never renders.
   *
   * Two thirds of the reset is bound to specific elements — 41 of them, covering `table`,
   * `pre`, `kbd`, `optgroup` and the rest of the long tail. The reset is a fixed size, so it
   * dominates a small stylesheet: a third of one sandbox's css here and four fifths of
   * another's, of which 13% and 34% respectively is for elements those projects never render.
   *
   * A selector list loses only the parts naming unrendered elements, so a rule shared between
   * `button` and `::file-selector-button` keeps the half that still applies. `html` and `body`
   * are never removed.
   *
   * Off by default, and it cannot be made safe by default. Unlike the token and keyframe
   * passes there is nothing to prove this against: an element rendered by a dependency's
   * component, by `dangerouslySetInnerHTML`, or by markdown is invisible to a scan of your own
   * source. What you get wrong is an element quietly losing its reset — no error, no warning.
   * Reach for it when you control the markup and have measured that it pays.
   *
   * The blind spot to check first is your own entry template. The scan reads `include`, and
   * `include` conventionally covers components rather than markup — a glob rooted at `./src`
   * does not match `index.html`, so an element appearing only there is dropped. Add the
   * template to `include` to cover it — the scan reads any file listed, not only ones the
   * parser understands, and reads it from disk rather than from the build's parsed copy, so
   * a single-file component's markup survives the transform to tsx.
   *
   * A scoped reset is handled: `preflight: { scope: '.app', prune: true }` writes `.app table`,
   * and the scope is stripped before an element is read out.
   *
   * @default false
   */
  prune?: boolean
}

interface CssgenOptions {
  /**
   * Whether to include css reset styles in the generated css, and how.
   *
   * `true` is shorthand for `{}` — on, with the defaults. `false` is the only form that means
   * off, so it has no object spelling.
   *
   * `prune` used to be `prune.preflight`, a second key of the same name one level away, so a
   * config could ask for a reset in one place and reshape it in another. It lives here because
   * everything it needs is here: pruning a scoped reset means stripping `scope` before an
   * element can be read out of a selector.
   *
   * @default false
   */
  preflight?: boolean | PreflightOptions
  /**
   * The namespace prefix for the generated css classes and css variables.
   * @default ''
   */
  prefix?: string | { cssVar?: string; className?: string }
  /**
   * The value separator used in the generated class names.
   * @default '_'
   */
  separator?: '_' | '=' | '-'
  /**
   * Whether to minify the generated css.
   *
   * Worth about 21% of the raw stylesheet and 5–7% gzipped on the example apps here. The
   * gzip figure is the smaller one because compression has already collapsed the indentation
   * before you get there — but unlike renaming what is emitted, it never comes out negative.
   *
   * Off by default so the stylesheet stays readable, and because Vite minifies css in its
   * production build anyway. Worth turning on for a build that does not, such as one setting
   * `build.cssMinify: false`.
   *
   * @default false
   */
  minify?: boolean
  /**
   * Whether the stylesheet carries the 🎋 in its `--made-with-bamboo` declaration on `:root`.
   *
   * `false` keeps the declaration and drops the emoji from its value. The declaration itself
   * stays because the Vite plugin recognises its stylesheet by that property once a bundler
   * has minified and merged it with other css.
   *
   * @default true
   */
  watermark?: boolean
  /**
   * What to drop from the generated stylesheet. See `PruneOptions`.
   */
  prune?: PruneOptions
  /**
   * The root selector for the css variables.
   * @default ':where(:root, :host)'
   */
  cssVarRoot?: string
  /**
   * Browserslist query to target specific browsers.
   * @see https://www.npmjs.com/package/browserslist
   */
  browserslist?: string[]
  /**
   * Layer mappings used in the generated css.
   * @default 'true'
   */
  layers?: Partial<CascadeLayers>
}

export type UnresolvedTokenSeverity = 'off' | 'warn' | 'error'

/** @see UserConfig.invalidDeclaration */
export type InvalidDeclarationSeverity = 'off' | 'warn' | 'error'

/** `'auto'` hashes in production and leaves names readable in development. */
export type HashSetting = boolean | 'auto'

interface CodegenOptions {
  /**
   * Whether to only emit the `tokens` directory
   * @default false
   */
  emitTokensOnly?: boolean
  /**
   * Whether to hash the generated class names / css variables.
   *
   * Class names are `'auto'` unless set: readable while you are looking at them, hashed when
   * nobody is. A readable name costs every server render that writes it. One holding any of
   * `& " ' < >` — a selector condition, a quoted value — sends the whole attribute through the
   * renderer's escaper, and the names are long: on the css-in-js benchmark's product grid, React
   * rendered readable names at 65% of plain React's speed and hashed ones as fast as plain React.
   * Their gzipped stylesheet is about 4% larger, since readable names repeat and hashes do not.
   *
   * The mode comes from the integration — the Vite plugin's dev server is development and
   * everything else is production — and is fixed for the life of a context, so the emitted CSS
   * and the compiled class literals cannot disagree about a name.
   *
   * Readable or hashed, a utility class starts with `_`, six characters coding the property and
   * conditions it sets, and `:` — `_AQSe3b:md:w_480px`, `_AQSe3b:h5u26` — which the runtime `cx`
   * reads to keep the last class of each. Recipe classes keep their names.
   *
   * `false` keeps class names readable in production too. Only markup written by hand needs that:
   * an HTML page, or a class `staticCss` emits for a name assembled at runtime, which spell a
   * utility's code as well. Variables are readable unless set, since hand-written CSS refers to
   * them by name.
   *
   * @default { className: 'auto', cssVar: false }
   */
  hash?: HashSetting | { cssVar?: HashSetting; className?: HashSetting }
  /**
   * Whether this context is serving a development build.
   *
   * Set by the integration rather than by a project — the Vite plugin's dev server is the only
   * thing that knows — and read by `hash: 'auto'`, which is what class names are unless set. It
   * is deliberately not a mode switch for anything else: a class name that differs between dev
   * and prod is one thing, and CSS that differs is another.
   *
   * @default false
   */
  dev?: boolean
  /**
   * Require every style value to be a token, so a raw CSS value has to be written `'[14px]'`.
   *
   * A design-system policy rather than a correctness check: it is how a team says "everything
   * goes through the theme", and the brackets are what make reaching outside it visible in the
   * source. On one otherwise-correct five-page app it reports 468 values, which is what makes
   * it a day-one decision.
   *
   * A *keyword* is not a raw value. `display: 'flex'` is the only way to say that, so it is
   * left alone — a distinction the type-level version of this could not draw, which is why it
   * did not narrow `display` at all and let `display: 'abc'` through with it.
   *
   * Reported by the build, graded by `validation`, and it is not what catches a misspelled
   * token — see `unresolvedToken`, which is on by default and needs no setting.
   *
   * @default false
   */
  strictValues?: boolean
  /**
   * Change generated typescript definitions to be more strict for built-in CSS properties to only allow valid CSS values.
   */
  strictPropertyValues?: boolean
  /**
   * Whether to update the .gitignore file.
   * @default 'true'
   */
  gitignore?: boolean
  /**
   * Whether to allow shorthand properties
   * @default 'true'
   */
  shorthands?: boolean
  /**
   * File extension for generated javascript files.
   * @default 'mjs'
   */
  outExtension?: 'mjs' | 'js'
  /**
   * Emit `.d.mts` declarations beside `.mjs`, and import them by their `.mjs` specifier.
   *
   * Off by default, which looks like the wrong default and is not. `moduleResolution:
   * bundler` — Vite, Next, and most of what consumes this — resolves a directory import
   * like `styled-system/css` by probing `index.ts`, `index.tsx`, `index.d.ts`, `index.js`.
   * That list has no `.d.mts` in it, so turning this on makes every such import fail with
   * `TS2307: Cannot find module`. It is for `node16`/`nodenext` consumers, who need the
   * extensions to agree and who import by full specifier anyway.
   *
   * So this is a real fork in resolution behaviour rather than a flag with a correct
   * setting, which is why it survived an attempt to delete it: making it unconditional
   * broke every bundler-mode project in this repo.
   *
   * Only meaningful when `outExtension` is `mjs`.
   *
   * @default false
   */
  forceConsistentTypeExtension?: boolean
}

interface PresetOptions {
  /**
   * The complete list of presets, in order. Reusable across a project or team.
   *
   * Authoritative: what you write is what is loaded. Import `defaultPresets` to keep the
   * defaults alongside your own.
   *
   * ```ts
   * import { defaultPresets } from '@bamboocss/dev/presets'
   * presets: [...defaultPresets, myPreset]
   * ```
   *
   * Leaving it unset loads `defaultPresets`. Setting it to `[]` loads nothing — which is
   * what the removed `eject: true` meant. Previously neither was true of a config that
   * merely *listed* a preset: doing so kept `@bamboocss/preset-base` and silently dropped
   * `@bamboocss/preset-bamboo`, so `presets` was neither additive nor replacing.
   */
  presets?: (string | Preset | Promise<Preset>)[]
}

/**
 * A named set of hooks.
 *
 * The name is the point. Hooks used to be registrable two ways — here, and as a bare
 * `hooks` key on the config — with the config's own set treated as a nameless plugin
 * appended last. That gave one mechanism two spellings and an ordering rule you had to
 * know, while every diagnostic about a hook had a name to print for one of them and not
 * the other. Your own hooks are now a plugin like any other, so ordering is just the order
 * of this array.
 */
export interface BambooPlugin {
  name: string
  hooks?: Partial<BambooHooks>
}

export interface PluginsOptions {
  plugins?: BambooPlugin[]
}

/**
 * What to drop from the generated stylesheet, and how to account for it.
 *
 * These were three top-level options — `pruneUnusedTokens`, `pruneUnusedKeyframes` and
 * `prunePreflight` — which disagreed with each other on all three of naming, default and
 * value type. Grouping them is what makes one default reading of "prune" possible.
 */
export interface PruneOptions {
  /**
   * Whether to drop token css variables nothing asks for.
   *
   * The token layer declares every token in the theme, and an app typically uses a small
   * fraction of them, so this is usually the largest single saving in render-blocking css.
   *
   * A variable is kept when the generated css references it, when a kept variable's own value
   * references it, or when javascript under `include` names it — a `token()` or `token.value()`
   * call, or a literal `var(--x)` written by hand. Paths are read through a constant or a
   * template literal the extractor can follow, not only from a literal spelled at the call.
   *
   * A path the build cannot follow falls back to keeping every declaration rather than
   * silently dropping one, because `token()` hands back a `var()` for every token and an
   * unreadable path could name any of them. `unresolvedPath` decides whether that fallback is
   * reported, and `keepTokens` replaces it with a bound you declare.
   *
   * A template literal is bounded rather than declined: `` token(`colors.${shade}`) `` cannot
   * say which token it wants, but it says which it *cannot*, so the `colors` category is kept
   * and nothing else. That covers the commonest dynamic read outright. What it does not cover
   * is a path with no static head — `token(key)`, `token('colors.' + shade)` — and there
   * `keepTokens` is the answer.
   *
   * A local binding named `token` is not the artifact and is not a reference: `token` is the
   * obvious name for a token *object*, and `items.map((token) => token.value)` reads a
   * parameter. Parameters, catch variables, function and class declarations, and a variable
   * destructured off one of those are all resolved rather than matched by spelling. Any other value
   * called `token`, as a credential is, counts only where it is called or comes from an import.
   *
   * Three things stay invisible: a token named by a path assembled from a value that only
   * exists at runtime, one referenced only from a stylesheet outside `include`, and one used
   * by a separate package consuming the output as design tokens. The scan reads `include`,
   * which scopes style extraction rather than everything that may import — so a script, a
   * config, or a sibling workspace package that calls `token()` is not covered, nor is a
   * binding renamed away from `token`, as in `const t = token`. Name them with `keepTokens`.
   *
   * A custom property declared by `global.css` or `global.vars` is not one of these cases:
   * the declaration ships whether or not anything in the stylesheet reads it, so whatever it
   * references is kept alongside it.
   *
   * What a `colorPalette` writes is pruned alike: a rule setting one defines a variable for every
   * shade, and those nothing reads go, with the tokens only they pointed at. `keepTokens` names
   * them as `colors.colorPalette.*`.
   *
   * This was three strategies — `'off' | 'reachable' | 'accounted'` — which conflated two
   * separate questions: how hard to try, and what to say when it fails. `'reachable'` answered
   * one cheap boolean ("does any javascript reach for a token") and threw away everything else
   * it had read, so a single `token()` call anywhere kept all 468 declarations of the default
   * preset. `'accounted'` did the work but was framed as an assertion, so it reported by
   * default and had to be asked for. Doing the work is now the default and saying so is
   * `unresolvedPath`; a file that never spells `token` is skipped, so the accounting costs
   * nothing where there is nothing to account for.
   *
   * @default true
   */
  tokens?: boolean
  /**
   * Token paths to keep whatever the build can see, as exact names or `*` patterns.
   *
   * ```ts
   * prune: { keepTokens: ['colors.*'] }
   * ```
   *
   * This is the bound the build could not infer, written by hand. It exists because the
   * fallback is otherwise total: **one** reference the accounting cannot follow keeps every
   * declaration in the project, so a codebase with a single `token(key)` in it gets the same
   * stylesheet as one that never prunes — and the codebases that reach for `token()` most are
   * exactly the ones that end up there. Naming the category those dynamic reads land in is a
   * far smaller answer than keeping everything, and it is the same answer the build already
   * derives for itself from a template literal's static head.
   *
   * So this does two things: it keeps what it matches, and it stands in for what could not be
   * followed, in place of the blanket keep. Saying `keepTokens: ['colors.*']` is saying *the
   * reads you cannot follow land in `colors`* — an assertion about your own code, which is why
   * nothing infers it for you. Under `unresolvedPath: 'warn'` the declines are still printed, so
   * you can see what you are covering; `'error'` fails, because asserting every path resolves and
   * declaring a bound for the ones that do not are contradictory requests.
   *
   * With nothing to stand in for it is additive only, naming a token nothing in the stylesheet
   * references and no javascript here reads — one consumed by a sibling package, or by css
   * outside `include`. It is inert under `tokens: false`, which keeps everything already.
   *
   * Patterns match the dotted token *path*, anchored and case-sensitively, with `*` standing
   * for any run of characters and a leading `!` excluding. `colors.*` keeps every colour,
   * `colors.brand.*` one palette, `colors.red.300` one token, `['colors.*', '!colors.legacy.*']`
   * every colour but one palette.
   *
   * The path, not the css variable: a token is `fontSizes.3xl` and its declaration is
   * `--font-sizes-3xl`, so `font-sizes.*` — the natural thing to write after reading
   * the stylesheet — matches nothing at all. A pattern matching no token is reported, and names
   * the spelling that would have worked, because keeping nothing is otherwise silent in a build
   * whose whole job here is dropping things.
   *
   * This replaces `staticCss` as the way to keep a category alive. `staticCss` emits utility
   * *classes* — keeping the colours meant shipping a rule per colour to hold the declarations
   * up, which is a larger stylesheet than the pruning saved.
   */
  keepTokens?: string[]
  /**
   * What to do about a token path the build cannot follow.
   *
   * A path spelled at the call resolves; one assembled at runtime does not. An unfollowable
   * path is what forces the keep set back onto every declaration — unless `keepTokens` names
   * the bound — so this decides whether that happens quietly, loudly, or not at all.
   *
   * - `off` falls back and says nothing.
   * - `warn` falls back and reports what it could not follow.
   * - `error` fails the build, so the fallback can never ship unnoticed.
   *
   * The keeps are identical across all three: this decides how loudly, and nothing else.
   *
   * It defaults to `off` because pruning is an inference the build makes on its own rather
   * than a claim you asked it to check, and a default that reports has to be right about
   * every project or it is just noise. Reach for `warn` when the token layer is larger than
   * you expect — it names what is holding the keep set open — and `error` to assert that it
   * never falls back at all.
   *
   * Inert under `tokens: false`, which keeps everything and runs no accounting pass.
   *
   * `error` and `keepTokens` do not combine: one asserts every path resolves, the other
   * declares where the ones that do not will land. A project that cannot make the first
   * assertion wants `warn`, which still prints every reference being covered.
   *
   * Named for what it checks rather than `strict`, which already means something unrelated
   * here: `strictValues` asks for every value to be a token, `strictPropertyValues` narrows
   * generated *typescript*, and neither implies nor is implied by this.
   *
   * @default 'off'
   */
  unresolvedPath?: 'off' | 'warn' | 'error'
  /**
   * Drop an `@property` registration the finished stylesheet neither declares nor reads.
   *
   * A preset registers what its utilities compose — filters, gradients, transforms,
   * transitions — and ships the whole set regardless of what the app draws, so an app using
   * none of them carries all of it for nothing.
   *
   * Its own flag rather than a side effect of `tokens`, which is what it used to be: the
   * registrations were dropped even under the old `tokens: false`, so an option documented
   * as keeping every token declaration quietly removed something else. These are not tokens
   * — nothing hands one to javascript and none appear in the `token()` surface — so the
   * reachability problem that makes `tokens` cautious does not apply to them.
   *
   * Registrations declared through `global.vars` are yours and are never removed.
   *
   * @default true
   */
  propertyRegistrations?: boolean
  /**
   * Drop `@keyframes` rules nothing can reach.
   *
   * A preset declares every animation it offers and an app uses a handful, so the rest
   * are dead weight in the stylesheet that blocks first paint. Only keyframes the theme
   * declares are ever removed — one emitted by `global.css` is left alone.
   *
   * A name is kept when any declaration in the generated css names it, when a token
   * declaration that *survives* `tokens` names it, and when it appears anywhere under
   * `include` — which covers an animation assembled at runtime or applied through an inline
   * `style` rather than through bamboo. That textual fallback is deliberately
   * over-inclusive: keeping an unused keyframe costs bytes, dropping a used one breaks the
   * animation.
   *
   * The middle one is why this cannot be read off the stylesheet alone. `--animations-drawer:
   * slide-in-right 400ms` reaches its keyframe only if something reaches the property, and a
   * property can be reached from outside the css entirely — a `token()` call, a `keepTokens`
   * pattern, a theme, a `globalCss` export. Those are exactly the tokens `tokens` keeps, so
   * this defers to that pass rather than asking again: a keyframe is dropped only when the
   * declarations naming it were dropped too. Under `tokens: false` nothing is removable, so
   * every keyframe a declaration names is kept.
   *
   * @default true
   */
  keyframes?: boolean
}

export interface Config
  extends ExtendableOptions, CssgenOptions, CodegenOptions, FileSystemOptions, PresetOptions, PluginsOptions {
  /**
   * What to do when the config does not validate.
   *
   * - `off` performs no validation.
   * - `warn` logs what failed.
   * - `error` throws.
   *
   * This grades opinions about a config that still builds. Two checks are not that, run
   * ahead of it, and answer to nothing here: a retired token spelling, which is output that
   * is already broken; and an option that has been removed, which is proof the config
   * predates the version reading it. Both throw at any setting, including `off`.
   *
   * A removed option throws rather than warns because a warning is not a signal anything
   * acts on. Removals ship in minor versions, so a warning is what an automated dependency
   * upgrade merges without a person reading it — while the option itself is silent in every
   * other way, reverting to the default and taking the assertion it asked for with it. An
   * unknown key is a different case and still tolerated: it may be forward-compatible, a
   * setting for a version not installed yet. A *removed* key can only be backward.
   *
   * @default 'warn'
   */
  validation?: 'off' | 'warn' | 'error'

  /**
   * What to do about a style value shaped like a token path that resolves to no token.
   *
   * - `off` says nothing.
   * - `warn` logs each one as it is transformed.
   * - `error` fails the build, listing every one it found.
   *
   * Every branch of the resolver ends in `|| value`, so an unknown path is emitted as
   * written: `background: 'accent.default'` ships as `background: accent.default`. That
   * parses, so nothing downstream objects and the stylesheet is valid — the browser drops the
   * declaration at compute time and the style is simply absent. It surfaces as "this colour
   * never applied", a long way from the typo that caused it, and a build carrying one warns
   * identically on every run until somebody happens to read the log.
   *
   * `warn` is the default because the test is a *shape*: a dotted value against the set of
   * values the property enumerates. That is right about a mistyped token and cannot be sure
   * about a literal, so escalating it is a choice a project makes once it knows its own
   * source is clean. `[accent.default]` marks a value as literal and is never reported.
   *
   * Not to be confused with {@link PruneOptions.unresolvedPath}, which is about a `token()`
   * *call* whose path the prune scan cannot follow statically — a question about pruning
   * coverage, asked of a token that usually exists. This one is about a token that does not.
   *
   * A binding that does not exist is not graded here and always throws: that is read off an
   * entrypoint's own export list rather than inferred, so there is no setting under which it
   * is what someone meant.
   *
   * Two halves, graded apart, because they are not equally certain.
   *
   * A property that draws from a token category — `color` from `colors`, `top` from `spacing` —
   * makes a name that is not a token bamboo's own bookkeeping, and there is no third party to be
   * wrong about it. That half defaults to `'error'`.
   *
   * Everywhere else the judge is the CSS grammar, whose data lags the spec: `containerType:
   * 'scroll-state'` is valid CSS that the grammar has not caught up with. Sweeping every keyword
   * csstype enumerates through it found 8 such disagreements in 10,128 pairs — 0.08%, and all 8
   * on properties with no token category. That half defaults to `'warn'`, so a build is never
   * failed by how fresh a grammar is.
   *
   * A `token()` reference inside a value is the token half too: `border: '1px solid token(colors.nope)'`
   * reaches the stylesheet as text rather than a variable, so the declaration never takes a token's
   * value, and where the property accepts a name — a custom property, `font-family` — nothing else
   * objects to it.
   *
   * So is a `token()` or `token.value()` call naming no token. It returns `undefined`, and the build
   * reads it the same way, so `css({ color: token('colors.nope') })` drops `color` with nothing in the
   * stylesheet to show for it.
   *
   * A single severity applies to both.
   *
   * @default { token: 'error', grammar: 'warn' }
   */
  unresolvedToken?: UnresolvedTokenSeverity | { token?: UnresolvedTokenSeverity; grammar?: UnresolvedTokenSeverity }

  /**
   * What to do about a declaration in the emitted stylesheet that is not valid CSS for its
   * property.
   *
   * - `off` says nothing.
   * - `warn` logs each one, once, the first time a sheet is emitted with it.
   * - `error` fails the build, listing every one the sheet holds.
   *
   * Asked of the finished sheet rather than of the styles that built it, so it sees what a
   * utility transform, a mixin, a config recipe, the `[…]` escape hatch and the preset's own
   * reset actually emitted. `bgLinear: '65deg'` reaches the sheet as `background-image: 65deg`
   * and `width: '[10px 20px]'` as `width: 10px 20px`; both parse, so the stylesheet is valid
   * and nothing downstream objects, and the browser drops the declaration at compute time.
   *
   * A value that reads a variable — `var()`, `env()`, `attr()`, `if()` — is not checked,
   * because the grammar cannot see what will be substituted; in a token-backed sheet that is
   * most declarations. A property the grammar has never heard of is not reported either. Only
   * a value the grammar knows and rejects is.
   *
   * `warn` is the default because the judge is the CSS grammar, whose data lags the spec:
   * `display: 'masonry'` and `containerType: 'scroll-state'` are valid CSS it has not caught
   * up with. Escalate once the sheet is known to be clean.
   *
   * A value naming a token that does not exist belongs to {@link unresolvedToken}, whatever
   * that is set to, and is never reported here.
   *
   * @default 'warn'
   */
  invalidDeclaration?: InvalidDeclarationSeverity
}

export interface Preset extends ExtendableOptions, PresetOptions {
  name: string
}

export interface UserConfig
  extends Partial<PresetCore>, RequiredBy<Omit<Config, keyof PresetCore>, 'outdir' | 'cwd' | 'include'> {}

export interface PathMapping {
  pattern: RegExp
  paths: string[]
}

export interface ConfigTsOptions {
  baseUrl?: string | undefined
  pathMappings: PathMapping[]
}

export interface LoadTsConfigResult {
  tsconfig?: TSConfig
  tsOptions?: ConfigTsOptions
  tsconfigFile?: string
}

export interface LoadConfigResult extends LoadTsConfigResult {
  /** Config path */
  path: string
  config: UserConfig
  serialized: string
  deserialize: () => Config
  dependencies: string[]
  hooks: Partial<BambooHooks>
}

export interface HashOptions {
  tokens: boolean | undefined
  className: boolean | undefined
}

export interface PrefixOptions {
  tokens: string | undefined
  className: string | undefined
}

type ReqConf = Required<UserConfig>

export type ConfigPath = Exclude<
  | Exclude<NonNullable<Keys<ReqConf>>, 'theme' | 'global' | 'prune'>
  | PathIn<ReqConf, 'theme'>
  | PathIn<ReqConf, 'global'>
  | PathIn<ReqConf, 'prune'>
  | PathIn<ReqConf, 'patterns'>
  | PathIn<ReqConf, 'staticCss'>
  | (string & {}),
  undefined
>
