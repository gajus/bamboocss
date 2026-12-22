import { list } from 'postcss'
import { isPhysical, longhandsOf, standardName } from './property-overlap'

/**
 * Where a utility stands among those it can tie with: rules under the same conditions, as specific
 * as each other, of properties the sorter ranks alike, that set one value of an element. Nothing
 * else orders two such rules, so the one written later won, which was whichever of the two the
 * project came to later, in any of its files: `css({ borderColor: 'red', borderTop: '1px solid blue' })`
 * had a red or a blue top border by what another component wrote.
 *
 * A rank is read off the utility's own declarations, so it is the same in every build of every
 * project. Of two, the later wins, and that is, in turn:
 *
 * - the one that sets fewer longhands, as a longhand wins over its shorthand: `position` over
 *   `srOnly`, `rowGap` over `gridGap`;
 * - of a side's border and all sides' width, style or color, which overlap with neither holding the
 *   other, the side for what its value names, and the other for what that leaves out. @see stepOf
 * - the property over a legacy name of it, `gap` over `gridGap`;
 * - the physical property over the logical one, as the sorter has it between two longhands;
 * - the one whose name comes later in the alphabet, which says nothing and is the same everywhere.
 */
export interface UtilityRank {
  /** How many longhands it sets. */
  breadth: number
  /** Its place among shorthands that overlap with neither holding the other. @see stepOf */
  step: number
  standard: boolean
  physical: boolean
  /** The utility's name, `borderTop`. */
  name: string
  /** Whether it sets one property, as most do, and that is no side's border. @see tieBlocks */
  plain: boolean
}

export interface PropertyValue {
  prop: string
  value: string
}

/** What a custom property holds, for a value that is `var(--borders-thin)`. */
export type ReadVariable = (name: string) => string | undefined

/** One side's border, and one direction's rule between a grid's tracks, which is written as one. */
const SIDE = /^(?:border-(?:top|right|bottom|left|(?:block|inline)-(?:start|end))|(?:column|row)-rule)$/
/** One part of every side's border, or of both sides of an axis. */
const PART = /^(?:border-(?:(block|inline)-)?|rule-)(width|style|color)$/
const PARTS = ['width', 'style', 'color']
/** Taken as the breadth of each property with a step: the most any of them sets, `border-color`. */
const STEPPED_BREADTH = 4

const [WIDTH, STYLE, COLOR] = [1, 2, 4]
const EVERY = WIDTH | STYLE | COLOR
/** A word naming a part, though not which. */
const UNREAD = 0

const LINE_STYLES = new Set(['dotted', 'dashed', 'solid', 'double', 'groove', 'ridge', 'inset', 'outset'])
const LINE_WIDTH = /^(?:[+-]?\.?\d|(?:thin|medium|thick)$|(?:calc|min|max|clamp|round|mod|rem|abs|hypot)\()/
/** A value that says all there is to say: no border, or every part of it at once. */
const WHOLE = /^(?:none|hidden|inherit|initial|unset|revert|revert-layer|repeat\(.*)$/
/** What the browser puts in place of these is not in the text. */
const SUBSTITUTED = /^(?:var|env|attr|if)\(/
const VARIABLE = /^var\(\s*(--[^\s,)]+)\s*(?:,([\s\S]*))?\)$/i
/** Whether a `text-wrap` names `text-wrap-mode`, which `white-space` sets too, or may. */
const NAMES_WRAP_MODE =
  /(?:^|\s)(?:wrap|nowrap|inherit|initial|unset|revert|revert-layer)(?:\s|$)|\b(?:var|env|attr|if)\(/i

/** How many variables deep a value is read. A token can name itself through another. */
const MAX_DEPTH = 8

/**
 * Which of its width, its style and its color a border's value names.
 *
 * `none` names all three, as it leaves no border for the others to be of, and so does a width of
 * zero. A variable is read where `readVariable` knows it, as it does a token. One it does not know
 * is taken for the width in front of the style and the color behind it, where each is written, and
 * for the whole border where nothing in the value is a style.
 */
const partsNamed = (border: string, readVariable: ReadVariable, depth = 0): number => {
  const words = list.space(border).map((word) => {
    const keyword = word.toLowerCase()
    if (WHOLE.test(keyword)) return EVERY
    if (LINE_STYLES.has(keyword)) return STYLE
    if (LINE_WIDTH.test(keyword)) return Number.parseFloat(keyword) === 0 ? EVERY : WIDTH
    if (!SUBSTITUTED.test(keyword)) return COLOR
    const [, variable, fallback] = VARIABLE.exec(word) ?? []
    const held = depth < MAX_DEPTH && variable ? (readVariable(variable) ?? fallback) : undefined
    return held === undefined ? UNREAD : partsNamed(held, readVariable, depth + 1)
  })
  const style = words.findIndex((parts) => parts & STYLE)
  const unread = (at: number) => (style === -1 ? EVERY : at < style ? WIDTH : COLOR)
  return words.reduce((named, parts, at) => named | (parts || unread(at)), 0)
}

/**
 * The place of a property among those overlapping it with neither holding the other, or `undefined`
 * for one with no such place, which is nearly every property.
 *
 * `border-top` and `border-color` are the pair that matters: each sets three longhands or four, and
 * they share one. A side's border sets whatever its value leaves out back to its initial value, so a
 * side that always won would take the color off `{ borderTop: '1px solid', borderColor: 'red' }`, and
 * one that always lost would draw a border where `{ borderTop: 'none', borderStyle: 'solid' }` says
 * there is none. So a side wins for what it names and gives way for what it does not, which is what
 * all 32 objects writing one beside a part meant, across twelve codebases.
 *
 * A side is one rule, in one place, so the parts are taken in turn, width, style and color, and it
 * goes in front of the first it leaves out: `1px solid` after `border-width` and `border-style` and
 * before `border-color`. One that names a part and leaves out an earlier, `solid red`, gives way for
 * what it names too, which came to the same in every one of those objects.
 *
 * `text-wrap` and `white-space` both set `text-wrap-mode`, and go the same way: `text-wrap: balance`
 * says nothing of whether text wraps, and `white-space: nowrap` does.
 */
const stepOf = (property: string, value: string, readVariable: ReadVariable) => {
  if (property === 'white-space') return 1
  if (property === 'text-wrap') return NAMES_WRAP_MODE.test(value) ? 2 : 0

  // Three places to a part: every side's, an axis', and the sides' that leave out the next.
  const [, axis, part] = PART.exec(property) ?? []
  if (part) return PARTS.indexOf(part) * 3 + (axis ? 2 : 1)

  if (!SIDE.test(property)) return undefined
  // A rule between tracks can be a list, one for each gap in turn.
  const named = list.comma(value).reduce((parts, border) => parts & partsNamed(border, readVariable), EVERY)
  const leftOut = [WIDTH, STYLE, COLOR].findIndex((part) => !(named & part))
  return (leftOut === -1 ? PARTS.length : leftOut) * 3
}

const NOTHING_KNOWN: ReadVariable = () => undefined

/** The rank of the utility `name` writing `declarations`. @see UtilityRank */
export const utilityRank = (
  name: string,
  declarations: readonly PropertyValue[],
  readVariable: ReadVariable = NOTHING_KNOWN,
): UtilityRank => {
  const properties = new Set(declarations.map(({ prop }) => standardName(prop)))
  const standard = declarations.some(({ prop }) => prop.startsWith('--') || properties.has(prop.toLowerCase()))
  if (properties.size === 1) {
    // Of several values for one property, the last the browser reads is the one that counts.
    const { prop, value } = declarations.at(-1)!
    const property = standardName(prop)
    const step = stepOf(property, value, readVariable)
    if (step !== undefined) {
      const physical = longhandsOf(property).some(isPhysical)
      return { breadth: STEPPED_BREADTH, step, standard, physical, name, plain: !SIDE.test(property) }
    }
  }

  const longhands = new Set<string>()
  for (const property of properties) for (const longhand of longhandsOf(property)) longhands.add(longhand)
  return {
    breadth: properties.has('all') ? Number.POSITIVE_INFINITY : longhands.size,
    step: -1,
    standard,
    physical: [...longhands].some(isPhysical),
    name,
    plain: properties.size === 1,
  }
}

/** Positive where the utility of `a` wins over that of `b`, and 0 only for one utility. @see UtilityRank */
export const compareUtilityRanks = (a: UtilityRank, b: UtilityRank) => {
  if (a.breadth !== b.breadth) return a.breadth < b.breadth ? 1 : -1
  if (a.step !== b.step) return a.step - b.step
  if (a.standard !== b.standard) return a.standard ? 1 : -1
  if (a.physical !== b.physical) return a.physical ? 1 : -1
  if (a.name !== b.name) return a.name > b.name ? 1 : -1
  return 0
}
