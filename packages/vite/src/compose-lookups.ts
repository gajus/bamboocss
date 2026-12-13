import type { Dict } from '@bamboocss/types'
import { MAX_CX_COMBINATIONS } from './combinations'
import type { DynamicStyleMap } from './fold-recipe'
import type { StaticStyleSetCompiler } from './style-set'

interface Part {
  styleSet?: Dict
  styleMap?: DynamicStyleMap
  mapHelperName?: string
  lookup?: Dict[]
}

/**
 * Each dynamic argument selects one row of the table, in source order. The last
 * selection yields the final class, with precedence resolved at build time.
 * Bound the product of distinct answers, including a dictionary's missing key.
 */
export const composeLookups = <T extends Part>(
  parts: T[],
  compiler: StaticStyleSetCompiler,
  maxStates: number | undefined,
  compound: (classes: string) => string,
  compoundLeaves: (classes: string[]) => string[],
  source: (part: T) => string,
  ref: (table: string) => string,
) => {
  const axes: Dict[][] = []
  const selectors: string[] = []
  const limit = Math.min(maxStates ?? MAX_CX_COMBINATIONS, MAX_CX_COMBINATIONS)
  // A dictionary's states are known without walking anything: over the budget, no recipe's are walked.
  let lookupStates = 1
  for (const part of parts) if (part.lookup) lookupStates *= part.lookup.length + 1
  if (lookupStates > limit) return undefined
  let states = 1
  for (const part of parts) {
    if (part.styleSet) {
      axes.push([part.styleSet])
      continue
    }
    let styles: Dict[]
    if (part.lookup) {
      // Read the actual property once. JavaScript still handles symbols, key
      // coercion, and keys such as "undefined". A miss selects the empty style.
      const names = part.lookup.map((style) => compound(compiler.className(style)))
      selectors.push(`[${ref(JSON.stringify(names))}.indexOf(${source(part)}) + 1]`)
      styles = [{}, ...part.lookup]
    } else {
      const recipe = part.styleMap?.choices()
      if (!recipe || !part.mapHelperName) return undefined
      selectors.push(`[${part.mapHelperName}([${recipe.expressions.join(', ')}], ${ref(recipe.indices)})]`)
      styles = recipe.styles
    }
    states *= styles.length
    // Even a recipe that reduces to one leaf can have an effectful selector.
    if (states > limit || selectors.length > MAX_CX_COMBINATIONS) return undefined
    axes.push(styles)
  }

  // Enumerate in argument order, with the last selector changing fastest.
  const leaves: string[] = []
  for (let i = 0; i < states; i++) {
    let stride = states
    const selected = axes.map((axis) => {
      stride /= axis.length
      return axis[Math.floor(i / stride) % axis.length]!
    })
    leaves.push(compiler.className(compiler.composeCx(...selected)))
  }

  // Name shared atoms across all outcomes before grouping the leaves by selector.
  const classes = compoundLeaves(leaves)
  let rows: unknown[] = classes
  for (let i = axes.length - 1; i >= 0; i--) {
    if (parts[i]!.styleSet) continue
    const width = axes[i]!.length
    const next: unknown[] = []
    for (let j = 0; j < rows.length; j += width) next.push(rows.slice(j, j + width))
    rows = next
  }
  return {
    source: ref(JSON.stringify(rows[0])) + selectors.join(''),
    classNames: [...new Set(classes.flatMap((value) => value.split(' ')).filter(Boolean))],
  }
}
