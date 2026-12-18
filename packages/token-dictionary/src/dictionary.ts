import {
  capitalize,
  compact,
  cssVar,
  esc,
  isString,
  mapObject,
  memo,
  BambooError,
  walkObject,
  type CssVar,
  type CssVarOptions,
} from '@bamboocss/shared'
import type {
  Recursive,
  SemanticTokens,
  ThemeVariantsMap,
  TokenCategory,
  Tokens,
  ColorPaletteOptions,
} from '@bamboocss/types'
import { isMatching, match } from 'ts-pattern'
import { isCompositeTokenValue } from './is-composite'
import { middlewares } from './middleware'
import { Token, type TokenExtensions } from './token'
import { transforms, type ColorPaletteExtensions } from './transform'
import {
  assertTokenFormat,
  curlyReferenceMessage,
  expandReferences,
  fallbackReferenceMessage,
  findCurlyReference,
  findFallbackReference,
  getReferences,
  isLiteralColor,
  isToken,
  mapToJson,
  opacityPercent,
  opacitySlash,
} from './utils'
import { expandTokenReferences, tokenReferencePaths } from './expand-token-references'

type EnforcePhase = 'pre' | 'post'

export interface TokenTransformer {
  name: string
  enforce?: EnforcePhase
  type?: 'value' | 'name' | 'extensions'
  match?: (token: Token) => boolean
  transform: (token: Token, dictionary: TokenDictionary) => any
}

export interface TokenDictionaryOptions {
  tokens?: Tokens
  semanticTokens?: SemanticTokens
  breakpoints?: Record<string, string>
  themes?: ThemeVariantsMap | undefined
  prefix?: string
  hash?: boolean
  colorPalette?: ColorPaletteOptions
}

export interface TokenMiddleware {
  enforce?: EnforcePhase
  transform: (dict: TokenDictionary) => void
}

function expandBreakpoints(breakpoints?: Record<string, string>) {
  if (!breakpoints) return { breakpoints: {}, sizes: {} }
  return {
    breakpoints: mapObject(breakpoints, (value) => ({ value })),
    sizes: Object.fromEntries(Object.entries(breakpoints).map(([key, value]) => [`breakpoint-${key}`, { value }])),
  }
}

function filterDefault(path: string[]) {
  if (path[0] === 'DEFAULT') return path
  return path.filter((item) => item !== 'DEFAULT')
}

export class TokenDictionary {
  allTokens: Token[] = []
  byName: Map<string, Token> = new Map()
  private deprecated: Set<string> = new Set()

  constructor(private options: TokenDictionaryOptions) {}

  init() {
    this.registerTokens()
    this.registerTransform(...transforms)
    this.registerMiddleware(...middlewares)
    this.build()

    return this
  }

  get prefix() {
    return this.options.prefix
  }

  get hash() {
    return this.options.hash
  }

  get colorPalette() {
    return this.options.colorPalette
  }

  getByName = (path: string) => {
    return this.byName.get(path)
  }

  formatTokenName = (path: string[]): string => path.join('.')

  /** Hashed custom-property name -> the token path that claimed it. Only used under `hash.cssVar`. */
  private hashedCssVars = new Map<string, string>()

  /**
   * The custom property a token path resolves to, refusing to give one property to two paths.
   *
   * Under `hash.cssVar` the name is a 32-bit hash of the path, so distinct tokens can land on
   * the same custom property. Only one definition then survives in `:root`, and every token
   * that lost silently takes the winner's value — `sizes.t36050` declared as `111px` resolving
   * to `222px` because `spacing.t125265` hashed to the same `--kQArEY`. Nothing is reported,
   * and the symptom is a token rendering as a value that appears nowhere near its definition.
   *
   * Worse than the same accident on a class name, which affects the elements carrying it; this
   * one follows the token everywhere it is referenced.
   *
   * References resolve through here too, with the same path as the definition, so they reclaim
   * their own name rather than colliding with it.
   */
  formatCssVar = (path: string[], options: CssVarOptions): CssVar => {
    const identity = path.join('-')
    const result = cssVar(identity, options)

    if (options.hash) {
      const claimed = this.hashedCssVars.get(result.var)

      if (claimed === undefined) {
        this.hashedCssVars.set(result.var, identity)
      } else if (claimed !== identity) {
        throw new BambooError(
          'HASH_COLLISION',
          `Two different tokens hash to the same css variable \`${result.var}\`:\n` +
            `  ${claimed.replaceAll('-', '.')}\n  ${identity.replaceAll('-', '.')}\n` +
            `Only one of them can be defined, and the other would silently take its value.`,
          {
            hint:
              'A rare accident of a 32-bit hash, not a mistake in your theme. Renaming either ' +
              'token moves one of them off it. `prefix` will not: it is applied after hashing, ' +
              'so both names carry it and both still collide.',
          },
        )
      }
    }

    return result
  }

  registerTokens() {
    const { tokens = {}, semanticTokens = {}, breakpoints, themes = {} } = this.options

    const breakpointTokens = expandBreakpoints(breakpoints)

    const computedTokens = compact({
      ...tokens,
      breakpoints: breakpointTokens.breakpoints,
      sizes: {
        ...tokens.sizes,
        ...breakpointTokens.sizes,
      },
    })

    const processToken = (token: Recursive<Token>, path: string[]) => {
      const isDefault = path.includes('DEFAULT')
      path = filterDefault(path)
      assertTokenFormat(token)

      const category = path[0]
      const name = this.formatTokenName(path)

      const node = new Token({ ...token, name, path })

      node.setExtensions({
        category,
        prop: this.formatTokenName(path.slice(1)),
      })

      if (isDefault) {
        node.setExtensions({ isDefault })
      }

      return node
    }

    const processSemantic = (token: SemanticTokens[keyof SemanticTokens], path: string[]) => {
      const isDefault = path.includes('DEFAULT')
      path = filterDefault(path)
      assertTokenFormat(token)

      const category = path[0]
      const name = this.formatTokenName(path)

      // A number is a value in its own right, as it is for a plain token, so it is wrapped like a
      // string. Unwrapped, it was read as a map of conditions with no `base`, and a base of `0` was
      // dropped as falsy; either way the variable was never declared.
      //
      // Only the value is: the rest of the token is the token's, however its value is written. A
      // whole token was built around a wrapped value, which lost its `description`, `deprecated`
      // and `extensions` — all of which a condition map, used as written, kept.
      const { value: written, ...restData } = token
      const value =
        isString(written) || typeof written === 'number' || isCompositeTokenValue(written) ? { base: written } : written

      const node = new Token({
        ...restData,
        name,
        value: value.base ?? '',
        path,
      })

      // `condition` is the dictionary's to set: the token declared is the base one, whatever its
      // `extensions` say, and each of its conditions is a token of its own.
      node.setExtensions({
        category,
        condition: 'base',
        conditions: value,
        rawValue: value,
        prop: this.formatTokenName(path.slice(1)),
      })

      if (isDefault) {
        node.setExtensions({ isDefault })
      }
      return node
    }

    // theme.tokens / theme.breakpoint
    walkObject(
      computedTokens,
      (token, path) => {
        const node = processToken(token, path)
        this.registerToken(node)
      },
      { stop: isToken },
    )

    // theme.semanticTokens
    walkObject(
      semanticTokens,
      (token, path) => {
        const node = processSemantic(token, path)
        this.registerToken(node)
      },
      { stop: isToken },
    )

    // themes[name].tokens / themes[name].semanticTokens
    Object.entries(themes).forEach(([theme, themeVariant]) => {
      const condName = '_theme' + capitalize(theme)

      // Treat theme.tokens as semanticTokens wrapped under the theme condition (e.g. _themeDark).
      // What the theme says of the token goes with it, for its spec, but not its `extensions`:
      // the token registered is a virtual one, named as the token it overrides.
      // Typed as `processSemantic` takes a token: as the recursive map a theme walks, which a token
      // with a `description` beside its `value` does not fit.
      const themeToken = (token: Pick<Token, 'value' | 'description' | 'deprecated'>) =>
        ({
          value: { [condName]: token.value },
          ...(token.description !== undefined && { description: token.description }),
          ...(token.deprecated !== undefined && { deprecated: token.deprecated }),
        }) as unknown as SemanticTokens[keyof SemanticTokens]

      walkObject(
        themeVariant.tokens ?? {},
        (token, path) => {
          const node = processSemantic(themeToken(token), path)
          node.setExtensions({ theme, isVirtual: true })
          this.registerToken(node)
        },
        { stop: isToken },
      )

      walkObject(
        themeVariant.semanticTokens ?? {},
        (token, path) => {
          const node = processSemantic(themeToken(token), path)
          node.setExtensions({ theme, isSemantic: true, isVirtual: true })
          this.registerToken(node)
        },
        { stop: isToken },
      )
    })

    return this
  }

  registerToken = (token: Token, transformPhase?: 'pre' | 'post') => {
    this.allTokens.push(token)
    this.byName.set(token.name, token)

    if (token.deprecated) {
      this.deprecated.add(token.name)
    }

    if (transformPhase) {
      this.transforms.forEach((transform) => {
        if (transform.enforce === transformPhase) {
          this.execTransformOnToken(transform, token)
        }
      })
    }
  }

  private transforms: Map<string, TokenTransformer> = new Map()

  registerTransform(...transforms: TokenTransformer[]) {
    transforms.forEach((transform) => {
      transform.type ||= 'value'
      transform.enforce ||= 'pre'
      this.transforms.set(transform.name, transform)
    })
    return this
  }

  private execTransform(name: string) {
    const transform = this.transforms.get(name)
    if (!transform) return

    this.allTokens.forEach((token) => {
      this.execTransformOnToken(transform, token)
    })
  }

  execTransformOnToken(transform: TokenTransformer, token: Token) {
    if (token.extensions.hasReference) return
    if (typeof transform.match === 'function' && !transform.match(token)) return

    const exec = (v: Token) => transform.transform(v, this)

    const transformed = exec(token)

    match(transform)
      .with({ type: 'extensions' }, () => {
        token.setExtensions(transformed)
      })
      .with({ type: 'value' }, () => {
        token.value = transformed

        if (token.isComposite) {
          token.originalValue = transformed
        }

        if (token.extensions.conditions) {
          const conditions = token.extensions.conditions
          const transformedConditions = walkObject(conditions, (value) => exec({ value } as Token), {
            stop: isCompositeTokenValue,
          })
          token.setExtensions({
            conditions: transformedConditions,
          })
        }
      })
      .otherwise(() => {
        token[transform.type!] = transformed
      })
  }

  transformTokens(enforce: EnforcePhase) {
    this.transforms.forEach((transform) => {
      if (transform.enforce === enforce) {
        this.execTransform(transform.name)
      }
    })
    return this
  }

  private middlewares: TokenMiddleware[] = []

  registerMiddleware(...middlewares: TokenMiddleware[]) {
    for (const middleware of middlewares) {
      middleware.enforce ||= 'pre'
      this.middlewares.push(middleware)
    }
    return this
  }

  applyMiddlewares(enforce: EnforcePhase) {
    this.middlewares.forEach((middleware) => {
      if (middleware.enforce === enforce) {
        middleware.transform(this)
      }
    })
  }

  getReferences(value: string) {
    const refs = getReferences(value)
    return refs.map((ref) => this.getByName(ref)).filter(Boolean) as Token[]
  }

  usesReference(value: any) {
    if (!isString(value)) return false
    return this.getReferences(value).length > 0
  }

  addReferences() {
    this.allTokens.forEach((token) => {
      if (!this.usesReference(token.value)) return

      const references = this.getReferences(token.value)

      token.setExtensions({
        references: references.reduce(
          (object, reference) => {
            object[reference.name] = reference
            return object
          },
          {} as Record<string, any>,
        ),
      })
    })

    return this
  }

  filter(pattern: Partial<Token> | ((token: Token) => boolean)) {
    const predicate = typeof pattern === 'function' ? pattern : isMatching(pattern)
    return this.allTokens.filter(predicate)
  }

  addConditionalTokens() {
    this.allTokens.forEach((token) => {
      const conditionalTokens = token.getConditionTokens()
      if (conditionalTokens && conditionalTokens.length > 0) {
        conditionalTokens.forEach((token) => {
          this.registerToken(token)
        })
      }
    })

    return this
  }

  expandTokenReferences() {
    this.allTokens.forEach((token) => {
      token.expandReferences()
    })
    return this
  }

  colorMix = (value: string, tokenFn: (path: string) => string) => {
    if (!value || typeof value !== 'string') return { invalid: true, value }

    const slash = opacitySlash(value)
    const colorPath = slash === -1 ? value : value.slice(0, slash)
    const rawOpacity = slash === -1 ? '' : value.slice(slash + 1)

    if (!colorPath || !rawOpacity) {
      return { invalid: true, value: colorPath }
    }

    const colorToken = tokenFn(colorPath)
    const opacityToken = this.getByName(`opacity.${rawOpacity}`)?.value

    // A percentage `color-mix()` takes, from 0% to 100%, as an opacity token's 0 to 1 gives one.
    const opacity = opacityToken ? Number(opacityToken) * 100 : Number(rawOpacity)
    if (!(opacity >= 0 && opacity <= 100)) {
      return { invalid: true, value: colorPath }
    }

    const percent = opacityToken ? opacityPercent(opacityToken) : `${rawOpacity}%`
    const color = colorToken ?? colorPath

    return {
      invalid: false,
      color,
      value: `color-mix(in srgb, ${color} ${percent}, transparent)`,
    }
  }

  /**
   * Expand token references to their CSS variable
   */
  expandReferenceInValue(value: string) {
    const stale = findCurlyReference(value)
    if (stale) {
      throw new BambooError('INVALID_TOKEN', curlyReferenceMessage(stale, `the value \`${value}\``))
    }

    const withFallback = findFallbackReference(value)
    if (withFallback) {
      throw new BambooError('INVALID_TOKEN', fallbackReferenceMessage(withFallback, `the value \`${value}\``))
    }

    return expandTokenReferences(value, (path) => {
      if (!path) return

      if (opacitySlash(path) !== -1) {
        const mix = this.colorMix(path, this.view.getVar.bind(this.view))
        if (mix.invalid) {
          throw new BambooError('INVALID_TOKEN', 'Invalid color mix at ' + path + ': ' + mix.value)
        }

        return mix.value
      }

      const resolved = this.view.getVar(path)
      if (resolved) return resolved

      // If the path includes an unresolved token reference, we need to escape it
      return tokenPathRegex.test(path) ? esc(path) : path
    })
  }

  /**
   * The sentence `expandReferenceInValue` fails the build with for a retired spelling in `value`
   * — `{colors.red.300}`, or `token(spacing.4, 4px)` — or `undefined`. For a lint rule, so the
   * editor reports it in the build's words, from wherever the build would reach the value.
   */
  retiredReferenceMessage(value: string): string | undefined {
    const stale = findCurlyReference(value)
    if (stale) return curlyReferenceMessage(stale, `the value \`${value}\``)

    const withFallback = findFallbackReference(value)
    if (withFallback) return fallbackReferenceMessage(withFallback, `the value \`${value}\``)

    return undefined
  }

  /**
   * Whether `expandReferenceInValue` resolves a `token()` path to a variable.
   *
   * A `path/opacity` resolves when its colour does. `colorMix` fails loudly on an opacity it
   * cannot read, but hands an unknown colour through as text:
   * `color-mix(in srgb, colors.nope 50%, transparent)`.
   */
  resolvesReference(path: string) {
    const slash = opacitySlash(path)
    const color = slash === -1 ? path : path.slice(0, slash)
    // A colour written out stands for itself: `token(#000/64)` is `color-mix(in srgb, #000 64%, …)`.
    return isLiteralColor(color) || Boolean(this.view.getVar(color))
  }

  /**
   * Whether `expandReferenceInValue` takes a `token()` path without complaint: it resolves, and a
   * colour's opacity is a number or an `opacity` token, which `colorMix` fails the build on
   * otherwise. For a lint rule, which has nothing else to say it.
   */
  isValidReference(path: string) {
    if (!this.resolvesReference(path)) return false
    return opacitySlash(path) === -1 || !this.colorMix(path, this.view.getVar.bind(this.view)).invalid
  }

  /**
   * The `token()` paths in a value that name no token.
   *
   * `expandReferenceInValue` writes each one into the css as the escaped path, so
   * `calc(token(sizes.nope) + 2px)` ships as `calc(sizes\.nope + 2px)` and the declaration never
   * takes a token's value. Where the property accepts a name — a custom property, `font-family`,
   * `animation-name` — nothing downstream objects at all. The build's report and the lint rule
   * both ask this, so they cannot disagree about which references resolve.
   */
  unresolvedReferences(value: string): readonly string[] {
    const cached = this.unresolvedReferenceCache.get(value)
    if (cached) return cached

    const paths = tokenReferencePaths(value)
    if (!paths.length) return paths

    const found = paths.filter((path) => !this.resolvesReference(path))
    this.unresolvedReferenceCache.set(value, found)
    return found
  }

  /**
   * By value, because the build asks again of every atom in the sheet on every build, and a
   * dictionary does not change under its context: a config edit builds a new one.
   */
  private unresolvedReferenceCache = new Map<string, readonly string[]>()

  /**
   * Get the value of a token reference
   */
  resolveReference(value: string) {
    return expandReferences(value, (key) => this.getByName(key)?.value)
  }

  isDeprecated(name: string) {
    return this.deprecated.has(name)
  }

  build() {
    this.applyMiddlewares('pre')
    this.transformTokens('pre')
    this.addConditionalTokens()
    this.addReferences()
    this.expandTokenReferences()
    this.applyMiddlewares('post')
    this.transformTokens('post')
    this.assertDistinctVars()
    this.setComputedView()

    return this
  }

  /**
   * Refuses two token paths that declare one custom property with different values.
   *
   * A readable name is the path dash-cased, so `colors.text.neutralMain`, `colors.text.neutral-main`
   * and `colors.text.neutral.main` all declare `--colors-text-neutral-main`. The view keeps one
   * value per variable and condition, the last one registered, and every reference to the other
   * token renders it: a `neutralMain` declared `#654321` rendering as `neutral.main`'s `#123456`,
   * with nothing reported. It is the accident `formatCssVar` refuses under `hash.cssVar`, reached
   * through readable names, and it follows the token everywhere it is referenced the same way.
   *
   * Equal values pass, since that is how an alias kept for compatibility is written: whichever
   * declaration survives, both tokens render what they declared. So does a condition only one of
   * them declares, which the other then follows into a theme or a colour scheme, as an alias
   * should. A `token()` reference to the other token is not equal. It expands to the variable they
   * share, and where its declaration is the one that survives, the variable refers to itself, which
   * breaks both.
   *
   * Read off what `processVars` declares, after every transform, so the values compared are the
   * ones the stylesheet would write.
   */
  private assertDistinctVars() {
    const declared = new Map<string, { name: string; value: string }>()

    for (const token of this.allTokens) {
      const { condition, isNegative, isVirtual, theme, var: name } = token.extensions
      if (isNegative || (!theme && isVirtual) || !condition || !name) continue

      const value = typeof token.value === 'string' ? token.value : JSON.stringify(token.value)
      const key = `${condition}\u0000${name}`
      const first = declared.get(key)

      if (first === undefined) {
        declared.set(key, { name: token.name, value })
        continue
      }

      if (first.name === token.name || first.value === value) continue

      const under = condition === 'base' ? '' : ` under \`${condition}\``
      throw new BambooError(
        'TOKEN_COLLISION',
        `Two tokens declare the css variable \`${name}\`${under} with different values:\n` +
          `  ${first.name}: ${first.value}\n  ${token.name}: ${value}\n` +
          `Only one declaration survives, and every reference to the other token would silently take its value.`,
        {
          hint:
            'A token path is dash-cased into its variable, so `neutralMain`, `neutral-main` and `neutral.main` ' +
            'all declare the same one. Rename one of the two; or, for an alias kept for compatibility, give it ' +
            'the same value, written out: a `token()` reference to the other expands to the variable they share.',
        },
      )
    }
  }

  get isEmpty() {
    return this.allTokens.length === 0
  }

  view!: ReturnType<TokenDictionaryView['getTokensView']>

  setComputedView() {
    this.view = new TokenDictionaryView(this).getTokensView()
    return this
  }
}

/* -----------------------------------------------------------------------------
 * Computed token views
 * -----------------------------------------------------------------------------*/

type ConditionName = string
type TokenName = string
type VarName = string
type VarRef = string
type TokenValue = string
type ColorPalette = string

export class TokenDictionaryView {
  constructor(private dictionary: TokenDictionary) {
    this.dictionary = dictionary
  }

  getTokensView() {
    const conditionMap = new Map<ConditionName, Set<Token>>()
    const categoryMap = new Map<TokenCategory, Map<TokenName, Token>>()
    const colorPalettes = new Map<ColorPalette, Map<VarName, VarRef>>()
    const colorPaletteTokens = new Map<ColorPalette, Set<string>>()
    const valuesByCategory = new Map<TokenCategory, Map<VarName, TokenValue>>()
    const flatValues = new Map<TokenName, VarRef>()
    const rawValues = new Map<TokenName, TokenValue>()
    const vars = new Map<ConditionName, Map<VarName, TokenValue>>()

    this.dictionary.allTokens.forEach((token) => {
      this.processCondition(token, conditionMap)
      this.processColorPalette(token, colorPalettes, colorPaletteTokens, this.dictionary.byName)
      this.processCategory(token, categoryMap)
      this.processValue(token, valuesByCategory, flatValues, rawValues)
      this.processVars(token, vars)
    })

    const json = mapToJson(valuesByCategory) as Record<string, Record<string, string>>
    return {
      conditionMap,
      categoryMap,
      colorPalettes,
      vars,
      values: flatValues,
      json,
      valuesByCategory,
      get: memo((path: string, fallback?: string | number) => {
        return (rawValues.get(path) ?? fallback) as string
      }),
      getVar: memo((path: string, fallback?: string | number) => {
        return (flatValues.get(path) ?? fallback) as string
      }),
      getCategoryValues: memo((category: string) => {
        const result = json[category]
        if (result != null) {
          return result
        }
      }),
      getColorPaletteValues: memo((palette: string): string[] => {
        const tokens = colorPaletteTokens.get(palette)
        if (!tokens) return []
        return Array.from(tokens).sort()
      }),
    }
  }

  private processCondition(token: Token, group: Map<string, Set<Token>>) {
    const { condition } = token.extensions
    if (!condition) return

    if (!group.has(condition)) group.set(condition, new Set())
    group.get(condition)!.add(token)
  }

  private processColorPalette(
    token: Token,
    group: Map<string, Map<string, string>>,
    tokenPaths: Map<string, Set<string>>,
    byName: Map<string, Token>,
  ) {
    const extensions = token.extensions as TokenExtensions<ColorPaletteExtensions>
    const { colorPalette, colorPaletteRoots, isVirtual } = extensions
    if (!colorPalette || isVirtual) return

    colorPaletteRoots.forEach((colorPaletteRoot) => {
      const formated = this.dictionary.formatTokenName(colorPaletteRoot)
      if (!group.has(formated)) {
        group.set(formated, new Map())
      }
      if (!tokenPaths.has(formated)) {
        tokenPaths.set(formated, new Set())
      }

      const virtualPath = replaceRootWithColorPalette([...token.path], [...colorPaletteRoot])
      const virtualName = this.dictionary.formatTokenName(virtualPath)
      const virtualToken = byName.get(virtualName)
      if (!virtualToken) return

      const virtualVar = virtualToken.extensions.var
      group.get(formated)!.set(virtualVar, token.extensions.varRef)

      const tokenPath = this.dictionary.formatTokenName(virtualPath.slice(1))
      tokenPaths.get(formated)!.add(tokenPath)

      if (extensions.isDefault && colorPaletteRoot.length === 1) {
        const colorPaletteName = this.dictionary.formatTokenName(['colors', 'colorPalette'])
        const colorPaletteToken = byName.get(colorPaletteName)
        if (!colorPaletteToken) return

        const name = this.dictionary.formatTokenName(token.path)
        const virtualToken = byName.get(name)
        if (!virtualToken) return

        const keyPath = extensions.colorPaletteTokenKeys[0]?.filter(Boolean)
        if (!keyPath.length) return

        const formated = this.dictionary.formatTokenName(colorPaletteRoot.concat(keyPath))
        if (!group.has(formated)) {
          group.set(formated, new Map())
        }

        group.get(formated)!.set(colorPaletteToken.extensions.var, virtualToken.extensions.varRef)
      }
    })
  }

  private processCategory(token: Token, group: Map<string, Map<string, Token>>) {
    const { category, prop } = token.extensions
    if (!category) return

    if (!group.has(category)) group.set(category, new Map())
    group.get(category)!.set(prop, token)
  }

  private processValue(
    token: Token,
    byCategory: Map<string, Map<string, string>>,
    flatValues: Map<string, string>,
    rawValues: Map<string, string>,
  ) {
    const { category, prop, varRef, isNegative, isVirtual, condition } = token.extensions
    if (!category) return

    if (!byCategory.has(category)) byCategory.set(category, new Map())
    const value = isNegative ? (token.extensions.condition !== 'base' ? token.originalValue : token.value) : varRef
    byCategory.get(category)!.set(prop, value)
    flatValues.set(token.name, value)

    // Store raw value matching runtime behavior:
    // Use varRef for virtual tokens or non-base conditions, otherwise use raw token.value
    //
    // Negatives are read off `value` above instead. A negative token has no variable of its
    // own -- `addCssVariables` formats its var from `originalPath`, so `varRef` names the
    // *positive* counterpart and handing that back drops the sign. Only conditional negatives
    // took that branch (a base one already resolved to its negated `token.value`), which made
    // `token.value('spacing.-gutter')` a positive length whenever `spacing.gutter` carried a
    // condition.
    const rawValue = isNegative ? value : isVirtual || condition !== 'base' ? varRef : token.value
    rawValues.set(token.name, rawValue)
  }

  private processVars(token: Token, group: Map<string, Map<string, string>>) {
    const { condition, isNegative, isVirtual, var: varName, theme } = token.extensions
    if (isNegative || (!theme && isVirtual) || !condition) return

    if (!group.has(condition)) group.set(condition, new Map())
    group.get(condition)!.set(varName, token.value)
  }
}

/**
 * Replaces the colorPaletteRoot in token.path with 'colorPalette'
 * @example replaceRootWithColorPalette(['colors', 'button', 'red', '500'], ['button', 'red'])
 * // => ["colors", "colorPalette", "500"]
 */
function replaceRootWithColorPalette(path: string[], colorPaletteRoot: string[]) {
  // Find the starting index of colorPaletteRoot in path
  const startIndex = path.findIndex((element, index) =>
    colorPaletteRoot.every((rootElement, rootIndex) => path[index + rootIndex] === rootElement),
  )

  if (startIndex === -1) {
    // colorPaletteRoot not found in path, return original path
    return path
  }

  // Remove the elements of colorPaletteRoot from path
  path.splice(startIndex, colorPaletteRoot.length)

  // Insert 'colorPalette' at the startIndex
  path.splice(startIndex, 0, 'colorPalette')

  return path
}

const tokenPathRegex = /\w+\.\w+/
