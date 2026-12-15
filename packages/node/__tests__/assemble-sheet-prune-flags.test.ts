import type { Config } from '@bamboocss/types'
import { describe, expect, test } from 'vitest'
import { assembleExtractedSheet } from '../src/assemble-sheet'
import { pruneTokensForBuild } from '../src/token-references'

/**
 * `prune.tokens` and `prune.keyframes` are independent switches.
 *
 * Both prune passes gather their reference set by reading every source file, so both sit
 * behind a flag. Sharing one gate is the easy mistake, and it fails silently in the
 * direction users notice least: setting `prune: { keyframes: false }` produces no error,
 * no warning, and keyframes vanish anyway. The generator-level tests cannot catch it —
 * they call `ctx.pruneKeyframes` directly, below this wiring.
 *
 * This context is hand-built rather than a real one, so it does not pick up the defaults
 * `Context` applies. It merges `prune` per key exactly as `defaults` in
 * `packages/core/src/context.ts` does, so a case states only the flag it is about — and so
 * that a nested object spread over a default cannot quietly drop its siblings here while the
 * real build merges them.
 */
const createContext = (config: Config) => {
  const calls: string[] = []

  const sheet = {
    layers: {
      root: { prepend: () => {} },
      recipes: { removeAll: () => {} },
      recipes_base: { removeAll: () => {} },
      recipes_slots: { removeAll: () => {} },
      recipes_slots_base: { removeAll: () => {} },
      layerNames: ['reset', 'base', 'tokens', 'recipes', 'utilities'],
    },
  }

  const ctx = {
    config: {
      cwd: '/app',
      layers: { recipes: 'recipes' },
      ...config,
      prune: { tokens: true, keyframes: true, ...config.prune },
    },
    encoder: { atomizeObservedRecipes: () => calls.push('atomize') },
    createSheet: () => sheet,
    parseFiles: () => ({ files: [], results: [] }),
    appendLayerParams: () => {},
    appendBaselineCss: () => {},
    appendParserCss: () => {},
    prunePreflight: () => calls.push('preflight'),
    pruneTokens: (_sheet: unknown, keep?: unknown) => calls.push(keep ? 'tokens' : 'properties'),
    pruneKeyframes: () => calls.push('keyframes'),
    getFiles: () => [],
    runtime: {
      fs: { readFileSync: () => '', writeFile: async () => {} },
      path: { abs: (c: string, f: string) => `${c}/${f}`, resolve: (f: string) => f },
    },
  } as any

  return { ctx, calls }
}

const run = (config: Config) => {
  const { ctx, calls } = createContext(config)
  assembleExtractedSheet(ctx, { layerParams: true })
  return calls
}

describe('assembleExtractedSheet prune flags', () => {
  test('both passes run by default', () => {
    expect(run({})).toEqual(['atomize', 'tokens', 'keyframes'])
  })

  test('disabling both still drops the @property registrations', () => {
    expect(run({ prune: { tokens: false, keyframes: false } })).toEqual(['atomize', 'properties'])
  })

  test('pruneUnusedKeyframes alone still prunes keyframes', () => {
    expect(run({ prune: { tokens: false, keyframes: true } })).toEqual(['atomize', 'properties', 'keyframes'])
  })

  test('pruneUnusedTokens alone does not prune keyframes', () => {
    expect(run({ prune: { tokens: true, keyframes: false } })).toEqual(['atomize', 'tokens'])
  })

  test('preflight.prune is a third independent switch', () => {
    expect(run({ preflight: { prune: true } })).toEqual(['atomize', 'tokens', 'preflight', 'keyframes'])
    expect(run({ preflight: { prune: true }, prune: { tokens: false, keyframes: false } })).toEqual([
      'atomize',
      'properties',
      'preflight',
    ])
  })
})

/**
 * The `false` branch, checked directly rather than through one entrypoint.
 *
 * `pruneTokensForBuild` exists because this conditional was once written out in each build path,
 * and one copy lost its `else`. A watch rebuild with `prune: { tokens: false }` then skipped
 * `pruneTokens` altogether and kept `@property` registrations that a full build of the same
 * source strips, so the stylesheet you developed against differed from the one you shipped.
 *
 * The flag cases above go through `assembleExtractedSheet`; these go straight at the helper.
 */
describe('pruneTokensForBuild', () => {
  const run = (config: Config) => {
    const { ctx, calls } = createContext(config)
    pruneTokensForBuild(ctx, {} as never, [])
    return calls
  }

  test('prunes tokens when the flag is on', () => {
    expect(run({ prune: { tokens: true } })).toEqual(['tokens'])
  })

  test('still prunes the @property registrations when the flag is off', () => {
    expect(run({ prune: { tokens: false } })).toEqual(['properties'])
  })
})
