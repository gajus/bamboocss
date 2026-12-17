import { logger } from '@bamboocss/logger'
import {
  BambooError,
  compact,
  FALLBACK_SEPARATOR,
  getArbitraryValue,
  hypenateProperty,
  isFallbackCall,
  isFunction,
  isString,
  mapToJson,
  memo,
  mergeDeclarationValue,
  parseFallbackValue,
  toHash,
  withoutImportant,
  withoutSpace,
} from '@bamboocss/shared'
import type { TokenDictionary } from '@bamboocss/token-dictionary'
// css-tree's prebuilt bundle rather than its package entry: the same release with the same
// exports, in one file instead of a module graph, so a process that builds CSS loads it in
// about a third of the time (8 ms against 27 ms). Only core reads css-tree at runtime, so nothing
// else in a build loads the entry anyway.
import { lexer } from 'css-tree/dist/csstree.esm'
import type {
  AnyFunction,
  CssKeyframes,
  CssPropertyDefinition,
  Dict,
  PropertyConfig,
  PropertyTransform,
  TokenDataTypes,
  TransformArgs,
  InvalidDeclarationSeverity,
  UnresolvedTokenSeverity,
  UtilityConfig,
} from '@bamboocss/types'
import { canonicalValue } from './canonical-value'
import type { TransformResult } from './types'
import { colorMix } from './color-mix'
import { withCssUnit } from './stringify'

/**
 * A value shaped like a name rather than like CSS: `red.300`, `navH`, `flex`.
 *
 * Dot-separated segments, the first starting with a letter and the rest with a letter or digit,
 * and the dots are optional. `0.5`, `1.5rem`, `#fff`, `1px solid red` and `rgb(0 0 0)` all fail
 * it, which is what keeps a raw CSS value out of the check below — nothing here is about
 * rejecting raw values.
 *
 * The dots were mandatory until the check learned to read the CSS grammar. That made
 * `color: 'mutedd'` — the single typo this whole diagnostic is sold on — invisible to the build,
 * because with only the token names to compare against there was no way to tell it from
 * `display: 'flex'`.
 */
const IDENTIFIER = /^[a-zA-Z][\w-]*(?:\.[a-zA-Z0-9][\w-]*)*$/

/**
 * The same shape with `/` admitted between segments — how composition values are spelled.
 *
 * `mixin: 'text-ol/regular'` is a membership question against a closed vocabulary, exactly
 * like a token path, but the identifier gate above rejects the slash before the enumeration
 * is ever consulted — so a misspelled member of a slashed vocabulary was the one unresolved
 * shape that never warned, and surfaced only as a stylesheet with no rule for a class the
 * compiled output still names.
 */
const SLASHED_IDENTIFIER = /^[a-zA-Z][\w-]*(?:[/.][a-zA-Z0-9][\w-]*)*$/

/**
 * Keywords side by side, `center top`, or listed, `opacity, transform` — each one a keyword as
 * `flex` is. No dots: a token path is not resolved inside a value of several parts.
 */
const KEYWORDS = /^[a-zA-Z][\w-]*(?:(?:\s*,\s*|\s+)[a-zA-Z][\w-]*)+$/

/** @see `Utility.matchesCssGrammar` — lowercased, because a CSS keyword is case-insensitive. */
const DEPRECATED_SYSTEM_COLORS = new Set(
  (
    'ActiveBorder,ActiveCaption,AppWorkspace,Background,ButtonHighlight,ButtonShadow,CaptionText,' +
    'InactiveBorder,InactiveCaption,InactiveCaptionText,InfoBackground,InfoText,Menu,MenuText,Scrollbar,' +
    'ThreeDDarkShadow,ThreeDFace,ThreeDHighlight,ThreeDLightShadow,ThreeDShadow,Window,WindowFrame,WindowText'
  )
    .toLowerCase()
    .split(','),
)

/**
 * CSS-wide keywords newer than the lexer's grammar. Each is the whole value of every property,
 * as `inherit` and `revert-layer` are, so a value that is one matches whatever the property.
 *
 * `revert-rule` (CSS Cascade 5) is in every engine as of 2026, and css-tree 3.2.1, the latest,
 * knows the other five. Read as an unknown keyword it failed the build on a token-backed
 * property — `color: 'revert-rule'` as a missing `colors` token — and warned on the rest, the
 * `[revert-rule]` escape included.
 *
 * @see `Utility.matchesCssGrammar` — lowercased, as above.
 */
const CSS_WIDE_KEYWORDS_LEXER_LACKS = new Set(['revert-rule'])

/** A style value shaped like a token path that names no token. */
export interface UnresolvedTokenRef {
  /** The property, with any shorthand resolved. */
  prop: string
  /** The token path the value names, with `!important` and a `/opacity` modifier stripped. */
  value: string
  /** The token category the property draws from, when it draws from exactly one. */
  category?: string
  /**
   * Which half of the check found it, and therefore how certain it is.
   *
   * `token` — the property draws from a token category, or the value is a dotted path. Bamboo's
   * own bookkeeping says this name is not one of its own, and nothing else is consulted.
   *
   * `grammar` — a bare name on a property with no token category, rejected by the css grammar.
   * Right almost always, and dependent on how fresh that grammar's data is.
   */
  kind: 'token' | 'grammar'
  /**
   * The categories that do declare this name, where the mistake is a value on the wrong shelf.
   *
   * `top: 'navH'` against a theme declaring `navH` under `sizes` is the shape this exists for,
   * and it is the thing a type error structurally cannot say.
   */
  declaredIn?: string[]
  /**
   * A `token(path)` reference inside the value rather than a bare value naming a token. `value`
   * is then the path the reference names, category included, and the finding is always `token`:
   * the author said it was one.
   */
  reference?: true
  /** For a reference, the paths that do resolve one slip away: the category left out or misspelled. */
  suggestions?: string[]
}

/**
 * A `token()` or `token.value()` call naming no token.
 *
 * Not an `UnresolvedTokenRef`, which is a value judged against the property holding it. A call is
 * asked for a path alone, whatever reads its result — a style, a `style` attribute, a chart's
 * options — and for a path naming nothing it returns `undefined`.
 */
export interface UnresolvedTokenCall {
  /** The path the call names, as written. */
  path: string
  /** `token()` returns the token's variable, `token.value()` its value. */
  method: 'token' | 'token.value'
  /** The paths that do resolve one slip away: the category left out or misspelled. */
  suggestions?: string[]
  /** A colour that resolves, written with an opacity: `colors.red.300/50`. */
  opacity?: true
}

const NO_FINDINGS: ReadonlyArray<[string, UnresolvedTokenRef]> = []

export interface UtilityOptions {
  config?: UtilityConfig
  tokens: TokenDictionary
  separator?: string
  prefix?: string
  shorthands?: boolean
  strictValues?: boolean
  keyframes?: CssKeyframes
  containerNames?: string[]
  unresolvedToken?: UnresolvedTokenSeverity | { token?: UnresolvedTokenSeverity; grammar?: UnresolvedTokenSeverity }
  invalidDeclaration?: InvalidDeclarationSeverity
}

/** A zero in a length unit, or with none: the value a scale's `0` names. A `0%` is not one. */
const ZERO_LENGTH =
  /^[+-]?(?:0+(?:\.0*)?|\.0+)(?:px|r?em|ch|ex|r?lh|v[whib]|vmin|vmax|[sld]v[whib]|cm|mm|q|in|pt|pc)?$/i

/** Transparent black, which `transparent` is, in a colour's other spellings. */
const TRANSPARENT =
  /^(?:transparent|#0000(?:0000)?|rgba?\(\s*0(?:\s*,\s*|\s+)0(?:\s*,\s*|\s+)0\s*(?:,|\/)\s*(?:0+(?:\.0*)?|\.0+)%?\s*\))$/i

/**
 * Whether a token's name, as a value is written, spells the token's value: the same text, or a zero
 * length named `0`, or transparent black named `transparent`. @see Utility.getPropertyRawValue
 */
const spellsValue = (name: string, value: string) => {
  if (name === value) return true
  if (name === '0') return ZERO_LENGTH.test(value)
  if (name === 'transparent') return TRANSPARENT.test(value)
  return false
}

/**
 * Per dictionary, the value each token that is only an alias resolves to, by the reference the
 * lookups write for it. @see Utility.getPropertyRawValue
 *
 * Built once, beside the dictionary rather than on the `Utility`: a field more on an object every
 * style lookup reads slowed the lookups that never reach this, and deciding per lookup cost each
 * style created about 4% on a wildcard `staticCss`.
 */
const aliasValues = new WeakMap<TokenDictionary, Map<string, { name: string; value: string }>>()

const aliasValuesOf = (tokens: TokenDictionary) => {
  let aliases = aliasValues.get(tokens)
  if (aliases !== undefined) return aliases
  // A variable some token declares under a condition or for a theme, where it has another value.
  const conditional = new Set<string>()
  for (const token of tokens.allTokens) {
    const { condition, theme, var: declared } = token.extensions
    if (theme || (condition !== undefined && condition !== 'base')) conditional.add(declared)
  }
  aliases = new Map()
  for (const token of tokens.allTokens) {
    const { condition, isNegative, isVirtual, theme, prop, var: declared, varRef } = token.extensions
    if (isNegative || isVirtual || theme || (condition !== undefined && condition !== 'base')) continue
    if (prop === undefined || varRef === undefined || conditional.has(declared)) continue
    const value = String(token.value)
    if (spellsValue(prop, value)) aliases.set(varRef, { name: prop, value })
  }
  aliasValues.set(tokens, aliases)
  return aliases
}

export class Utility {
  /**
   * The token map or dictionary of tokens
   */
  tokens: TokenDictionary

  /**
   * [cache] The map of property names to their resolved class names
   */
  classNames = new Map<string, string>()

  /**
   * [cache] The map of the property to their resolved styless
   */
  styles = new Map<string, Dict>()

  /**
   * Map of shorthand properties to their longhand properties
   */
  shorthands = new Map<string, string>()

  /**
   * The map of possible values for each property
   */
  types = new Map<string, Set<string>>()

  /**
   * The utility config
   */
  config: UtilityConfig = {}

  /**
   * The map of property names to their transform functions
   */
  private transforms = new Map<string, PropertyTransform>()

  /**
   * The map of property names to their config
   */
  private configs = new Map<string, PropertyConfig>()

  /**
   * The map of deprecated properties
   */
  private deprecated = new Set<string>()

  /**
   * The custom properties the configured utilities compose, registered with `@property`.
   *
   * Insertion-ordered, so the emitted rules follow the order the utilities declared them
   * rather than an object's key order — the CSS is stable across builds either way, but a
   * diff that tracks the source reads far better.
   */
  customProperties = new Map<string, CssPropertyDefinition>()

  separator = '_'

  prefix = ''

  /** @see UserConfig.strictValues */
  strictValues = false

  /**
   * @see UserConfig.unresolvedToken — resolved per half, once, so nothing below has to know the
   * setting has two shapes.
   */
  unresolvedToken: { token: UnresolvedTokenSeverity; grammar: UnresolvedTokenSeverity } = {
    token: 'error',
    grammar: 'warn',
  }

  /** @see UserConfig.invalidDeclaration */
  invalidDeclaration: InvalidDeclarationSeverity = 'warn'

  constructor(private options: UtilityOptions) {
    const {
      tokens,
      config = {},
      separator,
      prefix,
      shorthands,
      strictValues,
      unresolvedToken,
      invalidDeclaration,
    } = options

    if (unresolvedToken) {
      this.unresolvedToken = isString(unresolvedToken)
        ? { token: unresolvedToken, grammar: unresolvedToken }
        : { token: unresolvedToken.token ?? 'error', grammar: unresolvedToken.grammar ?? 'warn' }
    }

    if (invalidDeclaration) this.invalidDeclaration = invalidDeclaration

    this.tokens = tokens
    this.config = this.normalizeConfig(config)

    if (separator) {
      this.separator = separator
    }

    if (prefix) {
      this.prefix = prefix
    }

    if (strictValues) {
      this.strictValues = strictValues
    }

    if (shorthands) {
      this.assignShorthands()
    }

    this.assignColorPaletteProperty()

    this.assignProperties()
    this.assignPropertyTypes()
  }

  defaultHashFn = toHash

  /**
   * Kept a pure, self-contained expression: `generateCva` and `generateRecipe` serialize this
   * function into the styled-system runtime with `${utility.toHash}`, so anything it closes
   * over would be a free variable in the browser. That is why the collision check below is a
   * separate method rather than a guard in here.
   */
  toHash = (path: string[], hashFn: (str: string) => string): string => hashFn(path.join(':'))

  /** Hashed class name -> the identity that claimed it. Only populated under `hash.className`. */
  private hashedClassNames = new Map<string, string>()

  /**
   * Hand out a hashed class name, refusing to give the same one to two different declarations.
   *
   * `toHash` is a 32-bit hash rendered into letters, so distinct declarations can land on the
   * same name. Nothing noticed: the sheet emitted two rules under one selector and every
   * element carrying it got a declaration it never asked for — `width: 114360px` and
   * `transition: 192009px` both resolve to `.bRzHLW`. Silent, and undiagnosable from the
   * symptom, which is a component styled with a property that appears nowhere in its source.
   *
   * The odds are per build and grow with the square of the atom count: negligible for a small
   * project, around one in twenty at 20,000 atoms, one in four at 50,000. Rare enough to have
   * never been reported, common enough to be someone's afternoon.
   *
   * So it fails the build instead, which is what this codebase does everywhere else a name is
   * derived twice and the two only meet in the DOM — see `checkNamingAgreement`, whose reason
   * is the same one: failing now costs a build, not failing ships the wrong styles.
   *
   * Only reachable with `hash.className` on. Readable names carry the declaration that made
   * them, so they are unique by construction.
   */
  claimHashedClassName = (identity: string, className: string) => {
    const claimed = this.hashedClassNames.get(className)

    if (claimed === undefined) {
      this.hashedClassNames.set(className, identity)
    } else if (claimed !== identity) {
      throw new BambooError(
        'HASH_COLLISION',
        `Two different declarations hash to the same class name \`${className}\`:\n` +
          `  ${claimed}\n  ${identity}\n` +
          `Emitting both would give every element carrying that class a declaration it did not ask for.`,
        {
          hint:
            'A rare accident of the hash, not a mistake in your styles. Changing either value ' +
            'moves one of them off it. `prefix` will not: it is applied after hashing, so both ' +
            'names carry it and both still collide.',
        },
      )
    }

    return className
  }

  /** Merge key code -> the property and conditions that claimed it. */
  private atomKeyCodes = new Map<string, string>()

  /**
   * Hand out the code a mergeable atom's name carries for its property and conditions, refusing to
   * give one code to two of them.
   *
   * `cx` keeps the last class per code, so two keys sharing one would let a class setting one
   * property drop a class setting another: a component losing its width to a class that sets its
   * colour. Thirty-six bits make that about a 1 in 34,000 chance at 2,000 keys, and none of the keys
   * a project writes without nesting conditions or defining its own collide at all
   * (`ATOM_KEY_LENGTH`). It fails the build saying which two collided rather than shipping either.
   */
  claimAtomKeyCode = (key: string, code: string) => {
    const claimed = this.atomKeyCodes.get(code)

    if (claimed === undefined) {
      this.atomKeyCodes.set(code, key)
    } else if (claimed !== key) {
      throw new BambooError(
        'HASH_COLLISION',
        `Two different property-and-condition pairs hash to the same merge code \`${code}\`:\n` +
          `  ${claimed}\n  ${key}\n` +
          `\`cx\` would let a class setting one drop a class setting the other.`,
        {
          hint:
            'A rare accident of the hash, not a mistake in your styles: please report it with the two lines ' +
            'above. Until a fix ships, writing either under an equivalent condition avoids it.',
        },
      )
    }

    return code
  }

  private normalizeConfig(config: UtilityConfig) {
    return Object.fromEntries(
      Object.entries(config).map(([property, propertyConfig]) => {
        return [property, this.normalize(propertyConfig)]
      }),
    )
  }

  private assignDeprecated = (property: string, config: PropertyConfig) => {
    if (!config.deprecated) return
    this.deprecated.add(property)
    if (isString(config.shorthand)) this.deprecated.add(config.shorthand)
    if (Array.isArray(config.shorthand)) {
      config.shorthand.forEach((shorthand) => this.deprecated.add(shorthand))
    }
  }

  register = (property: string, config: PropertyConfig) => {
    this.config[property] = this.normalize(config)
    this.assignProperty(property, config)
    this.assignPropertyType(property, config)
  }

  private assignShorthands = () => {
    for (const [property, config] of Object.entries(this.config)) {
      const { shorthand } = config ?? {}

      if (!shorthand) continue

      const values = Array.isArray(shorthand) ? shorthand : [shorthand]
      values.forEach((shorthandName) => {
        this.shorthands.set(shorthandName, property)
      })
    }
  }

  private assignColorPaletteProperty = () => {
    if (!this.tokens.view.colorPalettes.size) return

    const values = mapToJson(this.tokens.view.colorPalettes) as Record<string, any>
    this.config.colorPalette = {
      values: Object.keys(values),
      transform(value) {
        return values[value]
      },
    }
  }

  resolveShorthand = (prop: string) => {
    return this.shorthands.get(prop) ?? prop
  }

  public get hasShorthand() {
    return this.shorthands.size > 0
  }

  /**
   * How a shorthand and the property it stands for merge, written in one object: as two
   * declarations of one rule, so `{ bg: 'red!', background: 'blue' }` keeps the important red.
   * Read by `normalizeStyleObject` wherever the build names classes or writes the stylesheet.
   */
  mergeDeclarationValue = mergeDeclarationValue

  public get isEmpty() {
    return Object.keys(this.config).length === 0
  }

  public entries = () => {
    const value = Object.entries(this.config)
      .filter(([, value]) => !!value?.className)
      .map(([key, value]) => [key, value!.className])

    return value as [string, string][]
  }

  private getPropKey = (prop: string, value: string) => {
    return `(${prop} = ${value})`
  }

  private hash = (prop: string, value: string) => {
    // mb_40px, or mb=50px
    return `${prop}${this.separator}${value}`
  }

  /**
   * Get all the possible values for the defined property
   */
  public getPropertyValues = (config: PropertyConfig, resolveFn?: (key: string) => string) => {
    const { values } = config

    // convert `theme('spacing') => Tokens["spacing"]` to avoid too much type values
    const fn = (key: string) => {
      // skip empty values
      const categoryValues = this.getTokenCategoryValues(key)
      if (!categoryValues) return

      const prop = resolveFn?.(key)
      if (!prop) return

      return { [prop]: categoryValues }
    }

    if (isString(values)) {
      return fn?.(values) ?? this.tokens.view.getCategoryValues(values) ?? {}
    }

    if (Array.isArray(values)) {
      return values.reduce<Dict<string>>((result, value) => {
        result[value] = value
        return result
      }, {})
    }

    if (isFunction(values)) {
      return values(resolveFn ? fn : this.getTokenCategoryValues.bind(this))
    }

    return values
  }

  /**
   * The value a property's lookup gives `value`, with a reference to a token that is only an alias
   * replaced by the token's value.
   *
   * `padding: '0'` compiled to `var(--spacing-0)`, and the stylesheet declared the variable for it,
   * because `0` names a spacing token. A token whose value is what its name says — `spacing.0` is
   * `0rem`, `borders.none` is `none`, `colors.transparent` is `rgb(0 0 0 / 0)` — and that no
   * condition or theme gives another value can only ever be that, so the reference bought nothing
   * and cost every element it styles a substitution: 3% of the CSS-in-JS benchmark's stylesheet
   * bytes across its pages. The token's value is written rather than its name, being exactly what
   * the reference resolved to, so it is valid wherever that was: a `0rem` inside a utility's
   * `calc()`, where a bare `0` is not.
   *
   * A token its name does not spell keeps its reference — `padding: '4'` is `spacing.4`, and
   * `lineHeight: 'none'` is `1` — and so does one a condition or a theme gives another value,
   * whose reference is how that value applies. A reference written as one, `token(spacing.0)`,
   * does not come through here.
   */
  getPropertyRawValue(config: PropertyConfig, value: string) {
    const raw = this.lookupPropertyValue(config, value)
    const alias = typeof raw === 'string' ? aliasValuesOf(this.tokens).get(raw) : undefined
    // The value written is the token's name, not a reference to it, which asks for the token.
    return alias !== undefined && alias.name === String(value) ? alias.value : raw
  }

  private lookupPropertyValue(config: PropertyConfig, value: string) {
    const { values } = config
    if (!values) return value

    if (isString(values)) {
      return this.tokens.view.valuesByCategory.get(values as keyof TokenDataTypes)?.get(String(value)) || value
    }

    if (Array.isArray(values)) {
      return value
    }

    // A callback can find nothing to return, as `theme('spacing')` finds nothing in a theme with no
    // spacing tokens. Indexed regardless, it threw on the first use of the utility, and preset-base's
    // `translateZ` returns just that.
    if (isFunction(values)) {
      return values(this.getTokenCategoryValues.bind(this))?.[value] || value
    }

    if (values.type) {
      return value
    }

    return values[value as keyof typeof values] || value
  }

  getToken = (path: string) => {
    return this.tokens.view.getVar(path)
  }

  getTokenCategoryValues = (category: string) => {
    return this.tokens.view.getCategoryValues(category)
  }

  /**
   * Normalize the property config
   */
  normalize = (propertyConfig: PropertyConfig | undefined): PropertyConfig | undefined => {
    const config = { ...propertyConfig }

    if (config.values === 'keyframes') {
      config.values = Object.keys(this.options.keyframes ?? {})
    }

    // Like `keyframes`, a theme key that is not a token category: `theme.containerNames` is a
    // plain list and never reaches the token dictionary, so looking it up there answered `{}`
    // and `containerName` was typed as an open string rather than against the configured names.
    if (config.values === 'containerNames') {
      config.values = [...(this.options.containerNames ?? [])]
    }

    // set graceful defaults for className
    if (config.shorthand && !config.className) {
      config.className = Array.isArray(config.shorthand) ? config.shorthand[0] : config.shorthand
    }

    return config
  }

  private assignProperty = (property: string, config: PropertyConfig) => {
    this.setTransform(property, config?.transform)
    this.assignDeprecated(property, config)

    if (!config) return
    this.configs.set(property, config)
    this.assignCustomProperties(config)
  }

  /**
   * Collect the `@property` registrations a utility declares for the variables it composes.
   *
   * Merged across every configured utility rather than kept per utility, because more than
   * one legitimately names the same variable: `filter` reads `--blur` and `blur` writes it,
   * and both are entitled to say it exists. First declaration wins, so a preset extending
   * another cannot silently retype a variable the base preset already registered — that
   * would change how an existing value computes, at a distance.
   */
  private assignCustomProperties = (config: PropertyConfig) => {
    if (!config.customProperties) return

    for (const [name, definition] of Object.entries(config.customProperties)) {
      if (this.customProperties.has(name)) continue
      this.customProperties.set(name, definition)
    }
  }

  private assignProperties = () => {
    for (const [property, propertyConfig] of Object.entries(this.config)) {
      if (!propertyConfig) continue
      this.assignProperty(property, propertyConfig)
    }
  }

  assignPropertiesValues = () => {
    for (const [property, propertyConfig] of Object.entries(this.config)) {
      if (!propertyConfig) continue
      this.assignPropertyValues(property, propertyConfig)
    }

    return this
  }

  private assignPropertyValues = (property: string, config: PropertyConfig) => {
    const values = this.getPropertyValues(config)
    if (!values) return

    for (const [alias, raw] of Object.entries(values)) {
      const propKey = this.getPropKey(property, alias)
      this.setStyles(property, raw, alias, propKey)
      this.getOrCreateClassName(property, alias)
    }
  }

  getPropertyKeys = (prop: string) => {
    const propConfig = this.config[prop]
    if (!propConfig) return []

    const values = this.getPropertyValues(propConfig)
    if (!values) return []

    return Object.keys(values)
  }

  private assignPropertyType = (property: string, config: PropertyConfig | undefined) => {
    if (!config) return

    const values = this.getPropertyValues(config, (key) => `type:Tokens["${key}"]`)

    // `typeof null` is `'object'`: a callback returning `null` failed the whole config here.
    if (values && typeof values === 'object' && values.type) {
      this.types.set(property, new Set([`type:${values.type}`]))
      return
    }

    if (values) {
      const keys = new Set(Object.keys(values))
      this.types.set(property, keys)
    }

    const set = this.types.get(property) ?? new Set()

    // A custom utility that maps to a CSS property inherits that property's values, always.
    // Its own `values` are vocabulary *added* to the property, never a replacement for it —
    // `transitionProperty` declaring `colors` does not stop `transitionProperty: 'color'` being
    // a css property name.
    if (config.property) {
      this.types.set(property, set.add(`CssProperties["${config.property}"]`))
    }
  }

  private assignPropertyTypes = () => {
    for (const [property, propertyConfig] of Object.entries(this.config)) {
      if (!propertyConfig) continue
      this.assignPropertyType(property, propertyConfig)
    }
  }

  addPropertyType = (property: string, type: string[]) => {
    const set = this.types.get(property) ?? new Set()
    this.types.set(property, new Set([...set, ...type]))
  }

  /**
   * Returns the Typescript type for the define properties
   */
  getTypes = () => {
    const map = new Map<string, string[]>()

    for (const [prop, tokens] of this.types.entries()) {
      // When tokens does not exist in the config
      if (tokens.size === 0) {
        continue
      }

      const typeValues = Array.from(tokens).map((key) => {
        if (key.startsWith('CssProperties')) return key
        if (key.startsWith('type:')) return key.replace('type:', '')
        return JSON.stringify(key)
      })

      map.set(prop, typeValues)
    }

    return map
  }

  defaultTransform = memo((value: string, prop: string) => {
    const isCssVar = prop.startsWith('--')

    if (isCssVar) {
      const tokenValue = this.tokens.view.getVar(value)
      value = typeof tokenValue === 'string' ? tokenValue : value
    }

    return { [prop]: value }
  })

  private setTransform = (property: string, transform?: AnyFunction) => {
    const defaultTransform = (value: string) => this.defaultTransform(value, property)

    const transformFn = transform ?? defaultTransform
    this.transforms.set(property, transformFn)

    return this
  }

  private getTokenFn = () => {
    return Object.assign(this.getToken.bind(this), {
      raw: (path: string) => this.tokens.getByName(path),
    })
  }

  resolveColorMix = (value: string) => {
    const token = this.getTokenFn()
    return colorMix(value, token)
  }

  private getTransformArgs = (raw: string): TransformArgs => {
    return {
      token: this.getTokenFn(),
      raw,
      utils: {
        colorMix: this.resolveColorMix.bind(this),
      },
    }
  }

  private setStyles = (property: string, raw: string, alias: string, propKey?: string) => {
    propKey = propKey ?? this.getPropKey(property, raw)

    const defaultTransform = (value: string) => this.defaultTransform(value, property)
    const getStyles = this.transforms.get(property) ?? defaultTransform
    const styles = getStyles(raw, this.getTransformArgs(alias))

    this.styles.set(propKey, styles ?? {})

    return this
  }

  formatClassName = (className: string) => {
    return [this.prefix, className].filter(Boolean).join('-')
  }

  /**
   * Returns the resolved className for a given property and value
   */
  getClassName = (property: string, raw: string) => {
    const config = this.configs.get(property)

    if (!config || !config.className) {
      return this.hash(hypenateProperty(property), raw)
    }

    return this.hash(config.className, raw)
  }

  getOrCreateClassName = (property: string, raw: string) => {
    const propKey = this.getPropKey(property, raw)
    let className = this.classNames.get(propKey)

    if (!className) {
      className = this.getClassName(property, raw)
      this.classNames.set(propKey, className)
    }

    return className
  }

  /**
   * Whether a given property exists in the config
   */
  has = (prop: string) => {
    return this.configs.has(prop)
  }

  /**
   * Get or create the resolved styles for a given property and value
   */
  private getOrCreateStyle = (prop: string, value: string) => {
    const propKey = this.getPropKey(prop, value)
    const styles = this.styles.get(propKey)
    if (styles) return styles

    const config = this.configs.get(prop)
    const raw = config ? this.getPropertyRawValue(config, value) : value
    this.setStyles(prop, raw, value, propKey)
    return this.styles.get(propKey)!
  }

  /**
   * Returns the resolved className and styles for a given property and value
   */
  private resolveStyleValue = (value: string) => {
    const styleValue = getArbitraryValue(value)
    return isString(styleValue) ? this.tokens.expandReferenceInValue(styleValue) : styleValue
  }

  /**
   * Resolve each candidate of a `fallback(...)` value on its own, then stack the results into
   * one declaration list per property.
   *
   * Candidates are authored most-preferred first and emitted in reverse, because the CSS
   * mechanism this compiles to is the cascade: a browser keeps the last declaration it can
   * parse and discards the ones it cannot, so the preferred value has to come last.
   *
   * Each candidate goes through the ordinary single-value path, so tokens and arbitrary
   * values resolve inside a fallback exactly as they do outside one.
   *
   * ## Why every candidate has to resolve to exactly one declaration
   *
   * The cascade only arbitrates between declarations of the *same property*: the browser
   * keeps the last `height` it can parse. The moment a candidate resolves to more than one
   * declaration, the extras are not part of that contest and apply unconditionally —
   * whichever candidate won.
   *
   * That is not hypothetical. `transitionProperty` emits `--transition-prop` alongside
   * `transition-property`, and a custom property accepts any token sequence, so the
   * preferred `--transition-prop` always wins even in the browser that fell back. Anything
   * reading that variable then disagrees with the property beside it. `lineClamp` emits four
   * declarations for a number and one for `none`, leaving `display: -webkit-box` applying
   * when the author asked for no clamping at all. `divideX` emits a nested rule, where there
   * is no cascade between candidates whatsoever.
   *
   * A count of matching keys does not separate these from the honest cases — `transitionProperty`
   * has two keys in every candidate. Requiring a single declaration does, and it is a rule
   * that can be explained. Anything else is reported and resolved to the preferred candidate
   * alone: wrong-looking CSS nobody asked for is worse than a fallback quietly not applying.
   */
  private getFallbackStyles = (key: string, values: string[]) => {
    const decline = (reason: string) => {
      logger.warn('utility', `\`${key}: fallback(${values.join(', ')})\` ${reason} Only \`${values[0]}\` was applied.`)
    }

    // Checked before resolving, because a nested call resolves to itself and would be
    // emitted verbatim as a value that is not CSS.
    const nested = values.find(isFallbackCall)
    if (nested) {
      // Nothing to fall back to: the preferred candidate *is* the nested call, so resolving
      // it would emit `fallback(...)` as a value. Drop the declaration, as a malformed call
      // at the top level does.
      logger.warn(
        'utility',
        `\`${key}: fallback(${values.join(', ')})\` nests another \`fallback(...)\` in \`${nested}\`, which has no meaning as a candidate. The declaration was dropped.`,
      )
      return {}
    }

    const resolved = values.map((value) => this.getOrCreateStyle(key, this.resolveStyleValue(value)))
    const preferred = resolved[0]
    const prop = Object.keys(preferred)[0]

    const isStackable = resolved.every((styles) => {
      const props = Object.keys(styles)
      if (props.length !== 1 || props[0] !== prop) return false
      const value = styles[prop]
      // An array is a comma-separated list — a font stack, say — which stacks fine once
      // joined. An object is a nested rule, which does not stack at all.
      return isString(value) || typeof value === 'number' || Array.isArray(value)
    })

    if (!isStackable) {
      decline('does not resolve to a single declaration per candidate, so no fallback was emitted.')
      return preferred
    }

    const seen: string[] = []

    // Reverse order: least-preferred declaration first, so the preferred one wins.
    for (let i = resolved.length - 1; i >= 0; i--) {
      const value = resolved[i][prop]
      // The unit has to land before the join, which turns the number into a string that
      // `stringify` will no longer recognise as one.
      const declaration = Array.isArray(value) ? value.join(',') : String(withCssUnit(prop, value as string | number))
      // A candidate that resolves to the declaration already emitted adds nothing, and
      // repeating it would only make the rule bigger.
      if (seen[seen.length - 1] !== declaration) seen.push(declaration)
    }

    return { [prop]: seen.length > 1 ? seen.join(FALLBACK_SEPARATOR) : seen[0] }
  }

  /**
   * The value keys a property accepts, or `undefined` where it accepts anything.
   *
   * Built through `getPropertyValues`, which normalises all four shapes of `values` — a
   * category name, an array, a function, an object — to one map. Going through it rather
   * than reading `valuesByCategory` directly is what makes the check cover `margin` and
   * `width`, whose values are functions, and the compositions, whose values are arrays.
   * Reading the category directly covered `padding` and not `margin`, which is a worse
   * failure than covering neither: it teaches you the warning can be trusted.
   *
   * Memoised because `getPropertyValues` is not, and this sits on the hottest build path.
   */
  private knownValues = new Map<string, Set<string> | undefined>()

  private getKnownValues = (key: string): Set<string> | undefined => {
    const cached = this.knownValues.get(key)
    if (cached !== undefined || this.knownValues.has(key)) return cached

    const config = this.configs.get(key)
    const values = config?.values
    // `{ type: … }` declares a value space rather than enumerating one, so nothing is unknown.
    const enumerated = !!values && !(!isString(values) && !Array.isArray(values) && !isFunction(values) && values.type)

    const result = enumerated ? new Set(Object.keys(this.getPropertyValues(config!) ?? {})) : undefined
    this.knownValues.set(key, result)
    return result
  }

  /**
   * Every unresolved token path this utility has transformed, keyed on `property:path`.
   *
   * The dedup set behind the warning, so a finding is said once per process, and how the
   * emitted-sheet check (`invalidDeclaration`) knows a declaration is this check's to judge.
   * It is not what `unresolvedToken: 'error'` fails on: it holds every finding the process has
   * ever transformed, so a typo fixed in source stayed in it, and a dev server went on failing
   * every rebuild until it was restarted. See `serializedUnresolvedTokens`.
   */
  unresolvedTokens = new Map<string, UnresolvedTokenRef>()

  /**
   * The findings in config-derived styles, transformed once for the life of the context: the
   * half of what `unresolvedToken: 'error'` fails on that the finished sheet cannot show.
   *
   * Config recipes and mixins decode into a *clone* of the decoder, so nothing they contain ever
   * reaches `decoder.atomic`, and transforming them is the only moment they are visible. They are
   * transformed once, a mixin then cached by value, so a record cleared per build would report them
   * on the first build and pass every build after it. A config edit builds a whole new context, so
   * nothing here outlives the config it describes.
   *
   * Everything else keeps its findings as long as what holds them: a sheet, for the reset, global
   * css, keyframes and view transitions it serializes afresh each build; an inline recipe, for its
   * registration; and source styles none at all, since `decoder.atomic` is what the sheet is built
   * from and the error pass reads them off it. Recording those here too kept a typo fixed in a
   * `cva` failing every rebuild until the process restarted.
   */
  serializedUnresolvedTokens = new Map<string, UnresolvedTokenRef>()

  /** Where the styles being serialized keep their findings, innermost last. */
  private sinks: Array<Map<string, UnresolvedTokenRef>> = []

  /**
   * Run `transform` calls as part of a serialized style, keeping their findings in `sink`: one
   * with the lifetime of what is being serialized, or, without one, wherever the serialization
   * this one is nested in keeps them, and `serializedUnresolvedTokens` outside any.
   */
  withinSerializedStyles = <T>(fn: () => T, sink?: Map<string, UnresolvedTokenRef>): T => {
    this.sinks.push(sink ?? this.sinks[this.sinks.length - 1] ?? this.serializedUnresolvedTokens)
    try {
      return fn()
    } finally {
      this.sinks.pop()
    }
  }

  /**
   * Whether a style value is shaped like a token path and names no token.
   *
   * The whole of the test, exposed because the build asserts on the *finished sheet* rather
   * than on the transforms that filled it — see `assertNoUnresolvedTokens`. Keeping one
   * predicate is what stops the warning and the error disagreeing about the same value.
   *
   * Membership rather than "did the resolver hand it back unchanged": for an array of values
   * the resolver returns the value either way, so identity would report every valid
   * composition — `mixin: 'headline.h9'` — as a mistake.
   *
   * A property with an empty set is left alone. Nothing is enumerated, so every value is a
   * literal and none of them can be wrong.
   */
  isUnresolvedTokenValue = (prop: string, value: string) => {
    // Cheapest test first: this runs for every value the build transforms, and a CSS value
    // mostly opens with a digit, a `#`, a `-` or a quote. Only a leading letter can be a name.
    const first = value.charCodeAt(0)
    if (!((first >= 97 && first <= 122) || (first >= 65 && first <= 90))) return false

    const key = this.resolveShorthand(prop)
    const bare = this.bareTokenPath(key, value)
    if (!IDENTIFIER.test(bare)) {
      // A slashed name is only a candidate where the utility's own vocabulary uses slashes —
      // compositions do — and there the question is pure membership. Everything else spelled
      // with a slash is CSS (`font: 16px/1.5`, `grid-area` spans) and none of this pass's
      // business; those shapes also fail `SLASHED_IDENTIFIER` on their digits and spaces.
      if (!SLASHED_IDENTIFIER.test(bare)) return false
      const enumerated = this.getKnownValues(key)
      if (!enumerated?.size || enumerated.has(bare)) return false
      for (const known of enumerated) {
        if (known.includes('/')) return true
      }
      return false
    }

    // Whatever the utility itself enumerates — token names, an array of compositions, the map a
    // `values` function returns. A hit here is the ordinary case and settles it.
    const known = this.getKnownValues(key)
    if (known?.has(bare)) return false

    // A dotted path can only be a token path; nothing in CSS is spelled that way. So the
    // question is just whether this utility enumerates anything to have missed.
    if (bare.includes('.')) return !!known && known.size > 0

    return this.isUnknownKeyword(key, bare)
  }

  /**
   * A bare identifier that is neither a token nor a value the CSS property accepts.
   *
   * Asked of the real grammar, not of csstype's unions. The unions were the obvious source —
   * they are what the generated types already narrow against — and they cannot answer this:
   *
   * - csstype describes `top` and `animationName` identically, both ending in `(string & {})`,
   *   one because it takes lengths and the other because it takes a `<custom-ident>`. Reading
   *   the enumerated half alone rejects `animationName: 'fadeIn'`;
   * - that trailing `(string & {})` is csstype saying *this list is not exhaustive*, and it says
   *   it for 70% of the properties it enumerates. Enforcing those lists as closed rejects
   *   `width: 'stretch'`, `captionSide: 'inline-start'` and `imageRendering: 'optimizeSpeed'` —
   *   ordinary CSS that csstype has simply not caught up with;
   * - and reachability of `<custom-ident>` is not the same as *admitting* one.
   *   `gridTemplateColumns` reaches it through `<line-names> = '[' <custom-ident>* ']'`, where
   *   it is only legal inside literal brackets, so exempting that property lets
   *   `gridTemplateColumns: 'nonsense'` through.
   *
   * `matchProperty` decides all three by matching the value against the property's
   * value-definition syntax, which is what the question actually is. It also answers for
   * lengths, colours and functions, and folds keyword case — `color: 'currentcolor'` is valid
   * CSS and csstype spells it `currentColor`.
   *
   * An error rather than a failed match is "no opinion": a custom utility named `mixin` or
   * `textStyle` is not a CSS property, and neither is `--foo`.
   */
  private isUnknownKeyword = (key: string, bare: string) => {
    return !this.matchesCssGrammar(this.cssPropertyOf(key), bare)
  }

  /**
   * The CSS property a utility key emits under, spelled as the sheet spells it. `background`
   * emits itself; a utility with a `property` of its own emits that. It is what the grammar is
   * asked about here, and what the emitted-sheet check keys a finding on, so the two describe
   * one declaration the same way.
   */
  cssPropertyOf = (key: string) => hypenateProperty(this.configs.get(key)?.property ?? key)

  /**
   * Whether `value` is something the grammar of `property` accepts — or something the grammar
   * has no opinion on, which counts as yes.
   *
   * Shared with the emitted-sheet check, `findInvalidDeclarations`, so the two cannot disagree
   * about one value. This is also where the deprecated-system-colour allowance lives.
   *
   * Memoised per `property:value`.
   *
   * A match is ~1µs, which is nothing beside a build but not nothing per declaration — and the
   * pairs repeat heavily, since `display: flex` and `position: absolute` recur across a project.
   * Bounded by the distinct pairs a project writes.
   */
  private grammarMatches = new Map<string, boolean>()

  matchesCssGrammar = (property: string, value: string) => {
    // CSS Color 4 removed these and browsers still honour them for compatibility, so the lexer
    // rejects a declaration that is not in fact dropped — which is the one thing this diagnostic
    // claims. A closed set, named as such by csstype (`DeprecatedSystemColor`) and frozen by
    // history: nothing is ever added to a list of things a spec deleted. A CSS-wide keyword
    // newer than the lexer is the same false rejection from the other end of time.
    const keyword = value.toLowerCase()
    if (DEPRECATED_SYSTEM_COLORS.has(keyword) || CSS_WIDE_KEYWORDS_LEXER_LACKS.has(keyword)) return true

    const id = `${property}:${value}`
    const cached = this.grammarMatches.get(id)
    if (cached !== undefined) return cached

    // `error === null` is the match. The companion `matched` node is not in the published types,
    // and the absence of an error is the same question.
    const { error } = lexer.matchProperty(property, value)

    // Only a `SyntaxMatchError` is a verdict on the *value*. A `SyntaxReferenceError` means the
    // lexer has never heard of the property — a custom utility named `mixin` or `textStyle` —
    // and a plain `Error` is what a custom property gets. Neither says anything is wrong.
    const matches = error === null || error.name !== 'SyntaxMatchError'

    this.grammarMatches.set(id, matches)
    return matches
  }

  /**
   * A style value reduced to the token path it names, with the modifiers that may decorate
   * one stripped off.
   *
   * `red.300!` and `red.300/50` resolve through the token `red.300`, so a typo in the path
   * is a typo whether or not a modifier follows it. Tested as written, both fail
   * `TOKEN_PATH` on the modifier's own punctuation and are reported as fine — which is how
   * `color: red.3000!` shipped a declaration the browser drops with nothing said about it.
   *
   * Here rather than at each caller, which is the whole point. The normalization used to
   * live in `assertNoUnresolvedTokens`, so `unresolvedToken: 'error'` saw through `!` and
   * `unresolvedToken: 'warn'` did not — the two modes disagreeing about the same value,
   * which is exactly what one shared predicate exists to prevent. Neither saw through `/`.
   *
   * The opacity modifier is stripped only for a property that draws on `colors`, since that
   * is the only place the modifier means anything. Elsewhere a slash is ordinary syntax —
   * `font: 12px/1.5 serif`, `gridArea: 1 / 2 / 3 / 4` — and must not be cut. `TOKEN_PATH`
   * would reject those remainders anyway; gating on the category means this does not have
   * to depend on that for its correctness.
   */
  bareTokenPath = (prop: string, value: string) => {
    // `withoutImportant` also trims, which matters: ` red.300 !important` reaches here from a
    // template literal and has to reduce to the same path as `red.300`.
    const bare = value.includes('!') ? withoutImportant(value) : value

    if (!bare.includes('/') || this.getTokenCategory(prop) !== 'colors') return bare

    // The first slash, matching `colorMix`, which reads `path/opacity` and ignores the rest.
    return bare.slice(0, bare.indexOf('/'))
  }

  /** The token category a property draws from, when it draws from exactly one. */
  getTokenCategory = (prop: string) => {
    const category = this.configs.get(this.resolveShorthand(prop))?.values
    return isString(category) ? category : undefined
  }

  /**
   * Record a value shaped like a token path that resolved to nothing, and say so under `warn`.
   *
   * Every branch of `getPropertyRawValue` ends in `|| value`, so an unknown path is handed
   * straight through and `background: 'accent.default'` ships as `background: accent.default`.
   * That parses, so nothing downstream objects; the browser drops the declaration at compute
   * time and the style is simply absent. It surfaces as "this colour never applied", a long
   * way from the typo that caused it.
   *
   * Membership rather than "did the resolver hand it back unchanged": for an array of
   * values the resolver returns the value either way, so identity would report every valid
   * composition — `textStyle: 'headline.h9'` — as a mistake.
   *
   * A property with an empty set is left alone. Nothing is enumerated, so every value is a
   * literal and none of them can be wrong.
   *
   * Recording under `error` too is what stops that mode being *quieter* than the default.
   * It used to return here on anything but `warn` and leave the whole question to
   * `assertNoUnresolvedTokens`, which reads `decoder.atomic` — a set the config-derived
   * styles never enter. A bad token in `globalCss` warned with the option unset and then
   * went silent, exit 0, the dead declaration still in `styles.css`, the moment the option
   * was set to the value that exists to escalate it.
   *
   * Recorded under `off` as well, and only reported under the others. The record is how the
   * emitted-sheet check (`invalidDeclaration`) knows a declaration is this check's to judge:
   * `background: accent.default` is a token that does not exist *and* a value the grammar
   * rejects, and `off` here has to mean silence about it rather than the same mistake
   * reported in the other check's voice. `assertNoUnresolvedTokens` reads the record through
   * each half's severity, so an `off` entry never fails a build.
   *
   * A `token()` reference naming no token is the same mistake reached another way:
   * `expandReferenceInValue` writes it into the css as text, so `calc(token(sizes.nope) + 2px)`
   * shipped as `calc(sizes\.nope + 2px)` with nothing said, and where the property takes a name
   * — a custom property, `font-family` — the grammar has nothing to object to either.
   */
  private recordUnresolvedTokens = (key: string, value: unknown, fallbackValues: readonly string[] | undefined) => {
    const found = fallbackValues ? this.unresolvedIn(key, fallbackValues) : this.unresolvedInValue(key, value)
    if (found === NO_FINDINGS) return false

    const sink = this.sinks[this.sinks.length - 1]
    for (const [id, ref] of found) {
      sink?.set(id, ref)
      if (this.unresolvedTokens.has(id)) continue
      this.unresolvedTokens.set(id, ref)

      // `error` reports the whole set at the end of the build instead — warning here as well
      // would print every finding twice and bury the line that failed it.
      if (this.unresolvedToken[ref.kind] !== 'warn') continue

      logger.warn('utility', this.explainUnresolvedToken(ref))
    }
    return true
  }

  /**
   * Every finding in one style value, keyed `property:path`: the value naming no token, and any
   * `token()` reference in it naming none, for each candidate of a `fallback(...)`.
   *
   * The one predicate both modes ask — `transform` as it runs, the error pass of each atom in the
   * finished sheet — so they cannot disagree about what counts as a finding, or about how many.
   */
  findUnresolvedTokens = (prop: string, value: string) => {
    const key = this.resolveShorthand(prop)
    const written = value.includes('!') ? withoutImportant(value) : value
    const fallbackValues = parseFallbackValue(written)
    return fallbackValues ? this.unresolvedIn(key, fallbackValues) : this.unresolvedInValue(key, written)
  }

  private unresolvedIn = (key: string, candidates: readonly unknown[]) => {
    let found: Array<[string, UnresolvedTokenRef]> | undefined
    for (const candidate of candidates) {
      const own = this.unresolvedInValue(key, candidate)
      if (own !== NO_FINDINGS) (found ??= []).push(...own)
    }
    return found ?? NO_FINDINGS
  }

  /** Asked of every value the build transforms, so a value with nothing to find allocates nothing. */
  private unresolvedInValue = (key: string, value: unknown) => {
    if (!isString(value)) return NO_FINDINGS
    let found: Array<[string, UnresolvedTokenRef]> | undefined

    // One finding per mistake, keyed on the path rather than on the value as written: the same
    // typo reached through `red.3000`, `red.3000!` and `red.3000/50` is one thing to fix.
    // `transform` also runs once per condition, so a single bad token under `base`, `_hover`
    // and two breakpoints is four identical findings without this.
    if (this.isUnresolvedTokenValue(key, value)) {
      const bare = this.bareTokenPath(key, value)
      found = [[`${key}:${bare}`, this.unresolvedTokenRef(key, bare)]]
    }

    if (value.includes('token(')) {
      for (const path of this.tokens.unresolvedReferences(value)) {
        ;(found ??= []).push([`${key}:token(${path})`, this.unresolvedReferenceRef(key, path)])
      }
    }

    return found ?? NO_FINDINGS
  }

  /**
   * A value that is neither a token nor something the property names, under `strictValues`.
   *
   * The policy is "everything goes through the theme": a raw CSS value has to be written
   * `[14px]`, so that reaching outside the design system is visible in the source rather than
   * indistinguishable from using it.
   *
   * A *keyword* is neither a raw value nor a token, and this is the distinction the type layer
   * could not draw. `display: 'flex'` is not reaching outside anything — `flex` is the only way
   * to say it — so requiring `[flex]` would be absurd, and the old type-level setting handled
   * that by not narrowing `display` at all, which also let `display: 'abc'` through. The
   * grammar separates the two: identifier-shaped and valid for the property is a keyword;
   * anything with a unit, a `#`, a function or a space is a value.
   */
  isRawValue = (prop: string, value: string) => {
    if (!this.strictValues) return false

    // The escape hatch, which is the entire point of the setting: `[14px]` says "I mean this
    // literally" and is what it asks an author to write.
    if (getArbitraryValue(value) !== value) return false

    const key = this.resolveShorthand(prop)
    const bare = this.bareTokenPath(key, value)

    // A token, by any name it is allowed to wear.
    if (this.getKnownValues(key)?.has(bare)) return false

    // A keyword or an author identifier. `isUnresolvedTokenValue` reports the ones that are
    // neither, so a value reaching here identifier-shaped is one the grammar accepted.
    if (IDENTIFIER.test(bare)) return false

    // Several of them, the whole value: `objectPosition: 'center top'`, `transitionProperty:
    // 'opacity, transform'`. They were raw for their spaces and commas, and under `validation:
    // 'error'` failed the build over a value with no other way to be written. Only a list the
    // property takes: one it does not — a keyword misspelled, token names side by side, which
    // are not resolved — is no keyword, and is raw as it was.
    const whole = value.includes('!') ? withoutImportant(value) : value.trim()
    if (KEYWORDS.test(whole) && this.matchesCssGrammar(this.cssPropertyOf(key), whole)) return false

    // Numbers are values. `padding: 4` resolves through the spacing scale and left above.
    return true
  }

  /**
   * Everything known about one finding, built in one place.
   *
   * Both modes describe the same mistakes — `warn` as it transforms, `error` from the finished
   * sheet — and they used to assemble their own descriptions. That is how they came to disagree
   * about whether `!` was part of the value.
   */
  unresolvedTokenRef = (key: string, bare: string): UnresolvedTokenRef => {
    const category = this.getTokenCategory(key)
    return {
      prop: key,
      value: bare,
      category,
      declaredIn: this.categoriesDeclaring(bare, category),
      // A property that draws from a token category makes this bamboo's own bookkeeping, with no
      // third party to be wrong about it — and so does a dotted path, which nothing in css is
      // spelled like. Anything else is the grammar's opinion, and the grammar's data lags the
      // spec: every one of the 8 disagreements found across 10,128 enumerated keywords was on a
      // property with no token category.
      kind: category || bare.includes('.') ? 'token' : 'grammar',
    }
  }

  /**
   * A `token(path)` reference naming no token, with the paths it was probably meant to be.
   *
   * A reference takes the whole path, category included, where a bare value takes the name
   * alone: `color: 'red.300'` but `border: '1px solid token(colors.red.300)'`. Writing the
   * reference the bare way, or misspelling its category, are the slips worth naming.
   */
  unresolvedReferenceRef = (key: string, path: string): UnresolvedTokenRef => {
    // A colour's opacity rides along, and the colour is what has to resolve.
    const slash = path.indexOf('/')
    const name = slash === -1 ? path : path.slice(0, slash)
    const opacity = slash === -1 ? '' : path.slice(slash)
    const suggestions = this.suggestedPaths(name, opacity)

    return {
      prop: key,
      value: path,
      kind: 'token',
      reference: true,
      ...(suggestions && { suggestions }),
    }
  }

  /**
   * A `token()` or `token.value()` call naming no token, or `undefined` for a path that names one.
   *
   * Looked up as the generated runtime looks it up — the path whole, in the token table the
   * build's evaluator is handed — so a call this reports is one whose result the build has already
   * dropped. A colour's opacity is therefore not read: `token('colors.red.300/50')` names nothing,
   * where `token(colors.red.300/50)` written in a value resolves.
   */
  unresolvedTokenCall = (method: 'token' | 'token.value', path: string): UnresolvedTokenCall | undefined => {
    // One table answers for both methods: every token in it has its variable, which `token()`
    // returns, and its value, which `token.value()` does. Asked of every call extraction reads,
    // so a plain lookup rather than the memoized readers.
    const { values } = this.tokens.view
    if (values.has(path)) return undefined

    const slash = path.indexOf('/')
    if (slash !== -1 && values.has(path.slice(0, slash))) return { path, method, opacity: true }

    const suggestions = this.suggestedPaths(path)
    return { path, method, ...(suggestions && { suggestions }) }
  }

  /**
   * The paths a token path naming nothing was probably meant to be: its category left out —
   * `red.300` — or misspelled — `color.red.300`. Under a category that exists the slip is in the
   * name, and there is nothing to guess from.
   */
  private suggestedPaths = (name: string, opacity = '') => {
    const suggestions = new Set<string>()
    const dot = name.indexOf('.')
    const categories: ReadonlyMap<string, unknown> = this.tokens.view.valuesByCategory
    if (!categories.has(dot === -1 ? name : name.slice(0, dot))) {
      for (const candidate of dot === -1 ? [name] : [name, name.slice(dot + 1)]) {
        for (const category of this.categoriesDeclaring(candidate, undefined) ?? []) {
          suggestions.add(`${category}.${candidate}${opacity}`)
        }
      }
    }
    return suggestions.size ? [...suggestions].slice(0, 2) : undefined
  }

  /**
   * The token categories that *do* declare this name, other than the one being read.
   *
   * This is the whole of what a build-time check can say and a type error cannot. `top: 'navH'`
   * is not a name nobody has heard of — `navH` is a real token, declared under `sizes`, used on
   * a property that reads `spacing`. A type error can only report that a string is not
   * assignable to a union of two hundred members and guess a near-miss by spelling; the
   * resolver knows exactly where the name lives.
   *
   * Bounded and only reached when something is already wrong, so the scan is not on any hot
   * path.
   */
  private categoriesDeclaring = (name: string, exclude: string | undefined) => {
    const found: string[] = []
    for (const [category, values] of this.tokens.view.valuesByCategory) {
      if (category === exclude) continue
      if (values.has(name)) found.push(category)
    }
    return found.length ? found : undefined
  }

  /**
   * Say what is wrong, where the name actually lives, and what to write instead.
   *
   * Shared by the warning and by the error `assertNoUnresolvedTokens` throws, so the two cannot
   * describe the same finding differently — which they did once before, over whether `!` was
   * part of the value.
   */
  explainUnresolvedToken = ({ prop, value, category, declaredIn, reference, suggestions }: UnresolvedTokenRef) => {
    if (reference) {
      const fix = suggestions?.length
        ? `Did you mean ${suggestions.map((path) => `\`token(${path})\``).join(' or ')}?`
        : `Check the path, or add the token to your theme.`
      return (
        `\`${prop}: token(${value})\` — no such token. It reaches the css as text instead of a ` +
        `variable, so the declaration never takes a token's value. ${fix}`
      )
    }

    const dropped = `It is emitted as written, and the browser will drop it.`
    // Two spellings rather than one lowercased on the fly: `literal.toLowerCase()` also folded
    // the value inside it, so a token named `navH` was reported with the fix written `[navh]` —
    // advice that does not work.
    const literal = `Write \`[${value}]\` to mean it literally.`
    const orLiteral = `or write \`[${value}]\` to mean it literally.`

    // The good case: the name exists, on another shelf. Saying which shelf *is* the fix, and it
    // is the thing a type error cannot reach — it can only report that a string is not
    // assignable to a union of two hundred members and guess a near-miss by spelling.
    if (declaredIn?.length) {
      // Two is enough to place it. A name declared under six categories is a common word like
      // `sm`, where listing all six only pushes the useful half of the sentence off the line.
      const shown = declaredIn.slice(0, 2).map((name) => `\`${name}\``)
      const rest = declaredIn.length - shown.length
      const where = rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(' and ')
      const reads = category ? `\`${prop}\` reads \`${category}\`` : `\`${prop}\` reads no token category`

      return (
        `\`${prop}: ${value}\` — \`${value}\` is declared under ${where}, but ${reads}. ${dropped} ` +
        `Use a ${category ? `\`${category}\`` : 'valid'} token, ${orLiteral}`
      )
    }

    if (category) {
      return `\`${prop}: ${value}\` — no such \`${category}\` token. ${dropped} ${literal}`
    }

    return `\`${prop}: ${value}\` — \`${prop}\` accepts no such value, and it is not a token. ${dropped} ${literal}`
  }

  /**
   * Say what a call naming no token does, and what to write instead.
   *
   * Shared by the warning, the build's error and the lint rule, so none of them can describe the
   * same call differently. Without where it is: each says that its own way. `consequence: false`
   * leaves out what the call returns, for a caller declining the call for its own reason.
   */
  explainUnresolvedTokenCall = (
    { path, method, suggestions, opacity }: UnresolvedTokenCall,
    { consequence = true }: { consequence?: boolean } = {},
  ) => {
    const call = (to: string) => `\`${method}('${to}')\``
    const returns = consequence
      ? ` It returns \`undefined\`, so whatever reads it gets nothing: in a style, the property is dropped.`
      : ''

    if (opacity) {
      return (
        `${call(path)} names no token: the call looks the whole path up, and only a value reads an ` +
        `opacity.${returns} In a style, write the value \`'token(${path})'\` instead.`
      )
    }

    const fix = suggestions?.length
      ? `Did you mean ${suggestions.map(call).join(' or ')}?`
      : `Check the path, or add the token to your theme.`
    return `${call(path)} names no token.${returns} ${fix}`
  }

  transform = (prop: string, value: string | undefined): TransformResult => {
    if (value == null) {
      return { className: '', styles: {} }
    }

    // NUL is what this method joins fallback candidates with on the way out. It cannot
    // appear in CSS, but it can appear in a JS string, and one arriving from pasted or
    // generated content would be split into declarations nobody wrote — and would put a raw
    // NUL in the class name, which the CSS parser rewrites to U+FFFD so the rule stops
    // matching the element it is on.
    // Numbers reach here too, despite the signature.
    if (isString(value) && value.includes(FALLBACK_SEPARATOR)) {
      value = value.replaceAll(FALLBACK_SEPARATOR, '')
    }

    // One spelling per value, decided here because this is where the class name and the styles
    // are paired. They are derived from `value` by different routes — `withoutSpace` for the
    // name, `resolveStyleValue` for the declaration — so folding it after this point would let
    // the two disagree. Two spellings of one value used to mint two atoms that only became
    // identical once the optimizer had run, long after the names were compiled into the bundle.
    if (isString(value)) {
      value = canonicalValue(value)
    }

    const key = this.resolveShorthand(prop)
    const fallbackValues = parseFallbackValue(value)

    // A value that opens with `fallback(` and does not parse is a typo, not a plain value.
    // Emitted verbatim it is not CSS, and PostCSS rejects the declaration — which in a
    // grouped rule takes its neighbours down with it, reported only as a syntax error that
    // never names the property. Drop the declaration and say what happened instead.
    if (!fallbackValues && isFallbackCall(value)) {
      logger.warn('utility', `Malformed \`fallback(...)\` in \`${key}: ${value}\`. Check for an unbalanced ( or [.`)
      return { className: this.getOrCreateClassName(key, withoutSpace(value)), styles: {} }
    }

    // Each candidate separately, or `fallback(accent.default, red.300)` reports nothing: the
    // whole string has parentheses so it is not path-shaped, and the working candidate hides
    // the broken one for good. That is the same silent failure as the bare case, wearing a
    // fallback that makes it look deliberate.
    const unresolved = this.recordUnresolvedTokens(key, value, fallbackValues)

    const styles = fallbackValues
      ? this.getFallbackStyles(key, fallbackValues)
      : this.getOrCreateStyle(key, this.resolveStyleValue(value))

    if (unresolved) this.ownDeclarations(styles)

    return compact({
      layer: this.configs.get(key)?.layer,
      className: this.getOrCreateClassName(key, withoutSpace(value)),
      styles,
    })
  }

  /**
   * Every declaration a finding was written into, `property:value` as the sheet spells it.
   *
   * The emitted-sheet check (`invalidDeclaration`) leaves exactly these to this one, so a mistake is
   * one report and `unresolvedToken: 'off'` is silence about it rather than the same declaration in
   * the grammar's voice. Read off what the transform emitted rather than off the finding: one broken
   * reference in two values is two declarations, `1px solid colors\.nope` and `2px dashed
   * colors\.nope`, and a utility can emit under a property of its own — `bgGradient` writes
   * `background-image`, `divideColor` a nested rule.
   */
  ownedDeclarations = new Set<string>()

  private ownDeclarations = (styles: unknown) => {
    if (!styles || typeof styles !== 'object') return
    for (const [prop, value] of Object.entries(styles)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        this.ownDeclarations(value)
        continue
      }
      const property = hypenateProperty(prop)
      const text = Array.isArray(value) ? value.join(',') : String(value)
      // A fallback stack is a declaration per candidate.
      for (const candidate of text.split(FALLBACK_SEPARATOR)) this.ownedDeclarations.add(`${property}:${candidate}`)
    }
  }

  /**
   * All keys including shorthand keys
   */
  keys = () => {
    const shorthands = Array.from(this.shorthands.keys())
    const properties = Object.keys(this.config)
    return [...shorthands, ...properties]
  }

  /**
   * Returns a map of the property keys and their shorthands
   */
  getPropShorthandsMap = () => {
    const shorthandsByProp = new Map<string, string[]>()

    this.shorthands.forEach((prop, shorthand) => {
      const list = shorthandsByProp.get(prop) ?? []
      list.push(shorthand)
      shorthandsByProp.set(prop, list)
    })

    return shorthandsByProp
  }

  /**
   * Returns the shorthands for a given property
   */
  getPropShorthands = (prop: string) => {
    return this.getPropShorthandsMap().get(prop) ?? []
  }

  /**
   * Whether a given property is deprecated
   */
  isDeprecated = (prop: string) => {
    return this.deprecated.has(prop)
  }

  /**
   * Returns the token type for a given property
   */
  getTokenType = (prop: string) => {
    const set = this.types.get(prop)
    if (!set) return
    for (const type of set) {
      const match = type.match(TOKEN_TYPE_PATTERN)
      if (match) return match[1]
    }
  }
}

const TOKEN_TYPE_PATTERN = /type:Tokens\["([^"]+)"\]/
