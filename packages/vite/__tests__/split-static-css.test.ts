import { esc } from '@bamboocss/shared'
import { describe, expect, test } from 'vitest'
import { splitStaticCss } from '../src/css-output-module'
import { withoutMoved } from '../src/split-static-css'
import { movedClasses, planOf, sessionHolding } from './split-fixture'

/**
 * The per-route split, on a sheet small enough to check by eye.
 *
 * Precedence lives in the sublayers, so a rule can move to another sheet as long as it keeps
 * its at-rule chain — the utilities layer, its sublayer, any query — and the sheet it lands in
 * opens with the same order statement. What decides where a rule goes is the plan: the rules of a
 * class some chunks need go into a sheet of each of them, and everything else stays.
 */
const sheet =
  `@layer reset, base, tokens, utilities;` +
  `@layer utilities{@layer u0,u1,u2;` +
  `@layer u0{.d_flex{display:flex}.shared_only{color:red}.route-a_only{color:blue}}` +
  `@layer u1{@media (width>=48rem){.md\\:route-b_only{color:green}.md\\:shared{color:gray}}}` +
  `@layer u2{.route-a_hover:hover,.shared_hover:hover{opacity:1}}` +
  `}` +
  `:root{--made-with-bamboo:🌱}`

const session = () =>
  sessionHolding(['d_flex', 'shared_only', 'route-a_only', 'route-a_hover', 'shared_hover', 'md:route-b_only'])

const ownership = planOf([
  ['route-a_only', 'assets/route-a.js'],
  ['route-a_hover', 'assets/route-a.js'],
  ['md:route-b_only', 'assets/route-b.js'],
])

describe('splitting the sheet per chunk', () => {
  test('route recipes retain their cascade position when the entry has no recipe rules left', () => {
    const session = sessionHolding(['baseRule', 'variantRule', 'utility'])
    session.recipeLayer = 'components'
    const input =
      '@layer components{.baseRule{color:red;display:flex}.variantRule{color:blue}}@layer utilities{.utility{color:green}}:root{--made-with-bamboo:🌱}'
    const plan = planOf(
      [
        ['baseRule', 'a.js'],
        ['variantRule', 'a.js'],
      ],
      { together: ['baseRule variantRule'] },
    )
    const result = splitStaticCss(input, session, plan)
    expect(result.css).not.toContain('baseRule')
    expect(result.css).toContain('@layer components;')
    expect(result.chunks.get('a.js')).toContain('@layer components,utilities;')
    expect(result.chunks.get('a.js')).toContain(
      '@layer components{.baseRule{color:red;display:flex}.variantRule{color:blue}}',
    )
    expect(withoutMoved(input, session, result.moved)).toBe(result.css)
  })

  test('same-axis alternatives split only on their own element', () => {
    const a = 'app-_r-1-00000000001'
    const b = 'app-_r-1-00000000002'
    const other = 'app-_r-2-00000000003'
    const split = (right: string, selector = '') => {
      const input = `@layer recipes{.${a}${selector}{color:red}.${right}${selector}{color:blue}}:root{--made-with-bamboo:🌱}`
      const plan = planOf([[right, 'route.js']], { together: [a + ' ' + right] })
      return splitStaticCss(input, sessionHolding([a, right]), plan)
    }
    expect(movedClasses(split(b))).toEqual(new Set([b]))
    expect(movedClasses(split(other))).toEqual(new Set())
    expect(movedClasses(split(b, ' span'))).toEqual(new Set())
  })

  test('a variant cannot move past a competing base that stays in the entry', () => {
    const input = '@layer recipes{.baseRule{color:red}.variantRule{color:blue}}:root{--made-with-bamboo:🌱}'
    const plan = planOf([['variantRule', 'a.js']], { together: ['baseRule variantRule'] })
    const result = splitStaticCss(input, sessionHolding(['baseRule', 'variantRule']), plan)
    expect(result.css).toBe(input)
    expect(result.moved.size).toBe(0)
  })

  test('moves each owned rule under its at-rule chain, and keeps the rest', () => {
    const split = splitStaticCss(sheet, session(), ownership)
    const { css, chunks } = split

    expect(css).not.toContain('route-a_only')
    expect(css).not.toContain('route-b_only')
    expect(css).not.toContain('route-a_hover')
    expect(css, 'a shared atom stays').toContain('.shared_only{color:red}')
    expect(css, 'the shared member of a split rule stays').toContain('.shared_hover:hover{opacity:1}')
    expect(css, 'the shared atom under the query stays').toContain('@media (width>=48rem){.md\\:shared{color:gray}}')
    expect(movedClasses(split)).toEqual(new Set(['route-a_only', 'route-a_hover', 'md:route-b_only']))

    const a = chunks.get('assets/route-a.js')!
    expect(a).toContain('@layer utilities{')
    expect(a, 'the layer order, then the sublayer order, come first in the chunk sheet').toMatch(
      /^@layer reset,base,tokens,utilities;\s*@layer utilities\{@layer u0,u1,u2;/,
    )
    expect(a).toContain('@layer u0{.route-a_only{color:blue}}')
    expect(a, 'its member of the split rule, alone').toContain('@layer u2{.route-a_hover:hover{opacity:1}}')
    expect(a).not.toContain('shared')

    const b = chunks.get('assets/route-b.js')!
    expect(b).toContain('@layer u1{@media (width>=48rem){.md\\:route-b_only{color:green}}}')
    expect(b).not.toContain('shared')
  })

  test('drops a wrapper the move emptied', () => {
    const only = planOf([
      ['md:route-b_only', 'b'],
      ['md:shared', 'b'],
    ])
    const { css } = splitStaticCss(sheet, session(), only)

    expect(css).not.toContain('@layer u1')
    expect(css).not.toContain('@media')
  })

  test('rebuilds an order statement a minifier removed, in the entry as well as the chunk', () => {
    // LightningCSS, Vite 8's default minifier, keeps the order only as the order of the blocks.
    // Once `u1` has left the entry, nothing there would place it between `u0` and `u2`.
    const folded = sheet.replace('@layer u0,u1,u2;', '')
    const only = planOf([
      ['md:route-b_only', 'b'],
      ['md:shared', 'b'],
    ])
    const { css, chunks } = splitStaticCss(folded, session(), only)

    expect(css).not.toContain('@layer u1{')
    expect(css, 'the entry still places the sublayer that left it').toContain('@layer utilities{@layer u0,u1,u2;')
    expect(chunks.get('b')).toMatch(/^@layer reset,base,tokens,utilities;\s*@layer utilities\{@layer u0,u1,u2;/)
  })

  test('opens a chunk sheet with the layers around the utilities, rebuilt where a minifier folded them', () => {
    // LightningCSS keeps a statement only for a layer with no block; the rest is the block order.
    const folded = sheet.replace('@layer reset, base, tokens, utilities;', '@layer reset;@layer base{a{color:inherit}}')
    const { chunks } = splitStaticCss(folded, session(), ownership)

    expect(chunks.get('assets/route-a.js')).toMatch(/^@layer reset,base,utilities;\s*@layer utilities\{/)
  })

  test('declares no layer order in a chunk sheet when the utilities are the only layer', () => {
    const alone = sheet.replace('@layer reset, base, tokens, utilities;', '')
    const { chunks } = splitStaticCss(alone, session(), ownership)

    expect(chunks.get('assets/route-a.js')).toMatch(/^@layer utilities\{/)
  })

  test('leaves the entry’s own layer order as it was', () => {
    const { css } = splitStaticCss(sheet, session(), ownership)

    expect(css).toMatch(/^@layer reset, base, tokens, utilities;@layer utilities\{/)
    expect(css.match(/@layer reset/g)).toHaveLength(1)
  })

  test('keeps a statement that still carries the order, once', () => {
    const { css } = splitStaticCss(sheet, session(), ownership)

    expect(css.match(/@layer u0,u1,u2;/g)).toHaveLength(1)
  })

  test('leaves a sheet with nothing to move byte-identical', () => {
    const { css, chunks } = splitStaticCss(sheet, session(), planOf([]))

    expect(css).toBe(sheet)
    expect(chunks.size).toBe(0)
  })

  /** A class written by hand is part of the condition, as the `.dark` of `_dark` is, whichever side it is on. */
  test('moves a selector with the one class of ours it names, and leaves one naming two', () => {
    const named =
      `@layer utilities{@layer u0{` +
      `.route-a_only.open{color:blue}.dark .route-a_only{margin:0}` +
      `.route-a_only.shared_only{padding:0}.route-a_only .route-a_hover{gap:0}` +
      `}}:root{--made-with-bamboo:🌱}`
    const { css, chunks } = splitStaticCss(named, session(), ownership)

    expect(chunks.get('assets/route-a.js')).toBe(
      '@layer utilities{@layer u0;@layer u0{.route-a_only.open{color:blue}.dark .route-a_only{margin:0}}}',
    )
    expect(css, 'no one of the two owns it').toContain(
      '@layer u0{.route-a_only.shared_only{padding:0}.route-a_only .route-a_hover{gap:0}}',
    )
  })

  /** Such a rule applies where nothing carries the class, on pages whose chunks have no use for it. */
  test('leaves a selector that matches where no element carries the class', () => {
    const negated =
      `@layer utilities{@layer u0{` +
      `:not(.route-a_only)>a{color:blue}:is(.route-a_only,.open){margin:0}` +
      `:is(.route-a_only):not(.open){padding:0}.route-a_only:not(.route-a_only *){gap:0}` +
      `}}:root{--made-with-bamboo:🌱}`
    const { css, chunks } = splitStaticCss(negated, session(), ownership)

    expect(css).toContain('@layer u0{:not(.route-a_only)>a{color:blue}:is(.route-a_only,.open){margin:0}}')
    // Each of these needs an element that carries it, whatever else it says.
    expect(chunks.get('assets/route-a.js')).toContain(
      '@layer u0{:is(.route-a_only):not(.open){padding:0}.route-a_only:not(.route-a_only *){gap:0}}',
    )
  })

  test('copies a rule several chunks need into a sheet of each, and into no other', () => {
    const split = splitStaticCss(
      sheet,
      session(),
      planOf([
        ['shared_only', ['assets/route-a.js', 'assets/route-b.js']],
        ['shared_hover', ['assets/route-b.js', 'assets/route-c.js']],
        ['route-a_only', 'assets/route-a.js'],
      ]),
    )

    expect(split.css).not.toContain('shared_only')
    expect(split.css).not.toContain('shared_hover')
    expect(Object.fromEntries([...split.chunks].map(([chunk, css]) => [chunk, css.replace(/^.*?u2;/, '')]))).toEqual({
      'assets/route-a.js': '@layer u0{.shared_only{color:red}.route-a_only{color:blue}}}',
      'assets/route-b.js': '@layer u0{.shared_only{color:red}}@layer u2{.shared_hover:hover{opacity:1}}}',
      'assets/route-c.js': '@layer u2{.shared_hover:hover{opacity:1}}}',
    })
    expect(split.css, 'the member of a rule that stayed').toContain('@layer u2{.route-a_hover:hover{opacity:1}}')
  })

  /** What a prune of the sheet from its source again, once more environments are built, has to come to. */
  test('takes the rules it moved out of a sheet written again, and leaves what that one has more of', () => {
    const split = splitStaticCss(sheet, session(), ownership)

    expect(withoutMoved(sheet, session(), split.moved)).toBe(split.css)
    const grown = sheet.replace('.shared_only{color:red}', '.shared_only{color:red}.later_only{color:gold}')
    expect(withoutMoved(grown, session(), split.moved)).toBe(
      split.css.replace('.shared_only{color:red}', '.shared_only{color:red}.later_only{color:gold}'),
    )
    expect(withoutMoved(sheet, session(), new Map())).toBe(sheet)
  })

  test('reads the escaped spelling of a class', () => {
    const escaped =
      `@layer utilities{@layer u0{.${esc('md:route-b_only')}{color:green}}}` + `:root{--made-with-bamboo:🌱}`
    const { chunks } = splitStaticCss(escaped, session(), ownership)

    expect(chunks.get('assets/route-b.js')).toContain('route-b_only')
  })

  test('reads a sublayer a minifier folded into the name of the utilities layer', () => {
    const folded =
      `@layer reset,base,tokens;@layer utilities.u0{.shared_only{color:red}.route-a_only{color:blue}}` +
      `:root{--made-with-bamboo:🌱}`
    const { css, chunks } = splitStaticCss(folded, session(), ownership)

    expect(css).not.toContain('route-a_only')
    expect(css).toContain('.shared_only{color:red}')
    expect(chunks.get('assets/route-a.js')).toContain('.route-a_only{color:blue}')
  })

  test('ignores a sheet that is not Bamboo’s', () => {
    const { css, chunks } = splitStaticCss(`.route-a_only{color:blue}`, session(), ownership)

    expect(css).toBe(`.route-a_only{color:blue}`)
    expect(chunks.size).toBe(0)
  })
})
