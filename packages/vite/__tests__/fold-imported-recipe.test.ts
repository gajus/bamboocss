import { describe, expect, test } from 'vitest'
import { createFoldFixture, selectorsFor } from './fixture'

/**
 * A recipe declared in one module and called in another.
 *
 * These calls were not declined — they were invisible. The parser recognised an inline recipe
 * by the name the *file* bound, so a binding that arrived through an import matched nothing:
 * the extractor never recorded the call, the fold never saw it, and it appeared in neither the
 * folded nor the skipped tally. A build reporting "0 unfolded calls" could be shipping
 * hundreds of them, which is what made `strict` untrustworthy rather than merely incomplete.
 */

const STYLES = `import { cva } from 'styled-system/css'
export const textInput = cva({
  base: { display: 'flex' },
  variants: { size: { sm: { padding: '2' }, lg: { padding: '8' } } },
})
`

const compiledClass = (result: { folded: Array<{ kind: string; className: string }> }) =>
  result.folded.find((entry) => entry.kind === 'class')?.className

describe('a recipe imported from another module', () => {
  test('folds to the class its own module would produce', () => {
    const { fold, addFiles, getStyleSetCss } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput } from './styles'\nexport const cls = textInput({ size: 'sm' })\n`,
      'app/use.tsx',
    )

    expect(result.folded).toHaveLength(1)
    expect(result.skipped).toHaveLength(0)

    const className = result.folded[0]!.className
    const css = getStyleSetCss()
    for (const selector of selectorsFor(className)) expect(css).toContain(selector)
  })

  /**
   * Declaration atoms depend only on the selected styles, not on which module called the
   * recipe, so local and imported compilation must agree exactly.
   */
  test('the class matches the same config declared locally', () => {
    const imported = createFoldFixture()
    imported.addFiles({ 'app/styles.ts': STYLES })
    const across = imported.fold(
      `import { textInput } from './styles'\nexport const cls = textInput({ size: 'sm' })\n`,
      'app/use.tsx',
    )

    const local = createFoldFixture().fold(`${STYLES}export const cls = textInput({ size: 'sm' })\n`, 'app/local.tsx')

    expect(compiledClass(across)).toBe(compiledClass(local))
  })

  test.each([
    ['a barrel re-export', { 'app/index.ts': `export { textInput } from './styles'\n` }, './index', 'textInput'],
    ['a star re-export', { 'app/all.ts': `export * from './styles'\n` }, './all', 'textInput'],
    ['a renaming re-export', { 'app/index.ts': `export { textInput as field } from './styles'\n` }, './index', 'field'],
  ])('resolves through %s', (_label, extra, specifier, binding) => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES, ...extra })

    const result = fold(
      `import { ${binding} } from '${specifier}'\nexport const cls = ${binding}({ size: 'sm' })\n`,
      'app/use.tsx',
    )

    expect(result.folded, `declined: ${result.skipped.map((s) => s.reason).join(', ') || 'none'}`).toHaveLength(1)
  })

  test('an alias at the call site folds under the declaring name', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput as ti } from './styles'\nexport const cls = ti({ size: 'lg' })\n`,
      'app/use.tsx',
    )

    expect(result.folded).toHaveLength(1)
    expect(result.folded[0]!.className).toContain(createFoldFixture().componentClass(1, { padding: '8' }))
  })

  /**
   * The declaring module is a dependency of this fold. Without the edge, editing the config
   * leaves every consumer holding a literal named after the config it used to be.
   */
  test('the declaring module is registered as a dependency', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput } from './styles'\nexport const cls = textInput({ size: 'sm' })\n`,
      'app/use.tsx',
    )

    expect(result.dependencies.some((path) => path.endsWith('app/styles.ts'))).toBe(true)
  })

  test('a plain imported function is left alone', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/util.ts': `export const helper = (x) => x\n` })

    const result = fold(`import { helper } from './util'\nexport const cls = helper({ size: 'sm' })\n`, 'app/use.tsx')

    expect(result.folded).toHaveLength(0)
    expect(result.skipped).toHaveLength(0)
    expect(result.code).toContain("helper({ size: 'sm' })")
  })
})

describe('the helper import a lowered axis needs', () => {
  const dynamic = `import { textInput } from './styles'\nexport const cls = (size) => textInput({ size })\n`

  /**
   * The case that used to decline having resolved everything else. A file calling an imported
   * recipe need not import the css module at all, and `ensureRecipeHelperImport` gave up
   * rather than writing a declaration — so the whole call stayed runtime for want of an
   * import statement.
   */
  test('is added when the file imports no styled-system', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(dynamic, 'app/use.tsx')

    expect(result.folded).toHaveLength(1)
    expect(result.code).toContain(`import { cvaPick } from 'virtual:bamboo/compiled'`)
    expect(result.code).toContain('__bambooLookup0(size)')
  })

  /**
   * A directive stops being one as soon as a statement precedes it, and `'use client'` on a
   * component calling a recipe is exactly the shape this runs into. The import goes after the
   * last existing one for that reason.
   */
  test('goes after the last import, leaving a directive prologue first', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(`'use client'\n${dynamic}`, 'app/use.tsx')

    expect(result.folded).toHaveLength(1)
    expect(result.code.startsWith(`'use client'`)).toBe(true)
    expect(result.code.indexOf('import { cvaPick }')).toBeGreaterThan(result.code.indexOf(`from './styles'`))
  })

  /**
   * A `styled-system` can be another release's — a workspace package's own, generated by whatever
   * release last ran there — and the lookup format has changed between releases. So
   * the helper comes from the module the plugin serves, even where the file has an import of the
   * css module it could have been added to.
   */
  test('is not taken from a styled-system the file imports', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(`import { css } from 'styled-system/css'\n${dynamic}`, 'app/use.tsx')

    expect(result.folded).toHaveLength(1)
    expect(result.code).toContain(`import { css } from 'styled-system/css'`)
    expect(result.code).toContain(`import { cvaPick } from 'virtual:bamboo/compiled'`)
  })

  /**
   * Two call sites need one binding. A declaration per call would redeclare the name.
   */
  test('is written once for two calls', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput } from './styles'
export const a = (size) => textInput({ size })
export const b = (size) => textInput({ size })
`,
      'app/use.tsx',
    )

    expect(result.folded).toHaveLength(2)
    expect(result.code.match(/import \{ cvaPick \}/g)).toHaveLength(1)
  })

  /**
   * A binding of that name already in the file would be shadowed by the one being added, or
   * would collide with it. Declining is the only safe answer.
   */
  test('is refused when the name is already taken', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput } from './styles'\nconst cvaMap = 1, cvaJoin = 2, cvaPick = 3\nexport const cls = (size) => textInput({ size })\n`,
      'app/use.tsx',
    )

    expect(result.folded).toHaveLength(0)
    expect(result.skipped.map((s) => s.reason)).toContain('recipe-call')
  })
})

describe('which declaration a name resolves to', () => {
  /**
   * An explicit export shadows one arriving through `export *`, and resolving it the other
   * way folded the call against a config it would never have run — with a class the
   * stylesheet also carries, so nothing downstream could notice. It also disagreed with dev,
   * where `cva` still runs.
   */
  test('a local export wins over a star export of the same name', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({
      'app/other.ts': `import { cva } from 'styled-system/css'\nexport const textInput = cva({ base: { display: 'grid' } })\n`,
      'app/styles.ts': `${STYLES}export * from './other'\n`,
    })

    const across = fold(
      `import { textInput } from './styles'\nexport const cls = textInput({ size: 'sm' })\n`,
      'app/use.tsx',
    )
    const local = createFoldFixture().fold(`${STYLES}export const cls = textInput({ size: 'sm' })\n`, 'app/local.tsx')

    expect(across.folded).toHaveLength(1)
    expect(compiledClass(across)).toBe(compiledClass(local))
  })

  /**
   * `import { x } … export { x }` is the commonest barrel idiom, and reads as a local export
   * rather than a re-export — so it has to consult what the file imported, not only what it
   * declared.
   */
  test('an import re-exported under a separate statement resolves', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({
      'app/styles.ts': STYLES,
      'app/index.ts': `import { textInput } from './styles'\nexport { textInput }\n`,
    })

    const result = fold(
      `import { textInput } from './index'\nexport const cls = textInput({ size: 'sm' })\n`,
      'app/use.tsx',
    )

    expect(result.folded, `declined: ${result.skipped.map((s) => s.reason).join(', ') || 'none'}`).toHaveLength(1)
  })

  /**
   * A cycle of `export *` truncates whichever side the walk reaches second. Caching that
   * partial answer made a binding's visibility depend on which consumer the bundler
   * transformed first — the discovery-order dependence the design exists to avoid.
   */
  test('a cycle of star exports resolves the same from either side', () => {
    const files = {
      'app/a.ts': `import { cva } from 'styled-system/css'\nexport const fromA = cva({ base: { display: 'flex' } })\nexport * from './b'\n`,
      'app/b.ts': `import { cva } from 'styled-system/css'\nexport const fromB = cva({ base: { display: 'grid' } })\nexport * from './a'\n`,
    }

    const bFirst = createFoldFixture()
    bFirst.addFiles(files)
    const viaB = bFirst.fold(`import { fromA } from './b'\nexport const cls = fromA({})\n`, 'app/use.tsx')

    const aFirst = createFoldFixture()
    aFirst.addFiles(files)
    const viaA = aFirst.fold(`import { fromB } from './a'\nexport const cls = fromB({})\n`, 'app/use.tsx')

    expect(viaB.folded).toHaveLength(1)
    expect(viaA.folded).toHaveLength(1)
  })
})

describe('the shared config cache', () => {
  /**
   * The cache lives for a build, and `addSourceFile` — which every transformed module goes
   * through — implements overwriting by forgetting that file's whole node tree. A cached
   * entry holding a node therefore threw on the *second* consumer, and the fold's catch
   * turned that into a module with no folds at all and no skips to report: `strict` saw a
   * clean build while those calls stayed at runtime.
   */
  test('survives the declaring module being re-added between consumers', () => {
    const { ctx, foldWithCache, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const first = foldWithCache(
      `import { textInput } from './styles'\nexport const a = textInput({ size: 'sm' })\n`,
      'app/a.tsx',
    )

    // What the transform hook does to the declaring module when the bundler reaches it.
    ctx.project.addSourceFile('app/styles.ts', STYLES)

    const second = foldWithCache(
      `import { textInput } from './styles'\nexport const b = textInput({ size: 'sm' })\n`,
      'app/b.tsx',
    )

    expect(first.folded).toHaveLength(1)
    expect(second.folded).toHaveLength(1)
    expect(second.folded[0]!.className).toBe(first.folded[0]!.className)
    expect(second.dependencies.some((path) => path.endsWith('app/styles.ts'))).toBe(true)
  })

  test('a second consumer still gets the helper import written', () => {
    const { ctx, foldWithCache, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    foldWithCache(`import { textInput } from './styles'\nexport const a = (s) => textInput({ size: s })\n`, 'app/a.tsx')
    ctx.project.addSourceFile('app/styles.ts', STYLES)
    const second = foldWithCache(
      `import { textInput } from './styles'\nexport const b = (s) => textInput({ size: s })\n`,
      'app/b.tsx',
    )

    expect(second.folded).toHaveLength(1)
    expect(second.code).toContain(`import { cvaPick } from 'virtual:bamboo/compiled'`)
  })
})

describe('splitVariantProps on an imported recipe', () => {
  test('lowers in a file with no css import of its own', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput } from './styles'
export const Field = (props) => {
  const [variant, rest] = textInput.splitVariantProps(props)
  return textInput(variant) + JSON.stringify(rest)
}
`,
      'app/use.tsx',
    )

    expect(result.code).not.toContain('splitVariantProps')
    expect(result.code).toContain('splitProps(props, ["size"])')
    // Both helpers in one declaration.
    expect(result.code).toContain(`import { cvaPick, splitProps } from 'virtual:bamboo/compiled'`)
  })
})

describe('what stays declined', () => {
  /**
   * `export * as ns` binds one object called `ns`; it re-exports no individual name. Reading
   * it as `export *` folded an import that resolves to nothing at runtime.
   */
  test('a namespace re-export does not make its names importable', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES, 'app/index.ts': `export * as styles from './styles'\n` })

    const result = fold(
      `import { textInput } from './index'\nexport const cls = textInput({ size: 'sm' })\n`,
      'app/use.tsx',
    )

    expect(result.folded).toHaveLength(0)
  })

  /**
   * Two stars carrying the same name make it ambiguous — importing it is a link error, not a
   * choice between them — so neither config may be folded against.
   */
  test('a name two star exports both carry', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({
      'app/one.ts': `import { cva } from 'styled-system/css'\nexport const dup = cva({ base: { display: 'flex' } })\n`,
      'app/two.ts': `import { cva } from 'styled-system/css'\nexport const dup = cva({ base: { display: 'grid' } })\n`,
      'app/index.ts': `export * from './one'\nexport * from './two'\n`,
    })

    const result = fold(`import { dup } from './index'\nexport const cls = dup({})\n`, 'app/use.tsx')

    expect(result.folded).toHaveLength(0)
  })

  test('a recipe name declared twice in the exporting module', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({
      'app/styles.ts': `import { cva } from 'styled-system/css'
export const dupe = cva({ base: { display: 'flex' } })
export const dupe = cva({ base: { display: 'grid' } })
`,
    })

    const result = fold(`import { dupe } from './styles'\nexport const cls = dupe({})\n`, 'app/use.tsx')

    expect(result.folded).toHaveLength(0)
  })
})

describe('more than one recipe from one module', () => {
  test('a recipe declared twice in the exporting module', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({
      'app/styles.ts': `import { cva } from 'styled-system/css'
export const textInput = cva({ base: { display: 'flex' } })
export const other = cva({ base: { display: 'grid' } })
`,
    })

    // Distinct names resolve independently; this pins that the second one folds too rather
    // than the pair being treated as ambiguous.
    const result = fold(`import { other } from './styles'\nexport const cls = other({})\n`, 'app/use.tsx')
    expect(result.folded).toHaveLength(1)
  })

  /**
   * A local declaration wins over the import, and it is not a recipe. Folding against the
   * imported config here would emit a class for a call that never runs it.
   */
  test('a call inside a scope that rebinds the name', () => {
    const { fold, addFiles } = createFoldFixture()
    addFiles({ 'app/styles.ts': STYLES })

    const result = fold(
      `import { textInput } from './styles'
export const f = () => {
  const textInput = (props) => 'local'
  return textInput({ size: 'sm' })
}
`,
      'app/use.tsx',
    )

    expect(result.folded).toHaveLength(0)
    expect(result.code).toContain(`textInput({ size: 'sm' })`)
  })
})

/**
 * Where a surviving reference is reported.
 *
 * `findReferencesAsNodes` searches the whole ts-morph project, so the reference that keeps an
 * erased recipe binding alive is usually in another module. Its offsets index *that* file, and
 * they were reported against the module being folded — which produced a line derived from text
 * that does not contain it. A client saw `app/styles.ts:841` on a file with fewer lines than
 * that, and the call that actually had to change was in a different module entirely.
 */
/**
 * Which module answers for a reference that survives.
 *
 * It used to be the declaring one, through a project-wide symbol search. That search is a
 * TypeScript language-service query, and the first one binds the project's whole `.d.ts`
 * closure into the bundler's heap — 24,081 source files and 4.4 GB on a 2,278-file app, which
 * OOMed the build. It also reported another file's offsets against the declaring module's
 * text, giving a line number past its end.
 *
 * Each module now answers only about its own text. The declaring module reports its own
 * unsafe reads; a consumer reports its own. A consumer whose calls all compiled reports
 * nothing, which is the false positive that made an exported recipe unusable.
 */
describe('who reports a surviving reference', () => {
  const DEFINITION = `import { cva } from 'styled-system/css'
export const heading = cva({
  base: { display: 'flex' },
  variants: { tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' } } },
})
`

  const survivorOf = (result: { skipped: Array<{ reason: string; start: number; end: number }> }) =>
    result.skipped.find((entry) => entry.reason === 'runtime-binding')

  test('a consumer that reads the binding reports itself', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({ 'app/styles.ts': DEFINITION })

    const consumer = `import { heading } from './styles'\nexport const alias = heading\n`
    const result = fixture.fold(consumer, 'app/consumer.tsx', true)
    const survivor = survivorOf(result)

    expect(survivor).toBeDefined()
    // Offsets index the module being folded, which is the whole point of moving the report here.
    expect(survivor!.start).toBeLessThan(consumer.length)
    expect(survivor!.end).toBeLessThanOrEqual(consumer.length)
  })

  test('a consumer reaching the recipe through a member reports itself', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({ 'app/styles.ts': DEFINITION })

    const result = fixture.fold(
      `import { heading } from './styles'\nexport const raw = heading.raw({ tone: 'loud' })\n`,
      'app/member.tsx',
      true,
    )

    expect(survivorOf(result)).toBeDefined()
  })

  test('a consumer whose call compiled reports nothing', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({ 'app/styles.ts': DEFINITION })

    const result = fixture.fold(
      `import { heading } from './styles'\nexport const cls = (t) => heading({ tone: t })\n`,
      'app/ok.tsx',
      true,
    )

    expect(survivorOf(result)).toBeUndefined()
  })

  test('the declaring module does not answer for another file', () => {
    const fixture = createFoldFixture()
    fixture.addFiles({
      'app/faraway.tsx': `${'// filler\n'.repeat(400)}import { heading } from './styles'\nexport const passed = heading\n`,
    })

    const result = fixture.fold(DEFINITION, 'app/styles.ts', true)

    expect(survivorOf(result)).toBeUndefined()
  })

  test('a same-module reference is still reported, locally', () => {
    const fixture = createFoldFixture()
    const local = `import { cva } from 'styled-system/css'
const heading = cva({ base: { display: 'flex' } })
export const passed = heading
`
    const result = fixture.fold(local, 'app/local.tsx', true)
    const survivor = survivorOf(result)

    expect(survivor).toBeDefined()
    expect(survivor!.start).toBeLessThan(local.length)
  })
})

/**
 * How a file spells its `styled-system` import does not decide where the helper comes from.
 *
 * `styled-system/css/cva.js` is a real spelling, and it once could not host the helper — that
 * module exports `cva` and has no compiled runtime helpers — so every runtime recipe selection in the file declined,
 * under a reason that said nothing about imports. One client saw 736 failing calls across 193
 * files drop to 23 by rewriting the import spelling and changing nothing else.
 */
describe('generated helpers imported by subpath', () => {
  const recipe = (from: string) => `import { cva } from '${from}'
const badge = cva({
  base: { display: 'flex' },
  variants: { tone: { quiet: { color: 'gray.500' }, loud: { color: 'red.500' } } },
})
export const cls = (tone) => badge({ tone })
`

  test('compiles, importing the helper from the module the plugin serves', () => {
    for (const from of ['styled-system/css/cva.js', 'styled-system/css']) {
      const result = createFoldFixture().fold(recipe(from), 'app/spelling.tsx', true)

      expect(result.skipped).toEqual([])
      expect(result.code).toContain('__bambooLookup0(tone)')
      expect(result.code).toContain(`import { cvaPick } from 'virtual:bamboo/compiled'`)
      // The file's own import is left as written, with nothing added to it.
      expect(result.code).toContain(`import { cva } from '${from}'`)
    }
  })

  // A lookalike is not the generated output, so its `cva` is somebody else's and nothing is compiled.
  test('an unrelated path containing /css/ is left alone', () => {
    const result = createFoldFixture().fold(recipe('some-lib/css/cva.js'), 'app/unrelated.tsx', true)

    expect(result.folded).toEqual([])
    expect(result.code).not.toContain('virtual:bamboo/compiled')
  })
})
