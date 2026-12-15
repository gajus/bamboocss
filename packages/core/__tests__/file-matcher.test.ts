import { createContext } from '@bamboocss/fixture'
import { describe, expect, test } from 'vitest'

describe('file matcher', () => {
  test('imports', () => {
    const ctx = createContext()

    const file = ctx.imports.file([
      { mod: 'styled-system/css', name: 'css', alias: 'css' },
      // import { css as xcss } from 'styled-system/css'
      { mod: 'styled-system/css', name: 'css', alias: 'xcss' },
      // import { cva } from 'styled-system/css'
      { mod: 'styled-system/css', name: 'cva', alias: 'cva' },
    ])

    expect(file.match('xcss')).toBe(true)
    expect(file.match('sva')).toBe(false)
    expect(file.getName('xcss')).toMatchInlineSnapshot('"css"')
    expect(file.getName('cva')).toMatchInlineSnapshot('"cva"')
  })

  test('imports - multiple sources', () => {
    const ctx = createContext({ importMap: ['styled-system', '@acme/org'] })

    const file = ctx.imports.file([
      { mod: 'styled-system/patterns', name: 'flex', alias: 'flex' },
      { mod: '@acme/org/patterns', name: 'flex', alias: 'flexAcme' },
      { mod: '@wrong/org/patterns', name: 'flex', alias: 'flexWrong' },
    ])

    expect(file.isValidPattern('flex')).toMatchInlineSnapshot('true')
    expect(file.isValidPattern('flexAcme')).toMatchInlineSnapshot('true')

    expect(file.isValidPattern('randxxx')).toMatchInlineSnapshot('false')
    expect(file.isValidPattern('flexWrong')).toMatchInlineSnapshot('false')
  })

  test('is valid pattern', () => {
    // works because we have patterns loaded in the context (via preset-base)
    const ctx = createContext()

    const file = ctx.imports.file([
      { mod: 'styled-system/patterns', name: 'flex', alias: 'flex' },
      { mod: 'styled-system/patterns', name: 'center', alias: '__center' },
    ])

    expect(file.isValidPattern('randxxx')).toMatchInlineSnapshot('false')
    expect(file.isValidPattern('flex')).toMatchInlineSnapshot('true')

    expect(file.isValidPattern('__center')).toMatchInlineSnapshot('true')
    expect(file.isValidPattern('center')).toMatchInlineSnapshot('true')
  })

  test('is valid recipe', () => {
    const ctx = createContext({
      theme: {
        extend: {
          recipes: {
            button: {},
            badge: {},
          },
        },
      },
    })

    const file = ctx.imports.file([
      { mod: 'styled-system/recipes', name: 'badge', alias: 'badge' },
      { mod: 'styled-system/recipes', name: 'button', alias: 'buttonStyle' },
    ])

    expect(file.isValidRecipe('randxxx')).toMatchInlineSnapshot('false')
    expect(file.isValidRecipe('button')).toMatchInlineSnapshot('true')

    expect(file.isValidRecipe('buttonStyle')).toMatchInlineSnapshot('true')
    expect(file.isValidRecipe('button')).toMatchInlineSnapshot('true')
    expect(file.isValidRecipe('xxxbutton')).toMatchInlineSnapshot('false')
  })

  test('namespace', () => {
    const ctx = createContext()

    // import * as p from 'styled-system/patterns'
    const file = ctx.imports.file([{ mod: 'styled-system/patterns', name: 'p', alias: 'p', kind: 'namespace' }])

    expect(file.isValidPattern('p.flex')).toMatchInlineSnapshot(`true`)
    expect(file.isValidPattern('p.grid')).toMatchInlineSnapshot(`true`)
  })
})
