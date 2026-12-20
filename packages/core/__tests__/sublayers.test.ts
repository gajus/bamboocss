import { createRuleProcessor, withoutMergeCodes } from '@bamboocss/fixture'
import postcss from 'postcss'
import { describe, expect, test } from 'vitest'
import { cascadeOrder } from './cascade-oracle'
import { sublayersOf, sublayerWith } from './sublayer-keys'

/**
 * Utilities are written into cascade sublayers keyed by specificity, condition and property
 * priority, so that their precedence no longer depends on the order rules appear in — the
 * property a sheet split per chunk cannot promise. Sublayers whose order decides nothing share one
 * cascade layer. The oracle in `cascade-oracle.test.ts` is the proof that the winners are
 * unchanged; these pin the shape that proof relies on.
 */
const sheetFor = (...styles: Parameters<ReturnType<typeof createRuleProcessor>['css']>[0][]) => {
  const processor = createRuleProcessor()
  for (const style of styles) processor.css(style)
  return withoutMergeCodes(processor.toCss())
}

/** The sublayers a sheet of `styles` orders, each with the layer it went into. */
const sublayersFor = (...styles: Parameters<typeof sheetFor>) => sublayersOf(() => sheetFor(...styles))

/** The layer statement inside `utilities`, and which layer each selector was written into. */
const inspect = (css: string) => {
  const root = postcss.parse(css)
  let declared: string[] = []
  const layerOf = new Map<string, string>()
  root.walkAtRules('layer', (layer) => {
    const parent = layer.parent
    if (!parent || parent.type !== 'atrule' || (parent as postcss.AtRule).params !== 'utilities') return
    if (!layer.nodes) {
      declared = layer.params.split(',').map((name) => name.trim())
      return
    }
    layer.walkRules((rule) => {
      for (const selector of rule.selectors) layerOf.set(selector, layer.params)
    })
  })
  return { declared, layerOf }
}

describe('utility sublayers', () => {
  test('declares every layer in order, before any rule, and writes each rule into one', () => {
    const css = sheetFor({ color: 'red.500', md: { color: 'green.500' } })
    const { declared, layerOf } = inspect(css)

    // As specific as each other and setting one property, so the breakpoint's takes a later layer.
    expect(declared).toEqual(['u0', 'u1'])
    expect(layerOf.get('.c_red\\.500')).toBe('u0')
    expect(layerOf.get('.md\\:c_green\\.500')).toBe('u1')
    // The statement comes first inside the layer, so a rule can never establish an order.
    expect(css.indexOf('@layer u0, u1;')).toBeLessThan(css.indexOf('.c_red'))
  })

  test('shares a layer among sublayers whose order decides nothing', () => {
    // `margin` sets nothing `color` does, and the hover's `color` is more specific.
    const styles = { color: 'red.500', margin: '4', _hover: { color: 'blue.500' } }

    expect(sublayersFor(styles).map(({ name, layer }) => [name, layer])).toEqual([
      ['s010-p1000', 0],
      ['s010-p3000', 0],
      ['s020-p3000', 0],
    ])
    expect(inspect(sheetFor(styles)).declared).toEqual(['u0'])
  })

  test('orders by specificity first, whatever the sorter would have done', () => {
    // A breakpoint sorts after a hover, and used to be written after it; it has lower
    // specificity, so it now sits in an earlier sublayer and the hover still wins on overlap.
    const styles = { _hover: { color: 'blue.500' }, md: { color: 'green.500' } }

    expect(sublayersFor(styles).map(({ name, selectors }) => [name, selectors])).toEqual([
      ['s010-p3000', ['.md\\:c_green\\.500']],
      ['s020-p3000', ['.hover\\:c_blue\\.500:is(:hover, [data-hover])']],
    ])
    expect(cascadeOrder(sheetFor(styles)).color!.at(-1)).toBe('.hover\\:c_blue\\.500:is(:hover, [data-hover])')
  })

  test('then by the sorter’s condition order, then property priority', () => {
    const sublayers = sublayersFor({ padding: '4', paddingTop: '2', md: { padding: '6', paddingTop: '3' } })

    // Bare before conditional; within each, shorthand (1000) before longhand (4000). Each sets
    // `padding-top` as specifically as the one before it, so each takes a layer of its own.
    expect(sublayers.map(({ name, selectors, layer }) => [name, selectors, layer])).toEqual([
      ['s010-p1000', ['.p_4'], 0],
      ['s010-p4000', ['.pt_2'], 1],
      ['s010-p1000', ['.md\\:p_6'], 2],
      ['s010-p4000', ['.md\\:pt_3'], 3],
    ])
  })

  test('takes a logical side to meet each physical one, and nothing else of its group', () => {
    const layers = (styles: Parameters<typeof sheetFor>[0]) => sublayersFor(styles).map(({ layer }) => layer)

    // A writing mode resolves `margin-inline-start` to any physical side.
    expect(layers({ marginInlineStart: '2', md: { marginLeft: '4' } })).toEqual([0, 1])
    expect(layers({ marginInlineStart: '2', md: { marginTop: '4' } })).toEqual([0, 1])
    // One element resolves its two inline sides to two physical ones, and two physical sides are two.
    expect(layers({ marginInlineStart: '2', md: { marginInlineEnd: '4' } })).toEqual([0, 0])
    expect(layers({ marginLeft: '2', md: { marginRight: '4' } })).toEqual([0, 0])
    expect(layers({ margin: '2', md: { marginTop: '4' } })).toEqual([0, 1])
  })

  test('meets a pseudo-element only where a rule styles it too', () => {
    const layers = (styles: Parameters<typeof sheetFor>[0]) =>
      sublayersFor(styles).map(({ name, layer }) => [name, layer])

    // `& span` and `&::before` are as specific, (0,1,1), but style two different things.
    expect(layers({ '& span': { color: 'red' }, md: { _before: { color: 'blue' } } })).toEqual([
      ['s011-p3000', 0],
      ['s011-p3000', 0],
    ])
    expect(layers({ '& span': { color: 'red' }, md: { '& p': { color: 'blue' } } })).toEqual([
      ['s011-p3000', 0],
      ['s011-p3000', 1],
    ])
  })

  test('puts every important declaration in one final layer', () => {
    const css = sheetFor({ color: 'red.500!', md: { padding: '6!' }, _hover: { color: 'blue.500' } })
    const { declared, layerOf } = inspect(css)

    expect(declared.at(-1)).toBe('important')
    expect(layerOf.get('.c_red\\.500\\!')).toBe('important')
    expect(layerOf.get('.md\\:p_6\\!')).toBe('important')
    expect(layerOf.get('.hover\\:c_blue\\.500:is(:hover, [data-hover])')).not.toBe('important')
  })

  test('splits a selector list by member when the members differ in specificity', () => {
    const sublayers = sublayersFor({ _placeholder: { color: 'gray.400' } })

    expect(sublayerWith(sublayers, '.placeholder\\:c_gray\\.400::placeholder')?.name).toBe('s011-p3000')
    expect(sublayerWith(sublayers, '.placeholder\\:c_gray\\.400[data-placeholder]')?.name).toBe('s020-p3000')
  })

  test('counts a descendant condition’s own selector towards specificity', () => {
    const sublayers = sublayersFor({ _groupHover: { opacity: '1' }, '& > p': { opacity: '0.5' } })

    expect(sublayerWith(sublayers, '.group:is(:hover, [data-hover]) .groupHover\\:op_1')?.name).toBe('s030-p3000')
    expect(sublayerWith(sublayers, '.\\[\\&_\\>_p\\]\\:op_0\\.5 > p')?.name).toBe('s011-p3000')
  })

  /**
   * `&:nth-child(2 of .x.y)` is (0,4,0) in the browser: the atom's class, the pseudo-class and
   * `.x.y`. Counted as the pseudo-class alone, it was put at (0,2,0), and `&.p.q` at (0,3,0) won
   * where both apply.
   */
  test('counts the selector `:nth-child(… of S)` names', () => {
    const styles = { '&:nth-child(2 of .x.y)': { color: 'red' }, '&.p.q': { color: 'blue' } }
    const sublayers = sublayersFor(styles)
    const nth = sublayers
      .flatMap(({ selectors }) => selectors)
      .find((selector) => selector.endsWith(':nth-child(2 of .x.y)'))!

    expect(sublayerWith(sublayers, nth)?.name).toMatch(/^s040-/)
    expect(cascadeOrder(sheetFor(styles)).color!.at(-1)).toBe(nth)
  })

  test('asks for the layer root more than once without repeating the statement', () => {
    const processor = createRuleProcessor()
    processor.css({ color: 'red.500' })
    const sheet = processor.sheet
    sheet.processDecoder(processor.decoder)
    const once = sheet.toCss()
    const twice = sheet.toCss()

    expect(twice).toBe(once)
    expect(once.match(/@layer u0;/g)).toHaveLength(1)
  })
})
