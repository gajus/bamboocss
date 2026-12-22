import { createRequire } from 'node:module'
import { join } from 'node:path'
import { transformWithEsbuild } from 'vite'
import { describe, expect, test } from 'vitest'
import { cascadeOrder } from '../../core/__tests__/cascade-oracle'
import { bamboocssCss } from '../src/css'
import { optimizeStaticCssAssets, pruneStaticCss, splitStaticCss } from '../src/css-output-module'
import { createStaticCompilationSession } from '../src/static-session'

/**
 * The layers inside the utilities, which core writes side by side, `u0`, `u1` and on, and an
 * application's build as a tree: the first nine where they were, and the others inside the tenth.
 *
 * Every rule here sets `color` on a class of its own, so every two layers compete and the oracle's
 * ranking of `color` is the order of the layers. A tree has to give the order the names give, in the
 * entry sheet alone and beside any chunk sheets, whichever the document reads first.
 */
const session = (nestsLayers = true) => {
  const created = createStaticCompilationSession()
  created.nestsLayers = nestsLayers
  return created
}

/** The layers of a sheet of `count` positions, as core lists them. */
const layersOf = (count: number) => ['compositions', ...Array.from({ length: count }, (_, at) => `u${at}`), 'important']

const ruleIn = (name: string) =>
  name === 'important' ? `.in-important{color:red!important}` : `.in-${name}{color:red}`

/** A sheet as core writes one, minified, listing `names` and holding a rule in each of `used`. */
const sheet = (names: readonly string[], used: readonly string[] = names) =>
  `@layer reset,base,tokens,utilities;@layer base{*{color:red}}` +
  `@layer utilities{@layer ${names.join(',')};${used.map((name) => `@layer ${name}{${ruleIn(name)}}`).join('')}}` +
  `:root{--made-with-bamboo:🌱}`

/** As core writes it for a build that minifies later, or not at all. */
const spaced = (names: readonly string[], used: readonly string[] = names) =>
  `@layer reset, base, tokens, utilities;\n\n@layer utilities {\n  @layer ${names.join(', ')};\n\n` +
  used
    .map((name) => `  @layer ${name} {\n    ${ruleIn(name).replace('{', ' {\n      ').replace('}', ';\n    }')}\n  }`)
    .join('\n') +
  `\n}\n\n:root {\n  --made-with-bamboo: 🌱;\n}\n`

/** As LightningCSS leaves it: the statement as the order of the blocks, with a name kept for a layer with none. */
const folded = (names: readonly string[], used: readonly string[] = names) => {
  const has = new Set(used)
  let blocks = ''
  let skipped: string[] = []
  const flush = () => {
    if (skipped.length) blocks += `@layer ${skipped.join(',')};`
    skipped = []
  }
  for (const name of names) {
    if (!has.has(name)) skipped.push(name)
    else {
      flush()
      blocks += `@layer ${name}{${ruleIn(name)}}`
    }
  }
  flush()
  return `@layer reset;@layer base{*{color:red}}@layer tokens;@layer utilities{${blocks}}:root{--made-with-bamboo:🌱}`
}

const prune = (css: string, nestsLayers = true) => pruneStaticCss(css, session(nestsLayers))
const colors = (css: string) => cascadeOrder(css).color

/** Every third layer or so, by a fixed sequence, and always the first of `names` and the last. */
const someOf = (names: readonly string[]) => {
  let seed = names.length
  return names.filter((_, at) => {
    seed = (seed * 48271) % 2147483647
    return at === 0 || at === names.length - 1 || seed % 3 === 0
  })
}

const permutations = <T>(items: readonly T[]): T[][] =>
  items.length < 2
    ? [[...items]]
    : items.flatMap((item, at) => permutations(items.filter((_, each) => each !== at)).map((rest) => [item, ...rest]))

/** The text of the utilities layer, whose block is the last thing before the sentinel. */
const utilitiesOf = (css: string) => css.slice(css.indexOf('@layer utilities{'), css.indexOf(':root{'))

describe('the layers inside the utilities, in an application’s build', () => {
  test('stand nine at the top as core has them, and the others in the tenth, nine to a layer', () => {
    const names = layersOf(9000).slice(1, -1)
    const paths = {
      0: 'u0',
      8: 'u8',
      9: 'u9.a.a.a',
      17: 'u9.a.a.i',
      18: 'u9.a.b.a',
      89: 'u9.a.i.i',
      90: 'u9.b.a.a',
      92: 'u9.b.a.c',
      538: 'u9.g.e.h',
      2114: 'u9.z.i.i',
      2115: 'u9.aa.a.a',
      8999: 'u9.dg.i.i',
    }
    for (const [position, path] of Object.entries(paths)) {
      const css = prune(sheet(names, [`u${position}`]))
      const blocks = [...utilitiesOf(css).matchAll(/@layer ([a-z\d]+)\{/g)].map((match) => match[1])
      expect(blocks.join('.'), position).toBe(`utilities.${path}`)
    }
  })

  test('say their order at each level that skips a layer, as far as the last one used', () => {
    const names = layersOf(100).slice(1, -1)

    expect(utilitiesOf(prune(sheet(names, ['u0', 'u1', 'u9', 'u20', 'u99'])))).toBe(
      '@layer utilities{@layer u0,u1,u2,u3,u4,u5,u6,u7,u8,u9;' +
        '@layer u0{.in-u0{color:red}}' +
        '@layer u1{.in-u1{color:red}}' +
        '@layer u9{' +
        '@layer a{@layer a{@layer a{.in-u9{color:red}}}@layer b{@layer a,b,c;@layer c{.in-u20{color:red}}}}' +
        '@layer b{@layer a,b;@layer b{@layer a{.in-u99{color:red}}}}' +
        '}}',
    )
    expect(utilitiesOf(prune(sheet(names, ['u0', 'u1'])))).toBe(
      '@layer utilities{@layer u0{.in-u0{color:red}}@layer u1{.in-u1{color:red}}}',
    )
  })

  test('stand after the layer of the mixins and before the one of the important declarations', () => {
    const names = layersOf(100)
    const nested = utilitiesOf(prune(sheet(names, ['compositions', 'u0', 'important'])))

    expect(nested).toMatch(/@layer compositions\{[^}]+\}\}@layer u0\{[^}]+\}\}@layer important\{[^}]+\}\}\}$/)
    // One standing before a layer that is used is said to, whether it has a rule itself or not.
    expect(utilitiesOf(prune(sheet(names, ['u0'])))).toMatch(/^@layer utilities\{@layer compositions,u0;@layer u0\{/)
    expect(utilitiesOf(prune(sheet(names, ['compositions'])))).toMatch(/^@layer utilities\{@layer compositions\{/)
    expect(utilitiesOf(prune(sheet(names, ['important'])))).toMatch(
      /^@layer utilities\{@layer compositions,u0,u1,u2,u3,u4,u5,u6,u7,u8,u9,important;@layer important\{/,
    )
  })

  test('leave a sheet of nine or fewer as core wrote it, but for a statement its blocks make', () => {
    const names = layersOf(9)
    const flat = sheet(names)
    expect(prune(flat)).toBe(flat.replace(`@layer ${names.join(',')};`, ''))
    expect(prune(folded(names))).toBe(folded(names))
  })

  test.each([1, 9, 10, 11, 18, 90, 91, 540, 2300])('rank as core’s %i do, however the sheet is written', (count) => {
    const names = layersOf(count)
    for (const used of [names, someOf(names)]) {
      const ranked = colors(sheet(names, used))
      expect(ranked).toHaveLength(used.length + 1)
      for (const write of [sheet, spaced, folded]) {
        const css = prune(write(names, used))
        expect(css, write.name).not.toMatch(/@layer u\d\d/)
        expect(colors(css)?.filter((selector) => selector !== '*')).toEqual(ranked!.filter((each) => each !== '*'))
      }
    }
  })

  test('rank the same whichever sheet of a split build the document reads first', () => {
    const names = layersOf(200)
    const used = someOf(names)
    const chunks = ['a.js', 'b.js', 'c.js']
    const ownership = new Map(
      used.flatMap((name, at) => (at % 4 === 3 ? [] : [[`in-${name}`, chunks[at % 4]!] as [string, string]])),
    )
    for (const write of [sheet, spaced, folded]) {
      const flat = write(names, used)
      const ranked = colors(flat)
      const split = splitStaticCss(prune(flat), session(), ownership)

      expect(split.moved.size).toBe(ownership.size)
      expect([...split.chunks.keys()].sort()).toEqual(chunks)
      for (const sheets of permutations([split.css, ...split.chunks.values()])) {
        expect(colors(sheets.join('\n')), write.name).toEqual(ranked)
      }
    }
  })

  test('are said in a chunk’s sheet as far as the last one it uses', () => {
    const names = layersOf(300)
    const ownership = new Map([
      ['in-u2', 'plain.js'],
      ['in-u92', 'deep.js'],
    ])
    const { chunks } = splitStaticCss(prune(sheet(names)), session(), ownership)

    expect(chunks.get('plain.js')).toBe(
      '@layer reset,base,tokens,utilities;' +
        '@layer utilities{@layer compositions,u0,u1,u2;@layer u2{.in-u2{color:red}}}',
    )
    expect(chunks.get('deep.js')).toBe(
      '@layer reset,base,tokens,utilities;' +
        '@layer utilities{@layer compositions,u0,u1,u2,u3,u4,u5,u6,u7,u8,u9;' +
        '@layer u9{@layer a,b;@layer b{@layer a{@layer a,b,c;@layer c{.in-u92{color:red}}}}}}',
    )
  })

  test('keep the utilities placed in an entry sheet all of them left', () => {
    // LightningCSS keeps no statement for a layer with a block, so the block is all that places it.
    const css =
      `@layer base{*{color:red}}@layer utilities{@layer u0{.in-u0{color:red}}}@layer overrides{.last{color:red}}` +
      `:root{--made-with-bamboo:🌱}`
    const split = splitStaticCss(prune(css), session(), new Map([['in-u0', 'route.js']]))
    const chunk = split.chunks.get('route.js')!

    expect(split.css).not.toContain('in-u0')
    expect(colors(split.css + chunk)).toEqual(['*', '.in-u0', '.last'])
    expect(colors(chunk + split.css)).toEqual(['*', '.in-u0', '.last'])
  })

  test('hold a rule core writes into no layer as they did, over every one of them', () => {
    const css = sheet(['u0', 'u1']).replace('@layer u0{', '.loose{color:red}@layer u0{')
    expect(colors(prune(css))).toEqual(['*', '.in-u0', '.in-u1', '.loose'])
  })
})

/**
 * A sheet can reach a pass twice in one build, as a framework copying one environment's sheet into
 * another's output has it do, and an application can import a sheet another build wrote.
 */
describe('a tree read again', () => {
  const names = layersOf(200)
  const used = someOf(names)
  const minified = prune(sheet(names, used))

  test.each([
    ['every kind of layer', used],
    ['no mixin', used.slice(1)],
    ['no important declaration', used.slice(0, -1)],
    ['one layer', ['u92']],
    ['one layer and the important declarations', ['u92', 'important']],
    ['none of the tree’s, and the important declarations', ['u3', 'important']],
    ['mixins alone', ['compositions']],
    ['nothing', []],
  ])('comes out byte for byte as it went in: %s', (_, used) => {
    const nothing = new Map([['nobody', 'route.js']])
    for (const write of [sheet, spaced, folded]) {
      const css = prune(write(names, used))
      expect(prune(css), write.name).toBe(css)
      expect(splitStaticCss(css, session(), nothing).css, write.name).toBe(css)
    }
  })

  test('comes out the same after a minifier folded its blocks and its statements', async () => {
    // The one package here that depends on it, whose types this one does not see.
    const require = createRequire(join(import.meta.dirname, '../../plugin-lightningcss/package.json'))
    const lightning = require('lightningcss') as {
      transform(options: { filename: string; code: Uint8Array; minify: boolean }): { code: Uint8Array }
    }
    const lone = prune(sheet(names, ['u92']))
    for (const css of [minified, lone]) {
      const byEsbuild = (await transformWithEsbuild(css, 'sheet.css', { loader: 'css', minify: true })).code
      const { code } = lightning.transform({ filename: 'sheet.css', code: Buffer.from(css), minify: true })
      for (const minifiedAgain of [byEsbuild, Buffer.from(code).toString()]) {
        expect(colors(prune(minifiedAgain))).toEqual(colors(css))
        expect(utilitiesOf(prune(minifiedAgain)).trim()).toBe(utilitiesOf(css))
      }
    }
  })

  test('joins the layers of a sheet written side by side, in either order', () => {
    // As an application importing a library's sheet has both in one file.
    const library = sheet(layersOf(3)).replaceAll('.in-', '.lib-').replace('@layer base{*{color:red}}', '')
    const application = sheet(names, used)
    for (const css of [library + application, application + library]) {
      const ranked = colors(css)
      const nested = prune(css)
      expect(nested).not.toMatch(/@layer u\d\d/)
      expect(colors(nested)).toEqual(ranked)
      // Written by another application's build, one of them is a tree already.
      expect(colors(prune(css.replace(application, prune(application))))).toEqual(ranked)
      expect(colors(prune(css.replace(library, prune(library))))).toEqual(ranked)
    }
  })

  test('ranks the mixins below every utility where a sheet without any comes first', () => {
    const library = sheet(['u0', 'u1']).replaceAll('.in-', '.lib-').replace('@layer base{*{color:red}}', '')
    const css = library + sheet(['compositions', 'u0', 'u1', 'u2'])
    // Side by side, the library's layers place the first two before the application's own first.
    expect(colors(css)).toEqual(['*', '.lib-u0', '.in-u0', '.lib-u1', '.in-u1', '.in-compositions', '.in-u2'])
    expect(colors(prune(css))).toEqual(['*', '.in-compositions', '.lib-u0', '.in-u0', '.lib-u1', '.in-u1', '.in-u2'])
  })

  test('is written side by side by a build that writes no tree, with every position said', () => {
    const css = prune(sheet(names, ['u3', 'u12', 'u150']))
    const flat = prune(css, false)

    expect(utilitiesOf(flat)).toBe(utilitiesOf(sheet(names.slice(0, 152), ['u3', 'u12', 'u150'])))
    expect(prune(flat)).toBe(css)
    expect(colors(prune(minified, false))).toEqual(colors(minified))
  })

  test('ranks beside one written side by side alike, whichever is read first', () => {
    // As where a page links a library's sheet that its application did not import.
    const names = layersOf(60)
    const tree = prune(sheet(names))
    const linked = sheet(names).replaceAll('.in-', '.linked-').replace('@layer base{*{color:red}}', '')
    const inside = names.slice(names.indexOf('u9'), -1)
    const ranked = (...sheets: string[]) => [
      '*',
      ...names.slice(0, names.indexOf('u9')).flatMap((name) => sheets.map((each) => `.${each}-${name}`)),
      ...inside.map((name) => `.in-${name}`),
      ...inside.map((name) => `.linked-${name}`),
      ...sheets.map((each) => `.${each}-important !important`),
    ]
    expect(colors(linked + tree)).toEqual(ranked('linked', 'in'))
    expect(colors(tree + linked)).toEqual(ranked('in', 'linked'))
  })

  test('is told from a layer that is no part of one', () => {
    // Someone else's, by a name of the tree's or in a layer of its own, and core's own tenth.
    const theirs = '@layer a{.theirs{color:red}}@layer b{@layer a{.nested{color:red}}}'
    const css = sheet(['u0', 'u9']).replace('@layer u0{', `${theirs}@layer u0{`)
    expect(prune(css, false)).toBe(css)
    expect(prune(css)).toContain(theirs)
    expect(colors(prune(css))).toEqual(colors(css))
  })
})

describe('which builds write a tree', () => {
  const flat = sheet(layersOf(12))
  const tree = '@layer u9{@layer a{@layer a{@layer a{.in-u9'

  const resolved = async (config: object) => {
    const created = createStaticCompilationSession()
    const { configResolved } = bamboocssCss({ session: created })
    await (configResolved as (this: unknown, config: object) => Promise<void>).call(
      {},
      { build: {}, root: import.meta.dirname, configFileDependencies: [], ...config },
    )
    return pruneStaticCss(flat, created)
  }

  test('an application’s', async () => {
    expect(await resolved({ command: 'build' })).toContain(tree)
  })

  test('not a library’s, whose sheet an application of any release reads beside its own', async () => {
    expect(await resolved({ command: 'build', build: { lib: { entry: 'index.ts' } } })).toBe(flat)
  })

  test('not a dev server', async () => {
    expect(await resolved({ command: 'serve' })).toBe(flat)
  })

  test('not one that keeps every rule, whose sheet stays as core wrote it', () => {
    const asset = { type: 'asset' as const, fileName: 'index.css', names: [], source: flat }
    optimizeStaticCssAssets({ 'index.css': asset } as never, session(), { prune: false })
    expect(asset).toMatchObject({ source: flat, fileName: 'index.css' })

    optimizeStaticCssAssets({ 'index.css': asset } as never, session())
    expect(asset.source).toContain(tree)
    expect(asset.fileName).not.toBe('index.css')
  })
})
