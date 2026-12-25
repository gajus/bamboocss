import {
  Context,
  pruneKeyframes,
  type AtomOrigin,
  prunePreflight,
  prunesPreflight,
  pruneTokenVars,
  type InvalidDeclaration,
  type StyleDecoder,
  type Stylesheet,
  type UnresolvedTokenCall,
  type UnresolvedTokenRef,
} from '@bamboocss/core'
import { logger } from '@bamboocss/logger'
import { cssVar, cssVarRefs, groupBy, isObject, truncateList, BambooError } from '@bamboocss/shared'
import type { ArtifactId, CssArtifactType, LoadConfigResult, SpecFile, SpecType, SpecTypeMap } from '@bamboocss/types'
import { match } from 'ts-pattern'
import { generateArtifacts } from './artifacts'
import { generateGlobalCss } from './artifacts/css/global-css'
import { generateKeyframeCss } from './artifacts/css/keyframe-css'
import { generateParserCss } from './artifacts/css/parser-css'
import { generateResetCss } from './artifacts/css/reset-css'
import { generateStaticCss } from './artifacts/css/static-css'
import { generateTokenCss } from './artifacts/css/token-css'
import { getThemeCss } from './artifacts/js/themes'
import { generateColorPaletteSpec } from './spec/color-palette'
import { generateConditionsSpec } from './spec/conditions'
import { generateKeyframesSpec } from './spec/keyframes'
import { generateMixinsSpec } from './spec/mixins'
import { generatePatternsSpec } from './spec/patterns'
import { generateRecipesSpec } from './spec/recipes'
import { generateThemesSpec } from './spec/themes'
import { generateSemanticTokensSpec, generateTokensSpec } from './spec/tokens'

/** A `token()` call naming no token, and where it is as the build prints it: `src/card.tsx:12:5`. */
export interface UnresolvedTokenCallSite {
  call: UnresolvedTokenCall
  where: string
}

const NO_CALLS: readonly UnresolvedTokenCallSite[] = []

export class Generator extends Context {
  constructor(conf: LoadConfigResult) {
    super(conf)
  }

  getArtifacts = (ids?: ArtifactId[] | undefined) => {
    return generateArtifacts(this, ids)
  }

  appendCssOfType = (type: CssArtifactType, sheet: Stylesheet) => {
    match(type)
      .with('preflight', () => generateResetCss(this, sheet))
      .with('tokens', () => generateTokenCss(this, sheet))
      .with('static', () => generateStaticCss(this, sheet))
      .with('global', () => generateGlobalCss(this, sheet))
      .with('keyframes', () => generateKeyframeCss(this, sheet))
      .otherwise(() => {
        throw new BambooError(
          'UNKNOWN_ARTIFACT',
          `Unknown CSS artifact type: "${type}". Expected one of: preflight, tokens, static, global, keyframes`,
        )
      })
  }

  appendLayerParams = (sheet: Stylesheet) => {
    sheet.layers.root.prepend(sheet.layers.params)
  }

  appendBaselineCss = (
    sheet: Stylesheet,
    { atomizeRecipes = false, componentRecipes = false }: { atomizeRecipes?: boolean; componentRecipes?: boolean } = {},
  ) => {
    if (this.config.preflight) this.appendCssOfType('preflight', sheet)
    if (!this.tokens.isEmpty) this.appendCssOfType('tokens', sheet)
    generateStaticCss(this, sheet, { atomizeRecipes, componentRecipes })
    this.appendCssOfType('global', sheet)
    if (this.config.theme?.keyframes) this.appendCssOfType('keyframes', sheet)
  }

  appendParserCss = (sheet: Stylesheet) => {
    const decoder = this.decoder.collect(this.encoder)
    sheet.processDecoder(decoder)
  }

  /**
   * Drop token css variables nothing can reach. Call this only once the sheet holds the
   * whole stylesheet — a baseline-only sheet has no utilities to reference anything, so
   * every token would look unused.
   *
   * `keep` carries references this cannot see for itself; see `collectTokenReferences`.
   */
  pruneTokens = (sheet: Stylesheet, keep?: Set<string>, tokensReachableFromJs = true) => {
    // `prune.tokens` governs the token declarations; `prune.propertyRegistrations` governs
    // the `@property` rules a utility registers. Two flags because they answer to different
    // evidence: a token can be reached by a name this pass never sees -- `token()` with a
    // path assembled at runtime -- and a registration has no such surface. Nothing hands one
    // to javascript, and it is not part of the token api, so "does the finished stylesheet
    // mention it" is the whole question.
    //
    // They were one flag, and the registrations were dropped even when it was off -- so an
    // option documented as keeping every token declaration quietly removed something else,
    // and there was no way at all to keep them.
    const pruneVars = this.config.prune?.tokens !== false
    const pruneRegistrations = this.config.prune?.propertyRegistrations ?? true

    const layers = sheet.layers

    const result = pruneTokenVars({
      scan: [
        layers.reset,
        layers.base,
        layers.tokens,
        layers.recipes,
        layers.recipes_base,
        layers.recipes_slots,
        layers.recipes_slots_base,
        layers.utilities,
        layers.compositions,
      ],
      target: layers.tokens,
      // An empty set offers nothing for removal, so the same walk prunes registrations
      // alone. `pruneTokenVars` already handles this — it is the shape a theme declaring
      // no tokens at all arrives in.
      tokenVars: pruneVars ? this.getTokenVarNames() : new Set<string>(),
      paletteVars: pruneVars ? this.getPaletteVarNames() : undefined,
      keep: new Set([
        ...this.getAlwaysKeptTokenVars(tokensReachableFromJs),
        ...this.getThemeTokenVars(),
        ...(keep ?? []),
      ]),
      // `@property` rules land in `base`, alongside `global.css`. Only the ones a utility
      // registered are offered — a user's own, written through `global.vars`, are not.
      registeredProperties: pruneRegistrations ? new Set(this.utility.customProperties.keys()) : new Set<string>(),
      propertyTarget: layers.base,
    })

    logger.debug(
      'prune:tokens',
      `Removed ${result.removed} unused token css variable(s), ${result.removedPalette} unread palette declaration(s) ` +
        `and ${result.removedProperties} unused @property rule(s)`,
    )

    return result
  }

  /**
   * Drop the parts of the reset that style elements the source never renders.
   *
   * Off unless asked for. Unlike the token and keyframe passes there is no way to prove this
   * from the build: an element rendered by a dependency, by `dangerouslySetInnerHTML` or by
   * markdown is invisible to a scan of your own source, and the failure is an element quietly
   * losing its reset rather than anything that reports itself.
   */
  /** Whether this context has already named what the reset lost; see `prunePreflight`. */
  private reportedPreflightPrune = false

  prunePreflight = (sheet: Stylesheet, rendered: Set<string>) => {
    const { preflight } = this.config
    if (!prunesPreflight(preflight)) return

    // A scoped reset writes the scope onto every selector, so the pass has to be told what
    // to strip. Without it nothing reports an element and the whole pass is a silent no-op.
    const scope = isObject(preflight) ? preflight.scope : undefined

    const result = prunePreflight({ target: sheet.layers.reset, rendered, scope })

    /**
     * Said out loud, and by name.
     *
     * `info` rather than `debug` because this only runs for a project that asked for it, so
     * there is nobody to be noisy at — and because the objection to this pass is that being
     * wrong is silent. An element rendered by a dependency's component, by markdown, or by
     * `dangerouslySetInnerHTML` is invisible to the scan, loses its reset, and reports
     * nothing; a list of what went is the only way a reader can check that against what they
     * know their own app renders.
     *
     * Names rather than counts, for the same reason. "Removed 8 rules" is unverifiable.
     */
    // Once per context, not once per build of one. A watch rebuild, a dev-server invalidation
    // and each environment of a multi-environment build all reach this with the same answer,
    // and the answer is a static fact about the project: repeating it on every save is how a
    // line worth reading becomes one nobody does. A config edit builds a new context, which is
    // exactly when the answer can change.
    if (result.removedElements.size && !this.reportedPreflightPrune) {
      this.reportedPreflightPrune = true
      // Not truncated. The list *is* the feature — a reader checks it against the elements
      // they know their app renders — and the reset binds 41 elements, so the whole of it is
      // one short line. `truncateList` caps at ten by default, which hid half of them.
      logger.info(
        'prune:preflight',
        `Reset rules removed for ${result.removedElements.size} element(s) your source never renders: ` +
          `${[...result.removedElements].sort().join(', ')}. ` +
          `Anything rendered by a dependency, by markdown, or through \`dangerouslySetInnerHTML\` is invisible ` +
          `to this scan — check the list, or set \`preflight: { prune: false }\`.`,
      )
    }

    return result
  }

  /**
   * Drop `@keyframes` nothing can reach. Same completeness requirement as
   * `pruneTokens`: the sheet has to hold the whole stylesheet, or every keyframe looks
   * unused for want of a utility to reference it.
   *
   * `keep` carries names this cannot see for itself; see `collectKeyframeReferences`.
   *
   * `reachableVars` is `pruneTokens`' answer about custom properties, which has to be handed
   * over rather than re-derived here. A token kept by a reader outside the stylesheet — a
   * `token()` call, a `prune.keepTokens` pattern, a theme, a `globalCss` export — is
   * reachable to that pass and invisible to this one, so deriving it again from the css
   * deletes the `@keyframes` out from under a declaration that ships. Every caller that
   * prunes both hands it over.
   *
   * Omitting it falls back to what `prune.tokens` implies. Under `false` that is `'all'`: no
   * token declaration is removable, so each one ships and keeps the keyframe it names —
   * and `false` is precisely the setting chosen because something outside the stylesheet
   * reads them. Otherwise it is the css alone, which is what a caller running this pass
   * without the other one is asking for.
   */
  pruneKeyframes = (sheet: Stylesheet, keep?: Set<string>, reachableVars?: Set<string> | 'all') => {
    if (!this.config.prune?.keyframes) return

    const layers = sheet.layers
    const keyframeNames = new Set(Object.keys(this.config.theme?.keyframes ?? {}))

    const result = pruneKeyframes({
      scan: [
        layers.reset,
        layers.base,
        layers.tokens,
        layers.recipes,
        layers.recipes_base,
        layers.recipes_slots,
        layers.recipes_slots_base,
        layers.utilities,
        layers.compositions,
      ],
      // `generateKeyframeCss` appends into the token layer.
      target: layers.tokens,
      keyframeNames,
      keep: new Set([...this.getThemeKeyframeNames(keyframeNames), ...(keep ?? [])]),
      reachableVars: reachableVars ?? (this.config.prune?.tokens === false ? 'all' : undefined),
    })

    logger.debug('prune:keyframes', `Removed ${result.removed} unused keyframe(s)`)

    return result
  }

  /**
   * Keyframes the themes name.
   *
   * A theme is emitted as its own artifact and injected at runtime, so its css is not in
   * the sheet being pruned. A theme that points an animation token at a different
   * keyframe than the base does — `--animations-enter: fade-in` in the base and
   * `slide-up` under `dark` — would otherwise have that keyframe removed, because
   * nothing in the pruned sheet ever names it.
   */
  private getThemeKeyframeNames = (keyframeNames: Set<string>) => {
    const names = new Set<string>()
    const themes = this.config.theme?.variants
    if (!themes || !keyframeNames.size) return names

    for (const themeName of Object.keys(themes)) {
      // Raw css text rather than declaration values, so the separator has to be
      // everything a name cannot contain.
      for (const token of getThemeCss(this, themeName).split(/[^\w-]+/)) {
        if (keyframeNames.has(token)) names.add(token)
      }
    }

    return names
  }

  /**
   * Every custom property the token system declares. Used as the allow-list of what may
   * be removed, so custom properties from `globalCss` are never touched.
   */
  private getTokenVarNames = () => {
    const names = new Set<string>()
    for (const values of this.tokens.view.vars.values()) {
      for (const name of values.keys()) names.add(name)
    }
    return names
  }

  /** The virtual properties a `colorPalette` writes. @see PruneOptions.paletteVars in prune-tokens */
  private getPaletteVarNames = () => {
    const names = new Set<string>()
    for (const { path, extensions } of this.tokens.allTokens) {
      // A theme's own tokens are virtual as well, and are declared by the theme.
      if (extensions.isVirtual && !extensions.theme && path[1] === 'colorPalette') names.add(extensions.var)
    }
    for (const name of this.getTokenVarNames()) names.delete(name)
    return names
  }

  /**
   * Everything the themes refer to.
   *
   * A theme is emitted as its own artifact and injected at runtime, so its css is not in
   * the sheet being pruned and nothing there points at what it needs. A theme that maps a
   * token onto a base colour would otherwise be left referring to a declaration that has
   * been removed.
   */
  private getThemeTokenVars = () => {
    const names = new Set<string>()
    const themes = this.config.theme?.variants
    if (!themes) return names

    for (const themeName of Object.keys(themes)) {
      for (const name of cssVarRefs(getThemeCss(this, themeName))) {
        names.add(name)
      }
    }

    return names
  }

  /**
   * The token declarations held open so a runtime `token()` can answer for any path.
   *
   * `token()` hands javascript the *variable reference* for every token, so a path the build
   * cannot resolve could name any of them and every declaration has to survive. That is a
   * blunt instrument, and deliberately so: the alternative failure is a `var()` with no
   * declaration behind it, which resolves to the guaranteed-invalid value and inherits
   * rather than falling back — silently wrong, which is worse than visibly large.
   *
   * It used to be narrower, because `token()` used to return a *literal* for a plain token
   * and only a `var()` for virtual, conditional and negative ones. That split is gone, and
   * narrowing this to match it would now strand exactly the base tokens the old split made
   * safe.
   *
   * So the gate below carries the whole saving. `styled-system/tokens` is generated into the
   * project, so nothing outside it can import them -- if no file under `include` reaches for
   * a token from javascript, no caller exists to serve and the declarations are as prunable
   * as any other.
   *
   * That gate is all-or-nothing per project, which is the coarse part worth fixing next: a
   * project whose token calls all resolve to string literals needs none of this, because
   * `collectTokenReferences` already kept those paths by name. Deciding that needs the
   * reference accounting the gate does not do yet -- see `tokensReachableFromJs`.
   */
  private getAlwaysKeptTokenVars = (tokensReachableFromJs: boolean) => {
    const names = new Set<string>()

    if (!tokensReachableFromJs) return names

    // Mirrors what `generateTokenJs` puts in the map, which is the only thing a runtime
    // caller can receive: `variable` is `varRef` for every token, and `value` is that same
    // `varRef` for a virtual or conditional token and the literal otherwise.
    this.tokens.allTokens.forEach((token) => {
      const { var: varName } = token.extensions

      if (varName) names.add(varName.startsWith('--') ? varName : `--${varName}`)

      // The literal side, which matters for one shape: a negative token is never declared
      // itself -- its value is `calc(var(--spacing-4) * -1)`, so what has to survive is its
      // positive counterpart's declaration. Guarded because a token's value need not be a
      // string; a `fontWeights` entry stays a number through the dictionary.
      if (typeof token.value === 'string') {
        for (const name of cssVarRefs(token.value)) {
          names.add(name)
        }
      }
    })

    return names
  }

  getParserCss = (decoder: StyleDecoder) => {
    return generateParserCss(this, decoder)
  }

  /**
   * Each atom's first call site, by the class name the sheet writes it under.
   *
   * Only what the encoder recorded — see `StyleEncoder.recordOrigins` — so empty unless an
   * integration asked for origins. Several hashes can decode to one class; the first wins.
   */
  getAtomOrigins = (): Map<string, AtomOrigin> => {
    const byHash = this.encoder.atomOrigins()
    const origins = new Map<string, AtomOrigin>()
    if (!byHash.size) return origins
    for (const atom of this.decoder.collect(this.encoder).atomic) {
      const origin = byHash.get(atom.hash)
      if (origin && !origins.has(atom.className)) origins.set(atom.className, origin)
    }
    return origins
  }

  getCss = (stylesheet?: Stylesheet) => {
    const sheet = stylesheet ?? this.createSheet()
    let css = sheet.toCss({ minify: this.config.minify })

    if (this.hooks['cssgen:done']) {
      css = this.hooks['cssgen:done']({ artifact: 'styles.css', content: css }) ?? css
    }

    this.checkSheet(sheet)
    this.reportUnhashedVars(css)

    return css
  }

  /** The names `reportUnhashedVars` has already reported, for the life of the context. */
  private reportedUnhashedVars = new Set<string>()

  /**
   * Warn of a `var()` in the stylesheet naming a token's variable as it is spelled without hashing.
   *
   * Under `hash` the sheet declares `--bDjYrS`, so a hand-written `var(--colors-border-error)` reads
   * nothing and the browser drops the declaration holding it. `hash: 'auto'` hashes a production
   * build alone, so the same style works in the dev server. A name the sheet declares itself, as
   * `global.css` can, is left alone.
   */
  private reportUnhashedVars = (css: string) => {
    if (!this.hash.tokens) return

    const read = new Set(cssVarRefs(css))
    const found = new Map<string, string>()
    for (const token of this.tokens.allTokens) {
      if (token.extensions.isNegative) continue
      const { var: name } = cssVar(token.path.filter(Boolean).join('-'), { prefix: this.tokens.prefix })
      if (!read.has(name) || this.reportedUnhashedVars.has(name) || css.includes(`${name}:`)) continue
      found.set(name, token.name)
    }
    if (!found.size) return
    for (const name of found.keys()) this.reportedUnhashedVars.add(name)

    const detail = truncateList(
      Array.from(found, ([name, path]) => `- \`var(${name})\` — write \`token(${path})\``),
      { limit: 25, unit: 'variable', separator: '\n' },
    )
    logger.warn(
      'tokens:unhashed',
      `${found.size} token variable(s) are read by a name this build does not declare:\n\n${detail}\n\n` +
        `\`hash\` renames token variables, so each of these resolves to nothing and the browser drops the ` +
        `declaration reading it. Reference the token instead, and the build writes the name it declares.`,
    )
  }

  /** What a finished sheet answers to before it is written out. */
  private checkSheet = (sheet: Stylesheet) => {
    this.assertNoUnresolvedTokens(sheet)
    this.reportRawValues()
    this.reportInvalidDeclarations(sheet)
  }

  /**
   * Fail on a style value shaped like a token path that names no token.
   *
   * Only under `unresolvedToken: 'error'` — see that option for why this one is graded and a
   * dead binding is not.
   *
   * Two sources, because neither sees the whole build.
   *
   * **Atomic styles are read off the decoded sheet** rather than accumulated as `transform`
   * runs, and that is the load-bearing part for them. A `Context` outlives rebuilds while the
   * decoder memoizes each atom by hash, so on the second build of the same source `transform`
   * is never re-entered: an accumulating record either keeps a finding past the edit that
   * fixed it — wedging a dev server — or is cleared and then never refilled, which passes a
   * build whose source is still broken. That second one is the worse failure and is what an
   * earlier version of this did.
   *
   * `decoder.atomic` has neither problem, because it is not a record of what happened — it is
   * what the sheet is built from, and each result keeps the `prop` and `value` it was written
   * with. So the question asked is the one that matters: does the stylesheet *being emitted*
   * contain a declaration the browser will drop.
   *
   * Within a watch process that set is cumulative, and so is the css: extraction is additive,
   * so the rule for a style deleted from source is still in the sheet until the process
   * restarts. This reports the same way for the same reason — the declaration really is still
   * in the file being written, and saying otherwise would be a check that disagreed with its
   * own output. A production build is a fresh process and sees only what its source asked
   * for.
   *
   * **Config-derived styles are not in that set at all**, which is the gap this used to have.
   * `globalCss`, the reset, config recipes and compositions serialize through
   * `transformStyles`, and that clones the decoder — so their atoms land in a throwaway and
   * `decoder.atomic` never hears about them. Reading only the sheet made `'error'` *quieter*
   * than the default on exactly those styles: the warning was suppressed in favour of a check
   * that could not see them, so a bad token in `globalCss` warned with the option unset and
   * then passed silently with it set to `'error'`. `utility.unresolvedTokens` is the record of
   * what only `transform` can see; see it for why accumulating is right for that half.
   *
   * Both halves key on `property:path` with shorthands resolved, so a value that does reach
   * both — every atomic style is transformed once before it is memoized — is one finding.
   *
   * **A `token()` call naming no token is in neither.** The build evaluates it to `undefined`, as
   * the runtime would, so the property it was written into is dropped before anything is encoded
   * and no atom holds the mistake. Extraction records it by file instead — see
   * `unresolvedTokenCalls` — and it is reported here, beside the values, so one build names every
   * missing token however it was asked for.
   *
   * Here rather than beside the asserts in `BambooContext` because this is where the sheet
   * exists: those all run during extraction, before anything has been decoded. Every path
   * that emits css comes through `getCss`.
   */
  /**
   * Report every raw CSS value in the source, under `strictValues`.
   *
   * The policy is "everything goes through the theme", and the brackets are what make reaching
   * outside it visible: `fontSize: '[14px]'` says so in the source, where `fontSize: '14px'`
   * reads exactly like using the scale.
   *
   * Read off `decoder.atomic` — the styles the *source* produced — so a preset's own reset and
   * a config recipe are not held to a project's policy about its own code. That is the whole
   * reason this is a separate pass rather than a branch in `transform`, which sees both.
   *
   * A keyword is not a raw value; see `isRawValue` for why that distinction needs the grammar
   * and is what the type-level version of this setting could never draw.
   */
  reportRawValues = () => {
    if (!this.config.strictValues) return

    const found = new Map<string, { prop: string; value: string }>()

    for (const atom of this.decoder.atomic) {
      const { prop, value } = atom.entry
      if (typeof prop !== 'string' || (typeof value !== 'string' && typeof value !== 'number')) continue

      const written = String(value)
      if (!this.utility.isRawValue(prop, written)) continue

      const key = this.utility.resolveShorthand(prop)
      // One finding per mistake, matching the unresolved-token pass: the same value under
      // `base`, `_hover` and two breakpoints is four atoms and one thing to change.
      found.set(`${key}:${written}`, { prop: key, value: written })
    }

    if (!found.size) return

    const describe = (values: Iterable<{ prop: string; value: string }>, count: string) => {
      const detail = truncateList(
        Array.from(values, ({ prop, value }) => `- \`${prop}: ${value}\` — write \`[${value}]\` to mean it.`),
        { limit: 25, unit: 'value', separator: '\n' },
      )
      return (
        `${count} style value(s) are raw css rather than tokens:\n\n${detail}\n\n` +
        `\`strictValues\` asks every value to come from the theme, so reaching outside it is visible in the ` +
        `source. Write \`[value]\` to mean one literally, or add it to your tokens.`
      )
    }

    // `error` fails each build on everything the source holds.
    if (this.config.validation === 'error')
      throw new BambooError('STRICT_VALUES', describe(found.values(), `${found.size}`))

    // `warn` says each value once: a client and a server build emit the sheet each, and a dev
    // server on every edit, and each repeated the whole list.
    const fresh = [...found].filter(([id]) => !this.reportedRawValues.has(id))
    if (!fresh.length) return
    for (const [id] of fresh) this.reportedRawValues.add(id)
    const count = fresh.length < found.size ? `${fresh.length} more, of ${found.size},` : `${fresh.length}`
    logger.warn(
      'strict-values',
      describe(
        fresh.map(([, finding]) => finding),
        count,
      ),
    )
  }

  /** The raw values `warn` has already reported, keyed `property:value`, for the life of the context. */
  private reportedRawValues = new Set<string>()

  assertNoUnresolvedTokens = (sheet?: Stylesheet) => {
    const severity = this.utility.unresolvedToken
    if (severity.token !== 'error' && severity.grammar !== 'error') return

    // Each kept as long as what holds it: the config for the context, the sheet's own serialized
    // styles, the inline recipes registered now. @see Utility.serializedUnresolvedTokens
    const found = new Map<string, UnresolvedTokenRef>(this.utility.serializedUnresolvedTokens)
    if (sheet) for (const [id, ref] of sheet.unresolvedTokens) found.set(id, ref)
    for (const [id, ref] of this.recipes.inlineUnresolvedTokens()) found.set(id, ref)

    for (const atom of this.decoder.atomic) {
      const { prop, value } = atom.entry
      if (typeof value !== 'string' || typeof prop !== 'string') continue

      // The predicate `transform` records with, so the two halves key one mistake the same way
      // — shorthand resolved, `!important` and a `/opacity` modifier stripped — and a value both
      // can see is one finding. Keyed per mistake, too: the same typo under `base`, `_hover` and
      // two breakpoints is four atoms and one thing to fix.
      for (const [id, ref] of this.utility.findUnresolvedTokens(prop, value)) found.set(id, ref)
    }

    // Only the half that is graded `error` fails the build. The other half has already been
    // warned about as it was transformed; escalating it here would make the setting mean
    // something different depending on which side of the check noticed.
    for (const [id, ref] of found) {
      if (severity[ref.kind] !== 'error') found.delete(id)
    }

    // A call is the token half by construction: it is asked for a token and nothing else.
    const calls =
      severity.token === 'error' && this.unresolvedTokenCalls.size
        ? Array.from(this.unresolvedTokenCalls.values()).flat()
        : NO_CALLS

    if (!found.size && !calls.length) return

    const sections: string[] = []

    if (found.size) {
      // One line each, so the cap is generous relative to the block-shaped lists elsewhere: a
      // theme rename can leave a few dozen of these and seeing the shape of them is the point.
      const detail = truncateList(
        // The same sentence the warning prints, so the two modes cannot describe one mistake
        // differently — which is the whole reason both go through `explainUnresolvedToken`.
        Array.from(found.values(), (ref) => `- ${this.utility.explainUnresolvedToken(ref)}`),
        { limit: 25, unit: 'value', separator: '\n' },
      )

      sections.push(
        `${found.size} style value(s) name a token that does not exist:\n\n${detail}\n\n` +
          `Each is emitted as written, which parses — so the stylesheet is valid and nothing ` +
          `downstream objects. The browser drops the declaration at compute time and the style is ` +
          `simply absent from the element, which surfaces as "this never applied" a long way from ` +
          `the typo that caused it. Write \`[value]\` to mark a bare value as a literal, or set ` +
          `\`unresolvedToken: 'warn'\` to report these without failing.`,
      )
    }

    if (calls.length) {
      // By the mistake rather than the call site, as a dead binding is reported: a token renamed
      // away is called across an app at once, and one line per site repeats one sentence.
      const detail = truncateList(
        Array.from(
          groupBy(calls, ({ call }) => `${call.method}\0${call.path}`),
          ([, sites]) => {
            const shown = sites.slice(0, 3).map(({ where }) => where)
            const rest = sites.length > 3 ? ` and ${sites.length - 3} more` : ''
            return `- ${this.utility.explainUnresolvedTokenCall(sites[0]!.call)} At ${shown.join(', ')}${rest}.`
          },
        ),
        { limit: 25, unit: 'path', separator: '\n' },
      )

      sections.push(
        `${calls.length} \`token()\` call(s) name a token that does not exist:\n\n${detail}\n\n` +
          `A call naming no token returns \`undefined\`, and the build reads it the same way: a style ` +
          `property it was written into is left out, so no rule is emitted for it and nothing in the ` +
          `browser says why. Set \`unresolvedToken: 'warn'\` to report these without failing.`,
      )
    }

    throw new BambooError('UNRESOLVED_TOKEN', sections.join('\n\n'))
  }

  /**
   * Every `token()` call extraction found naming no token, by the file it is in.
   *
   * Filled by extraction (`BambooContext.parseFile`), which is the only place a call is seen: the
   * property it was written into is dropped before anything reaches the sheet, so there is no atom
   * to read the mistake off, and its file is where it lives. Each file's entry is replaced
   * whenever the file is read again and dropped when it goes, so a fix takes on the next pass.
   */
  unresolvedTokenCalls = new Map<string, UnresolvedTokenCallSite[]>()

  /**
   * The findings `warn` has already printed, keyed `property:value`.
   *
   * A dev server emits the sheet on every edit, and extraction is additive within a watch, so
   * a finding that warned on every rebuild would bury the edit that introduced the next one.
   * Per process, like the sheet it describes.
   */
  private reportedInvalidDeclarations = new Set<string>()

  /**
   * Report every declaration in the sheet just emitted that its property's grammar rejects.
   *
   * The other side of `assertNoUnresolvedTokens`. That one reads the *values* the source asked
   * for; this reads what the sheet *contains*, after every utility transform, mixin and recipe
   * has had its say — which is the only place a transform that handed a value through
   * unchanged, or a `[…]` literal that was never valid CSS, can be seen at all. Collected by
   * `Stylesheet.toCss`, where the finished tree exists; graded here, where the sheet is
   * emitted.
   *
   * A finding the unresolved-token pass owns is left to it, whatever that pass is set to, so
   * one mistake is one report and `unresolvedToken: 'off'` means silence rather than the same
   * value reported in this check's voice: `display: 'flexx'` is that pass's grammar half, and
   * would otherwise be rejected again here as the declaration it became. Keyed on the
   * property the utility *emits*, because that is how the sheet spells it.
   *
   * `warn` reports each distinct declaration once per process. `error` lists everything the
   * sheet holds each time, because each time the build is failing on it.
   */
  reportInvalidDeclarations = (sheet: Stylesheet) => {
    const severity = this.utility.invalidDeclaration
    if (severity === 'off') return

    // Exactly the declarations a finding was written into, whatever property the utility emitted
    // them under. @see Utility.ownedDeclarations
    const owned = this.utility.ownedDeclarations

    const id = (finding: InvalidDeclaration) => `${finding.prop}:${finding.value}`
    const findings = sheet.invalidDeclarations.filter((finding) => !owned.has(id(finding)))
    if (!findings.length) return

    const describe = ({ prop, value, selector, layer, count }: InvalidDeclaration) => {
      const where = selector ? ` in \`${selector}\`` : ''
      const under = layer ? `, \`@layer ${layer}\`` : ''
      const rules = count > 1 ? ` (${count} rules)` : ''
      return `- \`${prop}: ${value}\`${where}${under}${rules}`
    }

    const dropped =
      `Each parses, so the stylesheet is valid and nothing downstream objects. The browser drops the ` +
      `declaration at compute time and the style is simply absent from the element.`

    if (severity === 'error') {
      const detail = truncateList(findings.map(describe), { limit: 25, unit: 'declaration', separator: '\n' })
      throw new BambooError(
        'INVALID_DECLARATION',
        `${findings.length} declaration(s) in the stylesheet are not valid CSS for their property:\n\n${detail}\n\n` +
          `${dropped} Fix the value, or set \`invalidDeclaration: 'warn'\` to report these without failing.`,
      )
    }

    const fresh = findings.filter((finding) => !this.reportedInvalidDeclarations.has(id(finding)))
    if (!fresh.length) return
    for (const finding of fresh) this.reportedInvalidDeclarations.add(id(finding))

    const detail = truncateList(fresh.map(describe), { limit: 25, unit: 'declaration', separator: '\n' })
    logger.warn(
      'sheet',
      `${fresh.length} declaration(s) in the stylesheet are not valid CSS for their property:\n\n${detail}\n\n` +
        `${dropped} Set \`invalidDeclaration: 'error'\` to fail the build on these, or \`'off'\` to stop reporting them.`,
    )
  }

  getSpec = (): SpecFile[] => {
    const specs: SpecFile[] = [
      generateTokensSpec(this),
      generateRecipesSpec(this),
      generatePatternsSpec(this),
      generateConditionsSpec(this),
      generateKeyframesSpec(this),
      generateSemanticTokensSpec(this),
      generateMixinsSpec(this),
    ]

    const colorPaletteSpec = generateColorPaletteSpec(this)
    if (colorPaletteSpec) {
      specs.push(colorPaletteSpec)
    }

    const themesSpec = generateThemesSpec(this)
    if (themesSpec) {
      specs.push(themesSpec)
    }

    return specs
  }

  getSpecOfType = <T extends SpecType>(
    type: T,
  ): T extends 'color-palette' | 'themes' ? SpecTypeMap[T] | undefined : SpecTypeMap[T] => {
    const spec = (() => {
      switch (type) {
        case 'tokens':
          return generateTokensSpec(this)
        case 'semantic-tokens':
          return generateSemanticTokensSpec(this)
        case 'recipes':
          return generateRecipesSpec(this)
        case 'patterns':
          return generatePatternsSpec(this)
        case 'conditions':
          return generateConditionsSpec(this)
        case 'keyframes':
          return generateKeyframesSpec(this)
        case 'mixins':
          return generateMixinsSpec(this)
        case 'color-palette':
          return generateColorPaletteSpec(this) ?? undefined
        case 'themes':
          return generateThemesSpec(this) ?? undefined
      }
    })()
    return spec as T extends 'color-palette' | 'themes' ? SpecTypeMap[T] | undefined : SpecTypeMap[T]
  }
}
