/**
 * Which of a build's classes its emitted chunks still write.
 *
 * The sheet keeps a rule for every class some module's transform wrote, and transforms run before
 * the bundler has removed anything. Tree shaking then drops code: a component the compiler wrote
 * out at every element using it, a module-scope style whose registration goes with its initializer,
 * an export nothing imports, a branch a constant decides. Some classes were written only there, and
 * no element can carry them any more, yet their rules stayed. The React app of css-in-js-bench, built
 * with `vite build`, wrote 42 of the 99 classes its sheet named, and dropping the rest took 23% off
 * the sheet's gzipped size. Most were atoms registered for a runtime `cx` that tree shaking removed
 * with the components joining them.
 *
 * Read off the emitted code as text. A class the compiler writes is a string literal, which bundling
 * and minifying carry through as written, so the chunks record what survived both, whichever bundler,
 * minifier or framework compiler ran in between. A class found anywhere counts as written — in a
 * registration a runtime `cx` may read, in a branch the bundler kept, in a comment — since the only
 * safe mistake here is to keep a rule.
 *
 * Only a class in the compiler's shape is judged: `_` and six characters more past the `prefix`, as
 * every atom and compound starts, spelled in characters no string, template literal or HTML attribute
 * escapes, or one of `shortNames`, the compounds a build named shorter than their hashes. Any other
 * class, one written by hand and passed through a `cx()` or a readable name holding a quote, counts as
 * written. A short name is found where it stands whole, followed by no character a compound's name
 * holds: it starts other classes and words, `_ab` the hash `_abQx7Rz` another build wrote, and the
 * compiler writes it between spaces and quotes, as it writes every class.
 */

/** A character that a string, a template literal or an HTML attribute may write escaped. */
const ESCAPED = /[^\x21-\x7e]|["'`\\$&<>{}]/

/** How many characters past its `prefix` a class is looked up by: `_` and the six an atom's key has. */
const ANCHOR_LENGTH = 7

/** Whether a character code is one a compound's name holds: a letter, a digit, `-` or `_`. */
const inName = (code: number) =>
  (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 45 || code === 95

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
 * or two per underscore in the code, however many classes the build has. A short name is looked up as
 * the run of name characters from the underscore, where that is no longer than one can be: one lookup
 * more, however densely the names fill the few characters they have.
 */
export const writtenClasses = (
  codes: Iterable<string>,
  classNames: Iterable<string>,
  prefix = '',
  shortNames?: ReadonlySet<string>,
): ((className: string) => boolean) => {
  const head = prefix ? `${prefix}-` : ''
  /** Each judged class, by the name it is looked for under: what follows its prefix. */
  const cores = new Map<string, string>()
  /** What is still to be found, by its first seven characters. */
  const pending = new Map<string, Pending>()
  /** Short names still to be found: no longer than an anchor, each is looked up whole. */
  const short = new Set<string>()
  let left = 0
  for (const className of classNames) {
    if (cores.has(className) || !className.startsWith(head)) continue
    const core = className.slice(head.length)
    if (core.charCodeAt(0) !== 95 || ESCAPED.test(core)) continue
    if (core.length <= ANCHOR_LENGTH) {
      if (!shortNames?.has(className)) continue
      cores.set(className, core)
      if (short.has(core)) continue
      short.add(core)
      left++
      continue
    }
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
      if (short.size) {
        let end = at + 1
        while (end - at <= ANCHOR_LENGTH && inName(code.charCodeAt(end))) end++
        const core = end - at <= ANCHOR_LENGTH ? code.slice(at, end) : undefined
        if (core !== undefined && short.delete(core)) {
          found.add(core)
          left--
        }
      }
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
