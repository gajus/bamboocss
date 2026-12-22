import { createContext } from '@bamboocss/fixture'
import type { Dict } from '@bamboocss/types'
import { bench, describe } from 'vitest'

/**
 * Putting the utilities' sublayers in order and each in a layer, which writing a sheet does once its
 * rules are read (`Layers.orderUtilitySublayers`), of 4,000 utilities: twenty properties under twenty
 * conditions, ten values each. `toCss` around it is mostly the postcss pipeline, where a change here
 * reads as noise, and `static-css-*.bench.ts` stop before it but for one case.
 *
 * Each sheet is a new one, as a build's and a dev server's are, so its rules are read into it first.
 * The control does that alone, and what the others take beyond it is the ordering. What costs there
 * is two properties of one sublayer that set one value, `borderColor` and `borderTop`, whose rules
 * have to be told apart (`tieBlocks`): two sublayers in three here, and one in eighty of a
 * production app's.
 */
const CONDITIONS = [
  ['_hover', '_focus', '_active', '_disabled', '_first', '_last', '_groupHover', '_before', '_after', '_print'],
  ['sm', 'md', 'lg', 'xl', '2xl', '_dark', '_ltr', '_rtl', '&[data-open]', '& > p'],
].flat()

/** Ten shorthands and ten longhands, so each condition has a sublayer of either. */
const APART =
  'padding margin borderRadius gap overflow flex transition outline columns inset ' +
  'color backgroundColor fontSize lineHeight display opacity zIndex letterSpacing cursor visibility'
/** The same, but for pairs that set one value: a side beside a part, and `position` beside `srOnly`. */
const TIED =
  'padding margin borderRadius gap overflow flex borderTop borderBottom borderColor borderWidth ' +
  'color backgroundColor fontSize lineHeight display opacity zIndex letterSpacing position srOnly'

const valueOf = (property: string, at: number) => {
  if (property === 'srOnly') return true
  return property === 'borderTop' || property === 'borderBottom'
    ? `${at + 1}px solid${at % 2 ? ' red' : ''}`
    : `${at}px`
}

/** A project's rules, and what reads them into a new sheet. */
const projectOf = (properties: string, important = '') => {
  const { encoder, decoder, createSheet } = createContext()
  for (const condition of CONDITIONS) {
    for (const property of properties.split(' ')) {
      for (let at = 0; at < 10; at++) {
        const value = valueOf(property, at)
        const style: Dict = { [condition]: { [property]: value === true ? value : `${value}${important}` } }
        encoder.processAtomic(style)
      }
    }
  }
  decoder.collect(encoder)
  return () => {
    const sheet = createSheet()
    sheet.processDecoder(decoder)
    return sheet['context'].layers
  }
}

const apart = projectOf(APART)
const tied = projectOf(TIED)
const important = projectOf(TIED, '!')

const opts = { warmupIterations: 10, time: 2000 }

describe('ordering the layers of 4,000 utilities', () => {
  bench('reading them alone (control)', () => void tied(), opts)
  bench('none setting a value another of its sublayer sets', () => void apart().getLayerRoot('utilities'), opts)
  bench('some setting a value another of their sublayer sets', () => void tied().getLayerRoot('utilities'), opts)
  bench('the same, each important', () => void important().getLayerRoot('utilities'), opts)
})
