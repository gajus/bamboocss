import { ALIASES, LOGICAL_GROUPS, LONGHANDS, SHORTHANDS } from './property-overlap-data'
import { selectorSpecificity } from './specificity'

/**
 * Which declarations compete in the cascade, read off their properties: two compete where an element
 * could take one value from either. Two declarations of `color` do; `padding` and `padding-top` do,
 * as `padding` sets `padding-top`; `margin-inline-start` and `margin-left` do, as an element's writing
 * mode and direction can resolve the one to the other; `color` and `margin` never do.
 *
 * Each property is reduced to keys, and two compete where one's `writes` meets the other's `reads`.
 * The two sets differ only where the relation is not one of sharing: a logical longhand meets every
 * physical one of its group, and no other logical one, since one element resolves two logical sides
 * to two physical ones.
 *
 * A property the tables do not hold, new or another engine's, may be a shorthand of anything its name
 * extends or a longhand of any property its name extends: `font-foo` is taken to compete with `font`,
 * and `foo` with `foo-bar`. A property they hold competes by the tables alone, so `border`, whose
 * longhands they list, does not compete with `border-radius`.
 */
export interface PropertyFootprint {
  readonly reads: readonly string[]
  readonly writes: readonly string[]
}

/** The key `all` writes and reads, which meets every other. */
export const EVERY_PROPERTY = '*'

const VENDOR = /^-(?:webkit|moz|ms|o|epub)-/

let tables:
  | {
      known: Set<string>
      shorthands: Map<string, string[]>
      groups: Map<string, { group: string; logical: boolean }>
    }
  | undefined

const read = () => {
  if (tables) return tables
  const known = new Set<string>()
  const shorthands = new Map<string, string[]>()
  for (const [shorthand, longhands] of Object.entries(SHORTHANDS)) {
    const leaves = longhands.split(' ')
    shorthands.set(shorthand, leaves)
    known.add(shorthand)
    for (const leaf of leaves) known.add(leaf)
  }
  for (const [alias, property] of Object.entries(ALIASES)) {
    known.add(alias)
    known.add(property)
  }
  const groups = new Map<string, { group: string; logical: boolean }>()
  for (const [group, { physical, logical }] of Object.entries(LOGICAL_GROUPS)) {
    for (const name of physical.split(' ')) if (name) groups.set(name, { group, logical: false })
    for (const name of logical.split(' ')) if (name) groups.set(name, { group, logical: true })
  }
  for (const name of groups.keys()) known.add(name)
  for (const name of LONGHANDS.split(' ')) known.add(name)
  tables = { known, shorthands, groups }
  return tables
}

/** `-webkit-mask-position-x` is `mask-position-x` for what it competes with by name. */
const bare = (name: string) => name.replace(VENDOR, '')

/** The names a hyphen ends inside `name`, past any vendor prefix: `mask`, `mask-position` of `mask-position-x`. */
const prefixesOf = (name: string) => {
  const stem = bare(name)
  const prefixes: string[] = []
  for (let at = stem.indexOf('-'); at > 0; at = stem.indexOf('-', at + 1)) prefixes.push(stem.slice(0, at))
  return prefixes
}

/**
 * `property` as the tables hold it: the property a legacy name or a vendor's spelling stands for, and
 * whether they hold it at all.
 */
const resolveName = (property: string) => {
  const { known } = read()
  const lower = property.toLowerCase()
  let name = ALIASES[lower] ?? lower
  let isKnown = known.has(name)
  if (!isKnown) {
    const stripped = bare(name)
    name = ALIASES[stripped] ?? stripped
    isKnown = known.has(name)
  }
  return { name, isKnown }
}

/** The property `property` names, past any legacy or vendor's name for it: `gap` of `grid-gap`. */
export const standardName = (property: string) => (property.startsWith('--') ? property : resolveName(property).name)

/** The longhands a declaration of `property` sets: `property` itself, where it is no shorthand. */
export const longhandsOf = (property: string): readonly string[] => {
  const name = standardName(property)
  return read().shorthands.get(name) ?? [name]
}

/** Whether `longhand` is one a logical property resolves to, as `margin-inline-start` does to `margin-left`. */
export const isPhysical = (longhand: string) => read().groups.get(longhand)?.logical === false

const footprints = new Map<string, PropertyFootprint>()

/** What a declaration of `property` meets in the cascade, as keys. @see PropertyFootprint */
export const propertyFootprint = (property: string): PropertyFootprint => {
  let footprint = footprints.get(property)
  if (footprint) return footprint

  if (property.startsWith('--')) {
    footprint = { reads: [property], writes: [property] }
  } else {
    const { shorthands, groups } = read()
    const { name, isKnown } = resolveName(property)
    const reads = new Set<string>()
    const writes = new Set<string>()
    if (name === 'all') {
      reads.add(EVERY_PROPERTY)
      writes.add(EVERY_PROPERTY)
    } else {
      const both = (key: string) => {
        reads.add(key)
        writes.add(key)
      }
      const names = [name, ...(shorthands.get(name) ?? [])]
      for (const each of names) {
        both(each)
        both(bare(each))
        const member = groups.get(each)
        if (member) {
          reads.add(`${member.logical ? 'P' : 'L'}:${member.group}`)
          writes.add(`${member.logical ? 'L' : 'P'}:${member.group}`)
        }
        // A property the tables hold meets, by name, only one they do not; one they do not hold meets both.
        const own = isKnown || each !== name
        if (own) {
          writes.add(`Ok:${bare(each)}`)
          reads.add(`Mu:${bare(each)}`)
        } else {
          writes.add(`Ou:${bare(each)}`)
          reads.add(`Mk:${bare(each)}`)
          reads.add(`Mu:${bare(each)}`)
        }
        for (const prefix of prefixesOf(each)) {
          if (own) {
            writes.add(`Mk:${prefix}`)
            reads.add(`Ou:${prefix}`)
          } else {
            writes.add(`Mu:${prefix}`)
            reads.add(`Ok:${prefix}`)
            reads.add(`Ou:${prefix}`)
          }
        }
      }
    }
    footprint = { reads: [...reads], writes: [...writes] }
  }
  footprints.set(property, footprint)
  return footprint
}

/** Whether a declaration of `a` and one of `b` can set one value of one element. */
export const propertiesCompete = (a: string, b: string) => {
  const first = propertyFootprint(a)
  const second = propertyFootprint(b)
  if (first.writes.includes(EVERY_PROPERTY) || second.writes.includes(EVERY_PROPERTY)) return true
  const meets = (writes: readonly string[], reads: readonly string[]) => {
    const wanted = new Set(reads)
    return writes.some((key) => wanted.has(key))
  }
  return meets(first.writes, second.reads) || meets(second.writes, first.reads)
}

/** Legacy single-colon spellings of pseudo-elements. */
const LEGACY_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter'])
/** Whether a selector may name a pseudo-element at all, which most selectors of a sheet do not. */
const MAY_NAME_ELEMENT = /::|:(?:before|after|first-line|first-letter)/i

/**
 * Whether `selector`, or any of a list of them, may style something other than the element it
 * matches: `false` says `selectorSlot` gives `''` for every member.
 */
export const mayNameElement = (selector: string) => MAY_NAME_ELEMENT.test(selector)
/** Pseudo-elements standing for an element a rule could also match as itself. */
const ELEMENT_ITSELF = new Set(['part', 'slotted'])

/**
 * What a selector styles of the element it matches: `''` for the element, `::before` for its
 * `::before`. Two rules compete only where they style the same one, so a declaration under
 * `&::before` and one under `&` never do. The last pseudo-element of the selector decides; an
 * escaped colon, a string and anything inside brackets or parentheses are read past.
 */
export const selectorSlot = (selector: string) => {
  if (!MAY_NAME_ELEMENT.test(selector)) return ''
  let slot = ''
  let depth = 0
  for (let at = 0; at < selector.length; at++) {
    const char = selector[at]
    if (char === '\\') {
      at++
      continue
    }
    if (char === '"' || char === "'") {
      for (at++; at < selector.length && selector[at] !== char; at++) if (selector[at] === '\\') at++
      continue
    }
    if (char === '(' || char === '[') depth++
    else if (char === ')' || char === ']') depth--
    else if (char === ':' && depth === 0) {
      const element = selector[at + 1] === ':'
      const start = element ? at + 2 : at + 1
      let end = start
      while (end < selector.length && /[\w-]/.test(selector[end]!)) end++
      const name = selector.slice(start, end).toLowerCase()
      if (element || LEGACY_ELEMENTS.has(name)) slot = ELEMENT_ITSELF.has(name) ? '' : `::${name}`
      at = end - 1
    }
  }
  return slot
}

/**
 * Where a selector's declarations meet others in the cascade: how specific it is, and what it styles
 * of an element (`selectorSlot`). Two declarations decide between each other by their order only at
 * one place, and only where their properties compete (`propertiesCompete`).
 */
export const selectorPlace = (selector: string) => `${selectorSpecificity(selector).join('.')}${selectorSlot(selector)}`
