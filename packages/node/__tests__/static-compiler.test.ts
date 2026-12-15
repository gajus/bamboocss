import { describe, expect, test } from 'vitest'
import { isStaticCompilerActive as isStaticCompilerActiveFromRoot } from '../src'
import { isStaticCompilerActive, markStaticCompilerActive } from '../src/static-compiler'

describe('the static compiler boundary', () => {
  test('the lightweight subpath and established root exports share one realm flag', () => {
    const realm = globalThis as Record<symbol, unknown>
    const flag = Symbol.for('bamboocss.static-compiler')
    const previous = realm[flag]

    try {
      realm[flag] = false
      expect(isStaticCompilerActive()).toBe(false)
      expect(isStaticCompilerActiveFromRoot()).toBe(false)

      markStaticCompilerActive()
      expect(isStaticCompilerActive()).toBe(true)
      expect(isStaticCompilerActiveFromRoot()).toBe(true)
    } finally {
      if (previous === undefined) Reflect.deleteProperty(realm, flag)
      else realm[flag] = previous
    }
  })
})
