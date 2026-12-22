import type { ChildNode, Declaration } from 'postcss'
import type { UtilityAtom, UtilityEntry } from './layers'
import { EVERY_PROPERTY, mayNameElement, propertyFootprint, selectorSlot } from './property-overlap'
import { compareConditionOrder, conditionSignature } from './sort-style-rules'
import { compareUtilityRanks, utilityRank, type ReadVariable, type UtilityRank } from './utility-rank'

/** What a declaration with no rule around it styles: the element. */
const NO_RULE: readonly string[] = ['']
/** What rules around a declaration style where none names a pseudo-element. */
const STYLES_ELEMENT: readonly string[] = ['']

/**
 * Hand `visit` each declaration in `node`, once for each thing of an element its rule styles
 * (`selectorSlot`). `around` holds what every rule around the node styles, which a nested sheet
 * would join.
 */
export const eachDeclaration = (
  node: ChildNode,
  visit: (declaration: Declaration, slot: string) => void,
  around: readonly string[] = NO_RULE,
): void => {
  if (node.type === 'decl') {
    for (const slot of around) visit(node, slot)
    return
  }
  if (node.type === 'comment' || !node.nodes) return
  let inner = around
  if (node.type === 'rule') {
    // Most rules style the element itself, so the list is split only where it may not.
    if (!mayNameElement(node.selector)) {
      inner = around === NO_RULE || around.includes('') ? STYLES_ELEMENT : [...around, '']
    } else {
      const slots = new Set(around === NO_RULE ? [] : around)
      for (const selector of node.selectors) slots.add(selectorSlot(selector))
      inner = [...slots]
    }
  }
  for (const child of node.nodes) eachDeclaration(child, visit, inner)
}

/** What `cx` keeps the last of, so that no element carries two atoms agreeing on it. */
export const mergeKeyOf = ({ property, conditions }: UtilityAtom) => `${property}\0${conditionSignature(conditions)}`

/** Several values, where a contender sets one property to more than one. */
const SEVERAL = null

/** The rules of one property at one rank under one set of conditions, which stand or fall together. */
interface Contender {
  entries: UtilityEntry[]
  mergeKey: string
  /** The conditions they apply under: the author's, and any the utility wrote. */
  conditions: string
  /** By what of an element is styled, each property set, and the one value it is set to. */
  sets: Map<string, Map<string, string | null>>
  rank: UtilityRank | undefined
}

/**
 * A sublayer's `entries` by what can decide between them. `ranks` parts one property's by rank, as
 * `borderTop` has several by its value.
 */
const contendersOf = (entries: Iterable<UtilityEntry>, ranks?: ReadonlyMap<UtilityEntry, UtilityRank>) => {
  const contenders = new Map<string, Contender>()
  for (const entry of entries) {
    const { atom, key } = entry
    if (!atom) continue
    const mergeKey = mergeKeyOf(atom)
    const conditions = conditionSignature(key.conditions)
    const rank = ranks?.get(entry)
    let id = `${mergeKey}\0${conditions}`
    if (rank) id += `\0${rank.breadth}\0${rank.step}\0${rank.standard}\0${rank.physical}`

    let contender = contenders.get(id)
    if (!contender) contenders.set(id, (contender = { entries: [], mergeKey, conditions, sets: new Map(), rank }))
    contender.entries.push(entry)
    const { sets } = contender
    for (const node of entry.nodes) {
      eachDeclaration(node, ({ prop, value }, slot) => {
        let values = sets.get(slot)
        if (!values) sets.set(slot, (values = new Map()))
        const set = values.get(prop)
        if (set === undefined) values.set(prop, value)
        else if (set !== value) values.set(prop, SEVERAL)
      })
    }
  }
  return [...contenders.values()]
}

type Rivals = Map<Contender, Set<Contender>>

/**
 * The contenders an element could carry two of and take one value from either, each with those it
 * meets that way. Two that set one property to one value, as every `mask*` utility does
 * `mask-image`, give an element that value whichever comes later, and do not meet by it.
 */
const rivalsOf = (contenders: readonly Contender[]): Rivals => {
  const rivals: Rivals = new Map()
  const oppose = (a: Contender, b: Contender) => {
    let opposed = rivals.get(a)
    if (!opposed) rivals.set(a, (opposed = new Set()))
    opposed.add(b)
  }

  const slots = new Map<string, Map<string, Contender[]>>()
  for (const contender of contenders) {
    for (const [slot, values] of contender.sets) {
      let setters = slots.get(slot)
      if (!setters) slots.set(slot, (setters = new Map()))
      for (const property of values.keys()) {
        const setting = setters.get(property)
        if (setting) setting.push(contender)
        else setters.set(property, [contender])
      }
    }
  }

  for (const [slot, setters] of slots) {
    const meet = (property: string, other: string) => {
      for (const a of setters.get(property)!) {
        for (const b of setters.get(other)!) {
          if (a.mergeKey === b.mergeKey) continue
          if (property === other) {
            const value = a.sets.get(slot)!.get(property)
            if (value !== SEVERAL && value === b.sets.get(slot)!.get(property)) continue
          }
          oppose(a, b)
          oppose(b, a)
        }
      }
    }

    const writing = new Map<string, string[]>()
    const resetting: string[] = []
    for (const property of setters.keys()) {
      const { writes } = propertyFootprint(property)
      if (writes.includes(EVERY_PROPERTY)) resetting.push(property)
      for (const key of writes) {
        const writers = writing.get(key)
        if (writers) writers.push(property)
        else writing.set(key, [property])
      }
    }
    for (const property of setters.keys()) {
      const met = new Set(resetting)
      for (const key of propertyFootprint(property).reads) for (const other of writing.get(key) ?? []) met.add(other)
      for (const other of met) meet(property, other)
    }
  }
  return rivals
}

/**
 * Negative where `a` goes before `b`: by the conditions their author wrote, so `_hover: { color }` goes
 * after a utility writing `_hover` itself, and then by rank. 0 where nothing orders them, as their
 * conditions rank alike, which the order style objects write them in decides. @see
 * Layers.orderTiedSublayers
 */
const compareContenders = (a: Contender, b: Contender) =>
  compareConditionOrder(a.entries[0]!.atom!.conditions, b.entries[0]!.atom!.conditions) ||
  (a.conditions === b.conditions ? compareUtilityRanks(a.rank!, b.rank!) : 0)

const rankOf = ({ atom, nodes }: UtilityEntry, readVariable: ReadVariable | undefined) => {
  const declarations = new Set<Declaration>()
  for (const node of nodes) eachDeclaration(node, (declaration) => void declarations.add(declaration))
  return utilityRank(atom!.property, [...declarations], readVariable)
}

/** The ties among `entries`, or `undefined` where there are none, as there mostly are not. */
const tiesOf = (entries: readonly UtilityEntry[], readVariable: ReadVariable | undefined): Rivals | undefined => {
  // A rank is read off values, so only what ties is ranked.
  const tied = rivalsOf(contendersOf(entries))
  if (!tied.size) return undefined
  const ranks = new Map<UtilityEntry, UtilityRank>()
  for (const contender of tied.keys()) {
    for (const entry of contender.entries) ranks.set(entry, rankOf(entry, readVariable))
  }
  return rivalsOf(contendersOf(ranks.keys(), ranks))
}

/**
 * The entries of one sublayer in blocks, in the order those have to go in for the layers to keep the
 * order between any two that tie, or `undefined` where none do. An entry that ties with none is with
 * most of the others, and entries keep the order they had within a block.
 *
 * Which block those are in decides nothing, and is chosen to cost least: a class whose declarations
 * are in one layer is one rule there. So they stay with the most entries setting a single property:
 * with `border-width`, `border-style` and `border-color` rather than a side's border, and with
 * `position` rather than `srOnly`, which sets it among others.
 */
export const tieBlocks = (entries: readonly UtilityEntry[], readVariable?: ReadVariable) => {
  const rivals = tiesOf(entries, readVariable)
  if (!rivals) return undefined

  const levels = new Map<Contender, number>()
  const levelOf = (contender: Contender): number => {
    let level = levels.get(contender)
    if (level === undefined) {
      levels.set(contender, (level = 0))
      for (const rival of rivals.get(contender)!) {
        if (compareContenders(rival, contender) < 0) level = Math.max(level, levelOf(rival) + 1)
      }
      levels.set(contender, level)
    }
    return level
  }

  /** How many blocks before that one, or after it, an entry goes. */
  const steps = new Map<UtilityEntry, number>()
  const seen = new Set<Contender>()
  for (const start of rivals.keys()) {
    if (seen.has(start)) continue
    // Everything a chain of ties joins, whose levels are counted from one another.
    const joined = [start]
    seen.add(start)
    for (const contender of joined) {
      for (const rival of rivals.get(contender)!) {
        if (seen.has(rival)) continue
        seen.add(rival)
        joined.push(rival)
      }
    }

    const plain: number[] = []
    for (const contender of joined) {
      const level = levelOf(contender)
      plain[level] = (plain[level] ?? 0) + (contender.rank!.plain ? contender.entries.length : 0)
    }
    const most = plain.lastIndexOf(Math.max(...plain))
    for (const contender of joined) {
      for (const entry of contender.entries) steps.set(entry, levelOf(contender) - most)
    }
  }

  const blocks = new Map<number, UtilityEntry[]>()
  for (const entry of entries) {
    const step = steps.get(entry) ?? 0
    const block = blocks.get(step)
    if (block) block.push(entry)
    else blocks.set(step, [entry])
  }
  return [...blocks].sort(([a], [b]) => a - b).map(([, block]) => block)
}

export const addEdge = <T>(edges: Map<T, Set<T>>, from: T, to: T) => {
  let targets = edges.get(from)
  if (!targets) edges.set(from, (targets = new Set()))
  targets.add(to)
}

/**
 * Add to `edges`, the entries each one has to come before, the order between any two that tie, for
 * the entries of a merged sublayer, between which only their order in it decides.
 */
export const addTieEdges = (
  entries: readonly UtilityEntry[],
  edges: Map<UtilityEntry, Set<UtilityEntry>>,
  readVariable?: ReadVariable,
) => {
  for (const [contender, opposed] of tiesOf(entries, readVariable) ?? []) {
    for (const rival of opposed) {
      if (compareContenders(contender, rival) >= 0) continue
      for (const earlier of contender.entries) for (const later of rival.entries) addEdge(edges, earlier, later)
    }
  }
}
