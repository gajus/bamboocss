import { hash32, hash32b } from '@bamboocss/shared'

/**
 * One class standing for the atoms of a class string nothing merges again.
 *
 * Atoms are what lets the runtime `cx` merge a component's classes with the ones it is handed, and
 * what every element pays for in markup: one name per declaration. A class string the compiler writes
 * where only an element reads it — `<div className={css({ … })}>` — is never merged again, so the
 * production build writes one class there instead, and the stylesheet gives it every rule its atoms
 * have, by adding it to each of their selectors (`aliasCompoundClasses`). The element then matches the
 * rules it matched before, in the same sublayers and the same order, which is all the cascade reads:
 * nothing about precedence changes, whatever else the element carries.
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

/** A mergeable atom's name past the prefix: `_`, six characters of merge key, `:`. @see atom-name.ts */
const ATOM = /^_[\w-]{6}:/

/** Whether `token` names a mergeable atom of a build whose classes carry `prefix`. */
export const isAtomClassName = (token: string, prefix = '') => {
  if (!prefix) return ATOM.test(token)
  return token.startsWith(`${prefix}-`) && ATOM.test(token.slice(prefix.length + 1))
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
