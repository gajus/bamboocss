import { describe, expect, test } from 'vitest'
import { type CxSegments, cxJoin } from '../src/cx-join'

/** A table as compiled code declares it: nothing joined yet, then the segments. */
const tableOf = (...segments: Array<string | string[]>): CxSegments => [[], ...segments]

/**
 * What a `cx()` the Vite compiler wrote in segments reads at runtime. The selection is a number
 * whose digits are each group's answer, the first group's the lowest, in a base of that group's
 * answers. What it joins it keeps in the table's first slot, by selection.
 */
describe('cxJoin', () => {
  test("joins the constant classes and each group's answer", () => {
    const segments = tableOf('a b', ['c', 'd', 'e'], ['f', ''])
    // Group one answers 0..2, group two 0..1 in steps of three.
    expect(cxJoin(segments, 0)).toBe('a b c f')
    expect(cxJoin(segments, 2)).toBe('a b e f')
    expect(cxJoin(segments, 3)).toBe('a b c')
    expect(cxJoin(segments, 5)).toBe('a b e')
  })

  test('leaves out an empty constant and an empty answer', () => {
    const segments = tableOf(['', 'x'], ['', 'y'])
    expect(cxJoin(segments, 0)).toBe('')
    expect(cxJoin(segments, 1)).toBe('x')
    expect(cxJoin(segments, 2)).toBe('y')
    expect(cxJoin(segments, 3)).toBe('x y')
  })

  test('decodes every selection of three groups to its own answers', () => {
    const groups = [
      ['a0', 'a1', 'a2'],
      ['b0', 'b1'],
      ['c0', 'c1', 'c2', 'c3'],
    ]
    const segments = tableOf('k', ...groups)
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 2; b++) {
        for (let c = 0; c < 4; c++) {
          expect(cxJoin(segments, a + 3 * b + 6 * c)).toBe(`k a${a} b${b} c${c}`)
        }
      }
    }
  })

  /**
   * A wrapper joining what it is passed with `cx(…, className)` finds a string it has seen in its
   * cache without hashing it again only when it is the same string, so a selection joins once.
   */
  test('keeps the string it joined for a selection in the table, and returns it again', () => {
    const segments = tableOf('constant classes long enough to be a rope', ['one answer', 'another answer'])
    const first = cxJoin(segments, 1)
    expect(segments[0][1]).toBe(first)
    expect(cxJoin(segments, 1)).toBe(first)
    expect(segments[0][0]).toBeUndefined()
  })

  test('joins a selection past those it keeps on every call, the same', () => {
    const groups = Array.from({ length: 13 }, (_, index) => [`x${index}`, `y${index}`])
    const segments = tableOf(...groups)
    const expected = (selection: number) => groups.map((group, index) => group[(selection >> index) & 1]).join(' ')
    // 8192 selections, past the 4096 kept for one table.
    for (let selection = 0; selection < 8192; selection++) {
      expect(cxJoin(segments, selection)).toBe(expected(selection))
    }
    expect(segments[0].length).toBe(4096)
    expect(cxJoin(segments, 8000)).toBe(expected(8000))
  })
})
