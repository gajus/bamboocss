import { describe, expect, test } from 'vitest'
import { componentClass, componentRules, type ComponentRule } from '../src/component-recipe'

const rulesOf = (...configs: Array<Parameters<typeof componentRules>[0]>) => {
  const rules = new Map<string, ComponentRule>()
  for (const config of configs) componentRules(config, '', rules)
  return rules
}

describe('recipe class names', () => {
  test('code the position and six characters of the styles', () => {
    expect(componentClass('', 0, { color: 'red' })).toMatch(/^_r-0-[\w-]{6}$/)
    expect(componentClass('app', 37, { color: 'red' })).toMatch(/^app-_r-11-[\w-]{6}$/)
  })

  test('recipes writing the same styles at one position share a rule', () => {
    expect(rulesOf({ base: { color: 'red' } }, { base: { color: 'red' } }).size).toBe(1)
  })

  // Found by hashing colors until two names met.
  test('two styles hashing to one name fail the build', () => {
    const [a, b] = [{ color: 'c220917' }, { color: 'c245939' }]
    expect(componentClass('', 0, a)).toBe(componentClass('', 0, b))
    expect(() => rulesOf({ base: a }, { base: b })).toThrow(/hash to one class name/)
    expect(rulesOf({ base: a }, { variants: { tone: { b } } }).size).toBe(2)
  })
})
