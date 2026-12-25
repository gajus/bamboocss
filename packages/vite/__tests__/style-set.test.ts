import { describe, expect, test } from 'vitest'
import { createContext } from '@bamboocss/fixture'
import { createRecipeLookups } from '../src/recipe-table'
import { createRuntimeCss } from '../src/runtime-css'
import { createStaticStyleSetCompiler } from '../src/style-set'

const compiler = () => {
  const ctx = createContext()
  return createStaticStyleSetCompiler(ctx, createRuntimeCss(ctx))
}

describe('static style sets', () => {
  test('keeps component fragments distinct from utilities and other cascade positions', () => {
    const styles = compiler()
    const block = { display: 'flex', color: 'red' }
    expect(styles.componentClass(0, block)).not.toBe(styles.className(block))
    expect(styles.componentClass(0, block)).not.toBe(styles.componentClass(1, block))
    expect(styles.componentClass(0, block)).toBe(styles.componentClass(0, { ...block }))
    expect(styles.componentClass(0, {})).toBe('')
  })

  test('names the base, variants and compounds separately', () => {
    const styles = compiler()
    const recipe = createRecipeLookups({
      styleCompiler: styles,
      axes: [],
      config: {
        base: { display: 'flex', color: 'red.300' },
        variants: {
          tone: {
            quiet: { color: 'gray.500' },
            loud: { color: 'red.500' },
          },
          size: {
            sm: { padding: '1' },
            lg: { padding: '4' },
          },
        },
        defaultVariants: { size: 'sm' },
        compoundVariants: [{ tone: 'quiet', size: ['sm', 'lg'], css: { opacity: 0.8 } }],
      },
      selection: { tone: 'quiet' },
    })

    expect(recipe.classes(undefined, new Set())).toBe(
      [
        styles.componentClass(0, { display: 'flex', color: 'red.300' }),
        styles.componentClass(1, { color: 'gray.500' }),
        styles.componentClass(2, { padding: '1' }),
        styles.componentClass(3, { opacity: 0.8 }),
      ].join(' '),
    )
  })

  test('resolves one slot without carrying recipe identity into its declarations', () => {
    const styles = compiler()
    const config = {
      slots: ['root', 'label'],
      base: {
        root: { display: 'flex' },
        label: { color: 'gray.500' },
      },
      variants: {
        size: {
          sm: {
            root: { gap: '1' },
            label: { fontSize: 'sm' },
          },
        },
      },
      defaultVariants: { size: 'sm' },
    }

    const recipe = createRecipeLookups({ config, styleCompiler: styles, axes: [], selection: {} })
    expect(recipe.slots(new Set())).toEqual({
      root: [styles.componentClass(0, config.base.root), styles.componentClass(1, config.variants.size.sm.root)].join(
        ' ',
      ),
      label: [
        styles.componentClass(0, config.base.label),
        styles.componentClass(1, config.variants.size.sm.label),
      ].join(' '),
    })
  })
})
