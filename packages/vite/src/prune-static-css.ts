import { truncateList } from '@bamboocss/shared'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { bare } from './class-name'
import { aliasedCompoundMark, COMPOUND_LEDGER } from './compound-class'
import type { StaticCompilationSession } from './static-session'

/** The generated declaration that identifies a Bamboo stylesheet after minification. */
const SENTINEL = '--made-with-bamboo'

/** A class token of a selector, escapes and all, for a quick look before parsing it. */
const CLASS_TOKEN = /\.((?:\\.|[\w-]|\P{ASCII})+)/gu

/** What stands for a class in a selector while it is parsed, for the text to replace it once written. */
const SLOT = '__bamboo_compound_slot__'

/**
 * Give each compound class in `used` every rule its atoms have. @see compound-class.ts
 *
 * Each selector naming one of its atoms once gets a sibling naming the compound in its place, in
 * the same rule: so in the same sublayer and at the same place in it, where an element carrying the
 * compound matches exactly what one carrying the atoms did. A selector naming such an atom more
 * than once — a condition such as `& + &` — names it as `:is(.atom, .compound, …)` at each place
 * instead, since a sibling the compound replaced everywhere would ask that the other element
 * carry this compound too, where it could carry the atom any way at all. `:is()` takes the
 * specificity of a class, which is the atom's.
 *
 * Every rule naming an atom, in whatever layer: the compound stands for the atom wherever it is named.
 *
 * An atom `unwritten` says no element carries is left out of the `:is()` naming it, and an `:is()`
 * left naming one compound is written as that class: an alternative nothing matches changes no
 * match wherever it stands, even under `:not()`. That is the one place pruning can reach such an
 * atom, as the selector names other classes. A sibling keeps it, for the prune to judge.
 *
 * A sheet can be given its compounds twice: a framework copies one environment's pruned sheet into
 * another, whose output pass prunes the copy again. The atoms the first pass dropped are gone from
 * the copy, and the compounds it gave rules have them still, so a selector already in a rule is not
 * added again, and a compound the sheet already names is told apart (`given`).
 *
 * Returns the atoms each compound found a rule for, and the compounds the sheet named already.
 */
const aliasCompoundClasses = (
  root: postcss.Root,
  session: StaticCompilationSession,
  used: ReadonlySet<string>,
  unwritten?: (rule: postcss.Rule, atom: string) => boolean,
) => {
  const found = new Map<string, Set<string>>()
  const given = new Set<string>()
  /** Escape-free atom → the compounds in use standing for it. */
  const byAtom = new Map<string, string[]>()
  // By name: the session holds them in the order modules finished compiling, which differs from
  // one build to the next, and the selectors written follow this order.
  const compounds = [...session.compoundAtoms].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [name, atoms] of compounds) {
    if (!used.has(name)) continue
    found.set(name, new Set())
    for (const atom of atoms) {
      const key = bare(atom)
      const names = byAtom.get(key)
      if (names) names.push(name)
      else byAtom.set(key, [name])
    }
  }
  if (!byAtom.size) return { found, given }

  root.walkRules((rule) => {
    let mentions = false
    for (const match of rule.selector.matchAll(CLASS_TOKEN)) {
      const name = bare(match[1]!)
      if (found.has(name)) given.add(name)
      else if (byAtom.has(name)) mentions = true
    }
    if (!mentions) return

    const written = new Set(rule.selectors)
    const selectors: string[] = []
    const add = (selector: string) => {
      if (written.has(selector)) return
      written.add(selector)
      selectors.push(selector)
    }
    for (const selector of rule.selectors) {
      selectors.push(selector)
      // The shape almost every atom's selector has, one class and whatever conditions around it,
      // spliced where the class is rather than parsed.
      const tokens = [...selector.matchAll(CLASS_TOKEN)]
      if (tokens.length === 1) {
        const [token] = tokens
        const atom = bare(token![1]!)
        const names = byAtom.get(atom)
        if (!names) continue
        const before = selector.slice(0, token!.index)
        const after = selector.slice(token!.index! + token![0].length)
        for (const name of names) {
          add(`${before}.${name}${after}`)
          found.get(name)!.add(atom)
        }
        continue
      }
      let text: string
      const slots: Array<{ atom: string; spelled: string }> = []
      try {
        text = selectorParser((parsed) => {
          parsed.walkClasses((classNode) => {
            const spelled = classNode.toString().trim()
            const atom = bare(spelled.slice(1))
            if (!byAtom.has(atom)) return
            classNode.value = `${SLOT}${slots.length}`
            slots.push({ atom, spelled })
          })
        }).processSync(selector)
      } catch {
        // An authored selector the parser cannot read names no atom of the compiler's.
        continue
      }
      if (!slots.length) continue
      const fill = (slot: number, value: string) => text.replace(`.${SLOT}${slot}`, value)
      if (slots.length === 1) {
        const { atom } = slots[0]!
        for (const name of byAtom.get(atom)!) {
          add(fill(0, `.${name}`))
          found.get(name)!.add(atom)
        }
        continue
      }
      let merged = text
      for (const [index, { atom, spelled }] of slots.entries()) {
        const names = byAtom.get(atom)!
        const alternatives = names.map((name) => `.${name}`)
        if (unwritten?.(rule, atom)) session.prunedClasses.add(atom)
        else alternatives.unshift(spelled)
        merged = merged.replace(
          `.${SLOT}${index}`,
          alternatives.length === 1 ? alternatives[0]! : `:is(${alternatives.join(',')})`,
        )
        for (const name of names) found.get(name)!.add(atom)
      }
      selectors[selectors.length - 1] = merged
    }
    rule.selectors = selectors
  })
  return { found, given }
}

/**
 * Merge the rules a compound was given in each sublayer of the utilities into one. @see aliasCompoundClasses
 *
 * Aliasing gives a compound a selector in every rule of its atoms, so an element carrying it
 * matched a rule for each declaration, and Chromium's style recalculation pays for every rule an
 * element matches. Merged, an element of css-in-js-bench's tabs case matched 4.5 rules on average
 * instead of 10.7 in React, and 7.5 in Solid, whose registrations keep more atoms, and a tab
 * switch's style recalculation took 11% less in React and 8% less in Solid. A page styled mostly
 * by base and prose rules, such as a documentation site, gained nothing measurable.
 *
 * A rule naming an atom stays as it is: an element may carry the atom, which needs the rule, and
 * the compound's own copy would write the declaration twice. Merging those as well grew a
 * documentation site's sheet 9%. The prune keeps a selector naming a class beside an atom whole,
 * `.dark ._atom`, so a rule holding one stays too. Two compounds sharing a rule each take its
 * declarations into their own, unless they share every rule they merge, when they share the
 * merged one too.
 *
 * Two rules of one sublayer resolve against each other by source order only where an element
 * matches both and both set one property. The compiler and the runtime `cx` never write two classes
 * setting a property under one condition on one element, and two that something else writes, as a
 * component joining class strings as text, are left to the order the sheet gives them. But
 * conditions the sorter ranks alike share a sublayer (`orderTiedSublayers`), where two can both
 * apply, so a rule setting a property its run also sets under another condition stays where it is.
 * A condition is read off the selectors naming a class, the class written `&`: `.dark &` and
 * `[data-theme=dark] &`, which one atom writes together, are one, and `.light &` is another.
 * Important declarations share one sublayer whatever their property's priority, where a shorthand
 * and its longhand also resolve by source order, so a rule holding one stays as it is too.
 *
 * Within a sublayer, and within each conditional block in it: a run of rules, between two blocks.
 * A rule that stays is left as it was, and a merged rule is the only one its selectors have in the
 * run, so pruning the sheet again, as a framework copying it into another output does, merges
 * nothing more.
 */
const mergeCompoundRules = (root: postcss.Root, layer: string, compounds: ReadonlySet<string>) => {
  const sublayers: postcss.AtRule[] = []
  root.walkAtRules('layer', (atRule) => {
    const parent = atRule.parent as postcss.AtRule | undefined
    if (atRule.nodes && parent?.type === 'atrule' && parent.name === 'layer' && parent.params === layer) {
      sublayers.push(atRule)
    }
  })
  const visit = (container: postcss.Container) => {
    const edits: RunEdits = { before: new Map(), removed: new Set() }
    let run: postcss.Rule[] = []
    const merge = () => {
      if (run.length > 1) mergeRun(run, compounds, edits)
      run = []
    }
    for (const node of container.nodes ?? []) {
      if (node.type === 'rule') {
        run.push(node)
        continue
      }
      merge()
      if (node.type === 'atrule' && node.nodes) visit(node)
    }
    merge()
    if (!edits.before.size) return
    // Written once: inserting and removing a rule at a time shifts every rule after it.
    const nodes: postcss.ChildNode[] = []
    for (const node of container.nodes!) {
      const merged = edits.before.get(node)
      if (merged) nodes.push(...merged)
      if (!edits.removed.has(node)) nodes.push(node)
    }
    container.removeAll()
    container.append(nodes)
  }
  for (const sublayer of sublayers) visit(sublayer)
}

/** The rules a container gains before each of its rules, and the rules it loses. */
interface RunEdits {
  before: Map<postcss.ChildNode, postcss.Rule[]>
  removed: Set<postcss.ChildNode>
}

/** One run of rules of a sublayer, merged where it can be. @see mergeCompoundRules */
const mergeRun = (rules: readonly postcss.Rule[], compounds: ReadonlySet<string>, edits: RunEdits) => {
  // A rule holding rules reads its selector into theirs.
  if (rules.some((rule) => rule.nodes.some((node) => node.type !== 'decl' && node.type !== 'comment'))) return

  const read = rules.map((rule) => {
    const declarations = rule.nodes.filter((node): node is postcss.Declaration => node.type === 'decl')
    let atom = false
    const templates = new Set<string>()
    // A list is split where it holds one, as `:is(a, b)` keeps its comma.
    const selectors = [...new Set(rule.selector.includes(',') ? rule.selectors : [rule.selector.trim()])].map(
      (selector) => {
        const own: string[] = []
        const template = selector.replace(CLASS_TOKEN, (token, name: string) => {
          const className = bare(name)
          // An atom's name holds a colon, which is how the runtime `cx` tells one from a class
          // written by hand. Any other class is part of the condition, as `.dark` is.
          if (!compounds.has(className) && !className.includes(':')) return token
          if (!compounds.has(className)) atom = true
          if (!own.includes(className)) own.push(className)
          return '&'
        })
        templates.add(template)
        return { selector, own, template, compound: own.length === 1 && compounds.has(own[0]!) ? own[0] : undefined }
      },
    )
    /** For each class the rule is for, a compound's or an atom's, what its selectors ask of an element. */
    let conditions = [...templates]
    if (conditions.length > 1) {
      const byClass = new Map<string, Set<string>>()
      for (const { own, template } of selectors) {
        for (const className of own.length ? own : ['']) {
          const set = byClass.get(className) ?? byClass.set(className, new Set()).get(className)!
          set.add(template)
        }
      }
      conditions = [...byClass.values()].map((set) => [...set].sort().join('\0'))
    }
    return {
      rule,
      selectors,
      properties: new Set(declarations.map((declaration) => declaration.prop.toLowerCase())),
      conditions,
      movable: !atom && !declarations.some((declaration) => declaration.important),
    }
  })

  // The conditions each property is set under in the run.
  const setUnder = new Map<string, Set<string>>()
  for (const { properties, conditions } of read) {
    for (const property of properties) {
      const set = setUnder.get(property) ?? setUnder.set(property, new Set()).get(property)!
      for (const condition of conditions) set.add(condition)
    }
  }
  /** The rules each selector naming one compound would be merged from, by index. */
  const from = new Map<string, number[]>()
  read.forEach(({ selectors, properties, movable }, index) => {
    if (!movable || [...properties].some((property) => setUnder.get(property)!.size > 1)) return
    for (const { selector, compound } of selectors) {
      if (!compound) continue
      const indices = from.get(selector) ?? from.set(selector, []).get(selector)!
      indices.push(index)
    }
  })

  // One rule for the selectors merged from the same rules, before the first of them.
  const merged = new Map<string, { indices: number[]; selectors: string[] }>()
  for (const [selector, indices] of from) {
    if (indices.length < 2) continue
    const key = indices.join(',')
    const group = merged.get(key) ?? merged.set(key, { indices, selectors: [] }).get(key)!
    group.selectors.push(selector)
  }
  if (!merged.size) return

  // What leaves each rule: a selector stays in any rule it was not merged from, as one naming an atom.
  const moved = new Map<number, Set<string>>()
  for (const { indices, selectors } of merged.values()) {
    const into = postcss.rule({ selector: selectors.join(',') })
    for (const index of indices) {
      into.append(read[index]!.rule.nodes.map((node) => node.clone()))
      const leaving = moved.get(index) ?? moved.set(index, new Set()).get(index)!
      for (const selector of selectors) leaving.add(selector)
    }
    const first = read[indices[0]!]!.rule
    const before = edits.before.get(first) ?? edits.before.set(first, []).get(first)!
    before.push(into)
  }
  for (const [index, leaving] of moved) {
    const { rule, selectors } = read[index]!
    const kept = selectors.filter(({ selector }) => !leaving.has(selector))
    if (kept.length) rule.selectors = kept.map(({ selector }) => selector)
    else edits.removed.add(rule)
  }
}

/**
 * Writes a sublayer of the utilities that a minifier folded into the layer's name,
 * `@layer utilities.s010-c0-p3000{…}`, back as the blocks it stands for,
 * `@layer utilities{@layer s010-c0-p3000{…}}`, which pruning and splitting read. The browser reads
 * both as the same layer. esbuild, Vite's CSS minifier before Vite 8, folds a layer block holding
 * nothing but one block of a layer, which a sheet of one sublayer is once LightningCSS has dropped
 * the statement ordering its sublayers.
 */
export const unfoldUtilityLayer = (root: postcss.Root, layer: string) => {
  const prefix = `${layer}.`
  // Enters at-rules only: bamboo writes no layer block inside a rule, and a sheet is mostly rules.
  const visit = (container: postcss.Container) => {
    for (const node of container.nodes ?? []) {
      if (node.type !== 'atrule' || !node.nodes) continue
      if (node.name !== 'layer' || !node.params.startsWith(prefix)) {
        visit(node)
        continue
      }
      const sublayer = postcss.atRule({ name: 'layer', params: node.params.slice(prefix.length) })
      sublayer.append(node.nodes.slice())
      node.params = layer
      node.append(sublayer)
    }
  }
  visit(root)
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
  }: { environment?: string; prune?: boolean; requiredClasses?: ReadonlySet<string> } = {},
): string => {
  if (!css.includes(SENTINEL)) return css

  const root = postcss.parse(css)
  unfoldUtilityLayer(root, session.utilityLayer)
  // Canonicalised once. Both sets are built elsewhere in selector form; the sheet may spell a
  // class either way, so every comparison below is on the escape-free name.
  const prunable = new Set([...session.prunableClasses].map(bare))
  const used = new Set([...session.usedClasses].map(bare))
  const isUtilityRule = (rule: postcss.Rule) => {
    let parent = rule.parent as postcss.Node | undefined
    while (parent) {
      if (parent.type === 'atrule') {
        const atRule = parent as postcss.AtRule
        if (atRule.name === 'layer' && atRule.params === session.utilityLayer) return true
      }
      parent = parent.parent as postcss.Node | undefined
    }
    return false
  }

  // Before pruning, which takes out an atom nothing names but a compound. Every compound the sheet
  // is required to give rules, too: the projection of what is used and the classes required can be
  // read off different environments' states.
  const giving = new Set(used)
  for (const className of requiredClasses ?? []) if (session.compoundAtoms.has(className)) giving.add(className)
  // An atom no element carries, by the test a selector naming it alone is pruned by below.
  const aliased = aliasCompoundClasses(
    root,
    session,
    giving,
    prune ? (rule, atom) => isUtilityRule(rule) && prunable.has(atom) && !used.has(atom) : undefined,
  )
  // So a later environment can tell a compound this sheet gives no rules. @see compoundLostIn
  if (session.compoundClasses) {
    session.prunedClasses.add(COMPOUND_LEDGER)
    for (const name of aliased.found.keys()) session.prunedClasses.add(aliasedCompoundMark(name))
  }
  // Account for the selectors that survive while we have their parsed classes. The
  // required-class check below must never see a class solely from a removed selector.
  const present = new Set<string>()
  root.walkRules((rule) => {
    if (!isUtilityRule(rule)) return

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
          session.prunedClasses.add(className)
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

  // Every compiler-owned atom named by the projected live outputs must still have a rule.
  //
  // Checked here rather than after the whole pass because this is the one point where both
  // sides are spelled the same way: the required set holds escaped semantic names, and dense
  // renaming below rewrites the sheet out of that space. Isolated callers which do not provide
  // the output-lifecycle projection retain the original current-generation ownership boundary.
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
  const required =
    requiredClasses ??
    new Set(
      [...session.usedClasses].filter(
        (className) => prunable.has(bare(className)) || session.compoundAtoms.has(className),
      ),
    )
  const orphaned: string[] = []
  for (const className of required) {
    // A compound needs a rule wherever each of its atoms has one. One the sheet named already was
    // given them by the pass that wrote it, and needs only to be there.
    const atoms = session.compoundAtoms.get(className)
    if (atoms) {
      if (aliased.given.has(className)) {
        if (!present.has(className)) orphaned.push(className)
        continue
      }
      const found = aliased.found.get(className)
      for (const atom of atoms) if (!found?.has(bare(atom))) orphaned.push(atom)
      continue
    }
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

  // A compound's atom and the atom itself can each be required.
  orphaned.splice(0, orphaned.length, ...new Set(orphaned))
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
          ? `; moved into the sheet of chunk ${JSON.stringify(split.chunk)} when the ` +
            `${JSON.stringify(split.environment)} environment split its stylesheet`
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

  // Last, as it moves rules: everything above reads which rules there are, not where they sit. A
  // pass that prunes nothing leaves the sheet as written, and one without compounds has none to merge.
  if (prune && session.compoundAtoms.size) {
    mergeCompoundRules(root, session.utilityLayer, new Set([...session.compoundAtoms.keys()].map(bare)))
  }
  return root.toString()
}
