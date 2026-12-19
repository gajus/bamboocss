import { hash32, hash32b } from '@bamboocss/shared'
import type { ConditionDetails } from '@bamboocss/types'

/**
 * One class standing for the atoms of a class string nothing merges again.
 *
 * Atoms are what lets the runtime `cx` merge a component's classes with the ones it is handed, and
 * what every element pays for in markup: one name per declaration. A class string the compiler writes
 * where only an element reads it — `<div className={css({ … })}>` — is never merged again, so the
 * production build writes one class there instead, and the stylesheet gives it every rule its atoms
 * have, by adding it to each of their selectors (`aliasCompoundClasses`). The element then matches the
 * rules it matched before, in the same sublayers and the same order, which is all the cascade reads:
 * nothing about precedence changes, whatever else the element carries. It stands for the atoms that
 * style the element carrying it: one styling another element, `& > *`, is written beside it as it is
 * (`conditionStylesAnotherElement`).
 *
 * Named by a hash of its atoms, in any order, so the server and client builds name a string alike and
 * every module writing one shares its rules. `_` and seven characters, without the `:` by which `cx`
 * tells an atom, so a `cx` that met one anyway would keep it as written rather than read it as an
 * atom. 42 bits: two of a project's 10,000 compounds share a name about once in 100,000 projects, and
 * a build that has two fails rather than lets one take the other's rules (`registerCompounds`).
 */
const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'

/** A seed for the second hash, so its bits are independent of the first's. */
const SECOND_SEED = 0x9e3779b9

export const compoundClassName = (atoms: readonly string[], prefix = '') => {
  const identity = [...atoms].sort().join(' ')
  let first = hash32(identity)
  let second = hash32b(identity, SECOND_SEED)
  let code = ''
  for (let i = 0; i < 4; i++) {
    code += ALPHABET[first & 63]
    first >>>= 6
  }
  for (let i = 0; i < 3; i++) {
    code += ALPHABET[second & 63]
    second >>>= 6
  }
  return `${prefix ? `${prefix}-` : ''}_${code}`
}

/** How many characters past the `_` a compound's hash has. */
const HASH_LENGTH = 7

/**
 * The name each of a build's compounds can go by in place of its hash: `_` and the fewest characters
 * of its hash no other compound's starts with, three for ten thousand.
 *
 * A compound's hash is 42 bits so that builds compiled apart name a string alike and never two
 * strings alike, which leaves each name about 28 bits no compressor can take back out of every
 * selector, element and string carrying it. A build that has read every compound of its inventory
 * knows which of those bits tell its compounds apart. The names follow from the compounds alone, so
 * every process building part of an app, a server bundle built apart among them, names each alike;
 * and a compound added or removed changes the names of at most its two neighbours in sorted order.
 *
 * A name is shorter than a hash, so no compound the inventory did not hold, which goes by its hash,
 * nor a library build's, can take one; one that would need all seven characters keeps its hash. A
 * name tells compounds apart within its build alone: two applications built apart name theirs alike,
 * and share a document only under distinct `prefix`es, which their tokens, variables on `:root`, need
 * already unless their configs agree.
 */
export const shortCompoundNames = (compounds: Iterable<string>, prefix = '') => {
  const head = `${prefix ? `${prefix}-` : ''}_`
  const hashes = [...new Set(compounds)]
    .filter((name) => name.length === head.length + HASH_LENGTH && name.startsWith(head))
    .map((name) => name.slice(head.length))
    .sort()
  const shared = (a: string, b: string | undefined) => {
    let length = 0
    if (b === undefined) return length
    while (length < a.length && a[length] === b[length]) length++
    return length
  }
  const names = new Map<string, string>()
  hashes.forEach((hash, index) => {
    const length = Math.max(shared(hash, hashes[index - 1]), shared(hash, hashes[index + 1])) + 1
    if (length < HASH_LENGTH) names.set(`${head}${hash}`, `${head}${hash.slice(0, length)}`)
  })
  return names
}

/** A mergeable atom's name past the prefix: `_`, six characters of merge key, `:`. @see atom-name.ts */
const ATOM = /^_[\w-]{6}:/

/** Whether `token` names a mergeable atom of a build whose classes carry `prefix`. */
export const isAtomClassName = (token: string, prefix = '') => {
  if (!prefix) return ATOM.test(token)
  return token.startsWith(`${prefix}-`) && ATOM.test(token.slice(prefix.length + 1))
}

/** What ends a compound selector outside any parentheses or brackets: whitespace and the combinators. */
const COMBINATORS = new Set([' ', '\t', '\n', '\r', '\f', '>', '+', '~'])

/**
 * Whether a selector condition matches the element its `&` stands for: `&` is in the last compound
 * of each selector it lists, as in `&:hover`, `.dark &`, `&::before` and `& + &`, and not only before
 * a combinator, as in `& > *` and `& :where(svg)`, which match another element. A `&` only inside a
 * pseudo-class's argument, `:is(&)`, reads as another element: reading one wrong leaves an atom off a
 * compound, which costs a few bytes of markup and never a style. @see conditionStylesAnotherElement
 */
export const matchesNestingElement = (selector: string) => {
  let depth = 0
  let quote = ''
  let holds = false
  let combinator = false
  for (let index = 0; index < selector.length; index++) {
    const char = selector[index]!
    if (quote) {
      if (char === '\\') index++
      else if (char === quote) quote = ''
      continue
    }
    if (depth === 0) {
      if (char === ',') {
        if (!holds) return false
        holds = false
        combinator = false
        continue
      }
      if (COMBINATORS.has(char)) {
        combinator = true
        continue
      }
      // A combinator before this, and not just whitespace at the end: a compound starts here.
      if (combinator) {
        holds = false
        combinator = false
      }
      if (char === '&') holds = true
    }
    if (char === '\\') index++
    else if (char === '"' || char === "'") quote = char
    else if (char === '(' || char === '[') depth++
    else if (char === ')' || char === ']') depth--
  }
  return holds
}

/**
 * Whether a condition, as `Conditions.getRaw` reads it, styles an element other than the one carrying
 * the class: a selector that does, or any part of a condition of several, since nesting one selector
 * in another keeps the element the inner one moved to. An at-rule styles the element it did.
 *
 * A compound leaves an atom written under one off (`compoundOnce` in `fold.ts`): the selector it would
 * be given beside the atom's, `._cmp > *`, names no class of the element it matches, and Chrome files
 * it under that element's tag or attribute, or nowhere, and checks it against every element there is
 * at every style recalculation, one selector for each compound of the atom. A production app's sheet
 * held 2,800 of them, 900 filed nowhere, and its home page of 2,300 elements restyled in 14.6 ms with
 * them and 12.5 ms without, every computed style the same. The element carries the atom as it is,
 * and the atom's one selector does for every element carrying it.
 */
export const conditionStylesAnotherElement = (condition: ConditionDetails): boolean => {
  switch (condition.type) {
    case 'at-rule':
      return false
    case 'mixed':
      return condition.value.some(conditionStylesAnotherElement)
    case 'multi-block':
      return condition.value.some(conditionStylesAnotherElement)
    default:
      return !matchesNestingElement(condition.raw)
  }
}

/** A compound and its atoms as a fold reports them, one string: the name, then each atom. */
export const compoundEntry = (name: string, atoms: readonly string[]) => [name, ...atoms].join(' ')

/** The name and atoms of an entry `compoundEntry` wrote. */
export const parseCompoundEntry = (entry: string) => {
  const [name = '', ...atoms] = entry.split(' ')
  return { name, atoms }
}

/**
 * What a prune records beside the classes a sheet lost, so a later environment can tell a compound
 * the sheet gave no rules: that the sheet was given compounds at all, and each compound it was.
 * Neither can be a class, which never holds a NUL. @see aliasCompoundClasses
 */
export const COMPOUND_LEDGER = '\0compounds'
export const aliasedCompoundMark = (name: string) => `\0compound ${name}`

/** Whether the sheet whose prune recorded `record` gives `className`, a compound, no rules. */
export const compoundLostIn = (record: ReadonlySet<string>, className: string) =>
  record.has(COMPOUND_LEDGER) && !record.has(aliasedCompoundMark(className))
