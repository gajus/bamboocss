/**
 * What a `cx()` the Vite compiler wrote in segments reads: first the strings it has joined, by
 * selection, which starts empty; then the classes every combination of answers gives, where there
 * are any; then, per group of conditions that set properties no other group sets, the classes each
 * of the group's answers gives. A group has two answers at least.
 */
export type CxSegments = [joined: string[], ...segments: Array<string | readonly string[]>]

/**
 * Selections past this are joined on every call rather than kept: a call reaching them has thirteen
 * independent conditions or more, and keeping every combination of those a page renders would grow
 * without bound.
 */
const KEPT_SELECTIONS = 4096

/**
 * The class string a `cx()` compiled in segments produces for `selection`: each group's answer is a
 * digit of it, in a base of that group's answers, the first group's the lowest.
 *
 * Its conditions are asked where the call was, as a sum of ternaries choosing each group's digit,
 * since a call holding several independent groups written out whole doubled with each condition,
 * and past 32 combinations was left to the runtime join.
 *
 * A selection is joined once, into the table, which compiled code declares once per module
 * (`tableRef` in `packages/vite/src/fold.ts`): read from there it is one array read, where a cache of
 * its own keyed by the table cost a call written out whole twice over, and the same string on every
 * call, which `cx(composed, className)` in a wrapper finds in its own cache without hashing it again.
 */
export const cxJoin = (table: CxSegments, selection: number): string => {
  const joined = table[0]
  const kept = joined[selection]
  if (kept !== undefined) return kept
  let classes = ''
  let rest = selection
  for (let i = 1; i < table.length; i++) {
    const segment = table[i]!
    let part: string | undefined
    if (typeof segment === 'string') part = segment
    else {
      const answer = rest % segment.length
      part = segment[answer]
      rest = (rest - answer) / segment.length
    }
    if (part) classes = classes ? classes + ' ' + part : part
  }
  if (selection < KEPT_SELECTIONS) joined[selection] = classes
  return classes
}
