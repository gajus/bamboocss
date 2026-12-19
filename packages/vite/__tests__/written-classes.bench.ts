import { bench, describe } from 'vitest'
import { writtenClasses } from '../src/written-classes'

/**
 * What finding a build's classes in its emitted chunks costs (`writtenClasses`), which the output pass
 * of a `vite build` of one environment runs once per output: a pass over the code, with a lookup at
 * each underscore in it.
 *
 * 4,000 classes, 3,000 atoms and 1,000 compounds, half of each written, in chunks of 1 MB and 10 MB
 * with an underscore in about every 190 characters, near what Vite's output of a React or Solid app
 * has (3.6 to 5.8 in 1,000). Hashed, the atoms come ten to each of 300 property-and-condition keys.
 * Readable (`hash: false`), a third of them are widths of one key, which share the seven characters
 * the scan looks a class up by and differ in length. Short, the compounds go by names an application's
 * build gives them, two to four characters of their hash. Read against a pass over the same code that
 * only finds each underscore, the floor any such scan pays.
 */
const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'
const code = (index: number, length: number) =>
  Array.from({ length }, (_, at) => ALPHABET[(index * 31 + at * 17 + ((index >> at) & 7)) % 64]).join('')
const compounds = Array.from({ length: 1000 }, (_, index) => `_${code(index + 7919, 7)}`)
/**
 * As `shortCompoundNames` cuts them, no name starting another: two characters of a hash for a few, four
 * for a few more, and three for most, as a production app's 13,173 were.
 */
const shortNames = (() => {
  const digits = (value: number, length: number) =>
    Array.from({ length }, (_, at) => ALPHABET[(value >> ((length - 1 - at) * 6)) & 63]).join('')
  const heads = [
    ...Array.from({ length: 64 }, (_, index) => `Z${ALPHABET[index]}`),
    ...Array.from({ length: 36 }, (_, index) => `Y${digits(index * 97, 3)}`),
  ]
  for (let index = 0; heads.length < 1000; index++) {
    const head = digits((index * 1009 + 7) % 262_144, 3)
    if (head[0] !== 'Z' && head[0] !== 'Y') heads.push(head)
  }
  return heads.map((head) => `_${head}`)
})()
const names = {
  hashed: [...Array.from({ length: 3000 }, (_, index) => `_${code(index % 300, 6)}:${code(index, 5)}`), ...compounds],
  short: [...Array.from({ length: 3000 }, (_, index) => `_${code(index % 300, 6)}:${code(index, 5)}`), ...shortNames],
  readable: [
    ...Array.from({ length: 1000 }, (_, index) => `_RO16FJ:w_[${index / 4}px]`),
    ...Array.from({ length: 2000 }, (_, index) => `_${code(index % 299, 6)}:p_[${index}px]`),
    ...compounds,
  ],
}

const chunkOf = (megabytes: number, written: string[]) => {
  const lines: string[] = []
  let size = 0
  for (let index = 0; size < megabytes * 1_000_000; index++) {
    const line =
      `function f${index}(t,e){var n=t.items[${index % 97}],r=n&&n.key===e?n.value:null;if(r==null)return t.fallback(e,${index});` +
      `for(var o=0;o<r.length;o++)if(r[o]===e)return o;return t._index+${index}}`
    lines.push(line)
    size += line.length + 1
  }
  // The classes the chunk writes, spread through it as a bundle spreads its modules.
  const step = Math.floor(lines.length / written.length)
  written.forEach((className, index) => {
    lines[index * step] += `;var c${index}="${className}"`
  })
  return lines.join('\n')
}

const underscores = (codes: string[]) => {
  let count = 0
  for (const chunk of codes) for (let at = chunk.indexOf('_'); at !== -1; at = chunk.indexOf('_', at + 1)) count++
  return count
}

for (const [shape, megabytes] of [
  ['hashed', 1],
  ['hashed', 10],
  ['readable', 1],
  ['short', 1],
] as const) {
  const classNames = names[shape]
  const short = shape === 'short' ? new Set(shortNames) : undefined
  const written = classNames.filter((_, index) => index % 2 === 0)
  const codes = [chunkOf(megabytes, written)]
  // A scan that stopped finding the classes would time a different pass.
  const check = writtenClasses(codes, classNames, '', short)
  if (classNames.filter(check).length !== written.length) throw new Error('Expected half the classes written.')
  const benchOptions = { iterations: 20, warmupIterations: 5, time: 1000 }

  describe(`${classNames.length} ${shape} classes in ${megabytes} MB of code`, () => {
    bench(
      'control: find each underscore',
      () => {
        underscores(codes)
      },
      benchOptions,
    )

    bench(
      'writtenClasses',
      () => {
        writtenClasses(codes, classNames, '', short)
      },
      benchOptions,
    )
  })
}
