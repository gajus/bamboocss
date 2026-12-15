import { describe, expect, test } from 'vitest'
import { validateConfig } from '../src/validate-config'

/**
 * Options that were removed have to *fail the build*, because nothing else notices them.
 *
 * An unknown config key is otherwise ignored in silence — there is no schema walk, so a config
 * still setting `lightningcss: true` would build clean, optimize through PostCSS instead, and never
 * say that the setting stopped being read. That is the failure this exists to prevent, and it is
 * the reason an option can be renamed or removed at all.
 *
 * These removals ship in minor versions, which is what settles the severity: a warning is the
 * thing an automated dependency upgrade merges without a person reading it.
 */
const errorFor = (config: object) => {
  try {
    validateConfig(config as never)
  } catch (error) {
    return (error as Error).message
  }
  return undefined
}

/** Findings, one per line, so a count is a count of options rather than of characters. */
const linesFor = (config: object) => (errorFor(config) ?? '').split('\n').filter((line) => line.startsWith('- '))

describe('removed config options', () => {
  test('names the replacement rather than reporting an unknown key', () => {
    expect(errorFor({ globalCss: {} })).toContain('`global: { css }`')
  })

  /**
   * `hooks` is the one whose merged form used to live on the resolved config, which is what
   * this reads. Reporting it at all depends on resolution keeping the merged hooks off the
   * config object — otherwise every build would trip this.
   */
  test('a config still setting hooks is told to write a plugin', () => {
    expect(errorFor({ hooks: {} })).toContain(`plugins: [{ name: 'my-app', hooks: { ... } }]`)
  })

  test('a config using plugins is not reported', () => {
    expect(errorFor({ plugins: [{ name: 'x', hooks: {} }] })).toBeUndefined()
  })

  /** The value decides the edit: `true` asked for something that moved, `false` for the default. */
  test.each([
    [{ eject: true }, '`eject: true` is now `presets: []`'],
    [{ eject: false }, '`eject: false` was the default'],
    [{ lightningcss: true }, '`plugins: [pluginLightningcss()]`'],
    [{ lightningcss: false }, '`lightningcss: false` was the default'],
  ])('%o reports its replacement', (config, expected) => {
    expect(errorFor(config)).toContain(expected)
  })

  test('reports each removed option a config still sets', () => {
    expect(linesFor({ globalCss: {}, themes: {} })).toHaveLength(2)
  })

  test('says nothing about the option that replaced them', () => {
    expect(errorFor({ global: { css: {} } })).toBeUndefined()
  })

  /** The nested rename, which the top-level scan cannot see. */
  test('reports `theme.textStyles`, which became a mixin', () => {
    expect(errorFor({ theme: { textStyles: {} } })).toContain('`theme.textStyles` is now `theme.mixins`')
  })

  test("reports `validation: 'none'`, which is now 'off'", () => {
    expect(errorFor({ validation: 'none' })).toContain(`validation: 'off'`)
  })

  /**
   * The severity is not `validation`'s to set, in either direction.
   *
   * `off` is an opt-out of opinions about a config that still builds. A removed key is not one:
   * it is proof the config predates the version reading it, and switching the check off means
   * the build reverts to the default and says nothing — the upgrade the check exists to prevent.
   */
  test.each(['off', 'warn', 'error'] as const)('throws under validation: %s', (validation) => {
    expect(() => validateConfig({ globalCss: {}, validation } as never)).toThrow(/global: \{ css \}/)
  })

  /**
   * Reported ahead of every other finding, rather than alongside them.
   *
   * A config that predates the version is the reason the rest disagrees, so the ordinary
   * findings are downstream noise until it is fixed — and under `validation: 'warn'` they would
   * be the only thing printed while the removed key threw nothing at all.
   */
  test('throws before the ordinary findings are collected', () => {
    const message = errorFor({
      globalCss: {},
      theme: { breakpoints: { sm: '640px', md: '48em' } },
    })

    expect(message).toContain('global: { css }')
    expect(message).not.toContain('breakpoints')
  })
})

/**
 * Keys a `panda.config.ts` carries that bamboo has no use for. Each of them built clean, even under
 * `validation: 'error'`, so a migrated project kept `strictTokens: true` and nothing enforced it.
 */
describe("Panda's options", () => {
  test.each([
    [{ strictTokens: true }, '`strictTokens: true` is now `strictValues: true`'],
    [{ strictTokens: false }, '`strictTokens: false` was the default and no longer exists'],
    // Bamboo's own, between Panda's two: what it asked for is on by default now.
    [{ strictTokens: 'unknown-tokens' }, 'graded by `unresolvedToken`'],
    [{ polyfill: true }, '`polyfill` is gone'],
    [{ jsxFramework: 'react' }, '`jsxFramework` configured the JSX factory, which is gone'],
    [{ jsxFactory: 'styled' }, '`jsxFactory` configured the JSX factory, which is gone'],
    [{ jsxStyleProps: 'minimal' }, '`jsxStyleProps` configured the JSX factory, which is gone'],
    [{ syntax: 'template-literal' }, 'write styles as objects'],
    [{ syntax: 'object-literal' }, 'objects are all there is now'],
    [{ studio: { title: 'Design system' } }, '`studio` configured Panda Studio'],
  ])('%o is refused, saying what to do', (config, expected) => {
    expect(errorFor(config)).toContain(expected)
  })

  test.each([
    [{ patterns: { stack: { jsxName: 'Stack' } } }, '`stack.jsxName` configured the pattern'],
    [{ patterns: { stack: { jsx: ['Stack'] } } }, '`stack.jsx` configured the pattern'],
    [{ patterns: { stack: { jsxElement: 'section' } } }, '`stack.jsxElement` configured the pattern'],
    [{ importMap: { css: '@acme/ui/css', jsx: '@acme/ui/jsx' } }, '`importMap.jsx` named the JSX factory'],
    [{ importMap: ['@acme/ui', { css: '@acme/ui/css', jsx: '@acme/ui/jsx' }] }, '`importMap.jsx`'],
  ])('%o, a JSX field, is refused', (config, expected) => {
    expect(errorFor(config)).toContain(expected)
  })

  test('an import map without one is not reported', () => {
    expect(errorFor({ importMap: { css: '@acme/ui/css' } })).toBeUndefined()
    expect(errorFor({ importMap: '@acme/ui' })).toBeUndefined()
  })

  test('all of them at once, one line each', () => {
    expect(
      linesFor({ strictTokens: true, polyfill: true, jsxFramework: 'react', syntax: 'object-literal', studio: {} }),
    ).toHaveLength(5)
  })

  test('says nothing about what replaced `strictTokens`', () => {
    expect(errorFor({ strictValues: true })).toBeUndefined()
  })
})
