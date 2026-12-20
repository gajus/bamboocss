import { withoutMergeCodes } from '@bamboocss/fixture'
import type { ConditionDetails } from '@bamboocss/types'
import type postcss from 'postcss'
import { vi } from 'vitest'
import { Layers, type UtilitySublayerKey } from '../src/layers'
import { compareConditionOrder } from '../src/sort-style-rules'

/** A sublayer of the utilities as a sheet ordered it, and the layer it went into. */
export interface SublayerSeen {
  /** Its specificity and property priority, `s010-p3000`, as sublayers were once named. */
  name: string
  key: UtilitySublayerKey
  /** The selectors of its rules, merge codes left out. */
  selectors: string[]
  layer: number
}

/**
 * Every sublayer of normal declarations `write` orders, in order: its key, its rules and its layer.
 * Layers are named by position, so the key a rule was written under is read where it is decided.
 */
export const sublayersOf = (write: () => unknown): SublayerSeen[] => {
  const spy = vi.spyOn(Layers.prototype as any, 'layerSublayers')
  try {
    write()
    const call = spy.mock.calls.at(-1)
    if (!call) return []
    const sublayers = call[0] as Array<{ key: UtilitySublayerKey; atRule: postcss.AtRule }>
    const layers = spy.mock.results.at(-1)!.value as number[]
    return sublayers.map(({ key, atRule }, at) => {
      const selectors: string[] = []
      atRule.walkRules((rule) => void selectors.push(...rule.selectors.map((each) => withoutMergeCodes(each))))
      const [ids, classes, elements] = key.specificity
      return { name: `s${ids}${classes}${elements}-p${key.priority}`, key, selectors, layer: layers[at]! }
    })
  } finally {
    spy.mockRestore()
  }
}

/** The sublayer a selector was written into. */
export const sublayerWith = (sublayers: readonly SublayerSeen[], selector: string) =>
  sublayers.find(({ selectors }) => selectors.includes(selector))

/** Whether two sublayers' conditions rank alike, as one condition written twice does. */
export const sameConditions = (a: ConditionDetails[] | undefined, b: ConditionDetails[] | undefined) =>
  compareConditionOrder(a, b) === 0
