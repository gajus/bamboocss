import { describe, expect, test } from 'vitest'
import { writtenClasses } from '../src/written-classes'

/**
 * Whether a build's emitted chunks still write a class, which decides whether the sheet keeps its
 * rules once the bundler has removed code. A class the compiler did not shape, or one some code may
 * write escaped, always counts as written: the only safe mistake is to keep a rule.
 */
const atom = (key: string, value: string) => `_${key}:${value}`

describe('a class the compiler shaped', () => {
  test('counts as written where any chunk writes it, and not where none does', () => {
    const kept = atom('AbCdEf', 'h5u26')
    const gone = atom('AbCdEf', 'x9Q-_')
    const compound = '_z8wXqn7'
    const written = writtenClasses(
      [`const a = "x ${kept}"`, `export default {className:\`${compound}\`}`],
      [kept, gone, compound, '_Q0q0q0q'],
    )
    expect(written(kept)).toBe(true)
    expect(written(compound)).toBe(true)
    expect(written(gone)).toBe(false)
    expect(written('_Q0q0q0q')).toBe(false)
  })

  test('is found among atoms sharing its property and conditions, wherever it stands', () => {
    const atoms = Array.from({ length: 200 }, (_, index) => atom('KeyKey', `v${String(index).padStart(4, '0')}`))
    const code = atoms.filter((_, index) => index % 3 === 0).join(' ')
    const written = writtenClasses([code], atoms)
    expect(atoms.filter(written)).toEqual(atoms.filter((_, index) => index % 3 === 0))
  })

  test('is told from atoms of the same key that differ in length', () => {
    const atoms = ['1px', '10px', '100px', '1.5px', '[100%]'].map((value) => atom('AbCdEf', `w_${value}`))
    const written = writtenClasses([`"${atoms[1]} ${atoms[4]}"`], atoms)
    expect(atoms.filter(written)).toEqual([atoms[1], atoms[4]])
    // One that starts another written is taken as written, which keeps a rule it may not need.
    const [red, shade] = [atom('AbCdEf', 'c_red'), atom('AbCdEf', 'c_red.500')]
    expect(writtenClasses([`"${shade}"`], [red, shade])(red)).toBe(true)
  })

  test('is found right after another underscore, as a minifier may leave one', () => {
    const name = '_AbCdEfG'
    expect(writtenClasses([`var __${name.slice(1)}=1;"_${name}"`], [name])(name)).toBe(true)
    expect(writtenClasses([`"__${name}"`], [name])(name)).toBe(true)
  })

  test('is read past its prefix, and found by what follows it', () => {
    const name = `ui-${atom('AbCdEf', 'h5u26')}`
    expect(writtenClasses([`"${name}"`], [name], 'ui')(name)).toBe(true)
    expect(writtenClasses([`"x"`], [name], 'ui')(name)).toBe(false)
  })

  test('readable, is judged while its characters are written as they are', () => {
    const name = atom('AbCdEf', 'md:w_[480px]')
    expect(writtenClasses([`"${name}"`], [name])(name)).toBe(true)
    expect(writtenClasses(['""'], [name])(name)).toBe(false)
  })
})

describe('a compound the build named shorter than its hash', () => {
  test('is judged where the build says it named one, and found by its whole name', () => {
    const [kept, gone] = ['_Qzab', '_Qzac']
    const written = writtenClasses([`jsx("div",{className:"${kept}"})`], [kept, gone], '', new Set([kept, gone]))
    expect(written(kept)).toBe(true)
    expect(written(gone)).toBe(false)
  })

  test('is found whatever the names have in common', () => {
    const names = ['_Qzab', '_Qzcd', '_Xyef']
    expect(names.filter(writtenClasses(['"_Xyef _Qzcd"'], names, '', new Set(names)))).toEqual(['_Qzcd', '_Xyef'])
  })

  test('is found where it stands whole, not where it starts a longer class or word', () => {
    const names = ['_ab', '_cd', '_e', '_fg', '_hi']
    const codes = ['jsx("i",{className:"_abQx7Rz"});var _cdef=1', '`_e ${x}`', 'x("_fg")', 'y=_hi']
    expect(names.filter(writtenClasses(codes, names, '', new Set(names)))).toEqual(['_e', '_fg', '_hi'])
  })

  test('is read past its prefix', () => {
    const name = 'ui-_Qzab'
    expect(writtenClasses([`"${name}"`], [name], 'ui', new Set([name]))(name)).toBe(true)
    expect(writtenClasses(['"x"'], [name], 'ui', new Set([name]))(name)).toBe(false)
  })

  test('counts as written where the build does not say it named one, too short to be the compiler’s', () => {
    expect(writtenClasses(['""'], ['_Qzab'])('_Qzab')).toBe(true)
  })
})

describe('counts as written whatever the chunks say', () => {
  test.each([
    ['a class written by hand', 'card'],
    ['a class starting with an underscore, too short to be the compiler’s', '_card'],
    ['a readable name holding a quote, which a string writes escaped', atom('AbCdEf', 'content_"x"')],
    ['a readable name holding a backslash', atom('AbCdEf', 'content_\\2014')],
    ['a readable name holding a character past ASCII, which a minifier may escape', atom('AbCdEf', 'content_→')],
    ['a readable name holding an ampersand, which an HTML attribute escapes', atom('AbCdEf', 'content_&')],
  ])('%s', (_, name) => {
    expect(writtenClasses(['"nothing"'], [name])(name)).toBe(true)
  })

  test('a class it was not asked about', () => {
    expect(writtenClasses(['""'], [])('_AbCdEfG')).toBe(true)
  })

  test('a class under another prefix than the build’s', () => {
    expect(writtenClasses(['""'], ['_AbCdEfG'], 'ui')('_AbCdEfG')).toBe(true)
  })
})

test('reads no code once every class is found', () => {
  const name = '_AbCdEfG'
  let read = 0
  const codes = (function* () {
    for (const code of [`"${name}"`, 'unread', 'unread']) {
      read++
      yield code
    }
  })()
  expect(writtenClasses(codes, [name])(name)).toBe(true)
  expect(read).toBe(1)
})
