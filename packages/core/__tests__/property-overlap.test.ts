import { describe, expect, test } from 'vitest'
import { propertiesCompete, propertyFootprint, selectorPlace } from '../src/property-overlap'
import chrome from './chrome-shorthands.json' with { type: 'json' }

/** `WebkitMaskImage` as CSS spells it, `-webkit-mask-image`. */
const hyphenate = (name: string) =>
  name
    .replace(/^(Webkit|Moz|ms)(?=[A-Z])/, (vendor) => `-${vendor.toLowerCase()}`)
    .replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)

/**
 * What sets what is Chrome's answer, from `scripts/chrome-shorthands.ts`: each property set to
 * `inherit`, and the longhands that took it. The tables were read from Chromium's and MDN's data,
 * not from this, so it checks them.
 */
const sets = Object.entries(chrome.shorthands as Record<string, string[]>).map(
  ([name, longhands]) => [hyphenate(name), longhands.map(hyphenate)] as const,
)

describe('properties that compete', () => {
  test('as Chrome sets them: each property and every longhand it sets', () => {
    const missed = sets.flatMap(([property, longhands]) =>
      longhands
        .filter((longhand) => !propertiesCompete(property, longhand))
        .map((longhand) => `${property} ${longhand}`),
    )

    expect(sets.length).toBeGreaterThan(200)
    expect(missed).toEqual([])
  })

  test('as Chrome sets them: two properties setting one longhand', () => {
    const missed: string[] = []
    for (const [a, first] of sets) {
      for (const [b, second] of sets) {
        if (a < b && first.some((longhand) => second.includes(longhand)) && !propertiesCompete(a, b))
          missed.push(`${a} ${b}`)
      }
    }

    expect(missed).toEqual([])
  })

  // Which `Layers` counts on, asking it one way round.
  test('either way round: what one reads the other writes, and the other way about', () => {
    const unknown = ['font-foo', 'foo', 'foo-bar', '-webkit-foo-bar', '--foo']
    const footprints = [...new Set([...sets.flatMap(([name, longhands]) => [name, ...longhands]), ...unknown])].map(
      (name) => {
        const { reads, writes } = propertyFootprint(name)
        return { name, reads: new Set(reads), writes }
      },
    )
    const oneWay: string[] = []
    for (const a of footprints) {
      for (const b of footprints) {
        if (a.writes.some((key) => b.reads.has(key)) !== b.writes.some((key) => a.reads.has(key))) {
          oneWay.push(`${a.name} ${b.name}`)
        }
      }
    }

    expect(oneWay).toEqual([])
  })

  test.each([
    // A shorthand meets what it sets, its reset-only longhands too.
    ['font', 'line-height', true],
    ['font', 'font-kerning', true],
    ['inset', 'top', true],
    // Two shorthands meet where they share a longhand, `text-wrap-mode` here.
    ['white-space', 'text-wrap', true],
    ['border', 'border-radius', false],
    ['color', 'color-scheme', false],
    ['color', 'margin', false],
    // A logical side meets every physical one a writing mode can resolve it to, and no logical one.
    ['margin-inline-start', 'margin-left', true],
    ['margin-inline-start', 'margin-top', true],
    ['border', 'border-inline-start-color', true],
    ['margin-inline-start', 'margin-inline-end', false],
    ['margin-left', 'margin-right', false],
    // A legacy name is the property it stands for, prefixed or not.
    ['-webkit-box-shadow', 'box-shadow', true],
    ['grid-gap', 'column-gap', true],
    ['word-wrap', 'overflow-wrap', true],
    // A name the tables do not hold meets what its name extends, and what extends it.
    ['font-foo', 'font', true],
    ['foo', 'foo-bar', true],
    ['foo', 'bar', false],
    // A custom property is its name alone; `all` meets everything.
    ['--a', '--a', true],
    ['--a', '--b', false],
    ['--a', 'color', false],
    ['all', 'color', true],
  ])('%s and %s: %s', (a, b, expected) => {
    expect(propertiesCompete(a, b)).toBe(expected)
    expect(propertiesCompete(b, a)).toBe(expected)
  })
})

describe('where a selector’s declarations meet others', () => {
  test.each([
    ['.a', '0.1.0'],
    ['.a:hover', '0.2.0'],
    ['.a:nth-child(2 of .x.y)', '0.4.0'],
    ['.a::before', '0.1.1::before'],
    ['.a:before', '0.1.1::before'],
    ['.a::-webkit-inner-spin-button', '0.1.1::-webkit-inner-spin-button'],
    // A part or a slotted element is an element a rule could match as itself.
    ['.a::part(label)', '0.1.1'],
    // An escaped colon is the class's, and a string is read past.
    ['.a\\:before', '0.1.0'],
    ['.a[data-x="::after"]', '0.2.0'],
  ])('%s: %s', (selector, place) => {
    expect(selectorPlace(selector)).toBe(place)
  })
})
