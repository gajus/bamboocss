import { resolveTsPathPattern } from '@bamboocss/config/ts-path'
import type { Context } from '@bamboocss/core'
import type {
  FoldAnalysis,
  FoldBindingExport,
  FoldCall,
  FoldCondition,
  FoldCxArgument,
  FoldInline,
  FoldRefusal,
  FoldSpan,
  FoldTemplatePart,
  FoldUnknown,
} from '@bamboocss/native-extractor'
import { BambooError, viewTransitionClassName } from '@bamboocss/shared'
import type { Dict } from '@bamboocss/types'
import MagicString from 'magic-string'
import { posix } from 'node:path'
import {
  AMBIGUOUS,
  collectRecipeConfigs,
  CX_JOIN_HELPER,
  ensureRecipeHelperImport,
  type HelperInsert,
  lowerRecipeCall,
  RECIPE_JOIN_HELPER,
  RECIPE_MAP_HELPER,
  SPLIT_PROPS_HELPER,
  type DynamicStyleMap,
  type RecipeConfig,
  type RecipeEntry,
} from './fold-recipe'
import { MAX_CX_COMBINATIONS } from './combinations'
import { COMPILED_RUNTIME_ID } from './compiled-runtime'
import { composeLookups } from './compose-lookups'
import { compoundClassName, compoundEntry, isAtomClassName } from './compound-class'
import { createRuntimeToken, createRuntimeTokenValue } from './runtime-css'
import type { StaticStyleSetCompiler } from './style-set'
import { UnwritableStyleError } from './unwritable-style'

/**
 * Why a call site could not be compiled. Surfaced through diagnostics so a user can tell
 * which part of the finite-style contract a source shape violates.
 */
export type SkipReason =
  | 'dynamic' // some part of the arguments could not be resolved at build time
  | 'raw-call' // `css.raw(...)` returns a style object, not a class string
  | 'recipe-call' // a recipe call whose selection the build could not represent finitely
  | 'unsupported-kind' // a recognized API/member whose result shape is not compilable
  | 'not-imported' // the callee is not a Bamboo import — a local function of the same name
  | 'no-call-expression' // could not locate the enclosing call to replace
  | 'overlapping' // nested inside another fold
  | 'unresolved-token' // `token(...)` resolves to no usable string, so the call has to stay
  | 'runtime-binding' // a bamboo import still referenced after the rewrite, whoever left it
  | 'compile-failed' // compilation threw on this module, so nothing about it was established
  | 'opaque-composition' // a `cx()` joining compiled atoms with a class the build cannot see
  | 'unknown-condition' // a nested key that is neither a property nor a condition, so no rule has its class
  | 'empty-value' // a declaration whose value is an empty string, which CSS has no value for

export interface FoldedCall {
  name: string
  /**
   * What the call collapsed to.
   *
   * `class` is every style surface: a class string bound for a `class` attribute. `value`
   * is `token()`, which resolves to a CSS *value* (`var(--colors-red-300)`). The two are
   * not interchangeable, and a consumer that checks folded classes against the emitted
   * stylesheet has to skip the latter — there is no rule named after a variable reference.
   */
  kind: 'class' | 'slots' | 'value' | 'definition'
  /** The class string resolved outright, empty when the whole call lowered to ternaries. */
  className: string
  /**
   * Every class literal the replacement emits, including both arms of each ternary — so a
   * consumer checking that folded classes have CSS behind them sees the branches too,
   * which `className` alone does not carry.
   */
  classNames: string[]
  /**
   * Of `classNames`, those a `cx()` passed through as written — `cx('external', css(…))` — which
   * are somebody else's to give a rule, not Bamboo's.
   */
  literalClassNames?: string[]
  /**
   * The literal written in place of the call, for a `value` fold: a string, or the number a
   * `token.value()` returns for one. Absent where the call names no token and its result is tested
   * or defaulted: `undefined` is written instead.
   */
  value?: string | number
  /**
   * A read of a style another module exports, written as its class where an element reads it. It
   * compiles no call of this module: the class is the exporting module's, whose atoms give it its
   * rules. So it is no compiled call to count, and it puts no module in the extraction graph.
   */
  imported?: true
  start: number
  end: number
}

export interface SkippedCall {
  name: string
  reason: SkipReason
  start: number
  end: number
  /**
   * For `dynamic`: the code the evaluator refused, when that is why. The call site alone does
   * not show it — the statement is in a helper, perhaps in another module, and a write to a
   * binding may be anywhere in its module.
   */
  refusal?: FoldRefusal
  /**
   * For `dynamic`, where the evaluator refused nothing: what in the call the build cannot know, and
   * where. The call site is where it is used, which is not always where it is written: a read the
   * call makes can lead to a declaration elsewhere in the module.
   */
  unknown?: FoldUnknown
  /**
   * What to change, where the reason does not say: for `unknown-condition` the key and what it
   * was probably meant to be, for `empty-value` the property and what to write instead, for a
   * `recipe-call` or a `dynamic` call the shape it cannot take.
   */
  detail?: string
}

export interface FoldResult {
  code: string
  /** Null when the module is unchanged, so callers can return it untouched. */
  map: ReturnType<MagicString['generateMap']> | null
  folded: FoldedCall[]
  skipped: SkippedCall[]
  /**
   * Other modules a folded value came from.
   *
   * Values resolve across files, so `css(importedStyles, { … })` folds to a string that
   * depends on a file this module only imports. Without registering that edge, editing the
   * imported module leaves a stale literal behind in every consumer. Bundlers need these as
   * watch files.
   */
  dependencies: string[]
  /**
   * The atoms this module writes into a `cx()` that also joins a class the build cannot see —
   * `cx(css({ … }), className)` — escape-free, as `classNames` are. Absent when there are none.
   *
   * Such an atom can end up on one element with any class passed in, and nothing at build time
   * says which. The per-chunk split keeps it in the entry sheet for that reason: the document has
   * the entry sheet before any lazily loaded one, so a class passed in from a lazy chunk comes
   * after it whichever route loaded first. A binding the call reads counts, wherever it is declared.
   */
  joinedClassNames?: string[]
  /**
   * What each `cx()` this module leaves as a runtime join of its own compiled calls can put on
   * one element together, one space-separated string of atoms per call. Absent when there are none.
   *
   * Two runtime recipe lookups, a lookup beside a condition, or more combinations than the
   * compiler writes out: the calls inside are compiled one by one and joined as they are, not
   * merged, so where two set one property the stylesheet's order decides. No class string the
   * compiler writes holds them together, so this is what tells the per-chunk split to keep such
   * a pair in one sheet, where they keep the order the unsplit sheet gives them.
   *
   * A `cx()` compiled in segments (`cxJoin`) says the same of its own: the constant classes with
   * each answer, and each answer with each of another group's, which `cxJoin` joins at runtime.
   */
  joinGroups?: string[]
  /**
   * The compound classes this module writes, each with the atoms it stands for: the name, then
   * each atom, space-separated. Absent when there are none. @see compound-class.ts
   *
   * The stylesheet adds each to every rule its atoms have, so an element carrying it matches what
   * it matched with the atoms. Only for a class string nothing merges again: the `className` of an
   * element (`FoldAnalysis.sinks`).
   */
  compounds?: string[]
  /**
   * Of `compounds`, those written where a runtime `cx` may meet them: handed to a component, joined
   * with a class passed in, exported. The module registers each with `cx` (`cxCompound`), which
   * merges it as its atoms and writes it back whole where none was overridden, so its atoms keep
   * rules of their own. Absent when there are none.
   */
  mergeable?: string[]
  /** Registrations tied exclusively to the value of one named export, by compound name. */
  exportRegistrations?: Array<[compound: string, binding: string]>
}

export interface FoldOptions {
  ctx: Context
  code: string
  /** What the native analysis established about `code`. */
  analysis: FoldAnalysis
  filePath: string
  /** Compile every style surface to the shared symbolic/atomic representation. */
  styleCompiler: StaticStyleSetCompiler
  /** Maximum finite recipe selections the static compiler may enumerate for one call. */
  maxRecipeStates?: number
  /**
   * Also report bamboo bindings the rewrite left behind, whatever the skip ledger says.
   *
   * The ledger holds only calls something recognised, so it answers "of the calls I looked
   * at, which survived" — and a guarantee built on it is worth exactly what the recogniser
   * is. This asks what the guarantee actually claims: after the rewrite, is anything from a
   * bamboo module still referenced? Requires the analysis to have collected references.
   */
  reportSurvivors?: boolean
  /**
   * Write one compound class for the atoms of each class string nothing merges again, rather than
   * the atoms: what a production build does. @see FoldResult.compounds
   */
  compoundClasses?: boolean
  /**
   * The name each compound of the build goes by, where it is shorter than the hash of its atoms:
   * the shortest that no other compound of the inventory starts with. A compound absent from it is
   * written by its hash. @see shortCompoundNames
   */
  compoundNames?: ReadonlyMap<string, string>
  /**
   * Whether the stylesheet of the pages this module runs on has rules for the compound of this name,
   * where it was written before the module is compiled. A string whose compound it has none for is
   * written as its atoms. Absent, each compound written is given its rules.
   */
  holdsCompound?: (name: string) => boolean
  /**
   * Whether the bundler keeps `file`'s side effects once nothing reads what it exports: `false` where
   * its package says it has none (`sideEffects`), and drops it with whatever it imports, a stylesheet
   * among them. An element's read of another module's style is written as its class only where every
   * module the style was read through keeps them, since all that is left of the import then is the
   * bare one kept beside it. Absent, every module keeps them.
   */
  keepsSideEffects?: (file: string) => boolean
}

/**
 * The skip reasons that leave a `css()`-family call in the output.
 *
 * `overlapping` is handled by the enclosing fold, and `not-imported` is somebody else's
 * function of the same name — neither leaves a call of ours.
 */
export const SURVIVES_TO_RUNTIME = new Set<SkipReason>([
  'dynamic',
  // The `cx()` half of `dynamic`, told apart only so it can be reported differently. It has to
  // be here for the same reason `dynamic` is: the range it covers suppresses a `runtime-binding`
  // report for a watched binding standing among the call's arguments.
  'opaque-composition',
  // Not a declined call at all: a binding the rewrite left referenced. It is the one entry
  // here that does not depend on something having recognised a call.
  'runtime-binding',
  'raw-call',
  'unsupported-kind',
  'no-call-expression',
  'unresolved-token',
  // A module the fold threw on. Unknown has to read as survives: the guarantee is that
  // *nothing* still calls `css()`, and a module nobody checked cannot support it.
  'compile-failed',
  'unknown-condition',
  'empty-value',
])

/**
 * Imports a surviving reference to is not a failure.
 *
 * `cx`, which a compiled `cx()` call still calls for the classes it could not see, pulls no engine,
 * so a reference to it is the fold having worked. The import is rebound to the plugin's, from
 * `virtual:bamboo/compiled`, which is no bamboo module, as are the helpers a compiled call reaches.
 */
const PERMITTED_BINDINGS = new Set(['cx'])

/**
 * Ranges of the source no two of which overlap, held in order, so whether a range overlaps or lies
 * within one is a binary search. The rewrite asked it of a list, once per edit, which a module of
 * elements written out made quadratic: each is four or five edits, and a page writes out hundreds.
 * Overlap is `start < to && from < end`, as it was.
 */
class DisjointRanges {
  private readonly starts: number[] = []
  private readonly ends: number[] = []

  /** How many ranges start before `offset`. */
  private before(offset: number) {
    let low = 0
    let high = this.starts.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (this.starts[middle]! < offset) low = middle + 1
      else high = middle
    }
    return low
  }

  /**
   * Whether `[start, end)` overlaps a range held. Held in order and apart, the ranges end in order
   * too, so of those starting before `end` the last is the one that could reach past `start`.
   */
  overlaps(start: number, end: number) {
    const index = this.before(end)
    return index > 0 && this.ends[index - 1]! > start
  }

  /** Whether one range held runs from at or before `start` to at or after `end`. */
  covers(start: number, end: number) {
    const index = this.before(start + 1)
    return index > 0 && this.ends[index - 1]! >= end
  }

  /** Holds `[start, end)`, which overlaps none held. One empty range sorts before another starting where it does. */
  add(start: number, end: number) {
    let index = this.before(start)
    while (index < this.starts.length && this.starts[index] === start && this.ends[index]! <= end) index++
    this.starts.splice(index, 0, start)
    this.ends.splice(index, 0, end)
  }
}

/**
 * Ranges that may overlap or nest, as their union: ranges held apart, which `covers` reads by a
 * binary search. Sorts `ranges` in place.
 */
const unionOf = (ranges: Array<readonly [number, number]>) => {
  const union = new DisjointRanges()
  if (ranges.length === 0) return union
  let from = 0
  let to = 0
  for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
    if (end <= start) continue
    if (start < to) {
      if (end > to) to = end
      continue
    }
    if (to > from) union.add(from, to)
    from = start
    to = end
  }
  if (to > from) union.add(from, to)
  return union
}

const LEADING_RELATIVE = /^(?:\.\.?\/)+/
const TRAILING_SLASH = /\/$/
const MODULE_EXTENSION = /\.[mc]?[jt]sx?$/
const TRAILING_INDEX = /\/index$/

/**
 * What the build says of a style it cannot write, as the reason a call was not compiled: a value
 * holding the retired `token(path, fallback)` form or a curly reference, which extraction names
 * with what to write instead. The compiler said `css() — dynamic` of it, and to make its values
 * finite, of a value written as a literal. The first paragraph names both, and fits the line the
 * call is reported on.
 */
const styleErrorDetail = (error: unknown) =>
  error instanceof BambooError ? { detail: error.message.split('\n\n')[0]! } : undefined

/** Code as a diagnostic quotes it, as the native analysis does: its first line, shortened past 60 characters. */
const excerptOf = (text: string) => {
  const line = text.split('\n')[0]!.trim()
  return line.length <= 60 ? line : `${line.slice(0, 59)}…`
}

/** Why a call is `dynamic`, as the analysis established it: code it refused, or what it cannot know. */
const dynamicReason = (call: FoldCall) =>
  call.refusal ? { refusal: call.refusal } : call.unknown ? { unknown: call.unknown } : undefined

const hasStyles = (data: unknown[]): data is Dict[] =>
  data.length > 0 && data.every((entry) => entry != null && typeof entry === 'object')

/** `recipe(props).slot` names a slot only when the recipe declares one by that name. */
const slotsOf = (config: RecipeConfig | undefined) => (Array.isArray(config?.slots) ? (config.slots as string[]) : [])

export { MAX_CX_COMBINATIONS }

/**
 * A call whose class string reaches nothing a runtime `cx` can read: the `className` of an element,
 * or a binding whose every read is one or, in `cxReads`, an argument of a `cx()` that reads the
 * string at runtime unless the fold composes it. @see FoldAnalysis.sinks
 */
interface Sink {
  kind: 'element' | 'binding'
  /** A binding an element reads as written, its string reaching the page whatever is composed. */
  elementRead: boolean
  cxReads: FoldSpan[]
}

/**
 * The analysis's sinks, `[start, end, kind, ...reads]` each, by the call's span: `kind` 0 for an
 * element's, 1 for a binding an element reads as written, 2 for one no element does.
 */
const decodeSinks = (json: string) => {
  const sinks = new Map<string, Sink>()
  if (!json) return sinks
  for (const [start, end, kind, ...reads] of JSON.parse(json) as number[][]) {
    const cxReads: FoldSpan[] = []
    for (let index = 0; index + 1 < reads.length; index += 2) {
      cxReads.push({ start: reads[index]!, end: reads[index + 1]! })
    }
    sinks.set(`${start}:${end}`, { kind: kind === 0 ? 'element' : 'binding', elementRead: kind === 1, cxReads })
  }
  return sinks
}

/** A node of the decision the native analysis returns for a `css()` call's choices. @see FoldStyleChoice */
type NativeChoice = { test: number; then: NativeChoice; otherwise: NativeChoice } | { styles: Dict[] }

/** That decision with each path's arguments composed: the style set the call gives there. */
type ChoiceTree = { test: number; then: ChoiceTree; otherwise: ChoiceTree } | { styles: Dict }

/** One `cx()` argument the fold can compose, in the order it is written. */
type CxPart<C> =
  | { kind: 'style'; candidate: C }
  | { kind: 'dynamic'; candidate: C }
  | { kind: 'class'; value: string; candidate?: C }

/** A condition among a `cx()` call's arguments, with what each answer contributes. */
interface CxBranch<C> {
  kind: 'branch'
  test: FoldSpan
  /** What the condition asks, which is what lets an answer before it on a path decide it. */
  condition?: FoldCondition
  then: CxItem<C>[]
  otherwise: CxItem<C>[]
}

type CxItem<C> = CxPart<C> | CxBranch<C>

/** Every part `items` hold, in both answers of each condition. */
const flattenCxItems = <C>(items: CxItem<C>[]): CxPart<C>[] =>
  items.flatMap((item) =>
    item.kind === 'branch' ? [...flattenCxItems(item.then), ...flattenCxItems(item.otherwise)] : [item],
  )

/**
 * The answers a path has given to conditions asking about a value, since the last condition on it
 * that could have run something: what holds of those values where the path has reached.
 */
type CxKnown = ReadonlyArray<readonly [FoldCondition, boolean]>

/**
 * What `query` answers where `known`, asked earlier on the same path, answered `answer`, if that
 * decides it: both ask about one value, and the answer leaves `query` only one. The native
 * analysis decides a `css()` call's choices by the same rules (`implied`, `fold/condition.rs`).
 */
const impliedAnswer = (known: FoldCondition, answer: boolean, query: FoldCondition): boolean | undefined => {
  if (known.subject === undefined || known.subject !== query.subject) return undefined
  // Whether what `known` asks, before it is negated, holds of the value.
  const holds = answer !== known.negated
  let decided: boolean | undefined
  if (known.literal === undefined) {
    // The value is truthy, or it is not: it is no literal whose truthiness is the other.
    decided = query.literal === undefined ? holds : query.literalTruthy === holds ? undefined : false
  } else if (holds) {
    // The value is the literal.
    decided = query.literal === undefined ? known.literalTruthy : known.literal === query.literal
  } else {
    // The value is not the literal.
    decided = known.literal === query.literal ? false : undefined
  }
  return decided === undefined ? undefined : decided !== query.negated
}

/** What `known` decides `condition` answers, where it decides it. */
const decidedAnswer = (condition: FoldCondition | undefined, known: CxKnown): boolean | undefined => {
  if (condition?.subject === undefined) return undefined
  for (let index = known.length - 1; index >= 0; index--) {
    const [asked, answer] = known[index]!
    const decided = impliedAnswer(asked, answer, condition)
    if (decided !== undefined) return decided
  }
  return undefined
}

/**
 * What a path knows once `condition` has answered `answer`: one that could have run something may
 * have changed any value, which leaves nothing known.
 */
const afterAnswer = (known: CxKnown, condition: FoldCondition | undefined, answer: boolean): CxKnown => {
  if (!condition?.inert) return []
  return condition.subject === undefined ? known : [...known, [condition, answer]]
}

/** How many combinations of answers `items` can produce, counting no further than past `limit`. */
const countCxCombinations = <C>(items: CxItem<C>[], limit: number, known: CxKnown = []): number => {
  const index = items.findIndex((item) => item.kind === 'branch')
  if (index < 0) return 1
  const branch = items[index] as CxBranch<C>
  const rest = items.slice(index + 1)
  const decided = decidedAnswer(branch.condition, known)
  if (decided !== undefined)
    return countCxCombinations([...(decided ? branch.then : branch.otherwise), ...rest], limit, known)
  const then = countCxCombinations([...branch.then, ...rest], limit, afterAnswer(known, branch.condition, true))
  if (then > limit) return then
  return (
    then +
    countCxCombinations([...branch.otherwise, ...rest], limit - then, afterAnswer(known, branch.condition, false))
  )
}

/** A leaf as `writeCxBranches` writes it with no parentheses around it: a string or a number. */
const LITERAL_LEAF = /^(?:"|\d)/

/**
 * A ternary choosing between what `leaf` writes for each combination of answers a value can reach:
 * the class string `items` compose to there, or the index of a group's answer.
 *
 * Each condition is asked where its argument asked it, and only on the path that reached it: the
 * conditions after it are asked again in each of its answers, as they would have been once in the
 * one taken. So every condition runs when, and as often as, it did in the call — but for one the
 * answers before it on the path have decided, `size === 'lg'` where `size === 'sm'` answered yes,
 * which runs nothing, so that not asking it changes nothing but the combinations written out.
 */
const writeCxBranches = <C>(
  items: CxItem<C>[],
  leaf: (parts: CxPart<C>[]) => string,
  testSource: (span: FoldSpan) => string,
  before: CxPart<C>[] = [],
  known: CxKnown = [],
): string => {
  const index = items.findIndex((item) => item.kind === 'branch')
  if (index < 0) return leaf([...before, ...(items as CxPart<C>[])])
  const branch = items[index] as CxBranch<C>
  const rest = items.slice(index + 1)
  const prefix = [...before, ...(items.slice(0, index) as CxPart<C>[])]
  const decided = decidedAnswer(branch.condition, known)
  if (decided !== undefined) {
    return writeCxBranches([...(decided ? branch.then : branch.otherwise), ...rest], leaf, testSource, prefix, known)
  }
  const answer = (answered: CxItem<C>[], given: boolean) => {
    const written = writeCxBranches(
      [...answered, ...rest],
      leaf,
      testSource,
      prefix,
      afterAnswer(known, branch.condition, given),
    )
    return LITERAL_LEAF.test(written) ? written : `(${written})`
  }
  return `(${testSource(branch.test)}) ? ${answer(branch.then, true)} : ${answer(branch.otherwise, false)}`
}

/**
 * The class string one combination of `cx()` arguments composes to: their declarations merged by
 * property and conditions as the runtime `cx` merges, the later winning, and the merged atoms
 * written where the first style stood among the classes passed through as written.
 */
const composeCxParts = <C extends { styleSet?: Dict }>(parts: CxPart<C>[], styleCompiler: StaticStyleSetCompiler) => {
  const styles = parts.flatMap((part) =>
    part.kind === 'style' && part.candidate.styleSet ? [part.candidate.styleSet] : [],
  )
  const compiled = styles.length > 0 ? styleCompiler.className(styleCompiler.composeCx(...styles)) : ''
  const classParts: string[] = []
  let wroteCompiled = false
  for (const part of parts) {
    if (part.kind === 'class') {
      if (part.value) classParts.push(part.value)
      continue
    }
    if (!wroteCompiled && compiled) {
      classParts.push(compiled)
      wroteCompiled = true
    }
  }
  return classParts.join(' ')
}

/** Whether every condition `items` hold, in any answer, runs nothing but the reads it makes. */
const inertCx = <C>(items: CxItem<C>[]): boolean =>
  items.every(
    (item) =>
      item.kind !== 'branch' || (item.condition?.inert === true && inertCx(item.then) && inertCx(item.otherwise)),
  )

/** What a `cx()` the fold reads compiles to, and what writing it needs. */
interface ComposedCx {
  /** A class string, a ternary choosing one, or a `cxJoin` of segments. */
  written: string
  /** Every class string `written` holds. */
  classNames: string[]
  /** The `cxJoin` import segments need, where the module has none. */
  insert?: HelperInsert
  /** The segments table `written` reads by name. */
  tables?: string[]
  /**
   * Classes segments can put on one element together, which no one string of `classNames` says:
   * space-separated, each string a set any two of which meet. @see FoldResult.joinGroups
   */
  together?: string[]
}

/** A `cx()` compiled in segments: the classes every answer gives, then each group's answers. */
interface FactoredCx {
  constant: string
  groups: Array<{ leaves: string[]; source: string }>
}

/**
 * A `cx()` as segments: the conditions grouped so that no two groups set a property under the same
 * conditions, the classes no condition changes on their own, and per group a ternary choosing the
 * index of what its answers compose to. Absent where it cannot be split that way: an argument that is
 * not a style, a condition that could run something, or a group with more combinations than one call
 * writes out.
 *
 * A declaration keeps the last argument setting its merge key, and every argument setting a group's
 * keys is either unconditional or in the group, so each group composes its keys exactly as the whole
 * call does, from the arguments its own answers give. Each condition is asked in its group only, once,
 * where the call asked it once or not at all: its reads change nothing, so that is the same.
 */
const factorCx = <C extends { styleSet?: Dict }>(
  items: CxItem<C>[],
  styleCompiler: StaticStyleSetCompiler,
  testSource: (span: FoldSpan) => string,
): FactoredCx | undefined => {
  const parts = flattenCxItems(items)
  if (!parts.every((part) => part.kind === 'style' && part.candidate.styleSet)) return undefined
  if (!inertCx(items)) return undefined

  const styleOf = (part: CxPart<C>) => part.candidate!.styleSet!
  const keysOf = (list: CxItem<C>[]) =>
    new Set(flattenCxItems(list).flatMap((part) => styleCompiler.mergeKeys(styleOf(part))))

  // Conditions setting a key in common are one group, however far apart they are written.
  const branches = items.filter((item): item is CxBranch<C> => item.kind === 'branch')
  const branchKeys = branches.map((branch) => keysOf([branch]))
  const parent = branches.map((_, index) => index)
  const root = (index: number): number => (parent[index] === index ? index : (parent[index] = root(parent[index]!)))
  for (let i = 0; i < branches.length; i++) {
    for (let j = i + 1; j < branches.length; j++) {
      if (root(i) === root(j)) continue
      for (const key of branchKeys[j]!) {
        if (!branchKeys[i]!.has(key)) continue
        parent[root(j)] = root(i)
        break
      }
    }
  }
  const groups = new Map<number, { branches: Set<CxItem<C>>; keys: Set<string> }>()
  for (const [index, branch] of branches.entries()) {
    const group = groups.get(root(index)) ?? { branches: new Set(), keys: new Set() }
    group.branches.add(branch)
    for (const key of branchKeys[index]!) group.keys.add(key)
    groups.set(root(index), group)
  }

  const classesOf = (keys: ReadonlySet<string>, from: CxPart<C>[]) =>
    styleCompiler.className(styleCompiler.composeCxKeys(keys, ...from.map(styleOf)))

  const conditional = new Set(branchKeys.flatMap((keys) => [...keys]))
  const unconditional = items.filter((item): item is CxPart<C> => item.kind !== 'branch')
  const constantKeys = new Set([...keysOf(unconditional)].filter((key) => !conditional.has(key)))
  const constant = [classesOf(constantKeys, unconditional)]
  const written: FactoredCx['groups'] = []

  for (const group of groups.values()) {
    // Every unconditional argument stays where it was written, since one may set a group's key
    // before or after the conditions that set it too.
    const own = items.filter((item) => item.kind !== 'branch' || group.branches.has(item))
    if (countCxCombinations(own, MAX_CX_COMBINATIONS) > MAX_CX_COMBINATIONS) return undefined
    const leaves: string[] = []
    const source = writeCxBranches(
      own,
      (path) => {
        const classes = classesOf(group.keys, path)
        let index = leaves.indexOf(classes)
        if (index < 0) index = leaves.push(classes) - 1
        return String(index)
      },
      testSource,
    )
    // Conditions whose answers all compose to one string choose nothing.
    if (leaves.length === 1) constant.push(leaves[0]!)
    else written.push({ leaves, source })
  }

  return { constant: constant.filter(Boolean).join(' '), groups: written }
}

/**
 * A `cx` import an earlier fold renamed out of the way. Folding that output again leaves it, which is
 * what keeps a second fold of compiled code from writing anything.
 */
const RENAMED_CX = /^__bambooCx_*\d+$/

/** `stem`, lengthened until the module never spells it, so no binding anywhere in it is named like it. */
const unspelledName = (code: string, stem: string) => {
  let name = stem
  while (code.includes(name)) name += '_'
  return name
}

/**
 * The statement exporting a module's functions for the modules writing out its components to import
 * (`FoldAnalysis.bindingExports`). Written last, on lines of its own, where nothing can follow it.
 */
export const bindingExportStatement = (exports: readonly FoldBindingExport[]) =>
  `\nexport { ${exports.map(({ local, exported }) => `${local} as ${exported}`).join(', ')} };\n`

/**
 * How the module at `from` imports the one at `to`: by a path relative to it, as a module there
 * would write it, or by `to` itself where none leads there, as across Windows drives.
 */
const moduleSpecifier = (from: string, to: string) => {
  const target = to.replaceAll('\\', '/')
  const relative = posix.relative(posix.dirname(from.replaceAll('\\', '/')), target)
  if (relative.includes(':')) return target
  return relative.startsWith('../') ? relative : `./${relative}`
}

export const foldSource = (options: FoldOptions): FoldResult => {
  const { ctx, code, analysis, styleCompiler, maxRecipeStates, reportSurvivors } = options

  const runtimeToken = createRuntimeToken(ctx)
  const runtimeTokenValue = createRuntimeTokenValue(ctx)

  /** Where the class string of each call ends up, where only an element reads it, by the call's span. */
  const sinks = options.compoundClasses ? decodeSinks(analysis.sinks) : new Map<string, Sink>()
  /** Compound name → its atoms, sorted, for every compound written. */
  const compounds = new Map<string, string[]>()
  /**
   * The compounds written where a runtime `cx` may meet them, which the module registers with it so
   * it merges them as their atoms, but for a use in a component nothing renders once every element
   * is written out (`inlinedRoots`), which `compoundsWritten` leaves out. @see FoldResult.mergeable
   */
  const registered = new Set<string>()
  // A local component's JSX can still be in the source after every use of the
  // component was written out. Only then can its own runtime joins be ignored.
  let inlinedRoots: DisjointRanges | undefined
  const { prefix } = ctx.utility
  /**
   * The class a compound of these sorted atoms goes by, where the stylesheet has rules for it.
   * @see FoldOptions.compoundNames @see FoldOptions.holdsCompound
   */
  const nameCompound = (sorted: readonly string[]) => {
    const hashed = compoundClassName(sorted, prefix)
    const name = options.compoundNames?.get(hashed) ?? hashed
    return options.holdsCompound?.(name) === false ? undefined : name
  }
  /**
   * What `compound` wrote for each class string it was given with nothing passed through, by
   * whether it registered it: a page writes the same few strings for every element of a component.
   * What it noted in `compounds` and `registered` stands for the rest of the fold.
   */
  const compounded = new Map<string, string>()
  /**
   * Whether the `cx()` being compiled writes its class where one element of a page carries it at
   * most, so as its atoms: a compound would cost the stylesheet a selector beside each of them, in a
   * sheet every page loads, for the few bytes one element saves. @see FoldCall.once
   */
  let atomsOnly = false
  /**
   * Whether a compound stands for `token`: an atom the compiler wrote, not passed through as written,
   * whose rules style the element carrying it. One styling another element, `& > *`, stays beside the
   * compound as it is. @see conditionStylesAnotherElement
   */
  const compoundable = (token: string, passedThrough?: ReadonlySet<string>) =>
    isAtomClassName(token, prefix) && !passedThrough?.has(token) && !styleCompiler.stylesAnotherElement(token)
  /**
   * `className` with the atoms the compiler wrote in it as one compound class, placed where the
   * first of them stood, in a production build. Classes passed through as written are somebody
   * else's and stay, as do atoms styling another element, and a string of fewer than two atoms,
   * which is no shorter as a compound. `register` where something but an element may read it, a
   * runtime `cx` above all.
   */
  const compound = (className: string, passedThrough?: ReadonlySet<string>, register = false) => {
    if (!options.compoundClasses || atomsOnly) return className
    const key = passedThrough?.size ? undefined : `${register ? 1 : 0}${className}`
    const known = key === undefined ? undefined : compounded.get(key)
    if (known !== undefined) return known
    const written = compoundOnce(className, passedThrough, register)
    if (key !== undefined) compounded.set(key, written)
    return written
  }
  const compoundOnce = (className: string, passedThrough: ReadonlySet<string> | undefined, register: boolean) => {
    const tokens = className.split(' ').filter(Boolean)
    const atoms = tokens.filter((token) => compoundable(token, passedThrough))
    if (atoms.length < 2) return className
    const sorted = [...atoms].sort()
    const name = nameCompound(sorted)
    if (name === undefined) return className
    compounds.set(name, sorted)
    if (register) registered.add(name)
    const members = new Set(atoms)
    const written: string[] = []
    let placed = false
    for (const token of tokens) {
      if (!members.has(token)) written.push(token)
      else if (!placed) {
        written.push(name)
        placed = true
      }
    }
    return written.join(' ')
  }
  /**
   * The class strings a table writes, one per combination of answers — a recipe's lookup, or a
   * `cx()` or `css()` written out per combination — as compounds the combinations share.
   *
   * The atoms the same combinations hold are one compound, named in the stylesheet once however
   * many combinations hold it: the base every combination holds, and the atoms of each variant's
   * value. A compound per combination named a value's atoms once for each combination holding it,
   * as many times as the table's other variants have values between them. A group whose
   * combinations take in smaller groups', as an atom two of a variant's values share takes in each
   * value's, goes into theirs, the largest first and none overlapping, and keeps only the
   * combinations none of them is held in: a string then holds about a compound per variant rather
   * than another class for each atom shared that way. On a production app this left the stylesheet
   * 5.1% smaller under brotli and its pages 0.06% larger; with each such atom on its own, 6.0%
   * smaller and 0.25% larger.
   */
  const compoundLeaves = (leaves: readonly string[], passedThrough?: ReadonlySet<string>, register = false) => {
    if (!options.compoundClasses || atomsOnly) return [...leaves]
    interface Group {
      atoms: string[]
      /** The combinations holding it, ascending. */
      leaves: number[]
      /** The same, once a group has taken in another: an atom is then in more than one group. */
      held?: Set<number>
      /** The combination last written with it. */
      written: number
    }
    const tokens = leaves.map((leaf) => leaf.split(' '))
    // The combinations holding each atom. The atoms the same combinations hold are one group.
    const holders = new Map<string, number[]>()
    tokens.forEach((names, index) => {
      for (const token of names) {
        if (!token || !compoundable(token, passedThrough)) continue
        const held = holders.get(token)
        if (!held) holders.set(token, [index])
        else if (held.at(-1) !== index) held.push(index)
      }
    })
    const groups = new Map<string, Group>()
    const groupOf = new Map<string, Group>()
    /** Whether a group is held by more than one combination and not by all, so others can be within it. */
    let nested = false
    for (const [atom, held] of holders) {
      const key = held.join(',')
      let group = groups.get(key)
      if (!group) {
        groups.set(key, (group = { atoms: [], leaves: held, written: -1 }))
        if (held.length > 1 && held.length < leaves.length) nested = true
      }
      group.atoms.push(atom)
      groupOf.set(atom, group)
    }
    const name = (group: Group) =>
      group.atoms.length < 2 ? group.atoms[0]! : compound(group.atoms.join(' '), undefined, register)

    if (!nested) {
      return tokens.map((names, index) => {
        const written: string[] = []
        for (const token of names) {
          if (!token) continue
          const group = groupOf.get(token)
          if (!group) written.push(token)
          else if (group.written !== index) {
            group.written = index
            written.push(name(group))
          }
        }
        return written.join(' ')
      })
    }

    const all = [...groups.values()]
    for (const group of all) group.held = new Set(group.leaves)
    /** The groups each combination holds, by the combination; a group's own `held` says if it still does. */
    const groupsOf: Group[][] = leaves.map(() => [])
    for (const group of all) for (const leaf of group.leaves) groupsOf[leaf]!.push(group)
    const covered = new Uint32Array(leaves.length)
    let round = 0
    const order = all
      .filter((group) => group.leaves.length > 1 && group.leaves.length < leaves.length)
      .sort((a, b) => b.leaves.length - a.leaves.length)
    for (const group of order) {
      // The groups held only where this one is: how many of their combinations it holds.
      const within = new Map<Group, number>()
      for (const leaf of group.leaves) {
        for (const other of groupsOf[leaf]!) {
          if (other !== group && other.held!.has(leaf)) within.set(other, (within.get(other) ?? 0) + 1)
        }
      }
      const candidates = [...within]
        .filter(([other, count]) => count === other.leaves.length && count < group.leaves.length)
        .map(([other]) => other)
        .sort((a, b) => b.leaves.length - a.leaves.length)
      if (candidates.length === 0) continue
      round++
      for (const other of candidates) {
        if (other.leaves.some((leaf) => covered[leaf] === round)) continue
        for (const leaf of other.leaves) covered[leaf] = round
        other.atoms.push(...group.atoms)
      }
      // What no group taken holds keeps these atoms as a group of its own.
      group.leaves = group.leaves.filter((leaf) => covered[leaf] !== round)
      group.held = new Set(group.leaves)
    }

    return tokens.map((names, index) => {
      const owner = new Map<string, Group>()
      for (const group of groupsOf[index]!) {
        if (group.held!.has(index)) for (const atom of group.atoms) owner.set(atom, group)
      }
      const written: string[] = []
      for (const token of names) {
        if (!token) continue
        const group = owner.get(token)
        if (!group) written.push(token)
        else if (group.written !== index) {
          group.written = index
          written.push(name(group))
        }
      }
      return written.join(' ')
    })
  }
  /** Each lookup table as `compoundedLookup` writes it, and the classes it holds, by the table. */
  const compoundedTables = new Map<string, { text: string; classNames: string[] }>()
  /**
   * A compiled recipe lookup written with compounds: each table's leaves as a `cx()` writing its
   * combinations out writes them (`compoundLeaves`), and each constant segment as one. `cvaMap` and
   * `cvaJoin` join segments as text, which compounds do as their atoms would.
   */
  const compoundedLookup = (
    compiled: ReturnType<DynamicStyleMap['compile']>,
    helper: string,
    reference: (table: string) => string,
    register: boolean,
  ) => {
    const classNames = new Set<string>()
    const note = (className: string) => {
      for (const name of className.split(' ')) if (name) classNames.add(name)
      return className
    }
    if (!compiled.usesHelper) {
      const className = note(compound(compiled.staticClasses, undefined, register))
      return { source: JSON.stringify(className), classNames: [...classNames] }
    }
    type Table = [number, unknown[], string[]]
    const table = (lookup: Table): Table => [
      lookup[0],
      lookup[1],
      compoundLeaves(lookup[2], undefined, register).map(note),
    ]
    const source = compiled.source(helper, (json) => {
      const key = `${register ? 1 : 0}${json}`
      const known = compoundedTables.get(key)
      if (known) {
        for (const name of known.classNames) classNames.add(name)
        return reference(known.text)
      }
      const before = classNames.size
      const lookup = JSON.parse(json) as Table | Array<string | Table>
      const written =
        typeof lookup[0] === 'number'
          ? table(lookup as Table)
          : (lookup as Array<string | Table>).map((segment) =>
              typeof segment === 'string' ? note(compound(segment, undefined, register)) : table(segment),
            )
      const text = JSON.stringify(written)
      // A lookup writes one table, so what it noted is that table's.
      if (before === 0) compoundedTables.set(key, { text, classNames: [...classNames] })
      return reference(text)
    })
    return { source, classNames: [...classNames] }
  }
  /** Each name, and each atom of the compounds among them: what a runtime join of them can write. */
  const withAtoms = (names: Iterable<string>) => {
    const out = new Set<string>()
    for (const name of names) {
      out.add(name)
      for (const atom of compounds.get(name) ?? []) out.add(atom)
    }
    return out
  }
  /**
   * The calls of module-scope `const` style bindings, by their start. Where nothing else in the module
   * writes its compound, the binding carries the registration in its initializer: nothing can join
   * the class before that runs, and tree shaking drops the two together, as it drops a component's
   * own style once every caller wrote the component out.
   */
  const bindingCalls =
    options.compoundClasses && analysis.styleBindings?.length ? new Set(analysis.styleBindings) : undefined
  /** The call of each binding that registers its compound in its initializer, by the compound. */
  const isolatedBindings = new Map<string, FoldedCall>()
  /**
   * What the fold reports of the compounds it wrote: those a rewrite it applied writes, and not those
   * of a composition it named and then left, as one that overlapped another.
   */
  const compoundsWritten = (): Pick<FoldResult, 'compounds' | 'mergeable'> => {
    if (compounds.size === 0) return {}
    const written = new Set<string>()
    const mergeable = new Set<string>()
    for (const entry of folded) {
      // A composition or recipe can have requested registration before the fold knew
      // which components it could write out. Another use of the same name may still
      // need it, so omit the use here, never delete the name from `registered`.
      const live = registered.size > 0 && !inlinedRoots?.covers(entry.start, entry.end)
      for (const names of entry.classNames) {
        for (const name of names.split(' ')) {
          // If another expression in the module can write the same name it may
          // need the registration even before this initializer runs.
          if (bindingCalls && registered.has(name)) {
            if (written.has(name)) isolatedBindings.delete(name)
            else if (entry.className === name && bindingCalls.has(entry.start)) isolatedBindings.set(name, entry)
          }
          written.add(name)
          if (live && registered.has(name)) mergeable.add(name)
        }
      }
    }
    const names = [...compounds.keys()].filter((name) => written.has(name)).sort()
    if (names.length === 0) return {}
    return {
      compounds: names.map((name) => compoundEntry(name, compounds.get(name)!)),
      ...(mergeable.size > 0 && { mergeable: names.filter((name) => mergeable.has(name)) }),
    }
  }
  /**
   * Whether the class string a `cx()` or recipe call at `span` writes is final: only an element reads
   * it, or a module-scope binding only elements read.
   */
  const finalCall = (span: FoldSpan) => {
    if (!options.compoundClasses) return false
    const sink = sinks.get(`${span.start}:${span.end}`)
    return sink !== undefined && (sink.kind === 'element' || sink.cxReads.length === 0)
  }

  /**
   * Does this specifier name a module that exports the css API, exactly?
   *
   * `ImportMap.match` is substring-based, which is right for deciding whether a call is
   * bamboo's and wrong for deciding whether a module can be imported *from*:
   * `styled-system/css/css` matches while exporting no `cx`. So the comparison is equality,
   * after resolving a tsconfig path alias the way `ImportMap.match` does and stripping an
   * extension or a trailing `/index`, which bamboo's own output makes a file spell.
   */
  const cssModules = ctx.imports.matchers.css?.mods ?? []

  const pathMappings = ctx.conf.tsOptions?.pathMappings
  const trim = (value: string) =>
    value
      .replaceAll('\\', '/')
      .replace(LEADING_RELATIVE, '')
      .replace(TRAILING_SLASH, '')
      .replace(MODULE_EXTENSION, '')
      .replace(TRAILING_INDEX, '')

  const matchesModule = (mod: string, entries: string[]) => {
    const candidates = [mod]
    if (pathMappings) {
      const resolved = resolveTsPathPattern(pathMappings, mod)
      if (resolved) candidates.push(resolved)
    }
    return candidates.some((candidate) => {
      const normalized = trim(candidate)
      return entries.some((entry) => {
        const target = trim(entry)
        return normalized === target || normalized.endsWith(`/${target}`)
      })
    })
  }

  /**
   * The `cx` a compiled module joins classes with at runtime: the plugin's, for this build's.
   *
   * `cx` merges what it joins by reading class names — `_`, six characters coding the property and
   * conditions, `:` — past the `prefix` it was generated for. The classes a compiled module joins
   * are this build's, so a `cx` from a `styled-system` generated by another release, or for another
   * project's config, as a workspace design system's own is, can read none of them as atoms: a
   * class passed in is joined beside the one it was to override, and the stylesheet's order picks
   * the winner, with nothing said.
   *
   * So each value import of `cx` from a Bamboo css module is bound to `virtual:bamboo/compiled`'s,
   * under the name the module gave it, and the original specifier renamed out of the way; and a
   * re-export of `cx` alone re-exports the plugin's. One naming anything else hands on an API that
   * compiled code cannot keep, which is reported. Every read follows the binding: a call the
   * compiler writes, one it leaves as written, a template's `$setup.cx`, a re-export.
   *
   * Classified as the analysis classifies a call, and read from facts every analysis holds, so
   * what is written does not depend on whether references were asked for.
   */
  const cxImports = analysis.imports.flatMap((declaration) =>
    declaration.typeOnly || declaration.bamboo !== 'css'
      ? []
      : declaration.specifiers.filter(
          (specifier) => !specifier.typeOnly && specifier.imported === 'cx' && !RENAMED_CX.test(specifier.local),
        ),
  )
  const cxReexports = analysis.reexports.filter(
    (reexport) =>
      reexport.bamboo === 'css' &&
      reexport.specifiers.some((specifier) => !specifier.typeOnly) &&
      reexport.specifiers.every((specifier) => specifier.typeOnly || specifier.local === 'cx'),
  )
  /** What a `cx()` call the compiler writes calls: the module's own name for `cx`, rebound below. */
  const cxCallee = cxImports[0]?.local ?? 'cx'

  const folded: FoldedCall[] = []
  const skipped: SkippedCall[] = []

  /** Each `cx()` keeping a class it cannot read beside atoms it compiles. @see FoldResult.joinedClassNames */
  const joinSpans: FoldSpan[] = []
  /** What the bindings such a call reads compile to, as their own declarations write it. */
  const joinedBindings = new Set<string>()
  /**
   * Every atom the module writes into one of those calls, once the calls are written.
   *
   * Spans of source nest or are apart, so those holding others merge into the outermost, and each
   * written call is looked for in the one span that starts last before it rather than in all of them,
   * which a module holding many such calls would otherwise pay for once per call per span.
   */
  const joinedClassNames = () => {
    if (joinSpans.length === 0) return {}
    const spans: Array<{ start: number; end: number }> = []
    for (const { start, end } of [...joinSpans].sort((a, b) => a.start - b.start || b.end - a.end)) {
      const last = spans.at(-1)
      if (last && start < last.end) last.end = Math.max(last.end, end)
      else spans.push({ start, end })
    }
    const joined = new Set(joinedBindings)
    for (const entry of folded) {
      let low = 0
      let high = spans.length - 1
      let holder: { start: number; end: number } | undefined
      while (low <= high) {
        const middle = (low + high) >> 1
        if (spans[middle]!.start <= entry.start) {
          holder = spans[middle]
          low = middle + 1
        } else high = middle - 1
      }
      if (!holder || entry.end > holder.end) continue
      const passed = entry.literalClassNames?.length ? new Set(entry.literalClassNames) : undefined
      for (const names of entry.classNames) {
        for (const name of withAtoms(names.split(' '))) if (name && !passed?.has(name)) joined.add(name)
      }
    }
    return joined.size > 0 ? { joinedClassNames: [...joined].sort() } : {}
  }

  /** Each `cx()` left as a runtime join of compiled calls only. @see FoldResult.joinGroups */
  const runtimeJoins: Array<{ spans: FoldSpan[]; atoms: ReadonlySet<string> }> = []
  /** The atoms each of those calls joins, once the calls inside are written. */
  const joinGroups = () => {
    const groups: string[] = []
    for (const join of runtimeJoins) {
      const atoms = new Set(join.atoms)
      for (const entry of folded) {
        if (!join.spans.some((span) => entry.start >= span.start && entry.end <= span.end)) continue
        const passed = entry.literalClassNames?.length ? new Set(entry.literalClassNames) : undefined
        for (const names of entry.classNames) {
          for (const name of withAtoms(names.split(' '))) if (name && !passed?.has(name)) atoms.add(name)
        }
      }
      if (atoms.size > 1) groups.push([...atoms].sort().join(' '))
    }
    return groups.length > 0 ? { joinGroups: groups } : {}
  }

  /** Modules other than this one whose declarations a folded recipe call selected. */
  const foreignDependencies = new Set<string>()
  /**
   * Locals of imports an edit took a value read of: a style another module exports, composed or written
   * as its class, or a component an element written out named. Each declaration is given a bare import.
   */
  const usedUp = new Set<string>()

  // The module's own recipes, then the ones it imports — by the name the file bound.
  const recipeConfigs = collectRecipeConfigs(analysis)
  for (const imported of analysis.importedRecipes) {
    if (recipeConfigs.has(imported.local)) continue
    // One an element written out where it is used calls, by its name in the config.
    if (imported.configRecipe !== undefined) {
      const config = ctx.recipes.getConfig(imported.configRecipe) as RecipeConfig | undefined
      recipeConfigs.set(imported.local, config ? { config } : AMBIGUOUS)
      continue
    }
    const config = imported.config as RecipeConfig | undefined
    recipeConfigs.set(
      imported.local,
      config && typeof config === 'object'
        ? { config, filePath: imported.filePath, dependencies: imported.dependencies }
        : AMBIGUOUS,
    )
  }

  interface Candidate {
    call: FoldCall
    name: string
    /** Symbolic declarations this candidate contributes, before class allocation. */
    styleSet?: Dict
    /**
     * A `css()` call's choices, which can also compose with the other arguments of an enclosing `cx()`.
     * `conditions` is the analysis's JSON, which it gives only where a `cx()` composes the call.
     */
    styleChoice?: { tests: FoldSpan[]; conditions?: string; tree: ChoiceTree }
    className?: string
    /** Every class literal emitted, when that is more than `className` — see FoldedCall. */
    classNames?: string[]
    /** Of `classNames`, the ones passed through as written — see FoldedCall. */
    literalClassNames?: string[]
    /** A finite runtime recipe lookup, intentionally unallocated until semantic `cx()`. */
    styleMap?: DynamicStyleMap
    /** A closed local dictionary read by a computed property in this join. */
    lookup?: Dict[]
    /** The `css()` of each entry `lookup` reads, which reports what is wrong with one as its own. */
    entries?: Candidate[]
    /** Local name of the generated map helper, when the import was aliased. */
    mapHelperName?: string
    /** Set once an enclosing semantic composition owns this candidate. */
    subsumed?: boolean
    /**
     * Reported already, as `unknown-condition` or `empty-value`. Nothing is emitted for it, and a
     * `cx()` holding it adds no report of its own.
     */
    failed?: boolean
    /** The replacement evaluates to a slot-name → class-string object. */
    outputKind?: 'slots'
    /** Replacement text for a compiled call, in place of a bare class string. */
    replacement?: string
    /** The resolved value, for a `token()` call. Its presence, or `missing`, is what marks one. */
    value?: string | number
    /** A guarded `token()` call naming no token, compiled to the `undefined` it returns. */
    missing?: true
    /** Helpers its replacement calls that the module has to import. */
    insert?: HelperInsert
    /** Lookup tables `replacement` reads by name, declared once it is applied. */
    tables?: string[]
    /** Modules another module's recipe was read from, or through. */
    foreign?: readonly string[]
    /**
     * Locals of styles other modules export, whose reads the replacement takes the place of. An
     * import left with no value read is elided by the TS transform, and the module's side effects
     * with it, so each one's declaration is given a bare import beside it.
     */
    imports?: readonly string[]
    /** For a `cx()` written as a runtime join of what it cannot read: those arguments, as written. */
    runtimeArguments?: FoldSpan[]
    start: number
    end: number
  }

  const candidates: Candidate[] = []

  /**
   * Where a recipe lookup's table is declared, once for the module, so a call reads it rather than
   * building it on every render: before the first import, when nothing but comments and directives
   * comes ahead of it. No statement runs before it then, so a call at module scope reads a table
   * already initialized, as a call in a component does. Where a statement comes first, each table
   * stays in its call.
   */
  const firstImport = Math.min(...analysis.imports.map((declaration) => declaration.span.start))
  const tablesAt = Number.isFinite(firstImport) && onlyPrologueBefore(code, firstImport) ? firstImport : undefined
  /** Table JSON → the name it is declared under, in the order calls first read them. */
  const tableNames = new Map<string, string>()
  /** The tables an applied replacement reads, which are the ones declared. */
  const readTables = new Set<string>()
  let tablePrefix: string | undefined
  /** A reference to `table` for one replacement, recording the names it reads into `tables`. */
  const tableRef = (tables: string[]) => (table: string) => {
    let name = tableNames.get(table)
    if (!name) {
      // A prefix the module never spells, so no binding anywhere in it is named like a table.
      tablePrefix ??= unspelledName(code, '__bambooLookup')
      name = `${tablePrefix}${tableNames.size}`
      tableNames.set(table, name)
    }
    tables.push(name)
    // A statement ahead of the first import runs before a table declared there is initialized, and
    // a call it makes would read the table in its temporal dead zone. There the table is a `var`,
    // which is hoisted, and the first call to read it assigns it. Written into the call instead, it
    // was built again on every one, and the identity `cvaJoin` keys what it joins by was never the
    // same twice.
    return tablesAt === undefined ? `(${name} || (${name} = ${table}))` : name
  }
  /**
   * The helper a compiled lookup calls, and the import that adds it: `cvaJoin` for segments, and
   * `cvaMap` for the rest. `cvaMap` joins segments as well, and is called for them instead where
   * the module binds `cvaJoin` itself, at module scope or in a scope around the call.
   */
  const lookupHelper = (
    compiled: ReturnType<DynamicStyleMap['compile']>,
    candidate: Candidate,
  ): { name: string; insert?: HelperInsert } => {
    const map = { name: candidate.mapHelperName ?? RECIPE_MAP_HELPER, insert: candidate.insert }
    if (!compiled.segmented) return map
    return ensureRecipeHelperImport(RECIPE_JOIN_HELPER, analysis, candidate.call.shadowedHelpers) ?? map
  }
  /**
   * `token.value()` calls whose token holds what no literal stands in for, neither a string nor a
   * finite number. Not candidates, since nothing is written for one: a style compiled around it takes
   * it with it, and where nothing does, it stays and is reported.
   */
  const unwritableTokens: Array<{ name: string; start: number; end: number }> = []
  const seenRanges = new Set<string>()
  const recipeDefinitions: Array<{ name: string; factory: string; start: number; end: number }> = []

  /**
   * What `allocate` found that no rule can be written for — a key that is neither a property nor a
   * condition, or an empty value — when that is why it threw. Anything else it throws is not this
   * call's to report.
   */
  const unwritableIn = (allocate: () => unknown) => {
    try {
      allocate()
    } catch (error) {
      if (error instanceof UnwritableStyleError) return error
      throw error
    }
    return undefined
  }

  const reportUnwritable = (name: string, start: number, end: number, error: UnwritableStyleError) => {
    skipped.push({ name, reason: error.reason, start, end, detail: error.message })
  }

  /**
   * What composing reports rather than throws: a key that is no condition, or a style written in a
   * form the compiler refuses — `{colors.red.300}` for `token(colors.red.300)` — which a `BambooError`
   * says, as it says it where the `css()` is compiled alone. Anything else is a fault of the fold's.
   */
  const reportable = (error: unknown): error is UnwritableStyleError | BambooError =>
    error instanceof UnwritableStyleError || error instanceof BambooError

  const failureIn = (allocate: () => unknown) => {
    try {
      allocate()
    } catch (error) {
      if (reportable(error)) return error
      throw error
    }
    return undefined
  }

  const reportFailure = (name: string, start: number, end: number, error: UnwritableStyleError | BambooError) => {
    if (error instanceof UnwritableStyleError) reportUnwritable(name, start, end, error)
    else skipped.push({ name, reason: 'dynamic', start, end, ...styleErrorDetail(error) })
  }

  /** The native decision, each path's arguments composed as `css(a, b)` merges them. */
  const composeChoice = (tree: NativeChoice): ChoiceTree =>
    'styles' in tree
      ? { styles: styleCompiler.compose(...tree.styles) }
      : { test: tree.test, then: composeChoice(tree.then), otherwise: composeChoice(tree.otherwise) }

  /** The class string of each path through `tree`, which throws where one has a key that is not a condition. */
  const choiceClassNames = (tree: ChoiceTree): string[] =>
    'styles' in tree
      ? [styleCompiler.className(tree.styles)]
      : [...choiceClassNames(tree.then), ...choiceClassNames(tree.otherwise)]

  /**
   * Whether copying the condition at `span` would copy something the fold rewrites or counts on
   * rewriting: a call it compiles, or a read of a binding a compiled template reaches through
   * `$setup`. The analysis has already declined a condition reading a Bamboo binding or a recipe.
   */
  const copiesCompiledCode = (span: FoldSpan) => {
    const within = (inner: FoldSpan) => inner.start >= span.start && inner.end <= span.end
    return (
      analysis.calls.some((other) => !other.notImported && within(other.span)) ||
      analysis.vueExposures.some((exposure) => exposure.reads.some(within))
    )
  }

  /**
   * Report what no rule can be written for, found composing `parts` in `composition`, by the parts
   * it is written in.
   *
   * Composing is where the key surfaces, but a `cx()` is rarely where it is written. Each part that
   * holds one on its own reports it and is not emitted; the composition reports it only when none
   * does. That is a fallback: the one case known to reach it, a mixin written out only once its part
   * was no longer alone, is now written out alone too. Run only once composing has thrown, so naming
   * the parts again costs nothing on the way to a successful build.
   */
  const reportComposing = (
    composition: { name: string; start: number; end: number },
    parts: Candidate[],
    error: UnwritableStyleError | BambooError,
  ) => {
    let reported = false
    const blame = (part: Candidate, name: () => unknown) => {
      const failure = failureIn(name)
      if (!failure) return
      reportFailure(part.name, part.start, part.end, failure)
      part.failed = true
      reported = true
    }
    for (const part of parts) {
      // A lookup is its entries, each a `css()` of its own: one reports there, and once.
      if (part.entries) {
        for (const entry of part.entries) blame(entry, () => styleCompiler.className(entry.styleSet ?? {}))
        continue
      }
      blame(part, () => {
        if (part.styleMap) return part.styleMap.compile()
        if (part.styleChoice) return choiceClassNames(part.styleChoice.tree)
        return styleCompiler.className(part.styleSet ?? {})
      })
    }
    if (!reported) reportFailure(composition.name, composition.start, composition.end, error)
  }

  /**
   * Each recipe's lowering for the elements written out, by what a call selects, which names no
   * position: an element selects its component's recipe as every other element of it does. Nothing
   * changes one once made. A call the module writes is lowered once anyway, and goes without.
   */
  const lowerings = new Map<RecipeEntry | undefined, Map<string, ReturnType<typeof lowerRecipeCall>>>()
  const lowerInline = (call: FoldCall, entry: RecipeEntry | undefined, slot: string | undefined) => {
    const key = JSON.stringify([call.argumentCount, call.selection ?? null, slot ?? null])
    let known = lowerings.get(entry)
    if (!known) lowerings.set(entry, (known = new Map()))
    let lowered = known.get(key)
    if (!lowered) known.set(key, (lowered = lowerRecipeCall(call, entry, styleCompiler, slot, maxRecipeStates)))
    return lowered
  }
  /**
   * A recipe call lowered: the candidate writing it, or nothing where it is left as written. `report`
   * where it is a call the module writes, whose reasons for being left are said. A call of an element
   * written out where it is used (`FoldInline.recipes`) is composed into that element's class or not
   * at all, and has nothing to say.
   */
  const lowerRecipe = (call: FoldCall, report: boolean): Candidate | undefined => {
    const { kind, name } = call
    const start = call.span.start
    const end = call.span.end
    const skip = (entry: SkippedCall) => {
      if (report) skipped.push(entry)
    }
    // `recipe.raw()` returns style data, not the selected class value. It is a live
    // runtime API and cannot be mistaken for an invocation of the recipe itself.
    //
    // Only a config recipe is reported here. An inline recipe's binding is erased once its
    // calls compile, so a `.raw` read of one is a read of a value that no longer exists —
    // the binding report below names it as that, and a `raw-call` range here would hide it.
    if (call.raw) {
      if (kind === 'recipe') skip({ name, reason: 'raw-call', start, end })
      return undefined
    }

    if (kind === 'recipe' && !recipeConfigs.has(name)) {
      // Config recipes expose the same finite variant map as inline declarations. Their
      // configured class name is metadata only; selected authored styles resolve through the
      // shared StyleSet compiler below.
      const config = ctx.recipes.getConfig(name) as RecipeConfig | undefined
      if (config) {
        recipeConfigs.set(name, { config })
      }
    }

    const entry = recipeConfigs.get(name)
    const declaredSlots = slotsOf(entry?.config)
    const slot = call.slot !== undefined && declaredSlots.includes(call.slot) ? call.slot : undefined
    const replaceEnd = slot !== undefined ? (call.slotEnd ?? end) : end

    let lowered: ReturnType<typeof lowerRecipeCall>
    try {
      lowered = report
        ? lowerRecipeCall(call, entry, styleCompiler, slot, maxRecipeStates)
        : lowerInline(call, entry, slot)
    } catch (error) {
      if (!(error instanceof UnwritableStyleError)) throw error
      if (report) reportUnwritable(name, start, end, error)
      return { call, name, start, end: replaceEnd, failed: true }
    }
    const helperFor = (helper: typeof RECIPE_MAP_HELPER) =>
      ensureRecipeHelperImport(helper, analysis, call.shadowedHelpers)
    const foreign = entry && entry !== AMBIGUOUS ? entry.dependencies : undefined

    if (lowered.kind === 'dynamic-style') {
      const helper = helperFor(RECIPE_MAP_HELPER)
      if (helper) {
        return {
          call,
          name,
          start,
          end: replaceEnd,
          className: '',
          classNames: [],
          styleMap: lowered.map,
          mapHelperName: helper.name,
          insert: helper.insert,
          outputKind: lowered.map.outputKind === 'slots' ? 'slots' : undefined,
          foreign,
        }
      }
      skip({ name, reason: 'recipe-call', start, end })
      return undefined
    }

    if (lowered.kind === 'slots') {
      const helper = lowered.helper ? helperFor(lowered.helper) : undefined
      if (!lowered.helper || helper) {
        const replacement =
          lowered.helper && helper && helper.name !== lowered.helper
            ? lowered.expression.replaceAll(`${lowered.helper}(`, `${helper.name}(`)
            : lowered.expression
        return {
          call,
          name,
          start,
          end: replaceEnd,
          replacement,
          className: '',
          classNames: lowered.classNames,
          insert: helper?.insert,
          outputKind: 'slots',
          foreign,
        }
      }
      skip({ name, reason: 'recipe-call', start, end })
      return undefined
    }

    if (lowered.kind === 'class') {
      // As a compound, registered with `cx` unless only an element reads it. One an element written
      // out composes is never written as it is.
      const className =
        report && !call.once
          ? compound(lowered.className, undefined, !(slot === undefined && finalCall(call.span)))
          : lowered.className
      return {
        call,
        name,
        start,
        end: replaceEnd,
        replacement: JSON.stringify(className),
        className,
        classNames: className.split(' ').filter(Boolean),
        styleSet: lowered.styles,
        foreign,
      }
    }

    skip({
      name,
      reason: 'recipe-call',
      start,
      end,
      ...(lowered.kind === 'decline' && lowered.detail && { detail: lowered.detail }),
    })
    return undefined
  }

  for (const call of analysis.calls) {
    const { kind } = call
    const name = kind === 'tokenValue' ? 'token' : call.name
    const start = call.span.start
    const end = call.span.end

    // Recipe factories are a compile-time declaration form. Once the config has been
    // extracted, the executable factory and its style object have no runtime meaning.
    if (kind === 'cva' || kind === 'sva') {
      const entry = call.binding ? recipeConfigs.get(call.binding) : undefined
      if (call.binding && entry && entry !== AMBIGUOUS) {
        recipeDefinitions.push({ name: call.binding, factory: name, start, end })
      }
      continue
    }

    if (kind === 'cx') continue

    if (call.notImported) {
      skipped.push({ name, reason: 'not-imported', start, end })
      continue
    }

    // `token()` resolves to a CSS value rather than a class, so it takes its own path.
    // `token.value()` shares it: every guard is the same question, and only the end differs.
    if (kind === 'token' || kind === 'tokenValue') {
      const rangeKey = `${start}:${end}`
      if (seenRanges.has(rangeKey)) continue
      seenRanges.add(rangeKey)

      const wantsValue = kind === 'tokenValue'
      // The reference side accepts two spellings: a bare callee, and `ns.token(path)`. Any
      // other member named there is a method of somebody's object, not ours.
      if (!wantsValue && call.calleeProperty !== undefined) {
        skipped.push({ name, reason: 'unsupported-kind', start, end })
        continue
      }

      // The path has to be one resolved literal: `exact` covers the first argument, which a
      // conditional would have left undecided, and nothing else. Later entries in `data` are
      // the trailing arguments, judged below by what they are rather than what they evaluate to.
      if (!call.exact || typeof call.data[0] !== 'string') {
        skipped.push({ name, reason: 'dynamic', start, end, ...dynamicReason(call) })
        continue
      }

      // Everything after the path is dead once the token resolves, but only inert literal
      // arguments are provably free to delete.
      if (!call.trailingArgumentsInert) {
        skipped.push({ name, reason: 'dynamic', start, end })
        continue
      }

      const path = call.data[0] as string
      const value = wantsValue ? runtimeTokenValue(path) : runtimeToken(path)
      if (value === undefined) {
        const unresolved = ctx.utility.unresolvedTokenCall(wantsValue ? 'token.value' : 'token', path)
        // Tested or defaulted, `token(path) ?? '#fff'`, a path naming no token is a case its
        // author handled: the runtime returns `undefined` for it, and so does the compiled call.
        if (unresolved && call.guarded) {
          candidates.push({ call, name, start, end, missing: true })
          continue
        }
        // A `token.value()` whose token holds what no literal stands in for names one. Inside a
        // style that compiles, it goes with the style, whose value the analysis read; only where
        // nothing replaces it does it stay, and is reported.
        if (!unresolved) {
          unwritableTokens.push({ name, start, end })
          continue
        }
        // A path naming no token, in the build's own words for it — without what the call
        // returns, which nothing here reads.
        skipped.push({
          name,
          reason: 'unresolved-token',
          start,
          end,
          detail: ctx.utility.explainUnresolvedTokenCall(unresolved, { consequence: false }),
        })
        continue
      }

      candidates.push({ call, name, start, end, value })
      continue
    }

    // `keyframes()` returns the name of its block, which the analysis computed from the stops by
    // the same function that named the block the stylesheet writes.
    if (kind === 'keyframes') {
      const rangeKey = `${start}:${end}`
      if (seenRanges.has(rangeKey)) continue
      seenRanges.add(rangeKey)

      if (call.calleeProperty !== undefined) {
        skipped.push({ name, reason: 'unsupported-kind', start, end })
        continue
      }

      if (call.value === undefined) {
        skipped.push({
          name,
          reason: 'dynamic',
          start,
          end,
          ...(call.refusal
            ? { refusal: call.refusal }
            : {
                detail: 'the name it returns is a hash of its stops, so they have to be known at build time',
                ...(call.unknown && { unknown: call.unknown }),
              }),
        })
        continue
      }

      candidates.push({ call, name, start, end, value: call.value })
      continue
    }

    if (kind === 'cva-call' || kind === 'recipe') {
      const rangeKey = `${start}:${end}`
      if (seenRanges.has(rangeKey)) continue
      seenRanges.add(rangeKey)
      const candidate = lowerRecipe(call, true)
      if (candidate) candidates.push(candidate)
      continue
    }

    // `css`, `pattern`, `viewTransition`.
    const rangeKey = `${start}:${end}`
    if (seenRanges.has(rangeKey)) continue
    seenRanges.add(rangeKey)

    if (call.raw) {
      skipped.push({ name, reason: 'raw-call', start, end })
      continue
    }

    // Its tests are copied into what the call compiles to, so a call inside one, compiled on its
    // own, would be copied as it was written.
    if (call.styleChoice) {
      const copied = call.styleChoice.tests.find(copiesCompiledCode)
      if (copied) {
        skipped.push({
          name,
          reason: 'dynamic',
          start,
          end,
          detail: `the test \`${excerptOf(code.slice(copied.start, copied.end))}\` holds a call the compiler compiles on its own, which a copy of the test would leave as written`,
        })
        continue
      }
      candidates.push({
        call,
        name,
        start,
        end,
        styleChoice: {
          tests: call.styleChoice.tests,
          conditions: call.styleChoice.conditions,
          tree: composeChoice(JSON.parse(call.styleChoice.tree) as NativeChoice),
        },
      })
      continue
    }

    if (!call.exact || !hasStyles(call.data)) {
      skipped.push({ name, reason: 'dynamic', start, end, ...dynamicReason(call) })
      continue
    }

    candidates.push({ call, name, start, end })
  }

  /**
   * Resolve every fully static candidate to symbolic declarations before allocating a class.
   * An enclosing `cx()` needs the declarations of its arguments so it can discard overridden
   * values before any string exists.
   */
  for (const candidate of candidates) {
    if (
      candidate.styleSet ||
      candidate.styleChoice ||
      candidate.value !== undefined ||
      candidate.missing ||
      candidate.replacement ||
      candidate.styleMap
    ) {
      continue
    }
    if (candidate.failed) continue

    const { call } = candidate
    const data = call.data as Dict[]
    if (call.kind === 'css') {
      candidate.styleSet = styleCompiler.compose(...data)
      continue
    }

    if (call.kind === 'pattern') {
      candidate.styleSet = styleCompiler.compose(...data.map((entry) => ctx.patterns.transform(call.name, entry)))
      continue
    }

    if (call.kind === 'viewTransition') {
      const semantic = viewTransitionClassName(data[0], ctx.utility.prefix)
      candidate.className = styleCompiler.allocateClassString(semantic)
      candidate.classNames = [candidate.className]
      candidate.replacement = JSON.stringify(candidate.className)
    }
  }

  // Semantic `cx()`: compose every analyzable argument's declarations before allocating.
  const byRange = new Map(candidates.map((candidate) => [`${candidate.start}:${candidate.end}`, candidate]))

  /**
   * A style binding another module declares, by the name this one imports it as: its declarations,
   * composed once however many `cx()` calls name it, and the modules they were read from. Absent
   * where its data holds no styles.
   */
  const importedStyleSets = new Map<string, { styleSet: Dict; dependencies: string[] } | undefined>()
  const importedStyleSet = (local: string) => {
    if (importedStyleSets.has(local)) return importedStyleSets.get(local)
    const style = analysis.importedStyles.find((entry) => entry.local === local)
    const resolved =
      style && hasStyles(style.data)
        ? {
            styleSet: styleCompiler.compose(
              ...(style.kind === 'pattern'
                ? style.data.map((entry) => ctx.patterns.transform(style.callee, entry))
                : style.data),
            ),
            dependencies: style.dependencies,
          }
        : undefined
    importedStyleSets.set(local, resolved)
    return resolved
  }

  /**
   * Where the bindings a runtime `cx()` join reads are compiled, and what to.
   *
   * A binding is compiled where it is declared, which the call's span does not hold, so each is
   * read for itself — those an unreadable argument holds as well, since they reach the element
   * all the same. One declared here is the span of its declaration, compiled in this module; one
   * imported is compiled where it is declared, to the atoms its style set gives here.
   */
  const bindingReads = (args: readonly FoldCxArgument[]) => {
    const spans: FoldSpan[] = []
    const atoms = new Set<string>()
    const read = (arg: FoldCxArgument) => {
      if (arg.kind === 'array' || arg.kind === 'when' || arg.kind === 'choose') {
        for (const element of arg.elements ?? []) read(element)
        return
      }
      if (arg.lookup) spans.push(...arg.lookup)
      if (arg.kind !== 'binding') return
      const imported = arg.binding === undefined ? undefined : importedStyleSet(arg.binding)
      if (!imported) {
        if (arg.definition) spans.push(arg.definition)
        return
      }
      try {
        const names = styleCompiler.className(imported.styleSet).split(' ').filter(Boolean)
        for (const name of names) atoms.add(name)
        // The compound the module declaring it writes for it, which is what the join is handed.
        const own = names.filter((name) => compoundable(name))
        const written = options.compoundClasses && own.length > 1 ? nameCompound(own.sort()) : undefined
        if (written) atoms.add(written)
      } catch {
        // The module declaring it reports why it cannot be written, and writes no atom for it.
      }
    }
    for (const arg of args) read(arg)
    return { spans, atoms }
  }

  /**
   * A `cx()` call composed: the candidate writing it, or nothing where it is left as written.
   *
   * `inline` for the class of an element whose component is written out (`FoldInline`): a call at a
   * span past the end of the module, whose conditions are the texts the analysis gives with it, and
   * whose runtime join calls the `cx` named, which the module imports for it.
   */
  const compileCx = (
    call: FoldCall,
    inline?: { callee: string; tests: ReadonlyMap<string, string> },
    /** Whether a style object's lookup composes, as a product; off, it is an argument it cannot read. */
    lookups = true,
  ): Candidate | undefined => {
    const outer = atomsOnly
    atomsOnly = call.once === true
    try {
      return compileCxWith(call, inline, lookups)
    } finally {
      atomsOnly = outer
    }
  }
  const compileCxWith = (
    call: FoldCall,
    inline: { callee: string; tests: ReadonlyMap<string, string> } | undefined,
    lookups: boolean,
  ): Candidate | undefined => {
    const emitted: Candidate[] = []

    /** What each condition the arguments hold asks, by the index each argument names. */
    const conditions = call.conditions === undefined ? [] : (JSON.parse(call.conditions) as FoldCondition[])
    const matched: Candidate[] = []
    const items: CxItem<Candidate>[] = []
    const dynamic: Candidate[] = []
    const constantCandidates: Candidate[] = []
    const tests: FoldSpan[] = []
    let holdsFailure = false
    /** The classes among the arguments written as strings, passed through as they are. */
    const literalClasses = () =>
      flattenCxItems(items)
        .flatMap((part) => (part.kind === 'class' && !part.candidate ? part.value.split(' ') : []))
        .filter(Boolean)

    const take = (arg: FoldCxArgument, into: CxItem<Candidate>[]): boolean => {
      // A module-scope binding of a style call: here, the call itself, which is a candidate like
      // any other; elsewhere, its declarations, which the analysis evaluated where they are written.
      if (arg.kind === 'binding') {
        let candidate = arg.definition ? byRange.get(`${arg.definition.start}:${arg.definition.end}`) : undefined
        const imported = arg.binding === undefined ? undefined : importedStyleSet(arg.binding)
        if (imported && arg.binding !== undefined) {
          candidate = {
            call,
            name: arg.binding,
            start: arg.span.start,
            end: arg.span.end,
            styleSet: imported.styleSet,
            foreign: imported.dependencies,
            imports: [arg.binding],
          }
        }
        if (candidate?.failed) {
          holdsFailure = true
          return false
        }
        if (!candidate?.styleSet) return false
        matched.push(candidate)
        into.push({ kind: 'style', candidate })
        return true
      }
      // `test && value` and `test ? a : b`: each answer is a list of its own, and the call is
      // compiled once per combination of answers.
      if (arg.kind === 'when' || arg.kind === 'choose') {
        const [consequent, alternate] = arg.elements ?? []
        if (!arg.test || !consequent || copiesCompiledCode(arg.test)) return false
        const then: CxItem<Candidate>[] = []
        const otherwise: CxItem<Candidate>[] = []
        if (!take(consequent, then) || (alternate && !take(alternate, otherwise))) return false
        tests.push(arg.test)
        const condition = arg.condition === undefined ? undefined : conditions[arg.condition]
        into.push({ kind: 'branch', test: arg.test, condition, then, otherwise })
        return true
      }
      if (lookups && arg.lookup && !arg.readsBamboo && !copiesCompiledCode(arg.span)) {
        const lookup: Dict[] = []
        const entries: Candidate[] = []
        for (const definition of arg.lookup) {
          const entry = byRange.get(`${definition.start}:${definition.end}`)
          if (entry?.failed) {
            holdsFailure = true
            return false
          }
          if (!entry?.styleSet) return false
          lookup.push(entry.styleSet)
          entries.push(entry)
        }
        const candidate = { call, name: 'lookup', ...arg.span, lookup, entries }
        dynamic.push(candidate)
        into.push({ kind: 'dynamic', candidate })
        return true
      }
      const candidate = byRange.get(`${arg.span.start}:${arg.span.end}`)
      if (candidate?.failed) {
        holdsFailure = true
        return false
      }
      if (candidate?.styleMap?.outputKind === 'class') {
        dynamic.push(candidate)
        into.push({ kind: 'dynamic', candidate })
        return true
      }
      if (candidate?.styleSet) {
        matched.push(candidate)
        into.push({ kind: 'style', candidate })
        return true
      }
      if (candidate?.styleChoice) {
        const choice = candidate.styleChoice
        // Absent, each test is one that could run something, and decides nothing.
        const asked = choice.conditions === undefined ? [] : (JSON.parse(choice.conditions) as FoldCondition[])
        matched.push(candidate)
        tests.push(...choice.tests)
        const branch = (tree: ChoiceTree): CxItem<Candidate> =>
          'styles' in tree
            ? { kind: 'style', candidate: { ...candidate, styleSet: tree.styles } }
            : {
                kind: 'branch',
                test: choice.tests[tree.test]!,
                condition: asked[tree.test],
                then: [branch(tree.then)],
                otherwise: [branch(tree.otherwise)],
              }
        into.push(branch(choice.tree))
        return true
      }
      if (candidate?.call.kind === 'viewTransition' && candidate.replacement && candidate.className) {
        constantCandidates.push(candidate)
        into.push({ kind: 'class', value: candidate.className, candidate })
        return true
      }
      if (arg.kind === 'string') {
        into.push({ kind: 'class', value: arg.value ?? '' })
        return true
      }
      if (arg.kind === 'array') {
        if (!arg.elements) return false
        for (const element of arg.elements) if (!take(element, into)) return false
        return true
      }
      // Values the runtime `cx` ignores and whose evaluation is inert.
      return arg.kind === 'ignored'
    }

    /** Arguments the fold cannot read — a `className` forwarded from props, usually — by position. */
    const opaque: Array<{ index: number; arg: FoldCxArgument }> = []
    /** Where each argument the fold reads stands, and how many conditions it holds. */
    const read: Array<{ index: number; tests: number }> = []

    for (const [index, arg] of call.cxArguments.entries()) {
      const marks = [items.length, matched.length, dynamic.length, constantCandidates.length, tests.length] as const
      if (take(arg, items)) {
        read.push({ index, tests: tests.length - marks[4] })
        continue
      }
      // An argument reported already says what is wrong; the composition has nothing to add.
      if (holdsFailure) break
      // What the argument contributed before it turned out unreadable goes with it.
      items.length = marks[0]
      matched.length = marks[1]
      dynamic.length = marks[2]
      constantCandidates.length = marks[3]
      tests.length = marks[4]
      opaque.push({ index, arg })
    }
    if (holdsFailure) return emitted[0]

    const testSource = (span: FoldSpan) =>
      inline?.tests.get(`${span.start}:${span.end}`) ?? code.slice(span.start, span.end)

    /**
     * The call in segments, where it splits into more than one: its constant classes and each group's
     * answers, a table declared once for the module, read by `cxJoin` with the selection the groups'
     * ternaries add up to. Absent where it does not split, or `cxJoin` cannot be imported here.
     *
     * The table holds what `cxJoin` has joined too, so it is declared, never shared between modules:
     * written into the call where a statement comes before the first import, it is still built once.
     */
    const segmented = (register: boolean): ComposedCx | undefined => {
      const factored = factorCx(items, styleCompiler, testSource)
      if (!factored) return undefined
      // One group and nothing constant is the whole call: its answers are the strings written out whole.
      if (factored.groups.length === 1 && !factored.constant) return undefined
      // `cxJoin` joins the segments as text, so each can be a compound of its own: one per answer
      // rather than one per combination of answers.
      factored.constant = compound(factored.constant, undefined, register)
      for (const group of factored.groups)
        group.leaves = group.leaves.map((leaf) => compound(leaf, undefined, register))
      const helper = ensureRecipeHelperImport(CX_JOIN_HELPER, analysis, call.shadowedHelpers)
      if (!helper) return undefined
      const classNames = [factored.constant, ...factored.groups.flatMap((group) => group.leaves)].filter(Boolean)
      // Every condition chooses nothing: the classes they all give.
      if (factored.groups.length === 0) return { written: JSON.stringify(factored.constant), classNames }
      let base = 1
      const terms: string[] = []
      for (const group of factored.groups) {
        const answer = LITERAL_LEAF.test(group.source) ? group.source : `(${group.source})`
        terms.push(base === 1 ? answer : `${base} * ${answer}`)
        base *= group.leaves.length
      }
      if (base > Number.MAX_SAFE_INTEGER) return undefined
      // First the strings `cxJoin` joins, which it keeps in the table by selection.
      const table = JSON.stringify([
        [],
        ...(factored.constant ? [factored.constant] : []),
        ...factored.groups.map((group) => group.leaves),
      ])
      // No one string holds what reaches the element together, so the call says it: the constant
      // classes with each answer, and each answer with every answer of another group. Two answers of
      // one group never meet.
      const together: string[] = []
      for (const [index, group] of factored.groups.entries()) {
        for (const leaf of group.leaves) {
          if (!leaf) continue
          if (factored.constant) together.push(`${factored.constant} ${leaf}`)
          for (const other of factored.groups.slice(index + 1)) {
            for (const answer of other.leaves) if (answer) together.push(`${leaf} ${answer}`)
          }
        }
      }
      const tables: string[] = []
      return {
        written: `${helper.name}(${tableRef(tables)(table)}, ${terms.join(' + ')})`,
        classNames,
        insert: helper.insert,
        tables,
        together,
      }
    }

    /**
     * Every argument the fold reads, composed: a class string, a ternary choosing one per combination
     * of answers, or, past `MAX_CX_COMBINATIONS`, segments. `over` where it does not split into groups
     * each within it. Absent where composing found a key that is not a condition, which is reported by
     * the arguments that hold it.
     *
     * Only past it, though segments are smaller from four independent conditions on: gzip takes the
     * strings written out whole down to about what segments are, `cxJoin` is 211 bytes gzipped more
     * on the page, and a call reading it took 6.2ns where the ternary took 4.5. On the css-in-js
     * benchmark's client bundle, its one call of twelve combinations in segments was 1,245 bytes
     * smaller and 97 gzipped bytes larger. Past the limit the call was the runtime join.
     */
    const compose = (register: boolean): ComposedCx | 'over' | undefined => {
      const compounding = Boolean(options.compoundClasses)
      const classNames = new Set<string>()
      /**
       * Compounded, each combination is written first as a placeholder naming its string, for
       * what every combination shares to be known before any is written.
       */
      const leaves: string[] = []
      const placeholder = compounding ? unspelledName(code, '__bambooLeaf') : ''
      const leaf = (parts: CxPart<Candidate>[]) => {
        const className = composeCxParts(parts, styleCompiler)
        if (compounding) return `"${placeholder}${leaves.push(className) - 1}"`
        for (const name of className.split(' ')) if (name) classNames.add(name)
        return JSON.stringify(className)
      }
      const finish = (written: string): ComposedCx => {
        if (!compounding) return { written, classNames: [...classNames] }
        const compounded = compoundLeaves(leaves, new Set(literalClasses()), register)
        for (const className of compounded) for (const name of className.split(' ')) if (name) classNames.add(name)
        return {
          written: written.replace(new RegExp(`"${placeholder}(\\d+)"`, 'g'), (_, index: string) =>
            JSON.stringify(compounded[Number(index)]),
          ),
          classNames: [...classNames],
        }
      }
      try {
        if (tests.length === 0) return finish(leaf(flattenCxItems(items)))
        if (countCxCombinations(items, MAX_CX_COMBINATIONS) > MAX_CX_COMBINATIONS) {
          return segmented(register) ?? 'over'
        }
        return finish(writeCxBranches(items, leaf, testSource))
      } catch (error) {
        if (!reportable(error)) throw error
        reportComposing({ name: 'cx', start: call.span.start, end: call.span.end }, matched, error)
        return undefined
      }
    }

    const composesBamboo = matched.length > 0 || constantCandidates.length > 0

    // Arguments it cannot read stay a runtime join, beside one argument composing all the others.
    /**
     * Whether the argument at `index`, one the fold cannot read, stands between two it composes. The
     * runtime `cx` lets a later class override an earlier one, and what the fold composes is written
     * in one place: so a style after a class passed in would be written before it, and the class
     * passed in would win where the style did.
     */
    const composedAround = (index: number) => {
      const styled = read.filter((entry) => {
        const kind = call.cxArguments[entry.index]!.kind
        return kind !== 'string' && kind !== 'ignored'
      })
      return styled.length > 0 && styled[0]!.index < index && index < styled.at(-1)!.index
    }

    // The conditions are asked where the first of them stood, so every argument still runs in the
    // order it was written: none the fold cannot read may stand between two conditions, and each is
    // copied as written, which nothing compiled or counted on being compiled may be inside.
    if (opaque.length > 0) {
      const testing = read.filter((entry) => entry.tests > 0)
      const firstTest = testing[0]?.index ?? -1
      const lastTest = testing.at(-1)?.index ?? -1
      const written = call.cxArguments.map((arg) => arg.written)
      const runsOnlyReads = opaque.every(({ index, arg }) => {
        const span = written[index]!
        return (
          !arg.readsBamboo &&
          !copiesCompiledCode(span) &&
          (index < firstTest || index > lastTest) &&
          !composedAround(index)
        )
      })
      const partial =
        dynamic.length === 0 &&
        composesBamboo &&
        // One style composed with nothing is the class it already was, unless composing it is what
        // writes a component out.
        (inline !== undefined || tests.length > 0 || flattenCxItems(items).length > 1) &&
        written.every(Boolean) &&
        runsOnlyReads
      // Joined at runtime with what it cannot read, so registered with `cx`.
      const composed = partial ? compose(true) : 'over'
      if (composed !== 'over') {
        if (!composed) return emitted[0]
        const position = testing[0]?.index ?? read[0]!.index
        const runtime = new Set(opaque.map(({ index }) => index))
        const args = written.flatMap((span, index) => {
          if (!runtime.has(index)) return index === position ? [composed.written] : []
          // What an element passes is an expression of its own, which may be a sequence.
          const text = code.slice(span!.start, span!.end)
          return [inline ? `(${text})` : text]
        })
        emitted.push({
          call,
          name: 'cx',
          // The arguments only: the call stays, spelled as it was — an alias, a namespace member or
          // a compiled template's `$setup.cx` included.
          start: written[0]!.start,
          end: written.at(-1)!.end,
          replacement: args.join(', '),
          className: '',
          classNames: composed.classNames,
          literalClassNames: literalClasses(),
          insert: composed.insert,
          tables: composed.tables,
          foreign: matched.flatMap((candidate) => candidate.foreign ?? []),
          imports: matched.flatMap((candidate) => candidate.imports ?? []),
          runtimeArguments: opaque.map(({ index }) => written[index]!),
        })
        for (const pair of composed.together ?? []) runtimeJoins.push({ spans: [], atoms: new Set(pair.split(' ')) })
        // The composed atoms are written into the call, beside the classes it still joins.
        joinSpans.push(call.span)
        return emitted[0]
      }
    }

    const parts = flattenCxItems(items)
    const styleParts = parts.filter(
      (part): part is { kind: 'style' | 'dynamic'; candidate: Candidate } => part.kind !== 'class',
    )
    /** The one recipe lookup among the arguments, with the styles around it composed in. */
    const compileLookup = (): ReturnType<DynamicStyleMap['compile']> | undefined => {
      const dynamicIndex = styleParts.findIndex((part) => part.kind === 'dynamic')
      const before = styleParts
        .slice(0, dynamicIndex)
        .filter((part) => part.kind === 'style')
        .map((part) => part.candidate.styleSet!)
      const after = styleParts
        .slice(dynamicIndex + 1)
        .filter((part) => part.kind === 'style')
        .map((part) => part.candidate.styleSet!)
      try {
        return dynamic[0]!.styleMap!.compile(before, after)
      } catch (error) {
        if (!reportable(error)) throw error
        reportComposing(
          { name: 'cx', start: call.span.start, end: call.span.end },
          styleParts.map((part) => part.candidate),
          error,
        )
        return undefined
      }
    }

    // A single recipe with static neighbours has its own, more compact lowering below.
    const needsProduct = dynamic.length > 1 || dynamic[0]?.lookup !== undefined
    if (
      needsProduct &&
      options.compoundClasses &&
      !opaque.length &&
      !tests.length &&
      styleParts.length === parts.length &&
      styleParts.length > 1 &&
      // Written out, the component's selectors come first, where the element's ran before them: the
      // product would coerce them in the other order, which an object key's `toString` can observe.
      (inline === undefined || dynamic.length < 2)
    ) {
      const tables: string[] = []
      const ref = tableRef(tables)
      const helper = dynamic.find((candidate) => candidate.styleMap)
      try {
        const joined = composeLookups(
          styleParts.map(({ candidate }) => candidate),
          styleCompiler,
          maxRecipeStates,
          (classes) => compound(classes),
          (leaves) => compoundLeaves(leaves, undefined, !finalCall(call.span)),
          (candidate) => code.slice(candidate.start, candidate.end),
          ref,
        )
        if (joined) {
          for (const candidate of dynamic) candidate.subsumed = true
          return {
            call,
            name: 'cx',
            ...call.span,
            className: '',
            classNames: joined.classNames,
            replacement: call.statementStart && tablesAt === undefined ? `void 0, ${joined.source}` : joined.source,
            tables,
            insert: helper?.insert,
            foreign: styleParts.flatMap(({ candidate }) => candidate.foreign ?? []),
            imports: styleParts.flatMap(({ candidate }) => candidate.imports ?? []),
          }
        }
      } catch (error) {
        if (!reportable(error)) throw error
        reportComposing(
          { name: 'cx', ...call.span },
          styleParts.map(({ candidate }) => candidate),
          error,
        )
        return undefined
      }
    }

    // A style object's lookup no product writes is what it was before lookups composed: an argument
    // the fold cannot read, which the others are composed around, or an element is written out with.
    if (lookups && dynamic.some((candidate) => candidate.lookup)) return compileCx(call, inline, false)

    // Opaque classes, combinations beyond the budget and conditional lookups stay runtime joins.
    if (opaque.length > 0 || needsProduct || (dynamic.length > 0 && tests.length > 0)) {
      const composesStyleSet = (arg: FoldCxArgument): boolean => {
        if (arg.kind === 'binding' || arg.lookup) return true
        const candidate = byRange.get(`${arg.span.start}:${arg.span.end}`)
        if (
          candidate?.styleSet ||
          candidate?.styleChoice ||
          candidate?.styleMap?.outputKind === 'class' ||
          candidate?.replacement
        )
          return true
        return (
          (arg.kind === 'array' || arg.kind === 'when' || arg.kind === 'choose') &&
          (arg.elements ?? []).some(composesStyleSet)
        )
      }
      const mixed = opaque.length > 0 && call.cxArguments.some(composesStyleSet)
      skipped.push({
        name: 'cx',
        reason: mixed ? 'opaque-composition' : 'dynamic',
        start: call.span.start,
        end: call.span.end,
      })
      if (mixed) {
        // Every call inside is compiled on its own and joined as it is, with a class nothing here
        // can see.
        const reads = bindingReads(call.cxArguments)
        joinSpans.push(call.span, ...reads.spans)
        for (const name of reads.atoms) joinedBindings.add(name)
      } else if (opaque.length === 0) {
        // Joined as they are, every one of them compiled here.
        const reads = bindingReads(call.cxArguments)
        runtimeJoins.push({ spans: [call.span, ...reads.spans], atoms: reads.atoms })
      }
      return emitted[0]
    }

    // Conditions: one complete composition per combination of answers, chosen by a ternary that
    // asks each condition where and in the order the arguments did.
    if (tests.length > 0) {
      // Classes passed through as written and nothing of Bamboo's: the join is somebody else's.
      const composed = composesBamboo ? compose(!finalCall(call.span)) : 'over'
      if (composed === 'over') {
        skipped.push({ name: 'cx', reason: 'dynamic', start: call.span.start, end: call.span.end })
        // More combinations than are written out: the arguments are joined as they are, by the runtime `cx`.
        if (composesBamboo) {
          const reads = bindingReads(call.cxArguments)
          runtimeJoins.push({ spans: [call.span, ...reads.spans], atoms: reads.atoms })
        }
        return emitted[0]
      }
      if (!composed) return emitted[0]
      emitted.push({
        call,
        name: 'cx',
        start: call.span.start,
        end: call.span.end,
        // Parenthesized, since a ternary binds more loosely than the call it replaces; and at the
        // start of a statement, after `void 0, `, so it cannot continue the line before it.
        replacement: `${call.statementStart ? 'void 0, ' : ''}(${composed.written})`,
        className: '',
        classNames: composed.classNames,
        literalClassNames: literalClasses(),
        insert: composed.insert,
        tables: composed.tables,
        foreign: matched.flatMap((candidate) => candidate.foreign ?? []),
        imports: matched.flatMap((candidate) => candidate.imports ?? []),
      })
      for (const pair of composed.together ?? []) runtimeJoins.push({ spans: [], atoms: new Set(pair.split(' ')) })
      return emitted[0]
    }

    // A lookup alone is the recipe call's own, which is compiled where it is written; an element
    // written out has it only here.
    if (dynamic.length === 1 && (matched.length > 0 || inline !== undefined)) {
      const dynamicCandidate = dynamic[0]!
      const compiled = compileLookup()
      if (!compiled) return emitted[0]
      const tables: string[] = []
      const helper = lookupHelper(compiled, dynamicCandidate)
      // Written with compounds, registered with `cx` unless the lookup is the whole of what the call
      // writes and only an element reads it.
      const alone =
        options.compoundClasses && !atomsOnly && compiled.outputKind === 'class'
          ? compoundedLookup(
              compiled,
              helper.name,
              tableRef(tables),
              !(finalCall(call.span) && !parts.some((part) => part.kind === 'class')),
            )
          : undefined
      const expression = alone ? alone.source : compiled.source(helper.name, tableRef(tables))

      const arguments_: string[] = []
      let wroteCompiled = false
      for (const part of parts) {
        if (part.kind === 'class') {
          if (part.value) arguments_.push(JSON.stringify(part.value))
          continue
        }
        if (!wroteCompiled) {
          arguments_.push(expression)
          wroteCompiled = true
        }
      }

      dynamicCandidate.subsumed = true
      emitted.push({
        call,
        name: 'cx',
        start: call.span.start,
        end: call.span.end,
        replacement:
          arguments_.length === 1 ? arguments_[0] : `${inline?.callee ?? cxCallee}(${arguments_.join(', ')})`,
        className: '',
        classNames: [
          ...(alone ? alone.classNames : compiled.classNames),
          ...parts.filter((part) => part.kind === 'class').flatMap((part) => part.value.split(' ')),
        ].filter(Boolean),
        literalClassNames: literalClasses(),
        insert: compiled.usesHelper ? helper.insert : undefined,
        tables,
        foreign: styleParts.flatMap((part) => part.candidate.foreign ?? []),
        imports: styleParts.flatMap((part) => part.candidate.imports ?? []),
      })
      return emitted[0]
    }

    if (matched.length === 0) {
      if (constantCandidates.length === 0) return emitted[0]
      const className = parts
        .filter((part): part is { kind: 'class'; value: string; candidate?: Candidate } => part.kind === 'class')
        .map((part) => part.value)
        .filter(Boolean)
        .join(' ')
      emitted.push({
        call,
        name: 'cx',
        start: call.span.start,
        end: call.span.end,
        replacement: JSON.stringify(className),
        className,
        classNames: className.split(' ').filter(Boolean),
        literalClassNames: literalClasses(),
      })
      return emitted[0]
    }

    let merged: Dict
    let compiled: string
    try {
      merged = styleCompiler.composeCx(...matched.map((candidate) => candidate.styleSet!))
      compiled = styleCompiler.className(merged)
    } catch (error) {
      if (!reportable(error)) throw error
      reportComposing({ name: 'cx', start: call.span.start, end: call.span.end }, matched, error)
      return emitted[0]
    }
    const classParts: string[] = []
    let wroteCompiled = false
    for (const part of parts) {
      if (part.kind === 'class') {
        if (part.value) classParts.push(part.value)
        continue
      }
      if (!wroteCompiled && compiled) {
        classParts.push(compound(compiled, undefined, !finalCall(call.span)))
        wroteCompiled = true
      }
    }

    emitted.push({
      call,
      name: 'cx',
      start: call.span.start,
      end: call.span.end,
      replacement: JSON.stringify(classParts.join(' ')),
      className: classParts.join(' '),
      classNames: classParts.flatMap((part) => part.split(' ')).filter(Boolean),
      literalClassNames: literalClasses(),
      styleSet: merged,
      foreign: matched.flatMap((candidate) => candidate.foreign ?? []),
      imports: matched.flatMap((candidate) => candidate.imports ?? []),
    })
    return emitted[0]
  }

  for (const call of analysis.calls) {
    if (call.kind !== 'cx' || call.notImported) continue
    const candidate = compileCx(call)
    if (candidate) candidates.push(candidate)
  }

  /** A class an element written out writes: the candidate it composes to and the value written for it. */
  interface InlineClass {
    call: FoldCall
    candidate?: Candidate
    value: string
  }
  /**
   * Elements whose component is written out where they are used (`FoldInline`), each with the class
   * of the element it is written out to, absent for one given none, and of each element its
   * template writes. Composed as a `cx()` written so is; one whose class is not, or that would copy
   * something it cannot, keeps its component.
   */
  const inlined: Array<{ inline: FoldInline; root?: InlineClass; held: InlineClass[] }> = []
  /** The `cx` a class written out calls for what it cannot read, under a name the module never spells. */
  const inlineCx = analysis.inlines.length > 0 ? unspelledName(code, '__bambooInlineCx') : ''
  let callsInlineCx = false
  const collectTests = (args: readonly FoldCxArgument[], tests: Map<string, string>) => {
    for (const arg of args) {
      if (arg.test && arg.testText !== undefined) tests.set(`${arg.test.start}:${arg.test.end}`, arg.testText)
      if (arg.elements) collectTests(arg.elements, tests)
    }
  }
  // Only where an import can be added after: the runtime `cx`, and the compounds registered with it.
  for (const inline of analysis.imports.length > 0 ? analysis.inlines : []) {
    // What composing its classes leaves behind, undone where the element keeps its component after all.
    const marks = { skipped: skipped.length, runtimeJoins: runtimeJoins.length, joinSpans: joinSpans.length }
    const joinedBefore = new Set(joinedBindings)
    const failedBefore = new Set(candidates.filter((candidate) => candidate.failed))
    const subsumedBefore = new Set(candidates.filter((candidate) => candidate.subsumed))
    const sinkKeys: string[] = []
    // The recipes its components call, lowered as this module's calls where a class names them.
    const recipeKeys: string[] = []
    for (const recipe of inline.recipes) {
      const lowered = lowerRecipe(recipe, false)
      if (!lowered) continue
      const recipeKey = `${recipe.span.start}:${recipe.span.end}`
      byRange.set(recipeKey, lowered)
      recipeKeys.push(recipeKey)
    }
    /** One class composed, or `undefined` where it cannot be. Only its element reads one `sink` names. */
    const compose = (call: FoldCall, sink: boolean): InlineClass | undefined => {
      // `cx()` of nothing.
      if (call.cxArguments.length === 0) return { call, value: '""' }
      const key = `${call.span.start}:${call.span.end}`
      if (sink && options.compoundClasses) {
        sinks.set(key, { kind: 'element', elementRead: false, cxReads: [] })
        sinkKeys.push(key)
      }
      const tests = new Map<string, string>()
      collectTests(call.cxArguments, tests)
      const candidate = compileCx(call, { callee: inlineCx, tests })
      // What it joins at runtime is copied from what the element writes; a span past the end of the
      // module is a condition of the component's around a class it cannot read, which nothing writes.
      if (!candidate?.replacement || candidate.runtimeArguments?.some((span) => span.end > code.length)) {
        return undefined
      }
      const value = candidate.runtimeArguments ? `${inlineCx}(${candidate.replacement})` : candidate.replacement
      return { call, candidate, value: `{${value}}` }
    }
    const root = inline.class && compose(inline.class, inline.sink)
    const held: InlineClass[] = []
    let composed = !inline.class || root !== undefined
    for (const call of composed ? (inline.template?.classes ?? []) : []) {
      const written = compose(call, true)
      if (!written) {
        composed = false
        break
      }
      held.push(written)
    }
    for (const recipeKey of recipeKeys) byRange.delete(recipeKey)
    if (!composed) {
      skipped.length = marks.skipped
      runtimeJoins.length = marks.runtimeJoins
      joinSpans.length = marks.joinSpans
      joinedBindings.clear()
      for (const name of joinedBefore) joinedBindings.add(name)
      for (const other of candidates) {
        if (other.failed && !failedBefore.has(other)) other.failed = false
        if (other.subsumed && !subsumedBefore.has(other)) other.subsumed = false
      }
      for (const key of sinkKeys) sinks.delete(key)
      continue
    }
    if ([root, ...held].some((written) => written?.value.includes(inlineCx))) callsInlineCx = true
    inlined.push({ inline, ...(root && { root }), held })
  }
  /**
   * What writing an element out edits: its names, the attributes it no longer writes, and the `/>`
   * a template replaces. The points its template is written at are empty ranges.
   */
  const inlineEdits = (inline: FoldInline): Array<[number, number]> => {
    const { template } = inline
    return [
      [inline.openingName.start, inline.openingName.end],
      ...(inline.closingName ? [[inline.closingName.start, inline.closingName.end] as [number, number]] : []),
      ...inline.removed.map((span): [number, number] => [span.start, span.end]),
      ...(!template
        ? []
        : inline.closingName
          ? ([
              [template.open, template.open],
              [template.close.start, template.close.start],
            ] as Array<[number, number]>)
          : [[template.close.start, template.close.end] as [number, number]]),
    ]
  }

  // Runtime maps are allocated only after semantic `cx()` has had a chance to merge every
  // leaf. This prevents the uncomposed intermediate atoms from entering the stylesheet.
  for (const candidate of candidates) {
    if (!candidate.styleMap || candidate.subsumed || candidate.replacement || candidate.failed) continue
    let compiled: ReturnType<DynamicStyleMap['compile']>
    try {
      compiled = candidate.styleMap.compile()
    } catch (error) {
      if (!(error instanceof UnwritableStyleError)) throw error
      reportUnwritable(candidate.name, candidate.start, candidate.end, error)
      candidate.failed = true
      continue
    }
    candidate.tables = []
    const helper = lookupHelper(compiled, candidate)
    // Written with compounds, registered with `cx` unless only an element reads it. A slot recipe's
    // whole object keeps its atoms.
    const alone =
      options.compoundClasses && !candidate.call.once && compiled.outputKind === 'class'
        ? compoundedLookup(
            compiled,
            helper.name,
            tableRef(candidate.tables),
            !(candidate.call.slot === undefined && finalCall(candidate.call.span)),
          )
        : undefined
    candidate.replacement = alone ? alone.source : compiled.source(helper.name, tableRef(candidate.tables))
    candidate.insert = compiled.usesHelper ? helper.insert : undefined
    candidate.className = alone ? (compiled.usesHelper ? '' : JSON.parse(alone.source)) : compiled.staticClasses
    candidate.classNames = alone ? alone.classNames : compiled.classNames
    candidate.outputKind = compiled.outputKind === 'slots' ? 'slots' : undefined
  }

  /** Compile every style fragment a recipe config declares, for nothing but the throw. */
  const assertCompiles = (config: RecipeConfig | undefined) => {
    if (!config) return
    const fragments: unknown[] = [config.base, ...Object.values(config.variants ?? {}).flatMap(Object.values)]
    for (const compound of config.compoundVariants ?? []) {
      if (compound && typeof compound === 'object') fragments.push((compound as Dict).css)
    }
    const slots = Array.isArray(config.slots) ? (config.slots as string[]) : undefined
    for (const fragment of fragments) {
      if (!fragment || typeof fragment !== 'object') continue
      for (const styles of slots ? slots.map((slot) => (fragment as Dict)[slot]) : [fragment]) {
        if (styles && typeof styles === 'object') styleCompiler.className(styles as Dict)
      }
    }
  }

  /** Ranges the rewrite actually replaced. */
  const applied = new DisjointRanges()

  /**
   * A `token.value()` no literal stands in for goes with whatever compiled around it, as a resolved
   * one does, and stays where nothing did. Settled once every rewrite that can take one is applied.
   */
  const settleUnwritableTokens = () => {
    for (const { name, start, end } of unwritableTokens) {
      const covered = applied.overlaps(start, end)
      skipped.push({ name, reason: covered ? 'overlapping' : 'unresolved-token', start, end })
    }
  }

  if (
    candidates.length === 0 &&
    !(options.compoundClasses && analysis.importedStyles.some((style) => style.elementReads?.length)) &&
    inlined.length === 0 &&
    // What a module writing out its components imports from it, which it must export whatever else it folds.
    !analysis.bindingExports?.length &&
    recipeDefinitions.length === 0 &&
    analysis.vueExposures.length === 0 &&
    cxImports.length === 0 &&
    cxReexports.length === 0
  ) {
    settleUnwritableTokens()
    if (reportSurvivors) reportRuntimeBindings()
    return {
      code,
      map: null,
      folded,
      skipped,
      dependencies: [],
      ...joinedClassNames(),
      ...joinGroups(),
      ...compoundsWritten(),
    }
  }

  // Outermost-first, so a nested candidate can be detected and dropped rather than producing
  // an overlapping overwrite (which magic-string rejects).
  candidates.sort((a, b) => a.start - b.start || b.end - a.end)

  const magic = new MagicString(code)

  // The helpers the applied replacements call that the module does not import yet, for the whole
  // module rather than per call site, since a module-level binding is in scope everywhere in it.
  const insertedNames = new Set<string>()
  const applyInsert = (insert: HelperInsert | undefined) => {
    for (const name of insert?.names ?? []) insertedNames.add(name)
  }

  const collides = (start: number, end: number) => applied.overlaps(start, end)
  /**
   * A call written inside a recipe config the loop below erases: `token()` or `keyframes()` in a
   * `cva` base. The stylesheet read its value out of the config, so it goes with the declaration.
   * Rewritten in place first, it was an edit the erasure then collided with, which left the
   * declaration, and the `cva` import with it, standing.
   */
  const withinDefinition = (start: number, end: number) =>
    recipeDefinitions.some((definition) => definition.start <= start && end <= definition.end)

  /**
   * The `cx()` calls the rewrite below writes, which compose the bindings among their arguments
   * rather than read their strings: planned as the rewrite applies candidates, outermost first, each
   * that nothing applied before it overlaps.
   */
  const writtenCx: Candidate[] = []
  if (options.compoundClasses) {
    // A call in an attribute an element written out no longer writes is not written. The elements
    // are planned as the rewrite applies them, each that no element before it overlaps.
    const planned = new DisjointRanges()
    for (const { inline } of inlined) {
      const edits = inlineEdits(inline)
      if (edits.some(([start, end]) => planned.overlaps(start, end))) continue
      for (const [start, end] of edits) planned.add(start, end)
    }
    for (const candidate of candidates) {
      if (candidate.subsumed || candidate.failed) continue
      const { start, end } = candidate
      if (planned.overlaps(start, end) || withinDefinition(start, end)) continue
      planned.add(start, end)
      if (candidate.call.kind === 'cx') writtenCx.push(candidate)
    }
  }

  /**
   * Whether the class string a style call writes is final: only an element reads it, or it binds a
   * module-scope `const` whose every other read is an argument a written `cx()` composes, or lies in
   * a component nothing renders once every element is written out (`inlinedRoots`). The innermost
   * `cx()` around the read decides, and composes it unless the read is in an argument it leaves to
   * the runtime join, copied as written.
   */
  const finalStyle = (candidate: Candidate) => {
    if (!options.compoundClasses) return false
    const sink = sinks.get(`${candidate.start}:${candidate.end}`)
    if (!sink) return false
    if (sink.kind === 'element') return true
    return sink.cxReads.every((read) => {
      if (inlinedRoots?.covers(read.start, read.end)) return true
      let holder: Candidate | undefined
      for (const written of writtenCx) {
        const { span } = written.call
        if (span.start > read.start || read.end > span.end) continue
        if (!holder || span.start >= holder.call.span.start) holder = written
      }
      return (
        holder !== undefined &&
        !(holder.runtimeArguments ?? []).some((span) => span.start <= read.start && read.end <= span.end)
      )
    })
  }

  // Elements written out first: a call in an attribute one no longer writes overlaps it, and goes.
  let writtenElements = 0
  /** The functions of other modules the elements written out name, by the name each is imported by. */
  const bindingImports = new Map<string, FoldInline['imports'][number]>()
  for (const { inline, root, held } of inlined) {
    const edits = inlineEdits(inline)
    if (edits.some(([start, end]) => collides(start, end))) {
      skipped.push({ name: inline.name, reason: 'overlapping', start: inline.span.start, end: inline.span.end })
      continue
    }
    writtenElements++
    for (const imported of inline.imports) bindingImports.set(imported.local, imported)
    const attributes = inline.attributes
      .map((attribute) => ` ${attribute.text ?? `${attribute.name}=${root?.value ?? '""'}`}`)
      .join('')
    magic.overwrite(inline.openingName.start, inline.openingName.end, `${inline.tag}${attributes}`)
    if (inline.closingName) magic.overwrite(inline.closingName.start, inline.closingName.end, inline.tag)
    for (const span of inline.removed) magic.remove(span.start, span.end)
    const { template } = inline
    if (template) {
      const write = (parts: readonly FoldTemplatePart[]) =>
        parts.map((part) => part.text ?? held[part.class!]!.value).join('')
      const before = write(template.before)
      const after = write(template.after)
      if (!inline.closingName) {
        magic.overwrite(template.close.start, template.close.end, `>${before}${after}</${inline.tag}>`)
      } else {
        // Each beside a tag no edit replaces: after the opening tag's `>`, and before the closing tag's `</`.
        if (before) magic.appendLeft(template.open, before)
        if (after) magic.prependRight(template.close.start, after)
      }
    }
    for (const [start, end] of edits) applied.add(start, end)
    for (const dependency of inline.dependencies) foreignDependencies.add(dependency)
    usedUp.add(inline.name.split('.')[0]!)
    // The class of the element written out is reported where its name was, given one or not, and
    // those its template writes at their spans past the end of the module.
    for (const [index, written] of [root, ...held].entries()) {
      if (index > 0 && !written) continue
      const candidate = written?.candidate
      const at = index === 0 ? inline.openingName : written!.call.span
      if (candidate) {
        for (const dependency of candidate.foreign ?? []) foreignDependencies.add(dependency)
        for (const local of candidate.imports ?? []) usedUp.add(local)
        applyInsert(candidate.insert)
        for (const table of candidate.tables ?? []) readTables.add(table)
        // Its atoms are joined with a class the build cannot see. @see FoldResult.joinedClassNames
        if (candidate.runtimeArguments) joinSpans.push(at)
      }
      folded.push({
        name: inline.name,
        kind: 'class',
        className: candidate?.className ?? '',
        classNames: (candidate?.classNames ?? []).filter(Boolean),
        ...(candidate?.literalClassNames?.length && { literalClassNames: candidate.literalClassNames }),
        start: at.start,
        end: at.end,
      })
    }
  }
  if (callsInlineCx) insertedNames.add(`cx as ${inlineCx}`)
  // The native proof assumes all proposed rewrites succeeded. A class the fold
  // couldn't compose, or even one overlapping edit, invalidates that proof.
  if (options.compoundClasses && analysis.inlinedRoots?.length && writtenElements === analysis.inlines.length) {
    inlinedRoots = unionOf(analysis.inlinedRoots.map(({ start, end }) => [start, end]))
  }

  for (const candidate of candidates) {
    if (candidate.subsumed || candidate.failed) continue
    const { name, start, end } = candidate

    if (collides(start, end) || withinDefinition(start, end)) {
      skipped.push({ name, reason: 'overlapping', start, end })
      continue
    }

    for (const dependency of candidate.foreign ?? []) foreignDependencies.add(dependency)
    for (const local of candidate.imports ?? []) usedUp.add(local)

    // A `token()` call, which becomes the value itself. No class is involved.
    if (candidate.value !== undefined || candidate.missing) {
      const source =
        typeof candidate.value === 'number'
          ? numberSource(candidate.value, candidate.call.statementStart, code.slice(end, end + 2))
          : candidate.missing
            ? 'undefined'
            : JSON.stringify(candidate.value)
      magic.overwrite(start, end, source)
      applied.add(start, end)
      folded.push({
        name,
        kind: 'value',
        className: '',
        classNames: [],
        ...(candidate.value !== undefined && { value: candidate.value }),
        start,
        end,
      })
      continue
    }

    if (candidate.replacement) {
      magic.overwrite(start, end, candidate.replacement)
      applyInsert(candidate.insert)
      for (const table of candidate.tables ?? []) readTables.add(table)
      applied.add(start, end)
      folded.push({
        name,
        kind: candidate.outputKind ?? 'class',
        className: candidate.className ?? '',
        classNames: (candidate.classNames ?? [candidate.className ?? '']).filter(Boolean),
        ...(candidate.literalClassNames?.length && { literalClassNames: candidate.literalClassNames }),
        start,
        end,
      })
      continue
    }

    let className = ''
    const classNames = new Set<string>()
    let replacement: string
    // Registered with `cx` unless only an element reads the string, or the call is in a component
    // nothing renders once every element is written out (`inlinedRoots`).
    const final = finalStyle(candidate)
    const register = !inlinedRoots?.covers(start, end) && !final
    // A binding only arguments the compiler composes read reaches no element: its class needs no
    // rule, as a style object's entry a lookup reads is only a key its table is searched by.
    const sink = final ? sinks.get(`${start}:${end}`) : undefined
    const reachesNothing = sink?.kind === 'binding' && !sink.elementRead && sink.cxReads.length > 0
    try {
      if (candidate.styleChoice) {
        // A ternary per test, asked where the call asked it and only on the path that reaches it,
        // each answer the class string of the styles that path gives.
        const { tests } = candidate.styleChoice
        // Compounded, as a `cx()` writing its combinations out is. @see compoundLeaves
        const compounded =
          options.compoundClasses && !candidate.call.once
            ? compoundLeaves(choiceClassNames(candidate.styleChoice.tree), undefined, register)
            : undefined
        let leaves = 0
        const write = (tree: ChoiceTree): string => {
          if ('styles' in tree) {
            const atoms = styleCompiler.className(tree.styles)
            const leaf = compounded ? compounded[leaves++]! : atoms
            if (leaf) classNames.add(leaf)
            // JSON.stringify escapes the backslashes bamboo puts in class names for escaped
            // characters, and any quote an arbitrary value introduced.
            return JSON.stringify(leaf)
          }
          const answer = (branch: ChoiceTree) => ('styles' in branch ? write(branch) : `(${write(branch)})`)
          const test = tests[tree.test]!
          return `(${code.slice(test.start, test.end)}) ? ${answer(tree.then)} : ${answer(tree.otherwise)}`
        }
        replacement = `${candidate.call.statementStart ? 'void 0, ' : ''}(${write(candidate.styleChoice.tree)})`
      } else {
        const atoms = styleCompiler.className(candidate.styleSet ?? {})
        className = candidate.call.once ? atoms : compound(atoms, undefined, register)
        if (className) classNames.add(className)
        replacement = JSON.stringify(className)
      }
    } catch (error) {
      if (error instanceof UnwritableStyleError) reportUnwritable(name, start, end, error)
      else skipped.push({ name, reason: 'dynamic', start, end, ...styleErrorDetail(error) })
      continue
    }
    magic.overwrite(start, end, replacement)
    applied.add(start, end)
    folded.push({ name, kind: 'class', className, classNames: reachesNothing ? [] : [...classNames], start, end })
  }

  // A direct element read needs the same value as its initializer. Leave every
  // other read (including a component prop) to the actual binding. The bundler
  // can then prove when no consumers of that binding remain across modules.
  if (options.compoundClasses) {
    for (const { local, elementReads, once } of analysis.importedStyles) {
      if (!elementReads?.length) continue
      const reads = elementReads.filter(({ start, end }) => !collides(start, end) && !withinDefinition(start, end))
      if (!reads.length) continue
      const imported = importedStyleSet(local)
      if (!imported) continue
      let className: string
      try {
        // Its atoms where the reads reach one element of a page at most. @see FoldCall.once
        const atoms = styleCompiler.className(imported.styleSet)
        className = once ? atoms : compound(atoms)
      } catch (error) {
        if (error instanceof UnwritableStyleError) continue
        throw error
      }
      if (!once && !compounds.has(className)) continue
      // Where a module the style was read through has no side effects to the bundler, the bare import
      // left would be dropped, and the module with whatever it imports. The binding read keeps it.
      if (options.keepsSideEffects && !imported.dependencies.every(options.keepsSideEffects)) continue
      for (const dependency of imported.dependencies) foreignDependencies.add(dependency)
      usedUp.add(local)
      for (const { start, end } of reads) {
        magic.overwrite(start, end, JSON.stringify(className))
        applied.add(start, end)
        folded.push({ name: local, kind: 'class', className, classNames: [className], imported: true, start, end })
      }
    }
  }

  // A TS transform elides an import whose last value read an edit took the place of, and the module's
  // side effects with it — a stylesheet it imports, say. A bare import beside the declaration keeps
  // them, through a barrel too, wherever the bundler keeps the module.
  if (usedUp.size) {
    for (const declaration of analysis.imports) {
      if (declaration.typeOnly) continue
      const locals = declaration.specifiers.filter((specifier) => !specifier.typeOnly).map(({ local }) => local)
      if (declaration.defaultLocal !== undefined) locals.push(declaration.defaultLocal)
      if (declaration.namespaceLocal !== undefined) locals.push(declaration.namespaceLocal)
      if (locals.some((local) => usedUp.has(local))) {
        magic.appendLeft(declaration.span.end, `\nimport ${JSON.stringify(declaration.module)};\n`)
      }
    }
  }

  // Only the tables a replacement that was applied reads: one whose call overlapped another and
  // was dropped declares nothing.
  if (tablesAt !== undefined && readTables.size) {
    let declarations = ''
    for (const [table, name] of tableNames) if (readTables.has(name)) declarations += `const ${name} = ${table};\n`
    magic.appendLeft(tablesAt, declarations)
  } else if (readTables.size) {
    // Hoisted, so a call that runs ahead of this line reads `undefined` rather than throwing, and
    // assigns the table where `tableRef` wrote it.
    magic.append(`\nvar ${[...readTables].join(', ')};\n`)
  }

  // The compounds a runtime `cx` may meet, registered with it before anything in the module can join
  // one: where the tables are declared, or after the imports, or in the initializer of the one
  // binding that writes it. Under a name of the module's own, so no binding of it is shadowed or
  // shadows it.
  const writtenCompounds: Pick<FoldResult, 'compounds' | 'mergeable' | 'exportRegistrations'> = compoundsWritten()
  const mergeable = writtenCompounds.mergeable ?? []
  const lastModuleImport = analysis.imports.at(-1)
  if (mergeable.length > 0 && lastModuleImport) {
    const register = unspelledName(code, '__bambooCompound')
    insertedNames.add(`cxCompound as ${register}`)
    const eager: string[] = []
    /** The name of each direct export nothing else references, by the start of its call. */
    const soleExports = new Map((analysis.styleExports ?? []).map(({ name, span }) => [span.start, name]))
    for (const name of mergeable) {
      const entry = compoundEntry(name, compounds.get(name)!)
      const call = isolatedBindings.get(name)
      if (!call) {
        eager.push(entry)
        continue
      }
      // The registration is observable only through this value. Keep the two together so tree
      // shaking can drop both, even on a re-export route. `cxCompound` answers `undefined`, so the
      // binding is still the name.
      magic.overwrite(
        call.start,
        call.end,
        `(/* @__PURE__ */ ${register}(${JSON.stringify([entry])}) || ${JSON.stringify(name)})`,
      )
      // Only an export can be reported removed, which tells the stylesheet the value is gone.
      const exported = soleExports.get(call.start)
      if (exported === undefined) continue
      writtenCompounds.exportRegistrations ??= []
      writtenCompounds.exportRegistrations.push([name, exported])
    }
    if (eager.length) {
      const statement = `${register}(${JSON.stringify(eager)});\n`
      if (tablesAt !== undefined) magic.appendLeft(tablesAt, statement)
      else magic.appendLeft(lastModuleImport.span.end, `\n${statement}`)
    }
  }

  // `input.splitVariantProps(props)` — the other way a wrapper reaches its recipe. Lowered to
  // the `splitProps` it runs anyway, with the recipe's variant keys, so nothing reads the
  // binding and the config it was declared with can be dropped.
  // Only in a module that had something to fold, as before: a split alone keeps its binding.
  for (const split of candidates.length > 0 ? analysis.splitCalls : []) {
    const entry = split.imported
      ? ({ config: ctx.recipes.getConfig(split.binding) as RecipeConfig } satisfies RecipeEntry)
      : recipeConfigs.get(split.binding)
    if (!entry || entry === AMBIGUOUS || !entry.config) continue

    const { start, end } = split.span
    if (collides(start, end)) continue

    const helper = ensureRecipeHelperImport(SPLIT_PROPS_HELPER, analysis, split.shadowedHelpers)
    if (!helper) continue

    const keys = Object.keys(entry.config.variants ?? {})
    magic.overwrite(start, end, `${helper.name}(${split.argumentText}, ${JSON.stringify(keys)})`)
    applyInsert(helper.insert)
    applied.add(start, end)
  }

  // Erase every successfully extracted recipe declaration. Calls and supported metadata
  // operations above no longer read the binding; any other read is reported below.
  for (const { name, factory, start, end } of recipeDefinitions) {
    if (collides(start, end)) continue
    // Only a config whose every fragment compiles. Erasing one the stylesheet cannot emit —
    // a retired `{token}` reference, say — deletes the only place the error was visible, and
    // the module the user sees is a recipe that silently became `undefined`. A throw here is
    // what makes the plugin report the module as one it could not compile — or, for a key that
    // is not a condition, the declaration as the place it is written.
    const unknown = unwritableIn(() => assertCompiles(recipeConfigs.get(name)?.config))
    if (unknown) {
      reportUnwritable(factory, start, end, unknown)
      continue
    }
    magic.overwrite(start, end, 'undefined')
    applied.add(start, end)
    folded.push({ name, kind: 'definition', className: '', classNames: [], start, end })
  }

  settleUnwritableTokens()

  // A `<script setup>` the dev server compiles exposes its imports to the template through
  // `__returned__` getters, and the template reads them off `$setup`. Once every `$setup.css`
  // the module reads has been compiled, `get css() { return css }` is the one thing still holding
  // the import, so it is emptied as an erased recipe declaration is. One left uncompiled keeps
  // it, and the getter's read is then reported as the binding it is.
  for (const exposure of analysis.vueExposures) {
    const compiled = exposure.reads.every((read) => applied.covers(read.start, read.end))
    if (!compiled || collides(exposure.span.start, exposure.span.end)) continue
    magic.overwrite(exposure.span.start, exposure.span.end, exposure.replacement)
    applied.add(exposure.span.start, exposure.span.end)
  }

  // `cx`, rebound to the plugin's (see `cxImports`). The original specifier is renamed rather than
  // taken out, so the list it shares commas with stays as it was written.
  const renamedCx = cxImports.length > 0 ? unspelledName(code, '__bambooCx') : ''
  cxImports.forEach((specifier, index) => {
    magic.overwrite(specifier.start, specifier.end, `cx as ${renamedCx}${index}`)
  })
  for (const reexport of cxReexports) {
    magic.overwrite(reexport.source.start, reexport.source.end, `'${COMPILED_RUNTIME_ID}'`)
  }

  // One declaration for every helper and `cx`, after the last import rather than at the top of the
  // file: a directive prologue — `'use client'`, which is exactly what a component file calling a
  // recipe tends to open with — stops being a directive the moment a statement precedes it.
  const importedNames = [...insertedNames, ...cxImports.map(({ local }) => (local === 'cx' ? 'cx' : `cx as ${local}`))]
  const lastImport = analysis.imports.at(-1)
  if (importedNames.length > 0 && lastImport) {
    // Ended, as code can follow the last import on its line: a minified module, or
    // `import { cx } from '…'; export const join = …` written as one line.
    magic.appendLeft(lastImport.span.end, `\nimport { ${importedNames.join(', ')} } from '${COMPILED_RUNTIME_ID}';`)
  }
  // Each from the module declaring it, which exports it for this (`FoldInline.imports`), by a path to
  // that module itself: a barrel between could export another function of the same name.
  if (bindingImports.size > 0 && lastImport) {
    let declarations = ''
    for (const { file, exported, local } of bindingImports.values()) {
      declarations += `\nimport { ${exported} as ${local} } from ${JSON.stringify(moduleSpecifier(options.filePath, file))};`
    }
    magic.appendLeft(lastImport.span.end, declarations)
  }
  // The functions a component of this module names, which a module writing it out imports.
  if (analysis.bindingExports?.length) magic.append(bindingExportStatement(analysis.bindingExports))

  /**
   * Bindings from a bamboo module still referenced once every rewrite is applied.
   *
   * Deliberately not driven by the call ledger: that is the recogniser, and the point here is
   * to catch what it did not see. A namespace import, a default import, a re-export — each
   * leaves a live reference and no ledger entry at all.
   */
  function reportRuntimeBindings() {
    const bambooModules = [
      ...cssModules,
      ...(ctx.imports.matchers.recipe?.mods ?? []),
      ...(ctx.imports.matchers.pattern?.mods ?? []),
      ...(ctx.imports.matchers.tokens?.mods ?? []),
    ]

    /**
     * Where the calls left as written stand, which nest as calls do, as their union. Each reference
     * was looked for in all of them, and each recipe binding gathered them anew.
     */
    const declinedRanges = () =>
      unionOf(
        skipped
          .filter((entry) => SURVIVES_TO_RUNTIME.has(entry.reason))
          .map((entry) => [entry.start, entry.end] as const),
      )
    const inside = (ranges: DisjointRanges, start: number) => ranges.covers(start, start + 1)

    // Inline recipe bindings are local variables, so the import scan below cannot see reads
    // such as `badge.raw`, `badge.config`, `badge.merge(...)`, or a bare re-export. Every value
    // read has to sit inside a range the compiler actually replaced; otherwise a static build
    // could remove the recipe layer while silently retaining an API whose result depends on it.
    // Each module answers only for its own reads — a recipe declared elsewhere is reported by
    // the consumer that reads it unsafely, at a position in the consumer's own text.
    const recipeBindings = new Set<string>()
    for (const [name, entry] of recipeConfigs) if (entry !== AMBIGUOUS) recipeBindings.add(name)
    for (const imported of analysis.importedRecipes) recipeBindings.add(imported.local)

    // Gathered once for every binding: what this reports of one is a reference of it, an identifier
    // no reference of another lies inside.
    let declinedCalls: DisjointRanges | undefined
    for (const binding of recipeBindings) {
      const references = analysis.references.filter((reference) => reference.name === binding)
      if (references.length === 0) continue
      const declined = (declinedCalls ??= declinedRanges())
      if (references.some((reference) => inside(declined, reference.span.start))) continue
      const survivor = references.find((reference) => !applied.covers(reference.span.start, reference.span.start + 1))
      if (!survivor) continue
      skipped.push({ name: binding, reason: 'runtime-binding', start: survivor.span.start, end: survivor.span.end })
    }

    // Imports that do not create a static ES binding still retain the generated runtime
    // module. The compiler cannot rewrite an API selected from an opaque namespace at runtime.
    // Calls first, then import-equals, each in document order — the order diagnostics print.
    const shapes = analysis.runtimeShapes.filter((shape) => matchesModule(shape.module, bambooModules))
    const byStart = (a: { span: { start: number } }, b: { span: { start: number } }) => a.span.start - b.span.start
    for (const shape of shapes.filter((entry) => entry.kind === 'import' || entry.kind === 'require').sort(byStart)) {
      skipped.push({ name: shape.name, reason: 'runtime-binding', start: shape.span.start, end: shape.span.end })
    }
    for (const shape of shapes.filter((entry) => entry.kind === 'import-equals').sort(byStart)) {
      skipped.push({ name: shape.name, reason: 'runtime-binding', start: shape.span.start, end: shape.span.end })
    }

    /** Local name -> what to call it in the report. */
    const watched = new Map<string, string>()
    for (const declaration of analysis.imports) {
      if (declaration.typeOnly || !matchesModule(declaration.module, bambooModules)) continue
      for (const named of declaration.specifiers) {
        if (named.typeOnly || PERMITTED_BINDINGS.has(named.imported)) continue
        watched.set(named.local, named.imported)
      }
      if (declaration.namespaceLocal) watched.set(declaration.namespaceLocal, `${declaration.namespaceLocal}.*`)
      if (declaration.defaultLocal) watched.set(declaration.defaultLocal, declaration.defaultLocal)
    }

    // `export { css } from 'styled-system/css'`, `export * from`, `export * as ns from` — each
    // keeps the module alive, which is exactly how a wrapper module keeps the engine.
    for (const shape of shapes) {
      if (shape.kind !== 'export-star' && shape.kind !== 'export-from') continue
      if (shape.kind === 'export-from' && PERMITTED_BINDINGS.has(shape.name)) continue
      skipped.push({ name: shape.name, reason: 'runtime-binding', start: shape.span.start, end: shape.span.end })
    }

    // `import { css } … export { css as style }` — the same wrapper in two statements.
    for (const exported of analysis.localExports) {
      const imported = watched.get(exported.local)
      if (imported === undefined) continue
      skipped.push({ name: imported, reason: 'runtime-binding', start: exported.span.start, end: exported.span.end })
    }

    if (watched.size === 0) return

    // Suppressed by *range* rather than by name: the ledger records the imported name and
    // this sees the local one, which `css as c` makes different.
    const declined = declinedRanges()
    const exportRanges = unionOf(
      analysis.localExports.map((exported) => [exported.span.start, exported.span.end] as const),
    )
    const survivors: SkippedCall[] = []
    for (const [local, imported] of watched) {
      // References arrive in document order; one report per name, the first that survives.
      for (const reference of analysis.references) {
        if (reference.name !== local) continue
        const { start, end } = reference.span
        if (applied.covers(start, start + 1) || inside(declined, start) || inside(exportRanges, start)) continue
        survivors.push({ name: imported, reason: 'runtime-binding', start, end })
        break
      }
    }
    survivors.sort((a, b) => a.start - b.start)
    skipped.push(...survivors)
  }

  if (reportSurvivors) reportRuntimeBindings()

  if (!magic.hasChanged()) {
    return {
      code,
      map: null,
      folded,
      skipped,
      dependencies: [],
      ...joinedClassNames(),
      ...joinGroups(),
      ...writtenCompounds,
    }
  }

  const dependencies = new Set<string>([...analysis.dependencies, ...foreignDependencies])
  dependencies.delete(options.filePath)

  return {
    code: magic.toString(),
    map: magic.generateMap({ source: options.filePath, hires: true, includeContent: true }),
    folded,
    skipped,
    dependencies: [...dependencies],
    ...joinedClassNames(),
    ...joinGroups(),
    ...writtenCompounds,
  }
}

const WHITESPACE = /\s/

/**
 * Whether nothing but whitespace, comments, a hashbang and directives comes before `end`, so no
 * statement runs ahead of a declaration placed there.
 *
 * Read conservatively, since a wrong yes runs a call before the table it reads exists: a string
 * followed by anything but `;`, another string or `end` begins an expression, as `'a'.length` and
 * `'a'` with `(b)` on the line below do, and any other token is a statement.
 */
const onlyPrologueBefore = (code: string, end: number) => {
  let index = code.startsWith('#!') ? code.indexOf('\n') : 0
  if (index === -1) return false
  const skipTrivia = () => {
    while (index < end) {
      if (WHITESPACE.test(code[index]!)) {
        index++
      } else if (code.startsWith('//', index)) {
        const newline = code.indexOf('\n', index + 2)
        index = newline === -1 ? code.length : newline + 1
      } else if (code.startsWith('/*', index)) {
        const close = code.indexOf('*/', index + 2)
        index = close === -1 ? code.length : close + 2
      } else {
        return
      }
    }
  }
  for (;;) {
    skipTrivia()
    if (index >= end) return index === end
    const quote = code[index]
    if (quote !== "'" && quote !== '"') return false
    let close = index + 1
    while (close < end && code[close] !== quote) {
      if (code[close] === '\n') return false
      close += code[close] === '\\' ? 2 : 1
    }
    if (close >= end) return false
    index = close + 1
    skipTrivia()
    if (code[index] === ';') index++
    else if (index < end && code[index] !== "'" && code[index] !== '"') return false
  }
}

/** A dot or a name the digits of a number would run into: `1400.toFixed()` reads a decimal point. */
const RUNS_INTO_NUMBER = /^[\p{ID_Continue}$.\\]/u

/**
 * The source a `token.value()` of a number is written as, standing where the call stood.
 *
 * The call binds as tightly as anything does, and a number does not quite. A negative one is a
 * unary minus, looser than a member access, a call or the `**` the call may be the left of —
 * `-1.toFixed()` is not source, and `-1 ** 2` a syntax error — so it is parenthesized. A statement
 * opening with that parenthesis continues the line before it where that line has no semicolon, so
 * there `void 0, ` goes first. Any other number only needs a space from a dot or a name after it.
 * `JSON.stringify` writes it as the generated runtime's own table does.
 */
const numberSource = (value: number, statementStart: boolean, following: string) => {
  const literal = JSON.stringify(value)
  if (value < 0) return `${statementStart ? 'void 0, ' : ''}(${literal})`
  return RUNS_INTO_NUMBER.test(following) ? `${literal} ` : literal
}
