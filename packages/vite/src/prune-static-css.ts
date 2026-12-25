import { logger } from '@bamboocss/logger'
import { truncateList } from '@bamboocss/shared'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { bare } from './class-name'
import { nestUtilityLayers, readUtilityLayers } from './layer-tree'
import type { StaticCompilationSession } from './static-session'

/** The generated declaration that identifies a Bamboo stylesheet after minification. */
const SENTINEL = '--made-with-bamboo'

/** A class token of a selector, escapes and all, for a quick look before parsing it. */
export const CLASS_TOKEN = /\.((?:\\.|[\w-]|\P{ASCII})+)/gu

/**
 * Pseudo-classes matching the element they are written on: what the last compound of their argument
 * names is on it too.
 */
export const SAME_ELEMENT = new Set([':is', ':where', ':not', ':matches', ':-webkit-any', ':-moz-any'])

/** A class under negation or one branch of a list cannot by itself determine where a rule is needed. */
export const requiredClass = (node: selectorParser.Node) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (!selectorParser.isPseudo(parent)) continue
    if (parent.nodes.length > 1 || /^:(?:not|nth-child|nth-last-child)$/i.test(parent.value)) return false
  }
  return true
}

const MAX_SPREAD = 32

/**
 * The simple selectors one rule is written with at most, `.dark ._atom:hover` being three. Chromium
 * files each selector of a rule under the index of its first simple selector, in 13 bits, and skips
 * every selector from the 8,192nd simple selector on without a word (`kSelectorIndexBits`,
 * crbug.com/804179). WebKit splits such a rule itself, but only at the top level of a sheet, and
 * every utility is inside a layer. Half that, as Chromium stores a few selectors with entries they are
 * not written with: an `&` before a nested relative selector, a universal selector under `@namespace`.
 */
const MAX_RULE_SIMPLE_SELECTORS = 4096

/** The selectors of one sheet Chromium files, after which it skips every rule (`kPositionBits`). */
const MAX_SHEET_SELECTORS = 262_144

/**
 * Give the browser a tag or class to index on the element being styled. For example,
 * `.table > :is(td,th)` becomes `.table > td,.table > th`. Keep the parent requirement,
 * combinator, layer and declaration position, even if a child is added after the first render.
 * Every alternative must be valid by itself (a top-level list is unforgiving) and have the
 * specificity of the whole :is(). Only expand the final compound, never a product of lists.
 */
const directTargets = (selector: selectorParser.Selector, session: StaticCompilationSession) => {
  const at = selector.nodes.findLastIndex(selectorParser.isCombinator)
  if (at < 1) return
  const subject = selector.nodes[at + 1]
  // A bare * adds no specificity. An explicit namespace on it must survive.
  const index = selectorParser.isUniversal(subject) && subject.toString() === '*' ? at + 2 : at + 1
  const target = selector.nodes[index]
  if (
    !selectorParser.isPseudo(target) ||
    target.value !== ':is' ||
    target.nodes.length < 2 ||
    target.nodes.length > MAX_SPREAD
  )
    return
  const suffix = selector.nodes.slice(index + 1)
  if (suffix.some((node) => !selectorParser.isPseudo(node) || node.nodes.length)) return
  const first = target.nodes[0]!.first
  if (!selectorParser.isTag(first) && !selectorParser.isClassName(first)) return
  const alternatives: string[] = []
  for (const choice of target.nodes) {
    const node = choice.first
    if (choice.nodes.length !== 1 || node.type !== first.type) return
    // Exclude compiler-owned names, escapes, namespaces and comments.
    const text = choice.toString().replace(/^[\t\n\r\f ]+|[\t\n\r\f ]+$/g, '')
    if (selectorParser.isClassName(node)) {
      if (!/^\.[a-zA-Z_][\w-]*$/.test(text) || session.prunableClasses.has(node.value)) return
    } else if (!/^[a-zA-Z][\w-]*$/.test(text)) return
    alternatives.push(text)
  }
  const prefix = selector.nodes.slice(0, at + 1).join('')
  const state = suffix.join('')
  return alternatives.map((target) => prefix + target + state)
}

/** Expand only within the selector limits of a rule and its sheet. */
const exposeTargets = (root: postcss.Root, session: StaticCompilationSession) => {
  const changes = new Map<postcss.Rule, string>()
  let count = 0
  root.walkRules((rule) => {
    const text = rule.selector
    // A comma inside a pseudo-class counts too, so this is an upper bound even after expansion.
    count++
    for (let i = text.indexOf(','); i !== -1; i = text.indexOf(',', i + 1)) count++
    if (count > MAX_SHEET_SELECTORS) return false
    if (!/[\s>+~]\*?:is\(\s*\.?[\w-]+\s*,/.test(text)) return
    let parent = rule.parent
    while (
      parent?.type === 'atrule' &&
      (parent.name !== 'layer' || (parent.params !== session.utilityLayer && parent.params !== session.recipeLayer))
    ) {
      parent = parent.parent
    }
    if (parent?.type !== 'atrule') return
    let list: selectorParser.Root
    try {
      list = selectorParser().astSync(text)
      if (list.toString() !== text) return
    } catch {
      return
    }
    const written: string[] = []
    for (const selector of list.nodes) written.push(...(directTargets(selector, session) ?? [selector.toString()]))
    if (written.length === list.nodes.length) return
    if (written.reduce((sum, part) => sum + simpleSelectorCount(part.trim()), 0) > MAX_RULE_SIMPLE_SELECTORS) return
    changes.set(rule, written.join(','))
  })
  if (count <= MAX_SHEET_SELECTORS) for (const [rule, selector] of changes) rule.selector = selector
}

const isHexDigit = (code: number) =>
  (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102)

/**
 * The simple selectors Chromium stores for one complex selector: each outside the parentheses of a
 * pseudo-class, whose argument it keeps as a list of its own.
 */
const simpleSelectorCount = (selector: string) => {
  let count = 0
  let depth = 0
  // Where a compound selector starts, as a type or universal selector can stand there.
  let start = true
  for (let index = 0; index < selector.length; index++) {
    const char = selector[index]!
    if (char === '"' || char === "'") {
      while (++index < selector.length && selector[index] !== char) if (selector[index] === '\\') index++
      continue
    }
    if (char === '(' || char === '[') {
      if (!depth && char === '[') {
        count++
        start = false
      }
      depth++
      continue
    }
    if (char === ')' || char === ']') {
      depth--
      continue
    }
    if (char === '\\') {
      // Up to six hex digits and the white space ending them, or the one character escaped.
      let end = index + 1
      while (end < selector.length && end - index <= 6 && isHexDigit(selector.charCodeAt(end))) end++
      if (end > index + 1 && /\s/.test(selector[end] ?? '')) end++
      index = Math.max(end, index + 2) - 1
    } else if (depth) {
      continue
    } else if (char === ' ' || char === '>' || char === '+' || char === '~' || char === '\n' || char === '\t') {
      start = true
      continue
    } else if (char === '.' || char === '#' || char === ':' || char === '&') {
      if (char === ':' && selector[index + 1] === ':') index++
      count++
      start = false
      continue
    }
    if (!depth && start) {
      count++
      start = false
    }
  }
  return count
}

/**
 * Warns of a sheet holding more selectors than Chromium files. Read off the text first: a selector
 * takes two characters at least, its own and a comma or brace after it, and a sheet holds no more
 * than it has commas and opening braces. @see MAX_SHEET_SELECTORS
 */
const warnPastSheetLimit = (root: postcss.Root, written: string, environment: string | undefined) => {
  if (written.length <= 2 * MAX_SHEET_SELECTORS) return
  let bound = 0
  for (const mark of [',', '{'])
    for (let at = written.indexOf(mark); at !== -1; at = written.indexOf(mark, at + 1)) bound++
  if (bound <= MAX_SHEET_SELECTORS) return
  let selectors = 0
  root.walkRules((rule) => {
    selectors += rule.selectors.length
  })
  if (selectors <= MAX_SHEET_SELECTORS) return
  logger.warn(
    'vite',
    `The stylesheet${environment ? ` for the ${JSON.stringify(environment)} environment` : ''} holds ` +
      `${selectors.toLocaleString('en-US')} selectors. Chromium files ${MAX_SHEET_SELECTORS.toLocaleString('en-US')} ` +
      `of one stylesheet at most and skips every rule after them, so rules toward the end of this one may not apply ` +
      `in Chrome, Edge or any other Chromium browser.`,
  )
}

/** Remove unreachable selectors, record each lost class and return those still present. */
const keepReachable = (
  root: postcss.Root,
  session: StaticCompilationSession,
  { used, prune = true, lost }: { used: ReadonlySet<string>; prune?: boolean; lost: Set<string> },
) => {
  const prunable = new Set([...session.prunableClasses].map(bare))
  const isCompiledRule = (rule: postcss.Rule) => {
    let parent = rule.parent as postcss.Node | undefined
    while (parent) {
      if (parent.type === 'atrule') {
        const atRule = parent as postcss.AtRule
        if (
          atRule.name === 'layer' &&
          (atRule.params === session.utilityLayer || atRule.params === session.recipeLayer)
        )
          return true
      }
      parent = parent.parent as postcss.Node | undefined
    }
    return false
  }

  // Account for the selectors that survive while we have their parsed classes. The
  // required-class check below must never see a class solely from a removed selector.
  const present = new Set<string>()
  root.walkRules((rule) => {
    if (!isCompiledRule(rule)) return

    // Decided per selector, not per rule.
    //
    // The optimizer merges rules sharing a body into one selector list, so an atom nothing
    // can reach routinely ends up beside one that is reachable — `content: ""` is written by
    // every `_before` and `_after` in a project, and they collapse into a single rule. Judging
    // the rule as a whole kept every one of those, which is dead CSS that pruning is supposed
    // to be removing and which grows with exactly the declarations that repeat most.
    //
    // A selector naming more than one class is left alone: a compound variant selects on the
    // classes an element already carries, so no single atom owns the rule and dropping it
    // would take a style the element still needs.
    let removedAny = false
    let selector: string
    try {
      selector = selectorParser((selectors) => {
        if (!prune) {
          selectors.walkClasses((node) => {
            present.add(bare(node.toString().trim().slice(1)))
          })
          return
        }
        selectors.each((candidate) => {
          const classes = new Set<string>()
          candidate.walkClasses((classNode) => {
            // Both spellings, because a class can reach the sheet either way and they denote
            // the same class. `--bottom-mask-size_16px` needs no escape to be valid CSS — an
            // ident may begin with `--` — while `esc` produces the escaped `\--…` form, so a
            // set keyed on one spelling misses a rule written in the other. Trimmed, as a class
            // after the first of an unminified list holds the space after the comma.
            classes.add(bare(classNode.toString().trim().slice(1)))
          })

          const [className] = classes
          if (classes.size !== 1 || !className || !prunable.has(className) || used.has(className)) {
            for (const name of classes) present.add(name)
            return
          }

          candidate.remove()
          removedAny = true
          // Recorded so a *later* build environment can tell that a class it has just
          // compiled was already pruned out of a stylesheet that has been finalized. See
          // the guard in `plugin.ts`; this pass cannot know about environments at all.
          lost.add(className)
        })
      }).processSync(rule.selector)
    } catch {
      // An authored selector the parser cannot understand is not a compiler-owned atom.
      return
    }

    if (!removedAny) return
    // Every selector went, so the rule has nothing left to style.
    if (!selector.trim()) {
      rule.remove()
      return
    }
    rule.selector = selector
  })

  // Removing the last rule from a condition or layer should remove its wrappers as well.
  let removed = true
  while (removed) {
    removed = false
    root.walkAtRules((rule) => {
      if (rule.nodes?.length !== 0) return
      rule.remove()
      removed = true
    })
  }
  return present
}

/**
 * The rules a sheet would have if `classNames` were used beside what is, to read and never to write:
 * nothing is recorded as lost, and no rule merged.
 */
export const reachableRules = (css: string, session: StaticCompilationSession, classNames: Iterable<string>) => {
  const root = postcss.parse(css)
  readUtilityLayers(root, session.utilityLayer)
  const used = new Set([...session.usedClasses, ...classNames].map(bare))
  keepReachable(root, session, { used, lost: new Set() })
  if (css.includes(':is(')) exposeTargets(root, session)
  return root
}

/**
 * Remove source-graph atoms no transformed module can emit.
 *
 * `prunableClasses` contains only atoms extracted from the source graph. Explicit `staticCss`
 * additions are absent and survive as a safelist; graph atoms are governed by the transformed
 * module reachability set, regardless of whether they originated in `css()` or a recipe.
 */
export const pruneStaticCss = (
  css: string,
  session: StaticCompilationSession,
  {
    environment,
    prune = true,
    requiredClasses,
    toCome = [],
  }: {
    environment?: string
    prune?: boolean
    requiredClasses?: ReadonlySet<string>
    /** Classes to keep the rules of beside those in use. @see StaticCompilationSession.classesToCome */
    toCome?: Iterable<string>
  } = {},
): string => {
  if (!css.includes(SENTINEL)) return css

  const root = postcss.parse(css)
  const sublayers = readUtilityLayers(root, session.utilityLayer)
  // Canonicalised once. Both sets are built elsewhere in selector form; the sheet may spell a
  // class either way, so every comparison below is on the escape-free name.
  const prunable = new Set([...session.prunableClasses].map(bare))
  const used = new Set([...session.usedClasses, ...toCome].map(bare))
  const present = keepReachable(root, session, { used, prune, lost: session.prunedClasses })

  // Every compiler-owned atom named by the projected live outputs must still have a rule.
  //
  // The production projection can contain a class absent from the current `prunableClasses`.
  // That absence is the dangerous mixed-generation case: old JavaScript can still name an atom
  // a newer physical source generation no longer extracts. It deliberately does not include
  // literal classes merely passed through `cx`, because Bamboo never owned rules for those.
  //
  // The failure this exists for is silent: class names reach the JS and the markup, the sheet
  // is present and carries the marker, the build exits 0, and the app renders unstyled. It
  // was found by grepping a shipped bundle. `markClassUsed` not splitting a space-joined
  // class string took every `::before` and `::after` rule out of one application's CSS.
  const required = requiredClasses ?? new Set([...session.usedClasses].filter((name) => prunable.has(bare(name))))
  const orphaned: string[] = []
  for (const className of required) {
    // A class name cannot contain whitespace, so an entry that does is a malformed key rather
    // than a class — and every atom it was meant to stand for is unmarked and about to ship
    // without a rule.
    if (/\s/.test(className)) {
      orphaned.push(className)
      continue
    }
    if (present.has(bare(className))) continue
    orphaned.push(className)
  }

  if (orphaned.length) {
    // Reported with enough context to diagnose without a second build.
    //
    // The class name alone is not enough, and that cost a round trip: a report of twelve
    // orphans — every one a CSS custom property or a vendor-prefixed name, so every one a
    // class needing a leading-dash escape — could not be reproduced from the names, because
    // the names looked identical on both sides. What distinguishes the two possible causes
    // is *where* the entry is missing: absent from the extracted atom set means the current
    // source generation never emitted it, while present there but not in the sheet means the
    // rule was written and then pruned or not matched.
    //
    // The near misses matter as much. A class that differs only in escaping has a rule under
    // a spelling this did not recognise, which points at the encoding rather than at
    // emission — and is invisible if only the missing name is printed.
    const describe = (className: string) => {
      if (/\s/.test(className)) return `  ${className}\n      (malformed key: a class name cannot contain whitespace)`

      const normalized = bare(className)
      const compiledIn = prunable.has(normalized) ? [] : (session.compiledIn?.(className) ?? [])
      const extracted = prunable.has(normalized)
        ? 'in the extracted atoms'
        : compiledIn.length
          ? `NOT extracted, though ${compiledIn.join(', ')} compiled a call to it`
          : 'NOT extracted'
      const near = [...present].filter(
        (candidate) => candidate !== className && candidate.replaceAll('\\', '') === normalized,
      )
      const split = session.splitClasses?.get(normalized)

      return (
        `  ${className}\n      (${extracted}; no rule in the sheet` +
        (split
          ? `; moved into the sheet${split.chunks.length === 1 ? ' of chunk' : 's of chunks'} ` +
            `${truncateList(
              split.chunks.map((chunk) => JSON.stringify(chunk)),
              { unit: 'chunk', separator: ', ' },
            )} when the ${JSON.stringify(split.environment)} environment split its stylesheet`
          : '') +
        (near.length ? `; a rule exists under ${near.map((n) => JSON.stringify(n)).join(', ')}` : '') +
        `)`
      )
    }
    const environmentDescription = environment ? ` for the ${JSON.stringify(environment)} environment` : ''

    /**
     * Very different situations end here, and the guidance must not swap them.
     *
     * A class the per-chunk split moved has a rule, in a chunk sheet; the sheet checked here is a
     * copy of the entry sheet it was taken out of, carried into another output without the chunk
     * sheets. That is about the framework copying sheets, and it read as the next case when the
     * guard said nothing of it: an RSC build failing over a theme value that resolved fine.
     *
     * A class *in the extracted atoms* with no rule means extraction saw the call and rule
     * generation produced nothing for it — which is what an unresolved value looks like one
     * step later: a composition naming a mixin that does not exist, a utility whose transform
     * returned no declarations. The fix is in the source the class name spells out, and the
     * build almost certainly printed a `🎋 warn [utility]` naming the same value.
     *
     * A class *not extracted* is the mixed-generation case: JavaScript on disk from an older
     * build names an atom the current source no longer produces. That one is about rebuilding
     * outputs, and only that one can be a compiler bug worth reporting.
     */
    const everyOrphanExtracted = orphaned.every((className) => prunable.has(bare(className)))
    // The compiler named the class in this generation, and the pass that writes rules never saw
    // the call: the two read the file differently. A single-file component is where that
    // happens — the compiler reads the framework's compiled output, the stylesheet pass its own
    // conversion of the source.
    const anyCompiledUnseen = orphaned.some(
      (className) => !prunable.has(bare(className)) && (session.compiledIn?.(className).length ?? 0) > 0,
    )
    const splitBy = [
      ...new Set(orphaned.flatMap((className) => session.splitClasses?.get(bare(className))?.environment ?? [])),
    ]
    const guidance = splitBy.length
      ? `${splitBy.length === 1 ? 'The' : 'Each'} ${splitBy.map((name) => JSON.stringify(name)).join(' and ')} ` +
        `environment split its stylesheet per chunk and moved the rules of the classes marked above into chunk ` +
        `sheets, and the sheet checked here is a copy of its entry sheet without them: whatever carried that sheet ` +
        `into this output left the chunk sheets behind, so a page linking it lacks those rules. Set ` +
        `\`splitCss: false\` to keep one sheet, and report the framework, so the split can leave its environment alone.`
      : anyCompiledUnseen
        ? `The compiler compiled the calls naming these classes, but the stylesheet pass never saw them, so no rule ` +
          `was written: the two read those files differently. This is a Bamboo bug — report it with the file. Until ` +
          `then, moving the call into the component's \`<script>\` is the way around it.`
        : everyOrphanExtracted
          ? `Extraction saw every one of these calls, but rule generation produced no declarations for them — the ` +
            `shape of a value nothing resolves, such as a \`mixin\` naming a composition the theme does not define. ` +
            `Check the class name's property and value against the theme, and look for a \`🎋 warn [utility]\` line ` +
            `above naming the same value. Set \`unresolvedToken: 'error'\` to fail fast at the exact call next time.`
          : `The current source generation no longer provides every rule required by the JavaScript outputs still on ` +
            `disk. Bamboo refused to replace the prior stylesheet. Finish rebuilding every output which retains an ` +
            `older generation, then rebuild the stylesheet. If every output is already current, report this as a ` +
            `compiler bug with the block above.`

    throw new Error(
      `bamboocss: ${orphaned.length} compiled class(es) still named by live output have no rule in the candidate ` +
        `stylesheet${environmentDescription}. Elements carrying them would render unstyled.\n\n` +
        `${truncateList(orphaned.map(describe), { unit: 'class', separator: '\n' })}\n\n` +
        guidance,
    )
  }
  if (prune && css.includes(':is(')) exposeTargets(root, session)
  if (session.nestsLayers) nestUtilityLayers(root, session.utilityLayer, sublayers)
  const written = root.toString()
  warnPastSheetLimit(root, written, environment)
  return written
}
