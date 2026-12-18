import { describe, expect, test } from 'vitest'
import { TokenDictionary } from '../src/dictionary'

/**
 * Under `hash.cssVar` a custom property's name is a 32-bit hash of the token path, so distinct
 * tokens can land on the same property. Only one definition then survives in `:root`, and every
 * token that lost silently takes the winner's value:
 *
 *   :root { --kQArEY: 222px }        // spacing.t125265 won
 *   .crrYtT { width: var(--kQArEY) } // sizes.t36050 was declared 111px, renders 222px
 *
 * Worse than the same accident on a class name — that one affects the elements carrying it,
 * while this follows the token to every reference in the build.
 *
 * The pair below is a real collision under the shipped hash, found by search. It is the
 * fixture, so a change to `toHash` that separated them would make the rest of this file
 * vacuous; `guards the pair it was built from` is here to fail loudly if that happens.
 */
const LEFT = 'sizes-t36050'
const RIGHT = 'spacing-t125265'
const SHARED = '--kQArEY'

describe('hashed css variables', () => {
  test('guards the pair it was built from — these still collide under the shipped hash', () => {
    const dictionary = new TokenDictionary({ tokens: {} })

    expect(dictionary.formatCssVar(LEFT.split('-'), { hash: true }).var).toBe(SHARED)
  })

  test('refuses to give one custom property to two token paths', () => {
    const dictionary = new TokenDictionary({ tokens: {} })
    dictionary.formatCssVar(LEFT.split('-'), { hash: true })

    expect(() => dictionary.formatCssVar(RIGHT.split('-'), { hash: true })).toThrowError(
      /hash to the same css variable/,
    )
  })

  test('names both tokens, not just the property they share', () => {
    const dictionary = new TokenDictionary({ tokens: {} })
    dictionary.formatCssVar(LEFT.split('-'), { hash: true })

    try {
      dictionary.formatCssVar(RIGHT.split('-'), { hash: true })
      throw new Error('expected a collision')
    } catch (error) {
      const message = (error as Error).message
      expect(message).toContain('sizes.t36050')
      expect(message).toContain('spacing.t125265')
      expect(message).toContain(SHARED)
    }
  })

  /**
   * A reference resolves through the same method with the same path as the definition, so it
   * reclaims its own name. Treating that as a collision would reject every token that is used.
   */
  test('the same token path resolved repeatedly is not a collision', () => {
    const dictionary = new TokenDictionary({ tokens: {} })

    expect(() => {
      dictionary.formatCssVar(LEFT.split('-'), { hash: true })
      dictionary.formatCssVar(LEFT.split('-'), { hash: true })
      dictionary.formatCssVar(LEFT.split('-'), { hash: true })
    }).not.toThrow()
  })

  /**
   * Readable names carry the path, so two meet only where dash-casing makes them one, and that is
   * judged by value once the dictionary is built (`readable css variables`, below).
   */
  test('unhashed variables are unaffected', () => {
    const dictionary = new TokenDictionary({ tokens: {} })

    expect(() => {
      dictionary.formatCssVar(LEFT.split('-'), {})
      dictionary.formatCssVar(RIGHT.split('-'), {})
    }).not.toThrow()
  })

  /**
   * `prefix` is applied *after* hashing — `['-', prefix, toHash(path)]` — so both names carry it
   * and both still collide. Worth pinning: it is the first thing anyone reaches for on reading
   * the error, and the hint says so explicitly because of this test.
   */
  test('a prefix does not resolve a collision', () => {
    const dictionary = new TokenDictionary({ tokens: {} })

    expect(dictionary.formatCssVar(LEFT.split('-'), { hash: true, prefix: 'bb' }).var).toBe('--bb-kQArEY')
    expect(() => dictionary.formatCssVar(RIGHT.split('-'), { hash: true, prefix: 'bb' })).toThrowError(
      /hash to the same css variable/,
    )
  })
})

/**
 * A readable name is the path dash-cased, so `text.neutralMain`, `text.neutral-main` and
 * `text.neutral.main` declare one variable. The view keeps the last declaration, and every
 * reference to the other token renders its value: `neutralMain` declared `#654321` rendered
 * as `#123456`, with nothing reported.
 */
describe('readable css variables', () => {
  const build = (options: ConstructorParameters<typeof TokenDictionary>[0]) => new TokenDictionary(options).init()

  const collision = (options: ConstructorParameters<typeof TokenDictionary>[0]) => {
    try {
      build(options)
    } catch (error) {
      return error as Error & { code: string; hint?: string }
    }
    throw new Error('expected a collision')
  }

  test('refuses two paths declaring one variable with different values, naming both', () => {
    const error = collision({
      tokens: {
        colors: {
          text: {
            neutral: { main: { value: '#123456' } },
            neutralMain: { value: '#654321', deprecated: true },
          },
        },
      },
    })

    expect(error.code).toBe('ERR_BAMBOO_TOKEN_COLLISION')
    expect(error.message).toMatchInlineSnapshot(`
      "Two tokens declare the css variable \`--colors-text-neutral-main\` with different values:
        colors.text.neutral.main: #123456
        colors.text.neutralMain: #654321
      Only one declaration survives, and every reference to the other token would silently take its value."
    `)
    expect(error.hint).toContain('dash-cased')
  })

  test('a key written with a dash meets the nested path the same way', () => {
    expect(
      collision({
        tokens: { spacing: { gutter: { inline: { value: '1rem' } }, 'gutter-inline': { value: '2rem' } } },
      }).message,
    ).toContain('`--spacing-gutter-inline`')
  })

  /** How an alias kept for compatibility is written; whichever declaration survives is right. */
  test('lets an alias declare the same value', () => {
    const dictionary = build({
      tokens: {
        colors: {
          text: {
            neutral: { main: { value: '#123456' } },
            neutralMain: { value: '#123456', deprecated: true },
          },
        },
      },
    })

    expect(dictionary.view.getVar('colors.text.neutralMain')).toBe('var(--colors-text-neutral-main)')
    expect(dictionary.view.getVar('colors.text.neutral.main')).toBe('var(--colors-text-neutral-main)')
    expect(dictionary.view.vars.get('base')?.get('--colors-text-neutral-main')).toBe('#123456')
  })

  /**
   * The reference expands to the variable the two share, so the declaration that survives reads
   * `--colors-text-neutral-main: var(--colors-text-neutral-main)`, which breaks both tokens.
   */
  test('refuses an alias written as a token() reference to the other path', () => {
    const error = collision({
      tokens: {
        colors: {
          text: {
            neutral: { main: { value: '#123456' } },
            neutralMain: { value: 'token(colors.text.neutral.main)', deprecated: true },
          },
        },
      },
    })

    expect(error.message).toContain('colors.text.neutralMain: var(--colors-text-neutral-main)')
  })

  test('compares semantic tokens condition by condition, naming the one they disagree under', () => {
    const error = collision({
      semanticTokens: {
        colors: {
          text: {
            neutral: { main: { value: { base: '#123456', _dark: '#eeeeee' } } },
            neutralMain: { value: { base: '#123456', _dark: '#dddddd' }, deprecated: true },
          },
        },
      },
    }).message

    expect(error).toContain('Two tokens declare the css variable `--colors-text-neutral-main` under `_dark`')
    expect(error).toContain('colors.text.neutral.main: #eeeeee')
    expect(error).toContain('colors.text.neutralMain: #dddddd')
  })

  /** The alias follows its successor into the scheme, as an alias should. */
  test('lets a condition only one of them declares apply to both', () => {
    expect(() =>
      build({
        semanticTokens: {
          colors: {
            text: {
              neutral: { main: { value: { base: '#123456', _dark: '#eeeeee' } } },
              neutralMain: { value: '#123456', deprecated: true },
            },
          },
        },
      }),
    ).not.toThrow()
  })

  test('compares a theme override with the other path declared under the same theme', () => {
    const error = collision({
      tokens: { colors: { brand: { main: { value: '#123456' } }, brandMain: { value: '#123456' } } },
      themes: {
        ocean: {
          tokens: { colors: { brand: { main: { value: '#0000ff' } } } },
          semanticTokens: { colors: { brandMain: { value: '#00ff00' } } },
        },
      },
    }).message

    expect(error).toContain('under `_themeOcean`')
  })

  /** Hashed names hash the path as written, so the two declare variables of their own. */
  test('leaves hashed variables to the hash check', () => {
    const dictionary = build({
      hash: true,
      tokens: {
        colors: {
          text: {
            neutral: { main: { value: '#123456' } },
            neutralMain: { value: '#654321' },
          },
        },
      },
    })

    expect(dictionary.view.getVar('colors.text.neutralMain')).not.toBe(
      dictionary.view.getVar('colors.text.neutral.main'),
    )
  })

  test('a token declared under several conditions does not collide with itself', () => {
    expect(() =>
      build({
        tokens: { colors: { red: { value: '#f00' } } },
        semanticTokens: {
          colors: { danger: { value: { base: 'token(colors.red)', _dark: '#f88', _osDark: '#f88' } } },
        },
        themes: { ocean: { semanticTokens: { colors: { danger: { value: '#00f' } } } } },
      }),
    ).not.toThrow()
  })
})
