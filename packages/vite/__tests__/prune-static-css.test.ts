import { esc } from '@bamboocss/shared'
import { logger } from '@bamboocss/logger'
import { describe, expect, test, vi } from 'vitest'
import { pruneStaticCss, reachableRules } from '../src/prune-static-css'
import { createStaticCompilationSession } from '../src/static-session'

const stylesheet = (body: string) =>
  `@layer reset, base, tokens, recipes, utilities;@layer utilities{${body}}:root{--made-with-bamboo:🌱}`

describe('static stylesheet reachability', () => {
  test('validates only names that survive, including all classes of a shared selector', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add('unused')
    const css = stylesheet('.unused,.a:is(.b,.c),.d{color:red}')
    const requiredClasses = new Set(['a', 'b', 'c', 'd'])
    expect(pruneStaticCss(css, session, { requiredClasses })).toBe(stylesheet('.a:is(.b,.c),.d{color:red}'))
    expect(session.prunedClasses.has('unused')).toBe(true)
    requiredClasses.add('unused')
    expect(() => pruneStaticCss(css, session, { requiredClasses })).toThrow(/unused/)
    expect(pruneStaticCss(css, session, { requiredClasses, prune: false })).toBe(css)
  })

  test('removes a recipe-only atom that no transformed module selected', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('h_[345.6789px]'))

    const result = pruneStaticCss(stylesheet(`.h_\\[345\\.6789px\\]{height:345.6789px}`), session)

    expect(result).not.toContain('345.6789px')
    expect(result).not.toContain('@layer utilities{}')
    expect(result).toContain('--made-with-bamboo')
  })

  test('keeps a selected recipe-only atom', () => {
    const session = createStaticCompilationSession()
    const className = esc('h_[234.5678px]')
    session.prunableClasses.add(className)
    session.usedClasses.add(className)

    const result = pruneStaticCss(stylesheet(`.h_\\[234\\.5678px\\]{height:234.5678px}`), session)
    expect(result).toContain('height:234.5678px')
  })

  test('never removes an ordinary utility merely because it was not observed in folded output', () => {
    const session = createStaticCompilationSession()
    const result = pruneStaticCss(stylesheet('.d_flex{display:flex}'), session)
    expect(result).toContain('display:flex')
  })

  test('removes an unused ordinary utility when extraction marked it as graph-owned', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add('d_flex')
    const result = pruneStaticCss(stylesheet('.d_flex{display:flex}'), session)
    expect(result).not.toContain('display:flex')
  })

  test('matches escaped conditional selectors by their single owning class', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('hover:c_red.300'))

    const result = pruneStaticCss(stylesheet('.hover\\:c_red\\.300:hover{color:red}'), session)
    expect(result).not.toContain('color:red')
  })

  test('does not prune an authored class outside the utility layer', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add('d_flex')

    const css = `@layer reset, base, tokens, recipes, utilities;@layer base{.d_flex{color:red}}:root{--made-with-bamboo:🌱}`
    const result = pruneStaticCss(css, session)
    expect(result).toContain('.d_flex{color:red}')
  })

  test('uses the configured utility layer name', () => {
    const session = createStaticCompilationSession()
    session.utilityLayer = 'atomic'
    session.prunableClasses.add('d_flex')
    session.markClassUsed('d_flex')

    const css = `@layer utilities{.d_flex{display:grid}}@layer atomic{.d_flex{display:flex}}:root{--made-with-bamboo:🌱}`
    const result = pruneStaticCss(css, session)

    expect(result).toContain('@layer utilities{.d_flex{display:grid}}')
    expect(result).toContain('@layer atomic{.d_flex{display:flex}}')
  })
})

/**
 * A class reaches the sheet under either spelling, and both denote the same class.
 *
 * `--bottom-mask-size_16px` needs no escape to be a valid selector — a CSS ident may begin
 * with `--` — while `esc` produces the escaped `\--…` form that reachability keys are stored
 * in. Matching on one spelling therefore missed a rule written in the other, and the atom was
 * pruned with its rule sitting in the stylesheet the whole time.
 *
 * It only ever affected names needing an escape, which is why it presented as every custom
 * property and vendor-prefixed declaration losing its rule while flat ones were untouched.
 */
describe('a class spelled with or without its escape', () => {
  const sheet = (body: string) =>
    `@layer reset, base, tokens, utilities;@layer utilities{${body}}:root{--made-with-bamboo:🌱}`

  test('is kept when the rule is unescaped and the key is escaped', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('--bottom-mask-size_16px'))
    session.markClassUsed('--bottom-mask-size_16px')

    const result = pruneStaticCss(sheet('.--bottom-mask-size_16px{--bottom-mask-size:16px}'), session)

    expect(result).toContain('--bottom-mask-size:16px')
  })

  test('is kept when both sides are escaped', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('--bottom-mask-size_16px'))
    session.markClassUsed('--bottom-mask-size_16px')

    const result = pruneStaticCss(sheet('.\\--bottom-mask-size_16px{--bottom-mask-size:16px}'), session)

    expect(result).toContain('--bottom-mask-size:16px')
  })

  // The point of pruning still has to work for these names.
  test('is still removed when nothing uses it', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(esc('--unused-size_4px'))

    const result = pruneStaticCss(sheet('.--unused-size_4px{--unused-size:4px}'), session)

    expect(result).not.toContain('--unused-size:4px')
  })
})

/**
 * A merged rule is judged per selector, not as a whole.
 *
 * The optimizer collapses rules sharing a body into one selector list, so an atom nothing can
 * reach routinely ends up beside a reachable one — `content: ""` is written by every `_before`
 * and `_after` in a project, and they merge into a single rule. Judging the rule as a whole
 * kept all of them, which is dead CSS that pruning exists to remove and which grows with
 * exactly the declarations that repeat most.
 */
describe('a rule merged from several atoms', () => {
  const sheet = (body: string) =>
    `@layer reset, base, tokens, utilities;@layer utilities{${body}}:root{--made-with-bamboo:🌱}`

  const session = () => {
    const s = createStaticCompilationSession()
    for (const name of ['before\\:content_a', 'after\\:content_a', 'd_flex']) s.prunableClasses.add(name)
    return s
  }

  test('keeps the reachable selectors and drops the rest', () => {
    const s = session()
    s.markClassUsed('before:content_a')

    const result = pruneStaticCss(sheet('.before\\:content_a::before,.after\\:content_a::after{content:"a"}'), s)

    expect(result).toContain('content:"a"')
    expect(result).toContain('before\\:content_a')
    expect(result).not.toContain('after\\:content_a')
  })

  test('removes the rule when no selector survives', () => {
    const result = pruneStaticCss(
      sheet('.before\\:content_a::before,.after\\:content_a::after{content:"a"}'),
      session(),
    )

    expect(result).not.toContain('content:"a"')
  })

  test('leaves a rule alone when every selector is reachable', () => {
    const s = session()
    s.markClassUsed('before:content_a')
    s.markClassUsed('after:content_a')

    const result = pruneStaticCss(sheet('.before\\:content_a::before,.after\\:content_a::after{content:"a"}'), s)

    expect(result).toContain('before\\:content_a')
    expect(result).toContain('after\\:content_a')
  })

  // A compound variant selects on classes the element already carries, so no single atom owns
  // the rule and dropping it would take a style the element still needs.
  test('never touches a selector naming more than one class', () => {
    const s = createStaticCompilationSession()
    s.prunableClasses.add('btn--size_sm')
    s.prunableClasses.add('btn--tone_a')

    const result = pruneStaticCss(sheet('.btn--size_sm.btn--tone_a{color:red}'), s)

    expect(result).toContain('color:red')
  })
})

/**
 * A rule the per-chunk split moved out of an entry sheet, missing from a copy of that sheet.
 *
 * `@vitejs/plugin-rsc` copied the server build's entry sheet into the client build, and a server
 * component loaded with `import()` had its rule in a chunk sheet the copy did not come with. The
 * guard called it a theme value nothing resolves, which sent the search to the theme.
 */
describe('a rule the split moved out of the sheet', () => {
  const className = esc('w_[432.1px]')
  /** The entry sheet as copied, with the moved rule gone. */
  const copy = stylesheet(`.h_\\[1px\\]{height:1px}`)
  const failureOf = (chunks: string[]) => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add(className)
    session.usedClasses.add(className)
    if (chunks.length) session.splitClasses = new Map([['w_[432.1px]', { environment: 'rsc', chunks }]])
    try {
      pruneStaticCss(copy, session, { environment: 'client', requiredClasses: new Set([className]) })
    } catch (error) {
      return (error as Error).message
    }
    return ''
  }

  test.each([
    [['assets/page-a.js'], 'the sheet of chunk "assets/page-a.js"'],
    [['assets/page-a.js', 'assets/page-b.js'], 'the sheets of chunks "assets/page-a.js", "assets/page-b.js"'],
  ])('is reported as moved, with the chunks and the environment that moved it: %s', (chunks, where) => {
    const message = failureOf(chunks)

    expect(message).toContain(`moved into ${where} when the "rsc" environment split its stylesheet`)
    expect(message).toContain('the sheet checked here is a copy of its entry sheet without them')
    expect(message).toContain('`splitCss: false`')
    expect(message, 'not sent to the theme').not.toContain('mixin')
  })

  test('is reported as before when nothing moved it', () => {
    const message = failureOf([])

    expect(message).toContain('rule generation produced no declarations')
    expect(message).not.toContain('split its stylesheet')
  })
})

describe('a sheet as a minifier left it, or as none did', () => {
  const owned = () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add('gone')
    session.prunableClasses.add('kept')
    session.usedClasses.add('kept')
    return session
  }

  test('reads every class of a selector list, with the space after each comma', () => {
    const css = stylesheet('.first, .gone, .kept {color:red}')
    const requiredClasses = new Set(['kept'])
    const session = owned()

    const result = pruneStaticCss(css, session, { requiredClasses })
    expect(result).not.toContain('.gone')
    expect(result).toContain('.kept')
    expect(session.prunedClasses.has('gone')).toBe(true)
    expect(pruneStaticCss(css, owned(), { requiredClasses, prune: false })).toBe(css)
  })

  test('reads a sublayer a minifier folded into the name of the utilities layer', () => {
    const css = `@layer reset,base,tokens;@layer utilities.s010-c0-p3000{.gone{color:red}.kept{color:blue}}:root{--made-with-bamboo:🌱}`

    expect(pruneStaticCss(css, owned(), { requiredClasses: new Set(['kept']) })).toBe(
      `@layer reset,base,tokens;@layer utilities{@layer s010-c0-p3000{.kept{color:blue}}}:root{--made-with-bamboo:🌱}`,
    )
  })
})

describe('making the styled child directly matchable', () => {
  const prune = (body: string) => pruneStaticCss(stylesheet(body + '{color:red}'), createStaticCompilationSession())

  test('writes a selector for each equally specific tag or class, preserving every ancestor and sibling requirement', () => {
    const before = '.grid>:is(td, th),.editor :is(.lead,.trail),.a+:is(b,i),.x~:is(div,p),.other'
    const after = '.grid>td,.grid>th,.editor .lead,.editor .trail,.a+b,.a+i,.x~div,.x~p,.other'
    expect(prune(before)).toBe(stylesheet(after + '{color:red}'))
    expect(prune(after)).toBe(prune(before))
  })

  test("does so in a recipe's rules too", () => {
    const recipes = (selector: string) =>
      `@layer reset, base, tokens, recipes, utilities;@layer recipes{${selector}{color:red}}:root{--made-with-bamboo:🌱}`
    expect(pruneStaticCss(recipes('.grid>:is(td, th)'), createStaticCompilationSession())).toBe(
      recipes('.grid>td,.grid>th'),
    )
  })

  test('targets known children while keeping positional, interactive and pseudo-element conditions', () => {
    const before =
      '.grid > *:is(.item,.row):first-child,.form :is(input,textarea)::placeholder,.a :is(button,input):hover'
    const after =
      '.grid > .item:first-child,.grid > .row:first-child,.form input::placeholder,.form textarea::placeholder,.a button:hover,.a input:hover'
    expect(prune(before)).toBe(stylesheet(after + '{color:red}'))
  })

  test.each([
    '.a :is(button,.primary)',
    '.a :is(.primary,#main)',
    '.a :is(button,*)',
    '.a :where(button,input)',
    '.a:not(.b :is(div,span))',
    '.a :is(svg|a,svg|g)',
    '.a :is(td, :unknown())',
    '.a :is(button,input):not(.hidden)',
    '.a svg|*:is(button,input)',
    '.a :is(\u00a0td,th)',
    '.a :is(.foo,.bar:hover)',
    '.a :is(button, 3invalid)',
    '.a :is(button,)',
    '.a :is(.foo,._key\\:val)',
    '.a :is(td,th) span',
    '.a:is(.b,.c)',
    '[title="a :is(td,th)"]',
    '.a :is(' + Array.from({ length: 33 }, (_, i) => 'tag' + i).join(',') + ')',
  ])('keeps %s intact', (text) => {
    expect(prune(text)).toBe(stylesheet(text + '{color:red}'))
  })

  test('leaves compiler lists, base styles, and unpruned output alone', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add('_c')
    const css = '@layer base{.x :is(h1,h2){color:blue}}' + stylesheet('.x>:is(._c,.other){color:red}')
    expect(pruneStaticCss(css, session)).toBe(css)
    const unpruned = stylesheet('.x>:is(a,b){color:red}')
    expect(pruneStaticCss(unpruned, session, { prune: false })).toBe(unpruned)
  })

  test('expands only surviving selectors under custom layers and nested conditions', () => {
    const session = createStaticCompilationSession()
    session.utilityLayer = 'atoms'
    session.prunableClasses.add('gone')
    const css = stylesheet('@layer u0{@media print{.gone>:is(a,b),.item > :is(span, strong){color:red}}}').replaceAll(
      'utilities',
      'atoms',
    )
    expect(pruneStaticCss(css, session)).toBe(
      css.replace('.gone>:is(a,b),.item > :is(span, strong)', '.item > span,.item > strong'),
    )
  })

  test('the deferred split sees the same child targets for rules that a later environment can restore', () => {
    const session = createStaticCompilationSession()
    session.prunableClasses.add('late')
    const css = stylesheet('.late > :is(a,button){color:red}')
    const whole = reachableRules(css, session, ['late'])
    expect(whole.toString()).toBe(stylesheet('.late > a,.late > button{color:red}'))
    expect(pruneStaticCss(css, session, { toCome: ['late'] })).toBe(whole.toString())
    expect(session.prunedClasses.size).toBe(0)
  })

  test('counts the rest of the sheet before expanding a rule near the start', () => {
    const css = stylesheet('.a :is(td,th){color:red}') + 'p,'.repeat(262142) + 'p{color:blue}'
    expect(pruneStaticCss(css, createStaticCompilationSession())).toBe(css)
  })

  test('does not create an oversized rule', () => {
    const text = '.x'.repeat(130) + '>:is(' + Array.from({ length: 32 }, (_, i) => 'tag' + i).join(',') + ')'
    expect(prune(text)).toBe(stylesheet(text + '{color:red}'))
  })
})

test('warns when a stylesheet exceeds the Chromium selector limit', () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
  try {
    // With the marker's `:root`, one more than each list.
    const sheet = (count: number) =>
      `@layer base{${Array.from({ length: count }, (_, index) => `.g${index}`).join(',')}{color:red}}:root{--made-with-bamboo:🌱}`
    pruneStaticCss(sheet(262_144), createStaticCompilationSession(), { environment: 'client' })
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]![1]).toMatch(
      /^The stylesheet for the "client" environment holds 262,145 selectors\. Chromium files 262,144 /,
    )
    warn.mockClear()
    pruneStaticCss(sheet(262_143), createStaticCompilationSession())
    expect(warn).not.toHaveBeenCalled()
  } finally {
    warn.mockRestore()
  }
})
