import { createGeneratorContext } from '@bamboocss/fixture'
import { logger } from '@bamboocss/logger'
import type { Config } from '@bamboocss/types'
import { afterEach, describe, expect, test, vi } from 'vitest'

const build = (config: Config, builds = 1) => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
  const ctx = createGeneratorContext(config)
  for (let index = 0; index < builds; index++) {
    const sheet = ctx.createSheet()
    ctx.appendLayerParams(sheet)
    ctx.appendBaselineCss(sheet)
    ctx.getCss(sheet)
  }
  return warn.mock.calls.filter(([type]) => type === 'tokens:unhashed').map(([, message]) => String(message))
}

const reads = (value: string, rest: Record<string, string> = {}): Config['global'] => ({
  css: { '.field': { boxShadow: value, ...rest } },
})

describe('a token variable written by hand under `hash`', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('is reported once, with the token to write instead', () => {
    const warnings = build({ hash: true, global: reads('0 0 0 1px var(--colors-red-300)') }, 2)

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('- `var(--colors-red-300)` — write `token(colors.red.300)`')
  })

  test('is reported for a palette, and under a prefix', () => {
    const warnings = build({
      hash: true,
      prefix: 'pd',
      global: reads('0 0 0 1px var(--pd-colors-color-palette-300)'),
    })

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('token(colors.colorPalette.300)')
  })

  test('is not reported where it resolves', () => {
    const value = '0 0 0 1px var(--colors-red-300)'

    expect(build({ global: reads(value) }), 'names are not hashed').toEqual([])
    expect(build({ hash: { className: true, cssVar: false }, global: reads(value) })).toEqual([])
    expect(build({ hash: true, global: reads(value, { '--colors-red-300': 'red' }) }), 'declared by hand').toEqual([])
    expect(build({ hash: true, global: reads('0 0 0 1px token(colors.red.300)') }), 'a reference').toEqual([])
    expect(build({ hash: true, global: reads('0 0 0 1px var(--mine)') }), 'no token').toEqual([])
  })
})
