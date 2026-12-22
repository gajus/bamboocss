import { BambooError } from '@bamboocss/shared'
import type { CascadeLayer, CascadeLayers, ConditionDetails } from '@bamboocss/types'
import postcss, { AtRule, type ChildNode, type Declaration, Root } from 'postcss'
import { EVERY_PROPERTY, propertyFootprint, type PropertyFootprint } from './property-overlap'
import { compareConditionOrder, conditionSignature } from './sort-style-rules'
import { compareSpecificity, type Specificity } from './specificity'
import type { WrittenOrder } from './style-encoder'
import type { ReadVariable } from './utility-rank'
import { addEdge, addTieEdges, eachDeclaration, mergeKeyOf, tieBlocks } from './utility-ties'

/**
 * What decides which sublayer of `utilities` a rule is written into.
 *
 * The utilities layer used to be one flat layer whose source order carried the precedence:
 * the sorter wrote shorthands before longhands, bare rules before conditional ones, and each
 * breakpoint in its place, and equal-specificity rules resolved by that order. Order is not
 * something a sheet split per chunk can promise — chunks load in whatever order a route
 * needs them — so the precedence moves into cascade sublayers, which the browser orders by
 * the declaration at the top of the sheet whatever order their rules arrive in.
 *
 * Specificity comes first because layer order outranks it. Two rules of different
 * specificity used to resolve by specificity alone, so the more specific one has to sit in
 * the later sublayer; two of equal specificity resolved by source order, so between them the
 * sublayers follow the sorter's order exactly: conditions, then property priority. Important
 * declarations are put in sublayers and in order as the others are, and those all go to one layer
 * of their own, because importance inverts layer order and one layer is the only place the old
 * resolution — specificity, then source order — still holds between two of them.
 *
 * A sublayer is an order, not a layer of its own: sublayers whose order decides nothing share
 * one cascade layer. @see Layers.layerSublayers
 */
export interface UtilitySublayerKey {
  important: boolean
  specificity: Specificity
  /** The rule's conditions, for the sorter's order; `undefined` for a bare rule. */
  conditions: ConditionDetails[] | undefined
  /** Property priority, the sorter's last key. */
  priority: number
}

const IMPORTANT_LAYER = 'important'

export interface LayerRootOptions {
  /** Name the important declarations' layer by position too, for a sheet nobody reads. */
  compact?: boolean
}

/** The atom a utility rule was written for, which is how a written order finds the rule. */
export interface UtilityAtom {
  hash: string
  className: string
  /** The property it was written as, `borderTop`. */
  property: string
  /** The conditions it was written under, less any its utility wrote itself. */
  conditions: ConditionDetails[] | undefined
  /** Its value, which says whether two atoms in conflict would show a difference. */
  value: unknown
}

/** The rules one atom put in a sublayer. */
export interface UtilityEntry {
  atom: UtilityAtom | undefined
  key: UtilitySublayerKey
  nodes: ChildNode[]
}

interface UtilitySublayer {
  atRule: AtRule
  key: UtilitySublayerKey
  entries: UtilityEntry[]
  /** What its rules meet in the cascade, read once per node. @see footprintOf */
  footprint?: SublayerFootprint
  /** Whether it stands for several, whose rules only their order in it decides between. @see mergeSublayers */
  merged?: boolean
  /** The blocks its rules that tie with others of it were last moved out to. @see partTies */
  parted?: AtRule[]
}

/**
 * What a sublayer's declarations meet in the cascade, each key qualified by what of the element its
 * rule styles (`selectorSlot`): two sublayers compete where one's `writes` meets the other's `reads`,
 * or either writes `all` where the other styles anything.
 */
interface SublayerFootprint {
  reads: Set<string>
  writes: Set<string>
  /** What of an element the sublayer styles at all, and where it writes `all`. */
  slots: Set<string>
  all: Set<string>
  /** By slot, each property set there, and what the first atom to set it merges as. @see mergeKeyOf */
  setters: Map<string, Map<string, string | undefined>>
  /** Whether two of its declarations may set one value of one element, as few sublayers' may. */
  contested: boolean
  /** How many of the sublayer's entries this has read, as they only ever grow at the end. */
  counted: number
}

/** The layers a sublayer has to come after, on one key: below its specificity, and at it. */
interface Reach {
  /** The latest layer among sublayers of lower specificity, `-1` for none. */
  below: number
  /** The latest among those of specificity `rank`. */
  at: number
  rank: number
}

/** Whether the sort leaves two sublayers' order to something else: the conditions decide nothing. */
const isTied = (a: UtilitySublayerKey, b: UtilitySublayerKey) =>
  a.important === b.important &&
  a.priority === b.priority &&
  compareSpecificity(a.specificity, b.specificity) === 0 &&
  compareConditionOrder(a.conditions, b.conditions) === 0

/** `items` cut into runs, each of those `alike` the first of it. */
const runsOf = <T>(items: readonly T[], alike: (first: T, item: T) => boolean) => {
  const runs: T[][] = []
  for (const item of items) {
    const run = runs.at(-1)
    if (run && alike(run[0]!, item)) run.push(item)
    else runs.push([item])
  }
  return runs
}

/** Positions, smallest first. */
class PositionHeap {
  private items: number[] = []
  get size() {
    return this.items.length
  }
  push(value: number) {
    const { items } = this
    let at = items.push(value) - 1
    while (at > 0) {
      const parent = (at - 1) >> 1
      if (items[parent]! <= value) break
      items[at] = items[parent]!
      at = parent
    }
    items[at] = value
  }
  pop(): number | undefined {
    const { items } = this
    const top = items[0]
    const last = items.pop()
    if (!items.length || last === undefined) return top
    let at = 0
    for (;;) {
      const left = at * 2 + 1
      if (left >= items.length) break
      const child = left + 1 < items.length && items[left + 1]! < items[left]! ? left + 1 : left
      if (items[child]! >= last) break
      items[at] = items[child]!
      at = child
    }
    items[at] = last
    return top
  }
}

/**
 * `items` in an order every edge agrees with, each as early as the edges allow. Where the edges
 * form a cycle, the earliest item left goes next, and the edges into it that this overrides are
 * returned as `[from, to]`: `from` had to come first, and comes after.
 */
const topologicalOrder = <T>(items: readonly T[], successors: Map<T, Set<T>>) => {
  const position = new Map<T, number>(items.map((item, at) => [item, at]))
  const indegree = new Int32Array(items.length)
  const predecessors = new Map<T, T[]>()
  for (const [from, targets] of successors) {
    if (!position.has(from)) continue
    for (const to of targets) {
      const at = position.get(to)
      if (at === undefined) continue
      indegree[at]!++
      let before = predecessors.get(to)
      if (!before) predecessors.set(to, (before = []))
      before.push(from)
    }
  }

  const ready = new PositionHeap()
  for (let at = 0; at < items.length; at++) if (indegree[at] === 0) ready.push(at)
  const placed = new Uint8Array(items.length)
  const order: T[] = []
  const overridden: Array<[T, T]> = []
  let earliest = 0
  while (order.length < items.length) {
    let at = ready.pop()
    while (at !== undefined && placed[at]) at = ready.pop()
    if (at === undefined) {
      while (placed[earliest]) earliest++
      at = earliest
      for (const from of predecessors.get(items[at]!) ?? []) {
        if (!placed[position.get(from)!]) overridden.push([from, items[at]!])
      }
    }
    placed[at] = 1
    const item = items[at]!
    order.push(item)
    for (const to of successors.get(item) ?? []) {
      const next = position.get(to)
      if (next === undefined || placed[next]) continue
      if (--indegree[next]! === 0) ready.push(next)
    }
  }
  return { order, overridden }
}

/** The strongly connected components of a graph, each in `items` order. */
const components = <T>(items: T[], successors: Map<T, Set<T>>): T[][] => {
  const index = new Map<T, number>()
  const low = new Map<T, number>()
  const stack: T[] = []
  const onStack = new Set<T>()
  const found: T[][] = []
  let counter = 0
  const visit = (item: T) => {
    index.set(item, counter)
    low.set(item, counter++)
    stack.push(item)
    onStack.add(item)
    for (const next of successors.get(item) ?? []) {
      if (!index.has(next)) {
        visit(next)
        low.set(item, Math.min(low.get(item)!, low.get(next)!))
      } else if (onStack.has(next)) low.set(item, Math.min(low.get(item)!, index.get(next)!))
    }
    if (low.get(item) === index.get(item)) {
      const component: T[] = []
      let member: T
      do {
        member = stack.pop()!
        onStack.delete(member)
        component.push(member)
      } while (member !== item)
      found.push(component)
    }
  }
  for (const item of items) if (!index.has(item)) visit(item)
  const position = new Map(items.map((item, at) => [item, at]))
  return found.map((component) => component.sort((a, b) => position.get(a)! - position.get(b)!))
}

/**
 * Make the rules of `entries` what `atRule` holds. Handed over whole rather than appended one by one,
 * which would find and splice each out of the block it leaves: quadratic in a block's size.
 */
const hold = (atRule: AtRule, entries: readonly UtilityEntry[]) => {
  atRule.nodes = entries.flatMap(({ nodes }) => nodes)
  for (const node of atRule.nodes) node.parent = atRule
}

/** The file an owner reads, for a message: `extract:/abs/src/a.tsx` is `/abs/src/a.tsx`. */
const ownerFile = (owner: string | undefined) => (owner ? owner.slice(owner.indexOf(':') + 1) : 'the config')

/** `propertyFootprint`, each key qualified by what of the element is styled. */
const placedFootprints = new Map<string, PropertyFootprint>()
const placedFootprint = (slot: string, property: string) => {
  const place = `${slot}\0${property}`
  let footprint = placedFootprints.get(place)
  if (!footprint) {
    const { reads, writes } = propertyFootprint(property)
    const placed = (key: string) => `${slot}\0${key}`
    placedFootprints.set(place, (footprint = { reads: reads.map(placed), writes: writes.map(placed) }))
  }
  return footprint
}

const identityOf = ({ important, specificity, conditions, priority }: UtilitySublayerKey) =>
  `${important ? '!' : ''}${specificity[0]}.${specificity[1]}.${specificity[2]}\0${conditionSignature(conditions)}\0${priority}`

const compareSublayers = (a: UtilitySublayerKey, b: UtilitySublayerKey) => {
  if (a.important !== b.important) return a.important ? 1 : -1
  const bySpecificity = compareSpecificity(a.specificity, b.specificity)
  // Within the one layer of the important ones specificity decides whatever their order.
  if (bySpecificity !== 0 && !a.important) return bySpecificity
  return compareConditionOrder(a.conditions, b.conditions) || a.priority - b.priority || bySpecificity
}

export class Layers {
  root: Root
  reset: AtRule
  base: AtRule
  tokens: AtRule

  recipes: AtRule
  recipes_base: AtRule

  recipes_slots: AtRule
  recipes_slots_base: AtRule

  utilities: AtRule
  compositions: AtRule

  /** The sublayers of `utilities`, by the identity of their key. */
  private utilitySublayers = new Map<string, UtilitySublayer>()
  /** The `@layer a, b, c;` statement fixing the sublayers' order, once there are any. */
  private utilityOrder?: AtRule
  /** The orders the sheet's style objects wrote their conditions in. @see noteWrittenOrders */
  private writtenOrders: WrittenOrder[] = []
  private notedOrderLists = new WeakSet<readonly WrittenOrder[]>()
  /** Told of two atoms written in both orders whose values differ. @see orderTiedRun */
  reportConflict?: (message: string) => void
  /** What a custom property holds, to read a border that is a token. @see UtilityRank */
  readVariable?: ReadVariable

  constructor(private names: CascadeLayers) {
    this.root = postcss.root()
    this.reset = postcss.atRule({ name: 'layer', params: names.reset, nodes: [] })
    this.base = postcss.atRule({ name: 'layer', params: names.base, nodes: [] })
    this.tokens = postcss.atRule({ name: 'layer', params: names.tokens, nodes: [] })
    this.recipes = postcss.atRule({ name: 'layer', params: names.recipes, nodes: [] })
    this.recipes_base = postcss.atRule({ name: 'layer', params: '_base', nodes: [] })
    this.recipes_slots = postcss.atRule({ name: 'layer', params: names.recipes + '.slots', nodes: [] })
    this.recipes_slots_base = postcss.atRule({ name: 'layer', params: '_base', nodes: [] })
    this.utilities = postcss.atRule({ name: 'layer', params: names.utilities, nodes: [] })
    this.compositions = postcss.atRule({ name: 'layer', params: 'compositions', nodes: [] })
  }

  getLayerRoot(layer: CascadeLayer, options: LayerRootOptions = {}) {
    // inset in order: reset, base, tokens, recipes, utilities
    const { reset, base, tokens, recipes, recipes_base, recipes_slots, recipes_slots_base, utilities, compositions } =
      this

    switch (layer) {
      case 'base':
        return base

      case 'reset':
        return reset

      case 'tokens': {
        return tokens
      }

      case 'recipes': {
        const recipeRoot = postcss.root()

        // Base rules go *into* the recipe layer ahead of the variants, not into a nested
        // `@layer _base` inside it.
        //
        // A layer's own unlayered rules always beat its nested sublayers, whatever their
        // selectors say — layer order outranks specificity. So a base declaration written
        // under a condition lost to an unconditional variant declaration *even while the
        // condition held*: `base: { _hover: { boxShadow: '6px' } }` with
        // `variants.color.black: { boxShadow: 'none' }` rendered `none` on hover, silently
        // dropping the hover style. The identical config through `cva` merges in JS and
        // keeps it, so the two pipelines disagreed on the same input.
        //
        // In one layer the ordinary rules apply again: the conditional selector wins on
        // specificity, and two equal-specificity declarations fall back to order — which is
        // why base is prepended rather than appended.
        if (recipes_base.nodes?.length) recipes.prepend(recipes_base.nodes)
        if (recipes_slots_base.nodes?.length) recipes_slots.prepend(recipes_slots_base.nodes)

        if (recipes.nodes?.length) recipeRoot.append(recipes)
        if (recipes_slots.nodes?.length) recipeRoot.append(recipes_slots)

        return recipeRoot
      }

      case 'utilities': {
        this.orderUtilitySublayers(options.compact === true)
        if (compositions.nodes?.length) utilities.prepend(compositions)
        return utilities
      }

      default:
        throw new BambooError('INVALID_LAYER', `Unknown layer: ${layer}`)
    }
  }

  /** Write `css`, the rules of `atom`, into the sublayer `key` belongs in. */
  appendUtility(key: UtilitySublayerKey, css: string, atom?: UtilityAtom) {
    const sublayer = this.sublayerFor(key)
    const nodes = sublayer.atRule.nodes!
    const before = nodes.length
    sublayer.atRule.append(css)
    sublayer.entries.push({ atom, key, nodes: nodes.slice(before) })
  }

  /**
   * The sublayer of `utilities` a rule with this key belongs in, created on first use.
   *
   * Named provisionally: the names that mean anything are assigned once every sublayer is
   * known, in `orderUtilitySublayers`, and nothing reads them before that.
   */
  private sublayerFor(key: UtilitySublayerKey): UtilitySublayer {
    const identity = identityOf(key)
    let sublayer = this.utilitySublayers.get(identity)
    if (!sublayer) {
      sublayer = { atRule: postcss.atRule({ name: 'layer', params: identity, nodes: [] }), key, entries: [] }
      this.utilitySublayers.set(identity, sublayer)
      this.utilities.append(sublayer.atRule)
    }
    return sublayer
  }

  /**
   * The orders a decoder's style objects wrote their conditions in, for `orderTiedSublayers`.
   * An encoder hands back the same list while nothing changed, so two decoders collecting it
   * for one sheet note it once.
   */
  noteWrittenOrders(orders: readonly WrittenOrder[]) {
    if (this.notedOrderLists.has(orders)) return
    this.notedOrderLists.add(orders)
    for (const order of orders) this.writtenOrders.push(order)
  }

  /**
   * `sorted` with each run of sublayers it leaves tied — same importance, specificity and
   * priority, conditions the sorter ranks alike — put in the order their rules were written in.
   *
   * The sort says nothing between `_dark` and `&[data-active]`, so they kept the order the build
   * met them in, and any call anywhere writing both decided it for every other: a `css()` setting
   * `fontWeight` under `&[data-active]` and then `_dark` made a recipe's `_dark` color beat its
   * `&[data-active]` one, written after it. Each style object's written order is what decides
   * now, for the property it was written for.
   *
   * Two objects can want opposite orders. When they are about different atoms — one sets
   * `color`, the other `fontWeight`, or both `color` to different values — no order of
   * sublayers serves both, so those sublayers become one and their rules are put in an order
   * that does: in one sublayer, source order decides. Only the same two atoms written in both
   * orders cannot both be served; the earlier one then wins its place, and `reportConflict`
   * hears of it when their values differ.
   */
  private orderTiedSublayers(sorted: UtilitySublayer[]): UtilitySublayer[] {
    if (!this.writtenOrders.length) return sorted

    const runs = runsOf(sorted, (a, b) => isTied(a.key, b.key)).filter(({ length }) => length > 1)
    if (!runs.length) return sorted
    const runOf = new Map(runs.flatMap((run, at) => run.map((sublayer) => [sublayer, at])))

    // Where each atom's rules sit, among the tied sublayers.
    const placements = new Map<string, Array<{ sublayer: UtilitySublayer; entry: UtilityEntry }>>()
    for (const run of runs) {
      for (const sublayer of run) {
        for (const entry of sublayer.entries) {
          if (!entry.atom) continue
          let placed = placements.get(entry.atom.hash)
          if (!placed) placements.set(entry.atom.hash, (placed = []))
          placed.push({ sublayer, entry })
        }
      }
    }

    const sublayerEdges = runs.map(() => new Map<UtilitySublayer, Set<UtilitySublayer>>())
    const entryEdges = runs.map(() => new Map<UtilityEntry, Set<UtilityEntry>>())
    for (const { hashes } of this.writtenOrders) {
      for (let first = 0; first < hashes.length; first++) {
        const from = placements.get(hashes[first]!)
        if (!from) continue
        for (let later = first + 1; later < hashes.length; later++) {
          const to = placements.get(hashes[later]!)
          if (!to) continue
          for (const a of from) {
            for (const b of to) {
              const run = runOf.get(a.sublayer)
              if (a.sublayer === b.sublayer || run === undefined || run !== runOf.get(b.sublayer)) continue
              addEdge(sublayerEdges[run]!, a.sublayer, b.sublayer)
              addEdge(entryEdges[run]!, a.entry, b.entry)
            }
          }
        }
      }
    }

    const ordered: UtilitySublayer[] = []
    for (const sublayer of sorted) {
      const run = runOf.get(sublayer)
      if (run === undefined) ordered.push(sublayer)
      else if (runs[run]![0] === sublayer) {
        for (const placed of this.orderTiedRun(runs[run]!, sublayerEdges[run]!, entryEdges[run]!)) {
          ordered.push(placed)
        }
      }
    }
    return ordered
  }

  /** One run of tied sublayers in written order, those that cannot be ordered merged. */
  private orderTiedRun(
    run: UtilitySublayer[],
    sublayerEdges: Map<UtilitySublayer, Set<UtilitySublayer>>,
    entryEdges: Map<UtilityEntry, Set<UtilityEntry>>,
  ): UtilitySublayer[] {
    if (!sublayerEdges.size) return run

    // Sublayers some objects order one way and others the other: no order of them serves both.
    const groups = components(run, sublayerEdges)
    const merged = new Map<UtilitySublayer, UtilitySublayer>()
    for (const group of groups) {
      const sublayer = group.length === 1 ? group[0]! : this.mergeSublayers(group, entryEdges)
      for (const member of group) merged.set(member, sublayer)
    }

    const units = [...new Set(run.map((sublayer) => merged.get(sublayer)!))]
    const unitEdges = new Map<UtilitySublayer, Set<UtilitySublayer>>()
    for (const [from, targets] of sublayerEdges) {
      for (const to of targets) {
        const a = merged.get(from)!
        const b = merged.get(to)!
        if (a !== b) addEdge(unitEdges, a, b)
      }
    }
    return topologicalOrder(units, unitEdges).order
  }

  /**
   * For each pair, the files writing its first atom before its second, in one pass over the
   * written orders: `` `a.tsx`, `b.tsx` ``.
   */
  private writersOf(pairs: Array<[first: string, later: string]>) {
    const wanted = new Map<string, Map<string, Set<string>>>()
    for (const [first, later] of pairs) {
      let laters = wanted.get(first)
      if (!laters) wanted.set(first, (laters = new Map()))
      laters.set(later, new Set())
    }
    for (const { owner, hashes } of this.writtenOrders) {
      for (let at = 0; at < hashes.length; at++) {
        const laters = wanted.get(hashes[at]!)
        if (!laters) continue
        for (let next = at + 1; next < hashes.length; next++) laters.get(hashes[next]!)?.add(ownerFile(owner))
      }
    }
    return (first: string, later: string) =>
      [...(wanted.get(first)?.get(later) ?? [])]
        .sort()
        .map((file) => `\`${file}\``)
        .join(', ')
  }

  /**
   * One sublayer holding the rules of `group`, in an order every written order agrees with, and the
   * ranks of rules that tie under one condition. @see UtilityRank
   */
  private mergeSublayers(group: UtilitySublayer[], entryEdges: Map<UtilityEntry, Set<UtilityEntry>>): UtilitySublayer {
    const entries = group.flatMap((sublayer) => sublayer.entries)
    addTieEdges(entries, entryEdges, this.readVariable)
    const { order, overridden } = topologicalOrder(entries, entryEdges)

    // `first` wrote before `later` and `later` before `first`; `first` went first, so `later` wins.
    // Only a difference in value is worth saying: otherwise either order renders the same. Two
    // properties nobody wrote in an order, their ranks put them in one.
    const conflicts = this.reportConflict
      ? overridden.filter(
          ([later, first]) =>
            first.atom?.property === later.atom?.property && !Object.is(first.atom?.value, later.atom?.value),
        )
      : []
    const writers = conflicts.length
      ? this.writersOf(
          conflicts.flatMap(
            ([later, first]) =>
              [
                [first.atom!.hash, later.atom!.hash],
                [later.atom!.hash, first.atom!.hash],
              ] as Array<[string, string]>,
          ),
        )
      : undefined
    for (const [later, first] of conflicts) {
      const files = (from: UtilityEntry, to: UtilityEntry) => writers!(from.atom!.hash, to.atom!.hash)
      // As markup writes it: the selector form escapes it for CSS.
      const earlier = first.atom!.className.replaceAll('\\', '')
      const winning = later.atom!.className.replaceAll('\\', '')
      // Two written orders can contradict each other through a third atom, none of them writing
      // these two the other way round.
      const kept = files(first, later)
      this.reportConflict!(
        `\`${earlier}\` and \`${winning}\` set one property under conditions that rank alike, and are written in ` +
          `both orders: ${kept ? `${kept} writes \`${earlier}\` first` : `the order others write puts \`${earlier}\` first`}, ` +
          `${files(later, first)} writes \`${winning}\` first. One stylesheet can keep only one order, so where both ` +
          `apply \`${winning}\` wins. To choose, nest one condition inside the other.`,
      )
    }

    const atRule = postcss.atRule({ name: 'layer', params: group[0]!.atRule.params })
    hold(atRule, order)
    for (const member of group) {
      member.atRule.nodes = []
      member.atRule.remove()
    }

    const sublayer: UtilitySublayer = { atRule, key: group[0]!.key, entries: order, merged: true }
    for (const [identity, existing] of this.utilitySublayers) {
      if (group.includes(existing)) this.utilitySublayers.set(identity, sublayer)
    }
    this.utilities.append(atRule)
    return sublayer
  }

  /**
   * `sublayer` in blocks, in the order they go in, its rules that tie apart from one another.
   * @see tieBlocks
   *
   * A sublayer's key orders it against the others and says nothing between its own rules, and two of
   * those can set one value of an element: `border-color` and `border-top`, which the sorter ranks
   * alike. Left in one block, the later in the sheet won, which was whichever the project wrote
   * later, in any file. Their ranks say which wins (`UtilityRank`), and as blocks of their own the
   * layers keep it, wherever in the document the rules end up. A sublayer whose rules do not tie, as
   * hardly any do, stays the one block it is.
   */
  private partTies(sublayer: UtilitySublayer): UtilitySublayer[] {
    // Only their order in one layer serves the rules of a merged one, and it has them in it.
    if (sublayer.merged || !this.footprintOf(sublayer).contested) return [sublayer]
    const blocks = tieBlocks(sublayer.entries, this.readVariable)
    if (!blocks) return [sublayer]

    const { key } = sublayer
    const parts = blocks.map((entries, at) => {
      const atRule = at ? postcss.atRule({ name: 'layer', params: sublayer.atRule.params }) : sublayer.atRule
      hold(atRule, entries)
      return { atRule, key, entries }
    })
    sublayer.parted = parts.slice(1).map(({ atRule }) => atRule)
    return parts
  }

  /** Undo `partTies`: a rule written since can tie with one it moved, or part the rest another way. */
  private gatherTies() {
    for (const sublayer of this.utilitySublayers.values()) {
      if (!sublayer.parted) continue
      hold(sublayer.atRule, sublayer.entries)
      for (const atRule of sublayer.parted) {
        atRule.nodes = []
        atRule.remove()
      }
      sublayer.parted = undefined
    }
  }

  /**
   * Put the sublayers in the order their keys decide, write each into the first layer that keeps
   * every winner, and say so first.
   *
   * The statement is what carries the order: a browser orders layers by first appearance,
   * and a chunk arriving later must not be able to append a layer the entry sheet did not
   * place. Idempotent, so the layer root can be asked for more than once.
   *
   * The keys order every sublayer against every other, and most of those orders decide nothing:
   * a sublayer of `color` rules and one of `margin` rules never set one value. Chrome finds a
   * layer by name among its siblings one at a time, when it reads a sheet's rules and again each
   * time a sheet is added, so a production app's 2,337 sublayers cost about 2 ms of applying its
   * sheet, and 11.5 ms of adding a tenth chunk sheet declaring them all. So
   * sublayers share a layer unless their order decides something (`layerSublayers`), and a layer
   * holds its sublayers' rules in their order. The important declarations' sublayers all share one,
   * the last. Names give the layer's position, `u12`, and `important` for that one, but in a minified
   * sheet, where it is the next position too.
   */
  private orderUtilitySublayers(compact: boolean) {
    if (!this.utilitySublayers.size) return
    this.gatherTies()
    // A merged sublayer stands for each of its members' keys.
    const unique = [...new Set(this.utilitySublayers.values())]
    const sublayers = this.orderTiedSublayers(unique.sort((a, b) => compareSublayers(a.key, b.key)))
    const blocks = sublayers.flatMap((sublayer) => this.partTies(sublayer))
    const normal = blocks.filter(({ key }) => !key.important)
    const important = blocks.filter(({ key }) => key.important)
    const layers = this.layerSublayers(normal)

    // Layers are numbered from 0 with none skipped, and a sublayer's rules go in the order the
    // sublayers had, so each layer's blocks stand side by side. @see joinUtilityBlocks
    const byLayer: UtilitySublayer[][] = []
    normal.forEach((sublayer, at) => (byLayer[layers[at]!] ??= []).push(sublayer))
    if (important.length) byLayer.push(important)

    const names: string[] = []
    if (this.compositions.nodes?.length) names.push(this.compositions.params)
    byLayer.forEach((members, layer) => {
      const name = members === important && !compact ? IMPORTANT_LAYER : `u${layer}`
      names.push(name)
      for (const { atRule } of members) {
        atRule.params = name
        this.utilities.append(atRule)
      }
    })

    this.utilityOrder ??= postcss.atRule({ name: 'layer' })
    this.utilityOrder.params = names.join(compact ? ',' : ', ')
    this.utilities.prepend(this.utilityOrder)
  }

  /**
   * The layer each of `sublayers`, in their order, is written into: the first that leaves every rule
   * winning where it won when each sublayer was a layer of its own.
   *
   * Two sublayers' order decides something only where both can set one value of one element: they
   * write a property in common, or a shorthand and its longhand, or a logical property and a physical
   * one it can resolve to (`propertyFootprint`), of the element or of one pseudo-element of it
   * (`selectorSlot`). Which classes an element carries is not asked, so any two rules are taken to
   * be able to apply at once. Of two sublayers whose order decides something, the later goes into a
   * later layer where their specificity is equal, which is what made them resolve by order; where it
   * is higher, the same layer serves, since there specificity decides as the order did. Sublayers
   * whose order decides nothing may share a layer, whatever sits between them.
   *
   * Within a layer, rules then keep the order they had, and nothing in that order decides between
   * two rules of different sublayers: the layer holds no two that set one value at one specificity.
   * So a layer's rules can reach the document in any order, split across chunk sheets, as a
   * sublayer's always could. Keys rise in specificity along the order (`compareSublayers`), so a
   * layer is the latest of those a sublayer had to follow on any key, plus one where one of them is
   * of its own specificity.
   */
  private layerSublayers(sublayers: UtilitySublayer[]): number[] {
    /** By key, the layers of the sublayers writing it, and of those reading it. */
    const writing = new Map<string, Reach>()
    const reading = new Map<string, Reach>()
    /** By slot, the layers of every sublayer styling it, and of those writing `all` there. */
    const styling = new Map<string, Reach>()
    const resetting = new Map<string, Reach>()
    const layers: number[] = []
    let rank = -1
    let specificity: Specificity | undefined
    for (const sublayer of sublayers) {
      if (!specificity || compareSpecificity(specificity, sublayer.key.specificity) !== 0) {
        specificity = sublayer.key.specificity
        rank++
      }
      const { reads, writes, slots, all } = this.footprintOf(sublayer)
      let layer = 0
      const follow = (table: Map<string, Reach>, key: string) => {
        const reach = table.get(key)
        if (!reach) return
        if (reach.rank < rank) layer = Math.max(layer, reach.below, reach.at)
        else layer = Math.max(layer, reach.below, reach.at + 1)
      }
      for (const key of reads) follow(writing, key)
      for (const key of writes) follow(reading, key)
      for (const slot of slots) follow(resetting, slot)
      for (const slot of all) follow(styling, slot)
      layers.push(layer)

      const note = (table: Map<string, Reach>, key: string) => {
        let reach = table.get(key)
        if (!reach) table.set(key, (reach = { below: -1, at: -1, rank }))
        else if (reach.rank < rank) {
          reach.below = Math.max(reach.below, reach.at)
          reach.at = -1
          reach.rank = rank
        }
        reach.at = Math.max(reach.at, layer)
      }
      for (const key of writes) note(writing, key)
      for (const key of reads) note(reading, key)
      for (const slot of slots) note(styling, slot)
      for (const slot of all) note(resetting, slot)
    }
    return layers
  }

  /**
   * What a sublayer's declarations meet in the cascade, reading only the entries added since last asked.
   * A property is read once for each slot it is set in: a sheet sets a few properties many times over.
   */
  private footprintOf(sublayer: UtilitySublayer): SublayerFootprint {
    const footprint = (sublayer.footprint ??= {
      reads: new Set(),
      writes: new Set(),
      slots: new Set(),
      all: new Set(),
      setters: new Map(),
      contested: false,
      counted: 0,
    })
    let setter: string | undefined
    const note = ({ prop: property }: Declaration, slot: string) => {
      let setters = footprint.setters.get(slot)
      if (!setters) footprint.setters.set(slot, (setters = new Map()))
      if (setters.has(property)) {
        footprint.contested ||= setters.get(property) !== setter
        return
      }
      const { reads, writes } = placedFootprint(slot, property)
      const resets = propertyFootprint(property).writes.includes(EVERY_PROPERTY)
      // Asked one way round: of two properties, each reads what the other writes or neither does.
      footprint.contested ||=
        footprint.all.has(slot) || (resets && setters.size > 0) || reads.some((key) => footprint.writes.has(key))
      setters.set(property, setter)
      footprint.slots.add(slot)
      if (resets) footprint.all.add(slot)
      for (const key of reads) footprint.reads.add(key)
      for (const key of writes) footprint.writes.add(key)
    }
    const { entries } = sublayer
    for (let at = footprint.counted; at < entries.length; at++) {
      const { atom, nodes } = entries[at]!
      setter = atom && mergeKeyOf(atom)
      for (const node of nodes) eachDeclaration(node, note)
    }
    footprint.counted = entries.length
    return footprint
  }

  /**
   * Joins each run of blocks of one layer of the utilities in `root` into one, where `root` is a copy
   * of the layer root: the copy is what is written out, and the blocks here stay apart, one per
   * sublayer, for the rules still to come. One block per layer is what the browser files as one
   * interval of rules.
   */
  joinUtilityBlocks(root: Root) {
    const utilities = root.nodes.find(
      (node): node is AtRule =>
        node.type === 'atrule' && node.name === 'layer' && node.params === this.utilities.params,
    )
    if (!utilities?.nodes) return
    let previous: AtRule | undefined
    for (const node of [...utilities.nodes]) {
      if (node.type !== 'atrule' || node.name !== 'layer' || !node.nodes) {
        previous = undefined
        continue
      }
      if (previous && previous.params === node.params) {
        // Handed over whole, as `hold` does.
        const into = previous.nodes!
        for (const child of node.nodes) {
          child.parent = previous
          into.push(child)
        }
        node.nodes = []
        node.remove()
        continue
      }
      previous = node
    }
  }

  insert(options: LayerRootOptions = {}) {
    const { root } = this

    const reset = this.getLayerRoot('reset')
    if (reset.nodes?.length) root.append(reset)

    const base = this.getLayerRoot('base')
    if (base.nodes?.length) root.append(base)

    const tokens = this.getLayerRoot('tokens')
    if (tokens.nodes?.length) root.append(tokens)

    const recipes = this.getLayerRoot('recipes')
    if (recipes.nodes?.length) root.append(recipes)

    const utilities = this.getLayerRoot('utilities', options)
    if (utilities.nodes?.length) root.append(utilities)

    return root
  }

  get layerNames() {
    return Object.values(this.names)
  }

  get params() {
    return `@layer ${this.layerNames.join(', ')};`
  }
}
