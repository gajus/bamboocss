/** A character that a string, a template literal or an HTML attribute may write escaped. */
const ESCAPED = /[^\x21-\x7e]|["'`\\$&<>{}]/

/** How many characters past its `prefix` a class is looked up by: `_` and the six an atom's key has. */
const ANCHOR_LENGTH = 7

/** The classes still to be found that start with one anchor, and the lengths they come in. */
interface Pending {
  cores: Set<string>
  lengths: Set<number>
}

/**
 * Whether `codes` write a class, answered for each of `classNames` in one pass over the code.
 *
 * Each `_` in the code is a place a class may start, and the seven characters from it find the classes
 * that do start that way. Those can be many: every atom of one property under the same conditions
 * shares them, a thousand widths in a design system with a thousand. So they are looked up by length
 * as well, one lookup per length they come in, which is one for hashed atoms: the pass costs a lookup
 * or two per underscore, independent of the size of the stylesheet.
 */
export const writtenClasses = (
  codes: Iterable<string>,
  classNames: Iterable<string>,
  prefix = '',
): ((className: string) => boolean) => {
  const head = prefix ? `${prefix}-` : ''
  /** Each judged class, by the name it is looked for under: what follows its prefix. */
  const cores = new Map<string, string>()
  /** What is still to be found, by its first seven characters. */
  const pending = new Map<string, Pending>()
  let left = 0
  for (const className of classNames) {
    if (cores.has(className) || !className.startsWith(head)) continue
    const core = className.slice(head.length)
    if (core.charCodeAt(0) !== 95 || ESCAPED.test(core)) continue
    if (core.length <= ANCHOR_LENGTH) continue
    cores.set(className, core)
    const anchor = core.slice(0, ANCHOR_LENGTH)
    let group = pending.get(anchor)
    if (!group) pending.set(anchor, (group = { cores: new Set(), lengths: new Set() }))
    if (group.cores.has(core)) continue
    group.cores.add(core)
    group.lengths.add(core.length)
    left++
  }

  const found = new Set<string>()
  for (const code of left > 0 ? codes : []) {
    for (let at = code.indexOf('_'); at !== -1 && left > 0; at = code.indexOf('_', at + 1)) {
      const anchor = code.slice(at, at + ANCHOR_LENGTH)
      const group = pending.get(anchor)
      if (!group) continue
      for (const length of group.lengths) {
        const core = code.slice(at, at + length)
        if (!group.cores.delete(core)) continue
        found.add(core)
        left--
      }
      if (!group.cores.size) pending.delete(anchor)
    }
    if (left === 0) break
  }

  return (className) => {
    const core = cores.get(className)
    return core === undefined || found.has(core)
  }
}
