import { EVERY_PROPERTY, propertyFootprint, selectorPlace } from '@bamboocss/core'
import { logger } from '@bamboocss/logger'
import { truncateList } from '@bamboocss/shared'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { bare } from './class-name'
import { aliasedCompoundMark, COMPOUND_LEDGER } from './compound-class'
import { nestUtilityLayers, readUtilityLayers } from './layer-tree'
import type { StaticCompilationSession } from './static-session'

/** The generated declaration that identifies a Bamboo stylesheet after minification. */
const SENTINEL = '--made-with-bamboo'

/** A class token of a selector, escapes and all, for a quick look before parsing it. */
export const CLASS_TOKEN = /\.((?:\\.|[\w-]|\P{ASCII})+)/gu

/** What stands for a class in a selector while it is parsed, for the text to replace it once written. */
const SLOT = '__bamboo_compound_slot__'
const SLOTS = new RegExp(`\\.${SLOT}(\\d+)`, 'g')

/** `text` with each slot in it written as `write` gives that slot. */
const fillSlots = (text: string, write: (slot: number) => string) =>
  text.replace(SLOTS, (_, slot: string) => write(Number(slot)))

/**
 * What a rule's selectors are joined with: as postcss joins them, the first comma in the selector and
 * the space after it, for a rule of one, and what stands between the first two for a rule of several.
 * The first comma can be inside a list, `:is(:hover, :focus)`, and in a rule pruned once it can be
 * inside one the first pass wrote, `:is(.atom,.compound)`, which would join it differently a second time.
 */
const separatorOf = (rule: postcss.Rule, selectors: readonly string[]) => {
  const [first, second] = selectors
  if (second === undefined) return /,\s*/.exec(rule.selector)?.[0] ?? `,${rule.raw('between', 'beforeOpen')}`
  const start = rule.selector.indexOf(first!) + first!.length
  return rule.selector.slice(start, rule.selector.indexOf(second, start))
}

/**
 * Pseudo-classes matching the element they are written on: what the last compound of their argument
 * names is on it too.
 */
export const SAME_ELEMENT = new Set([':is', ':where', ':not', ':matches', ':-webkit-any', ':-moz-any'])

/**
 * Pseudo-classes that can match an element because what they name does not, so that one naming a
 * compound can match where the atom's own selector would not. @see aliasCompoundClasses
 */
const INVERTING = new Set([':not', ':nth-child', ':nth-last-child'])
const INVERTS = /:(?:not|nth-(?:last-)?child)\(/i

/** Pseudo-classes a list of classes is written in, which a compound can join. */
const LISTS = new Set([':is', ':where'])

/**
 * The most alternatives, an atom and its compounds, a selector naming the atom on two elements is
 * written once for. @see aliasCompoundClasses
 */
const MAX_SPREAD = 32

/** A place a selector names an atom. @see aliasCompoundClasses */
interface Slot {
  /** The atom, escape-free, and as the selector spells it. */
  atom: string
  spelled: string
  node: selectorParser.ClassName
  /** The element it is on, as a key two places on one element share: `''` for the one the selector matches. */
  element: string
  /**
   * Under no pseudo-class that is `INVERTING`, so an element carrying the atom matches what one
   * without it does, and more.
   */
  monotone: boolean
  /** Under none either that takes more than one selector: the selector matches no element without the atom. */
  required: boolean
  /** An `:is()` or `:where()` around it alone, as core writes around `&` beside a combinator. */
  wrapper?: selectorParser.Pseudo
  /** An `:is()` or `:where()` naming it among other classes, as an earlier pass wrote it with its compounds. */
  list?: selectorParser.Pseudo
}

/** The element `node`, of a selector parsed alone, is on. @see Slot */
const elementOf = (node: selectorParser.Node, ids: Map<selectorParser.Container, number>): string => {
  const within = node.parent!
  let compound = 0
  let last = true
  let reached = false
  for (const each of within.nodes) {
    if (each === node) reached = true
    else if (!selectorParser.isCombinator(each)) continue
    else if (reached) {
      last = false
      break
    } else compound++
  }
  const outer = within.parent
  if (selectorParser.isRoot(outer)) return last ? '' : String(compound)
  if (selectorParser.isPseudo(outer) && last && SAME_ELEMENT.has(outer.value.toLowerCase()))
    return elementOf(outer, ids)
  const id = ids.get(within) ?? ids.set(within, ids.size).get(within)!
  return `${id}.${compound}`
}

/** How the selector's match depends on `node`. @see Slot */
export const standingOf = (node: selectorParser.Node): Pick<Slot, 'monotone' | 'required'> => {
  let required = true
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (!selectorParser.isPseudo(parent)) continue
    if (INVERTING.has(parent.value.toLowerCase())) return { monotone: false, required: false }
    if (parent.nodes.length > 1) required = false
  }
  return { monotone: true, required }
}

/** The `:is()` or `:where()` holding `node` alone, or among classes naming no other atom. @see Slot */
const holderOf = (
  node: selectorParser.ClassName,
  isAtom: (name: string) => boolean,
): Pick<Slot, 'wrapper' | 'list'> => {
  const argument = node.parent!
  const pseudo = argument.parent
  if (argument.nodes.length !== 1 || !selectorParser.isPseudo(pseudo) || !LISTS.has(pseudo.value.toLowerCase())) {
    return {}
  }
  const classes = pseudo.nodes.map((each) =>
    each.nodes.length === 1 && selectorParser.isClassName(each.nodes[0]) ? each.nodes[0] : undefined,
  )
  if (classes.some((each) => !each)) return {}
  if (classes.length === 1) return { wrapper: pseudo }
  return classes.filter((each) => isAtom(bare(each!.toString().trim().slice(1)))).length === 1 ? { list: pseudo } : {}
}

/**
 * Give each compound class in `used` every rule its atoms have. @see compound-class.ts
 *
 * A selector naming one of its atoms gets a sibling for each compound, in the same rule, naming the
 * compound wherever the selector names the atom: so in the same layer and at the same place in
 * it, where an element carrying the compound matches exactly what one carrying the atom did, and as
 * strongly. That holds wherever every place it names the atom is on one element: named once, twice as
 * `&&` writes it to raise its specificity, inside the `:is()` core writes around `&` beside a
 * combinator, or on an ancestor, `&& > *`, though the fold leaves an atom whose rule styles another
 * element off every compound (`conditionStylesAnotherElement`), so a build meets that last only where
 * it read a condition as styling the element itself. Under a `:not()` or `:nth-child(… of)`, which can match an
 * element for what it does not carry, it holds only beside a place the selector requires the atom:
 * `.atom:not(.atom.x)` gets siblings, while `.x:not(.atom)` names them all, `.x:not(:is(.atom,…))`, as
 * `.x:not(.compound)` would match an element carrying another compound of the atom.
 *
 * A selector naming the atom on two elements, `& + &`, cannot have one: a sibling would ask that the
 * other element carry this compound too, where it could carry the atom any way at all. It is written
 * once for each alternative at the element it matches, the atom and then each compound, and names
 * them all at the other element, `:is(.atom,.compound,…)`, inside the `:is()` core wrote there where it
 * wrote one. `:is()` takes the specificity of a class, which is the atom's. What that writes grows
 * with the square of the alternatives, so past `MAX_SPREAD` of them it names them all at each element,
 * the one it matches too: 40 rules of 64 alternatives came to 1.9 MB, which Chrome took 6.1 ms to
 * parse, and one rule of 300, as many as one atom in a hundred of a production app's sheet has, would
 * come to 1 MB.
 *
 * So no `:is()` of several classes stands where a sibling can, nor, but past that bound or under a
 * `:not()`, at the element a selector matches. Chrome files a selector under a class of the element
 * it matches and rules one out by the classes of that element's ancestors, reads neither off an
 * `:is()` of several, and checks a selector it can do neither for against every element at every
 * style recalculation, at a cost that grows with the alternatives listed. On a page of 2,300
 * elements none of which carried the classes, 400 rules of each shape core writes for `&&`, `_dark`
 * with `&&`, `& + &`, `&:not(& + &)` and `&& > *` added 24–69 ms to each recalculation written with
 * such lists, and at most 2.3 ms written as here; 40 rules of `& + &` listing 8 alternatives at the
 * element matched added 4.1 ms, and 33 ms listing 64. Written as here, the 345 selectors of a
 * production app's sheet naming an atom in more than one place took its home page's recalculation
 * from 22.3 ms to 5.1 ms, every computed style the same. An `:is()` of one class, as core writes, is
 * filed by that class.
 *
 * Every rule naming an atom, in whatever layer: the compound stands for the atom wherever it is named.
 *
 * An atom `unwritten` says no element carries is left out of every list naming it, and a list left
 * naming one compound is written as that class: an alternative nothing matches changes no match
 * wherever it stands, even under `:not()`. A selector naming it in several places on one element is
 * dropped for the same reason, beside its siblings, since the prune keeps whole a selector naming
 * another class beside it, `.atom.dark.atom.dark`. One naming it once is left for the prune to judge.
 *
 * A sheet can be given its compounds twice: a framework copies one environment's pruned sheet into
 * another, whose output pass prunes the copy again. The atoms the first pass dropped are gone from
 * the copy, and the compounds it gave rules have them still, so a selector already in a rule is not
 * added again, a list naming the atom with its compounds is added to rather than put inside another,
 * and no selector is written for a compound the sheet already names (`given`): `mergeCompoundRules`
 * may have moved it out of an atom's rule, where it would be named, and merged, a second time.
 *
 * Returns the atoms each compound found a rule for, and the compounds the sheet named already.
 */
const aliasCompoundClasses = (
  root: postcss.Root,
  session: StaticCompilationSession,
  used: ReadonlySet<string>,
  unwritten: ((rule: postcss.Rule, atom: string) => boolean) | undefined,
  lost: Set<string>,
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
  const isAtom = (name: string) => byAtom.has(name)

  // A compound the sheet names already was given every rule of its atoms by the pass that wrote it,
  // beside the atom or in a rule of its own `mergeCompoundRules` moved it to, so no selector naming
  // it is written again: one written beside the atom a second time would be merged a second time.
  // The lists naming it with the atom are still rewritten, for an atom this pass finds no element
  // carries. So which compounds those are is read off every rule before any is written.
  const mentioning: postcss.Rule[] = []
  root.walkRules((rule) => {
    let mentions = false
    for (const match of rule.selector.matchAll(CLASS_TOKEN)) {
      const name = bare(match[1]!)
      if (found.has(name)) given.add(name)
      else if (byAtom.has(name)) mentions = true
    }
    if (mentions) mentioning.push(rule)
  })
  /** The compounds standing for each atom that a selector is written for. */
  let toWrite = byAtom
  if (given.size) {
    toWrite = new Map()
    for (const [atom, names] of byAtom) {
      const writing = names.filter((name) => !given.has(name))
      if (writing.length) toWrite.set(atom, writing)
    }
  }

  /**
   * What a selector the parser reads is written as: whether it stays, and what is written beside it.
   * Nothing for one naming no atom of a compound in use.
   */
  const aliasParsed = (rule: postcss.Rule, selector: string) => {
    const slots: Slot[] = []
    /** The places each alternative is written into, by index. */
    const spread = new Set<number>()
    let text: string
    try {
      text = selectorParser((parsed) => {
        const ids = new Map<selectorParser.Container, number>()
        parsed.walkClasses((node) => {
          const spelled = node.toString().trim()
          const atom = bare(spelled.slice(1))
          if (!byAtom.has(atom)) return
          const { monotone, required } = standingOf(node)
          const { wrapper, list } = holderOf(node, isAtom)
          slots.push({ atom, spelled, node, element: elementOf(node, ids), monotone, required, wrapper, list })
        })
        if (!slots.length) return
        // Every place naming the atom on the element the selector matches, or every place where all
        // are on one element, written once for each alternative. Only where that matches what the
        // atom's selector matches for an element carrying any of them: where an element carrying the
        // atom matches no less than one without it, or the selector requires it. Not where another
        // element would list more alternatives than the selector can be written once for.
        const [{ atom }] = slots
        if (slots.every((slot) => slot.atom === atom)) {
          const plain = slots.filter((slot) => !slot.list)
          const subject = plain.filter((slot) => slot.element === '')
          const group = subject.length
            ? subject
            : plain.length === slots.length && new Set(plain.map((slot) => slot.element)).size === 1
              ? plain
              : []
          const exact = group.every((slot) => slot.monotone) || group.some((slot) => slot.required)
          const bounded = group.length === slots.length || byAtom.get(atom)!.length < MAX_SPREAD
          if (group.length && exact && bounded) for (const slot of group) spread.add(slots.indexOf(slot))
        }
        slots.forEach((slot, index) => {
          const holder = spread.has(index) ? undefined : (slot.list ?? slot.wrapper)
          if (holder) holder.replaceWith(selectorParser.className({ value: `${SLOT}${index}` }))
          else slot.node.value = `${SLOT}${index}`
        })
      }).processSync(selector)
    } catch {
      // An authored selector the parser cannot read names no atom of the compiler's.
      return undefined
    }
    if (!slots.length) return undefined

    for (const { atom } of slots) for (const name of byAtom.get(atom)!) found.get(name)!.add(atom)
    const carried = new Map<string, boolean>()
    const carries = (atom: string) => {
      let known = carried.get(atom)
      if (known === undefined) {
        known = !unwritten?.(rule, atom)
        if (!known) lost.add(atom)
        carried.set(atom, known)
      }
      return known
    }
    const [{ atom }] = slots
    const writing = toWrite.get(atom) ?? []
    if (spread.size === slots.length) {
      return {
        keep: slots.length === 1 || carries(atom),
        selectors: writing.map((name) => fillSlots(text, () => `.${name}`)),
      }
    }
    // Every alternative at once, at a place not written once for each.
    const lists = slots.map((slot, index) => {
      if (spread.has(index)) return ''
      const names = byAtom.get(slot.atom)!.map((name) => `.${name}`)
      const withAtom = carries(slot.atom)
      let alternatives = withAtom ? [slot.spelled, ...names] : names
      if (slot.list) {
        alternatives = slot.list.nodes
          .map((each) => each.toString().trim())
          .filter((each) => withAtom || bare(each.slice(1)) !== slot.atom)
        for (const name of names) if (!alternatives.includes(name)) alternatives.push(name)
      }
      const holder = slot.list ?? slot.wrapper
      if (holder && (alternatives.length > 1 || holder.value.toLowerCase() !== ':is')) {
        return `${holder.value}(${alternatives.join(',')})`
      }
      return alternatives.length === 1 ? alternatives[0]! : `:is(${alternatives.join(',')})`
    })
    const choices = spread.size ? [...(carries(atom) ? [''] : []), ...writing] : ['']
    return {
      keep: false,
      selectors: choices.map((choice) =>
        fillSlots(text, (index) =>
          !spread.has(index) ? lists[index]! : choice ? `.${choice}` : slots[index]!.spelled,
        ),
      ),
    }
  }

  for (const rule of mentioning) {
    const original = rule.selectors
    const written = new Set(original)
    const selectors: string[] = []
    const add = (selector: string) => {
      if (written.has(selector)) return
      written.add(selector)
      selectors.push(selector)
    }
    for (const selector of original) {
      selectors.push(selector)
      // The shape almost every atom's selector has, one class and whatever conditions around it,
      // spliced where the class is rather than parsed. Not where a pseudo-class before it can be
      // inverting it.
      const tokens = [...selector.matchAll(CLASS_TOKEN)]
      if (tokens.length === 1) {
        const [token] = tokens
        const atom = bare(token![1]!)
        if (!byAtom.has(atom)) continue
        const before = selector.slice(0, token!.index)
        if (!INVERTS.test(before)) {
          const after = selector.slice(token!.index! + token![0].length)
          for (const name of toWrite.get(atom) ?? []) {
            add(`${before}.${name}${after}`)
            found.get(name)!.add(atom)
          }
          continue
        }
      }
      const aliased = aliasParsed(rule, selector)
      if (!aliased) continue
      if (!aliased.keep) {
        selectors.pop()
        written.delete(selector)
      }
      for (const each of aliased.selectors) add(each)
    }
    rule.selector = selectors.join(separatorOf(rule, original))
  }
  return { found, given }
}

/**
 * Merge the rules a compound was given in each layer inside the utilities into one. @see aliasCompoundClasses
 *
 * Aliasing gives a compound a selector in every rule of its atoms, so an element carrying it
 * matched a rule for each declaration, and Chromium's style recalculation pays for every rule an
 * element matches. Merged, an element of css-in-js-bench's tabs case matched 4.5 rules on average
 * instead of 10.7 in React, and 7.5 in Solid, whose registrations keep more atoms, and a tab
 * switch's style recalculation took 11% less in React and 8% less in Solid. A page styled mostly
 * by base and prose rules, such as a documentation site, gained nothing measurable.
 *
 * A rule naming an atom keeps the atom's selectors, as an element may carry the atom, and a compound
 * leaving it writes the declaration a second time, in its own rule. So compounds leave one only where
 * that writes fewer bytes than it frees: the selectors they take out of each rule naming an atom,
 * against those rules' declarations, and their own selectors where no rule naming no atom would have
 * been merged either. A selector repeating a condition, `.dark &,[data-theme=dark] &`, frees more,
 * as does one rule several compounds share. Leaving every such rule grew a documentation site's
 * sheet 3.5% gzipped. Leaving them by bytes took a production app's 2.3 MB sheet down 12%, 15%
 * gzipped and 7% under brotli, with 23% fewer selectors, and the documentation site's down 0.3%
 * gzipped. The prune keeps a selector naming a class beside an atom whole, `.dark ._atom`, so a rule
 * holding one names an atom here too. Two compounds sharing a rule each take its declarations into
 * their own, unless they share every rule they merge, when they share the merged one too.
 *
 * Two rules of one layer resolve against each other by source order only where an element matches
 * both and both set one value as specifically: one property, or two whose footprints meet
 * (`propertyFootprint`), of the element or of one pseudo-element of it. The compiler and the
 * runtime `cx` never write two classes setting a property under one condition through one merge key
 * on one element, as an atom's name holds its key and `cx` keeps the last class of each, and two
 * that something else writes, as a component joining class strings as text, are left to the order
 * the sheet gives them. Anything else a layer holds may meet on an element. Conditions the sorter
 * ranks alike share a sublayer where style objects write them in both orders (`orderTiedSublayers`),
 * and so do two properties, or two keys, that set one value under one of those conditions:
 * `border-top` and `border-color`, `srOnly` and `position`. Core gives such a pair layers of its own
 * everywhere else (`tieBlocks`). A merged rule goes where the first of the rules it merges was, so
 * each of the others passes every rule between: a rule merges only where none of those sets a value
 * it sets as specifically, under another condition, through another property or through another
 * key (`lastCompeting`). Kept wherever such a rule shared its
 * run, as the pass first kept them, rules cost a production app's sheet 2,101 selectors for the
 * same winners; read as one key, as the pass then read them, two keys changed which of two
 * declarations an element carrying both took in 189 pairs of that sheet's, and told apart, they
 * cost it 189 more selectors (0.2%) and 0.01% more under brotli. The key behind a declaration is
 * read off the atom a rule names, or, in a rule naming compounds alone, off what their atoms set,
 * read before any is pruned (`mergeKeysOf`). A condition is read off the selectors naming a class,
 * the class written `&`: `.dark &` and `[data-theme=dark] &`, which one atom writes together, are
 * one, and `.light &` is another. Important declarations share one layer whatever their property's
 * priority, where a shorthand and its longhand also resolve by source order, so a rule holding one
 * stays as it is too.
 *
 * Within a layer, and within each conditional block in it: a run of rules, between two blocks. A
 * rule that stays is left as it was. One kept for a rule it would pass may merge once either loses
 * a selector, as when that rule leaves for one ahead of them both, so a run that kept one is merged
 * again while that changes it. A run that kept none merges nothing more: each selector in it is in
 * one rule, or in that and rules naming atoms it stayed in for the bytes, which it meets again. So
 * pruning the sheet again in the same build, as a framework copying it into another output does,
 * merges nothing more.
 *
 * Last, a rule of the utilities holding more simple selectors than Chromium files is written as
 * several (`splitLongRule`). Only a compound written beside its atoms makes a rule longer, and only
 * here, so no other rule is read for it.
 */
const mergeCompoundRules = (
  root: postcss.Root,
  layer: string,
  compounds: ReadonlyMap<string, number>,
  behind: Behind,
) => {
  const sublayers: postcss.AtRule[] = []
  root.walkAtRules('layer', (atRule) => {
    const parent = atRule.parent as postcss.AtRule | undefined
    if (atRule.nodes && parent?.type === 'atrule' && parent.name === 'layer' && parent.params === layer) {
      sublayers.push(atRule)
    }
  })
  const visit = (container: postcss.Container) => {
    /** Rules that may hold more simple selectors than Chromium files: one takes a character at least. */
    const long: postcss.Rule[] = []
    /**
     * The runs to merge, by their place among the container's runs: every one, then each a round
     * changed where a selector was left for a rule its declarations would pass.
     */
    let only: ReadonlySet<number> | undefined
    /** What each rule was read as, kept for a later round. */
    const reads: Reads = new Map()
    do {
      const edits: RunEdits = { before: new Map(), removed: new Set() }
      const changed = new Set<number>()
      let run: postcss.Rule[] = []
      let at = 0
      const merge = () => {
        if (run.length > 1 && (!only || only.has(at))) {
          const merged = edits.before.size
          if (mergeRun(run, compounds, behind, edits, reads) && edits.before.size > merged) changed.add(at)
        }
        run = []
        at++
      }
      for (const node of container.nodes ?? []) {
        if (node.type === 'rule') {
          run.push(node)
          if (!only && node.selector.length > MAX_RULE_SIMPLE_SELECTORS) long.push(node)
          continue
        }
        merge()
        if (!only && node.type === 'atrule' && node.nodes) visit(node)
      }
      merge()
      if (edits.before.size) {
        // Written once: inserting and removing a rule at a time shifts every rule after it.
        const nodes: postcss.ChildNode[] = []
        for (const node of container.nodes!) {
          const merged = edits.before.get(node)
          if (merged) {
            nodes.push(...merged)
            for (const rule of merged) if (rule.selector.length > MAX_RULE_SIMPLE_SELECTORS) long.push(rule)
          }
          if (!edits.removed.has(node)) nodes.push(node)
        }
        container.removeAll()
        container.append(nodes)
      }
      only = changed
    } while (only.size)
    for (const rule of long)
      if (rule.parent && rule.selector.length > MAX_RULE_SIMPLE_SELECTORS) splitLongRule(rule, compounds)
  }
  for (const sublayer of sublayers) visit(sublayer)
}

const placesByTemplate = new Map<string, string>()

/** Where the declarations of a selector meet others in the cascade (`selectorPlace`), read off its template. */
const placeOf = (template: string) => {
  let place = placesByTemplate.get(template)
  if (place === undefined) {
    // Each class written `.x` counts as a class does, which `&` alone would not inside `:is(&, &)`.
    place = selectorPlace(template.replaceAll('&', '.x'))
    if (placesByTemplate.size > 4096) placesByTemplate.clear()
    placesByTemplate.set(template, place)
  }
  return place
}

/** Each key of a property's footprint as a number, for every run to share. */
const keyNumbers = new Map<string, number>()
/** Places are numbered per run, and a key's number is added to its place's times this. */
const KEYS_PER_PLACE = 2 ** 20

/** A property's footprint by key numbers, and whether it is `all`'s, which meets every key. */
const footprints = new Map<string, { reads: number[]; writes: number[]; resets: boolean }>()
const footprintOf = (property: string) => {
  let footprint = footprints.get(property)
  if (!footprint) {
    const number = (key: string) => {
      let at = keyNumbers.get(key)
      if (at === undefined) keyNumbers.set(key, (at = keyNumbers.size))
      return at
    }
    const { reads, writes } = propertyFootprint(property)
    footprint = { reads: reads.map(number), writes: writes.map(number), resets: writes.includes(EVERY_PROPERTY) }
    footprints.set(property, footprint)
  }
  return footprint
}

/**
 * The atoms of compounds, by their escape-free names, setting each property under each condition:
 * `${property}\0${template}${context}` for each declaration of each rule naming an atom alone, the
 * atom written `&` and the at-rules around the rule its context (`contextOf`). Read off every sheet
 * a session prunes before anything in it is pruned, and kept for the session: once its atom is
 * pruned, a rule whose selectors a compound was given beside the atom's names the compound alone,
 * and a copy of the sheet another environment of the build prunes again names only the atoms an
 * element carries. @see mergeKeysOf
 */
const atomSettings = new WeakMap<StaticCompilationSession, Map<string, Set<string>>>()

const contexts = new WeakMap<postcss.Container | postcss.Document, string>()

/** The at-rules a container stands in and is, outermost first, `\0@media (…)` for each. */
export const contextOf = (container: postcss.Container | postcss.Document | undefined): string => {
  if (container?.type !== 'atrule') return ''
  let context = contexts.get(container)
  if (context === undefined) {
    const atRule = container as postcss.AtRule
    context = `${contextOf(atRule.parent)}\0@${atRule.name} ${atRule.params}`
    contexts.set(container, context)
  }
  return context
}

/** Notes what each atom of a compound sets, off the rules of the utilities naming it alone. @see atomSettings */
const readAtomSettings = (root: postcss.Root, session: StaticCompilationSession) => {
  let settings = atomSettings.get(session)
  if (!settings) atomSettings.set(session, (settings = new Map()))
  const compounds = new Set<string>()
  const atoms = new Set<string>()
  for (const [name, list] of session.compoundAtoms) {
    compounds.add(bare(name))
    for (const atom of list) atoms.add(bare(atom))
  }
  root.walkAtRules('layer', (layer) => {
    if (layer.params !== session.utilityLayer || !layer.nodes) return
    layer.walkRules((rule) => {
      let properties: string[] | undefined
      const context = contextOf(rule.parent)
      for (const selector of rule.selector.includes(',') ? rule.selectors : [rule.selector.trim()]) {
        // Written `&` as `readSelector` writes it, so a rule naming a compound in its place reads the same.
        let atom: string | undefined
        let alone = true
        const template = selector.replace(CLASS_TOKEN, (token, name: string) => {
          const className = bare(name)
          if (!compounds.has(className) && !className.includes(':')) return token
          if (atom === undefined && atoms.has(className)) atom = className
          else if (className !== atom) alone = false
          return '&'
        })
        if (!atom || !alone) continue
        properties ??= rule.nodes.flatMap((node) => (node.type === 'decl' ? [node.prop.toLowerCase()] : []))
        for (const property of properties) {
          const setting = `${property}\0${template}${context}`
          const setters = settings.get(setting) ?? settings.set(setting, new Set()).get(setting)!
          setters.add(atom)
        }
      }
    })
  })
}

/** What the declarations of a rule are read as set through. @see mergeKeysOf */
interface Behind {
  /** The escape-free atoms of a compound, by its escape-free name. */
  atomsOf: (compound: string) => readonly string[]
  /** @see atomSettings */
  settings: ReadonlyMap<string, ReadonlySet<string>>
}

/** The merge key an atom's name holds, by which the runtime `cx` keeps one class of two: its name up to the colon. */
const mergeKeyOf = (atom: string) => atom.slice(0, atom.indexOf(':'))

/**
 * The merge key behind what a class sets, of `session`'s classes: an atom's own, and for a compound,
 * that of its atoms setting the property under the condition, where one key is behind them all.
 * `undefined` where none is known, as for a class written by hand. `template` is the selector with
 * the class written `&`, and `context` the at-rules around it, as `atomSettings` has them.
 */
export const mergeKeyBehind = (session: StaticCompilationSession) => {
  const settings = atomSettings.get(session)
  const atomsOf = new Map([...session.compoundAtoms].map(([name, atoms]) => [bare(name), atoms.map(bare)]))
  return (className: string, property: string, template: string, context: string) => {
    const atoms = atomsOf.get(className)
    if (!atoms) return className.includes(':') ? mergeKeyOf(className) : undefined
    const setters = settings?.get(`${property}\0${template}${context}`)
    let key: string | undefined
    for (const atom of atoms) {
      if (!setters?.has(atom)) continue
      const its = mergeKeyOf(atom)
      if (key !== undefined && its !== key) return undefined
      key = its
    }
    return key
  }
}

/** Numbers a merge key no other rule's equals. @see mergeKeysOf */
let unknownKeys = 0

/**
 * For each property a rule sets, the merge key of the atom behind it (`cxKey` in the runtime `cx`):
 * of the atoms the rule names, where they have one and every compound it names holds one of them,
 * and in a rule naming only compounds, of the atoms they all hold that set the property under a
 * condition of the rule's, inside the same at-rules (`atomSettings`), where those have one.
 * Otherwise — a rule the optimizer merged from two whose classes stand for atoms of two keys, a
 * rule merged from two of one compound's atoms setting the property, or one naming compounds whose
 * atoms the session never read — a key no other rule's equals, so the rule competes with every
 * other setting the property.
 */
const mergeKeysOf = (
  { selectors, properties, templates }: Pick<ReturnType<typeof describeRule>, 'selectors' | 'properties' | 'templates'>,
  context: string,
  compounds: ReadonlyMap<string, number>,
  behind: Behind,
) => {
  const atoms: string[] = []
  const holding: string[] = []
  for (const { own } of selectors)
    for (const className of own) (compounds.has(className) ? holding : atoms).push(className)
  const keys = new Map<string, string>()
  if (atoms.length) {
    const key = mergeKeyOf(atoms[0]!)
    // Each compound beside them stands for one of the atoms, and so for their key.
    const one =
      atoms.every((atom) => mergeKeyOf(atom) === key) &&
      holding.every((compound) => behind.atomsOf(compound).some((atom) => atoms.includes(atom)))
    for (const property of properties) keys.set(property, one ? key : `?${unknownKeys++}`)
    return keys
  }
  let common: readonly string[] | undefined
  for (const compound of holding) {
    const its = behind.atomsOf(compound)
    common = common ? common.filter((atom) => its.includes(atom)) : its
    if (!common.length) break
  }
  for (const property of properties) {
    let key: string | undefined
    let one = true
    for (const template of templates) {
      const setters = behind.settings.get(`${property}\0${template}${context}`)
      if (!setters) continue
      for (const atom of common ?? []) {
        if (!setters.has(atom)) continue
        const its = mergeKeyOf(atom)
        if (key === undefined) key = its
        else if (its !== key) one = false
      }
    }
    keys.set(property, key !== undefined && one ? key : `?${unknownKeys++}`)
  }
  return keys
}

/**
 * The last rule read so far to set a key through each of two setters, a property under a condition
 * through a merge key.
 */
interface Latest {
  setter: string
  index: number
  /** The last rule setting it through anything other than `setter`, or -1. */
  other: number
}

const noteLatest = (latest: Map<number, Latest>, key: number, setter: string, index: number) => {
  const seen = latest.get(key)
  if (!seen) latest.set(key, { setter, index, other: -1 })
  else if (seen.setter === setter) seen.index = index
  else {
    seen.other = seen.index
    seen.setter = setter
    seen.index = index
  }
}

/** The last rule read so far to set `key` through something other than `setter`, or -1. */
const lastOther = (latest: Map<number, Latest>, key: number, setter: string) => {
  const seen = latest.get(key)
  return seen ? (seen.setter === setter ? seen.other : seen.index) : -1
}

/**
 * For each rule of a run, the last rule before it whose order against it decides a value an element
 * takes, or -1: one holding a declaration that competes with one of its own at its place
 * (`propertyFootprint`, `placeOf`), `border-width` and `border-bottom`, or `color` under `.dark &`
 * and under `[data-dark] &`, which are as specific. One property under one condition through one
 * merge key is left out, as no element carries it twice, and so are two declarations of one rule,
 * which keep their order wherever it goes. Two keys can set one property under one condition —
 * `srOnly` and `position` both set `position`, `_before` and `&::before` both style `::before` —
 * and an element can carry both, which the runtime `cx` keeps. @see mergeCompoundRules
 */
const lastCompeting = (
  read: readonly {
    properties: ReadonlySet<string>
    conditions: readonly string[]
    templates: ReadonlySet<string>
    keys?: ReadonlyMap<string, string>
  }[],
) => {
  const placeNumbers = new Map<string, number>()
  const writing = new Map<number, Latest>()
  const reading = new Map<number, Latest>()
  /** By place, what sets anything there, and what sets `all`. */
  const styling = new Map<number, Latest>()
  const resetting = new Map<number, Latest>()
  return read.map(({ properties, conditions, templates, keys }, index) => {
    const places = new Set<number>()
    for (const template of templates) {
      const place = placeOf(template)
      let at = placeNumbers.get(place)
      if (at === undefined) placeNumbers.set(place, (at = placeNumbers.size))
      places.add(at * KEYS_PER_PLACE)
    }
    let last = -1
    for (const property of properties) {
      const { reads, writes, resets } = footprintOf(property)
      for (const condition of conditions) {
        const setter = `${property}\0${condition}\0${keys!.get(property)}`
        for (const place of places) {
          last = Math.max(last, lastOther(resetting, place, setter))
          if (resets) last = Math.max(last, lastOther(styling, place, setter))
          for (const key of writes) last = Math.max(last, lastOther(reading, place + key, setter))
          for (const key of reads) last = Math.max(last, lastOther(writing, place + key, setter))
        }
      }
    }
    // Noted once all of it is read, as its own declarations do not compete.
    for (const property of properties) {
      const { reads, writes, resets } = footprintOf(property)
      for (const condition of conditions) {
        const setter = `${property}\0${condition}\0${keys!.get(property)}`
        for (const place of places) {
          for (const key of writes) noteLatest(writing, place + key, setter, index)
          for (const key of reads) noteLatest(reading, place + key, setter, index)
          noteLatest(resets ? resetting : styling, place, setter, index)
        }
      }
    }
    return last
  })
}

/** A selector of a rule of a run: the classes it names, a compound's or atoms', and the rest of it. */
const readSelector = (selector: string, compounds: ReadonlyMap<string, number>) => {
  const own: string[] = []
  // How long the selector would be with each compound it names, as often as it does, by its hash.
  let hashedLength = selector.length
  const template = selector.replace(CLASS_TOKEN, (token, name: string) => {
    const className = bare(name)
    // An atom's name holds a colon, which is how the runtime `cx` tells one from a class
    // written by hand. Any other class is part of the condition, as `.dark` is.
    if (!compounds.has(className) && !className.includes(':')) return token
    if (compounds.has(className)) hashedLength += compounds.get(className)!
    if (!own.includes(className)) own.push(className)
    return '&'
  })
  const compound = own.length === 1 && compounds.has(own[0]!) ? own[0] : undefined
  return { selector, own, template, hashedLength, compound }
}

type SelectorRead = ReturnType<typeof readSelector>

/**
 * What a rule of a run sets, for which classes, where and when, off its selectors read: a rule that
 * loses some, or one merged from others, is described again without reading any. @see mergeRun
 */
const describeRule = (
  rule: postcss.Rule,
  selectors: readonly SelectorRead[],
  properties: ReadonlySet<string>,
  movable: boolean,
  compounds: ReadonlyMap<string, number>,
) => {
  const templates = new Set(selectors.map(({ template }) => template))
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
  const atom = selectors.some(({ own }) => own.some((className) => !compounds.has(className)))
  return {
    rule,
    selectors,
    properties,
    conditions,
    templates,
    atom,
    movable,
    /** Read only for a run that may merge. @see mergeKeysOf */
    keys: undefined as ReadonlyMap<string, string> | undefined,
  }
}

const readRule = (rule: postcss.Rule, compounds: ReadonlyMap<string, number>) => {
  const declarations = rule.nodes.filter((node): node is postcss.Declaration => node.type === 'decl')
  // A list is split where it holds one, as `:is(a, b)` keeps its comma.
  const selectors = [...new Set(rule.selector.includes(',') ? rule.selectors : [rule.selector.trim()])]
  return describeRule(
    rule,
    selectors.map((selector) => readSelector(selector, compounds)),
    new Set(declarations.map((declaration) => declaration.prop.toLowerCase())),
    !declarations.some((declaration) => declaration.important),
    compounds,
  )
}

/** What each rule of a container was read as. */
type Reads = Map<postcss.Rule, ReturnType<typeof describeRule>>

/** The rules a container gains before each of its rules, and the rules it loses. */
interface RunEdits {
  before: Map<postcss.ChildNode, postcss.Rule[]>
  removed: Set<postcss.ChildNode>
}

/**
 * One run of rules of a layer inside the utilities, merged where it can be. Whether a selector was
 * left in a rule for one its declarations would pass. @see mergeCompoundRules
 */
const mergeRun = (
  rules: readonly postcss.Rule[],
  compounds: ReadonlyMap<string, number>,
  behind: Behind,
  edits: RunEdits,
  reads: Reads,
): boolean => {
  // A rule holding rules reads its selector into theirs.
  if (rules.some((rule) => rule.nodes.some((node) => node.type !== 'decl' && node.type !== 'comment'))) return false

  const read = rules.map((rule) => {
    let entry = reads.get(rule)
    if (!entry) reads.set(rule, (entry = readRule(rule, compounds)))
    return entry
  })

  // A run naming no compound has nothing to merge, and its order nothing to read.
  if (!read.some(({ selectors, movable }) => movable && selectors.some(({ compound }) => compound))) return false
  const context = contextOf(rules[0]!.parent)
  for (const entry of read) entry.keys ??= mergeKeysOf(entry, context, compounds, behind)
  const competing = lastCompeting(read)
  /** The rules each selector naming one compound would be merged from, by index. */
  const from = new Map<string, number[]>()
  /** What was read of each of those selectors. */
  const selectorReads = new Map<string, SelectorRead>()
  let paired = false
  let held = false
  read.forEach(({ selectors, movable }, index) => {
    if (!movable) return
    for (const each of selectors) {
      const { selector, compound } = each
      if (!compound) continue
      const indices = from.get(selector) ?? from.set(selector, []).get(selector)!
      // Merged before the first of its rules, this one would pass every rule between.
      if (indices.length && competing[index]! >= indices[0]!) {
        held = true
        continue
      }
      indices.push(index)
      if (indices.length > 1) paired = true
      selectorReads.set(selector, each)
    }
  })
  // No compound is named in two rules it may merge from, as in a run merged already.
  if (!paired) return held

  // Selectors merged from the same rules share the rule they are merged into. Leaving the rules that
  // name an atom is decided for all of them at once, as one rule's worth of declarations is written
  // for all of them.
  const sharing = new Map<string, string[]>()
  for (const [selector, indices] of from) {
    const key = indices.join(',')
    const selectors = sharing.get(key) ?? sharing.set(key, []).get(key)!
    selectors.push(selector)
  }
  /** The rules the selectors merged from each set of rules leave, by that set. */
  const leaving = new Map<string, number[]>()
  for (const [key, selectors] of sharing) {
    const indices = from.get(selectors[0]!)!
    const atoms = indices.filter((index) => read[index]!.atom)
    if (!atoms.length) {
      leaving.set(key, indices)
      continue
    }
    // What leaving frees in each rule naming an atom, their selectors, against what it writes: that
    // rule's declarations, copied into theirs, and where every rule they leave names an atom, a rule
    // of their own to hold them.
    // Counted as though each compound went by its hash: a shorter name frees fewer bytes and writes
    // as many, and left more selectors in a production app's sheet to save it nothing compressed.
    const freed = selectors.reduce((sum, selector) => sum + selectorReads.get(selector)!.hashedLength + 1, 0)
    let written = atoms.length === indices.length ? freed + 2 : 0
    for (const index of atoms) {
      for (const node of read[index]!.rule.nodes) if (node.type === 'decl') written += node.toString().length + 1
    }
    leaving.set(key, atoms.length * freed > written ? indices : indices.filter((index) => !read[index]!.atom))
  }

  // One rule for the selectors merged from the same rules, before the first of them.
  const merged = new Map<string, { indices: number[]; selectors: string[] }>()
  for (const [selector, candidates] of from) {
    const indices = leaving.get(candidates.join(','))!
    if (indices.length < 2) continue
    const key = indices.join(',')
    const group = merged.get(key) ?? merged.set(key, { indices, selectors: [] }).get(key)!
    group.selectors.push(selector)
  }
  if (!merged.size) return held

  // What leaves each rule: a selector stays in any rule it was not merged from, as one naming an atom.
  const moved = new Map<number, Set<string>>()
  for (const { indices, selectors } of merged.values()) {
    const into = postcss.rule({ selector: selectors.join(',') })
    const properties = new Set<string>()
    for (const index of indices) {
      into.append(read[index]!.rule.nodes.map((node) => node.clone()))
      for (const property of read[index]!.properties) properties.add(property)
      const leaving = moved.get(index) ?? moved.set(index, new Set()).get(index)!
      for (const selector of selectors) leaving.add(selector)
    }
    reads.set(
      into,
      describeRule(
        into,
        selectors.map((selector) => selectorReads.get(selector)!),
        properties,
        true,
        compounds,
      ),
    )
    const first = read[indices[0]!]!.rule
    const before = edits.before.get(first) ?? edits.before.set(first, []).get(first)!
    before.push(into)
  }
  for (const [index, leaving] of moved) {
    const { rule, selectors, properties, movable } = read[index]!
    const kept = selectors.filter(({ selector }) => !leaving.has(selector))
    if (kept.length) {
      rule.selectors = kept.map(({ selector }) => selector)
      reads.set(rule, describeRule(rule, kept, properties, movable, compounds))
    } else {
      edits.removed.add(rule)
      reads.delete(rule)
    }
  }
  return held
}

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

/** Whether a selector names one compound and no atom, as `.dark ._cmp` does. */
const namesCompoundAlone = (selector: string, compounds: ReadonlyMap<string, number>) => {
  let named = false
  for (const match of selector.matchAll(CLASS_TOKEN)) {
    const name = bare(match[1]!)
    if (compounds.has(name)) {
      if (named) return false
      named = true
    } else if (name.includes(':')) return false
  }
  return named
}

/**
 * Writes a rule holding more simple selectors than Chromium files as several in a row, each with its
 * declarations, which give an element what the one gave it, in the same place in the cascade.
 * @see MAX_RULE_SIMPLE_SELECTORS
 *
 * Compound classes written beside each of their atoms made a rule of 7,023 selectors in one
 * production app's sheet. The selectors naming a compound alone are shared out between the rules and
 * the others written in each, so each of them names an atom where the one did: a second pass reading
 * one naming none would take compounds out of it. @see mergeCompoundRules
 */
const splitLongRule = (rule: postcss.Rule, compounds: ReadonlyMap<string, number>) => {
  // A rule nested in it reads its selectors as one list, as specific as the most specific of them.
  if (rule.nodes.some((node) => node.type === 'rule' || node.type === 'atrule')) return
  const selectors = rule.selectors
  const counts = selectors.map(simpleSelectorCount)
  if (counts.reduce((sum, count) => sum + count, 0) <= MAX_RULE_SIMPLE_SELECTORS) return

  let repeated: string[] = []
  let shared: number[] = []
  let room = MAX_RULE_SIMPLE_SELECTORS
  selectors.forEach((selector, index) => {
    if (namesCompoundAlone(selector, compounds)) shared.push(index)
    else {
      repeated.push(selector)
      room -= counts[index]!
    }
  })
  // Where the others would leave little room in each, or there is nothing to share, all are shared.
  if (!shared.length || room < MAX_RULE_SIMPLE_SELECTORS / 2) {
    repeated = []
    shared = [...selectors.keys()]
    room = MAX_RULE_SIMPLE_SELECTORS
  }
  const parts: string[][] = [[]]
  let size = 0
  for (const index of shared) {
    if (size + counts[index]! > room && parts.at(-1)!.length) {
      parts.push([])
      size = 0
    }
    parts.at(-1)!.push(selectors[index]!)
    size += counts[index]!
  }
  const separator = separatorOf(rule, selectors)
  rule.selector = [...repeated, ...parts[0]!].join(separator)
  let last = rule
  for (const part of parts.slice(1)) {
    const next = rule.clone({ selector: [...repeated, ...part].join(separator) })
    last.after(next)
    last = next
  }
}

/**
 * Warns of a sheet holding more selectors than Chromium files. Read off the text first: a selector
 * takes two characters at least, its own and a comma or brace after it, and a sheet holds no more
 * than it has commas and opening braces. @see MAX_SHEET_SELECTORS
 */
const warnPastSheetLimit = (
  root: postcss.Root,
  written: string,
  environment: string | undefined,
  compounds: boolean,
) => {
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
      `in Chrome, Edge or any other Chromium browser.` +
      (compounds
        ? ` A build with \`pruneCss: false\` writes each class string as its atoms, which take far fewer selectors.`
        : ''),
  )
}

/**
 * Give each compound of `giving` the rules of its atoms, and take out those of each atom `used` does
 * not hold, noted in `lost`. Returns what the first did, and every class a rule of the utilities names
 * after the second.
 */
const keepReachable = (
  root: postcss.Root,
  session: StaticCompilationSession,
  {
    used,
    giving = used,
    prune = true,
    lost,
  }: { used: ReadonlySet<string>; giving?: ReadonlySet<string>; prune?: boolean; lost: Set<string> },
) => {
  const prunable = new Set([...session.prunableClasses].map(bare))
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

  // An atom no element carries, by the test a selector naming it alone is pruned by below.
  const aliased = aliasCompoundClasses(
    root,
    session,
    giving,
    prune ? (rule, atom) => isUtilityRule(rule) && prunable.has(atom) && !used.has(atom) : undefined,
    lost,
  )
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
  return { aliased, present }
}

/**
 * The rules a sheet would have if `classNames` were used beside what is, to read and never to write:
 * nothing is recorded as lost, and no rule merged.
 */
export const reachableRules = (css: string, session: StaticCompilationSession, classNames: Iterable<string>) => {
  const root = postcss.parse(css)
  readUtilityLayers(root, session.utilityLayer)
  // Of compounds the sheet itself was pruned without, too.
  if (session.compoundAtoms.size) readAtomSettings(root, session)
  const used = new Set([...session.usedClasses, ...classNames].map(bare))
  keepReachable(root, session, { used, lost: new Set() })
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
  // What each atom sets, read before compounds are written beside the atoms and the atoms pruned.
  if (prune && session.compoundAtoms.size) readAtomSettings(root, session)
  // Before pruning, which takes out an atom nothing names but a compound. Every compound the sheet
  // is required to give rules, too: the projection of what is used and the classes required can be
  // read off different environments' states.
  const giving = new Set(used)
  for (const className of requiredClasses ?? []) if (session.compoundAtoms.has(className)) giving.add(className)
  const { aliased, present } = keepReachable(root, session, { used, giving, prune, lost: session.prunedClasses })
  // So a later environment can tell a compound this sheet gives no rules. @see compoundLostIn
  if (session.compoundClasses) {
    session.prunedClasses.add(COMPOUND_LEDGER)
    for (const name of aliased.found.keys()) session.prunedClasses.add(aliasedCompoundMark(name))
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

  // Last, as it moves rules: everything above reads which rules there are, not where they sit. A
  // pass that prunes nothing leaves the sheet as written, and one without compounds has none to merge.
  if (prune && session.compoundAtoms.size) {
    const shortBy = new Map<string, number>()
    for (const [hashed, name] of session.compoundNames ?? []) shortBy.set(name, hashed.length - name.length)
    const atomsByCompound = new Map([...session.compoundAtoms].map(([name, atoms]) => [bare(name), atoms]))
    const bareAtoms = new Map<string, readonly string[]>()
    mergeCompoundRules(
      root,
      session.utilityLayer,
      new Map([...session.compoundAtoms.keys()].map((name) => [bare(name), shortBy.get(name) ?? 0])),
      {
        atomsOf: (compound) => {
          let atoms = bareAtoms.get(compound)
          if (!atoms) {
            atoms = atomsByCompound.get(compound) ?? []
            if (atoms.some((atom) => atom.includes('\\'))) atoms = atoms.map(bare)
            bareAtoms.set(compound, atoms)
          }
          return atoms
        },
        settings: atomSettings.get(session) ?? new Map(),
      },
    )
  }
  if (session.nestsLayers) nestUtilityLayers(root, session.utilityLayer, sublayers)
  const written = root.toString()
  warnPastSheetLimit(root, written, environment, session.compoundAtoms.size > 0)
  return written
}
