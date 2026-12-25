import { compact } from '@bamboocss/shared'
import type { StaticStyleSetCompiler, StyleSetRecipeConfig } from './style-set'

type Dict = Record<string, unknown>
type Node = [position: number, miss: number, absent: number, edges: (string | number)[]]
export type RecipeTable = [root: number, nodes: Node[], leaves: string[]]
export type ClassLookup = string | RecipeTable | Array<string | RecipeTable>
export type SlotsLookup = Record<string, ClassLookup>

interface RecipeLookupOptions {
  config: StyleSetRecipeConfig
  selection: Dict
  axes: readonly string[]
  allowed?: ReadonlyMap<string, ReadonlySet<string>>
  styleCompiler: StaticStyleSetCompiler
}

/**
 * A position in the recipe is a position in the stylesheet. Each axis chooses
 * just its own rule, even when several axes set the same property. Each compound
 * checks its own conditions by walking a chain of nodes with a shared miss.
 * Neither the stylesheet nor the lookup enumerates combinations of selections.
 */
export function createRecipeLookups({ config, selection, axes, allowed, styleCompiler }: RecipeLookupOptions) {
  const selected = { ...config.defaultVariants, ...compact(selection) }
  const positions = new Map(axes.map((key, i) => [key, i]))
  const variants = Object.entries(config.variants ?? {})
  const classes = (slot: string | undefined, emitted: Set<string>): ClassLookup => {
    const parts: Array<string | RecipeTable> = []
    const nameOf = (position: number, fragment: unknown) => {
      const styles = slot === undefined ? fragment : (fragment as Dict | undefined)?.[slot]
      if (!styles || typeof styles !== 'object') return ''
      const name = styleCompiler.componentClass(position, styles as Dict)
      if (name) emitted.add(name)
      return name
    }
    const add = (name: string) => {
      if (!name) return
      const last = parts.at(-1)
      if (typeof last === 'string') parts[parts.length - 1] = last + ' ' + name
      else parts.push(name)
    }
    add(nameOf(0, config.base))
    variants.forEach(([key, values], index) => {
      const axis = positions.get(key)
      const value = selected[key]
      if (axis === undefined) {
        if (value != null && Object.hasOwn(values, String(value))) add(nameOf(index + 1, values[String(value)]))
        return
      }
      const leaves = ['']
      const edges: (string | number)[] = []
      let absent = -1
      const possible = allowed?.get(key)
      for (const [option, fragment] of Object.entries(values)) {
        if (possible && !possible.has(option)) continue
        const name = nameOf(index + 1, fragment)
        if (!name) continue
        const ref = ~leaves.length
        leaves.push(name)
        edges.push(option, ref)
        if (value != null && option === String(value)) absent = ref
      }
      if (edges.length) parts.push([0, [[axis, -1, absent, edges]], leaves])
    })

    config.compoundVariants?.forEach((compound, index) => {
      const nodes: Node[] = []
      for (const [key, expected] of Object.entries(compound)) {
        if (key === 'css') continue
        const values = config.variants?.[key]
        if (!values) return
        const possible = allowed?.get(key)
        const options = (Array.isArray(expected) ? expected : [expected])
          .filter((value) => value != null && Object.hasOwn(values, String(value)))
          .map(String)
          .filter((option) => !possible || possible.has(option))
        if (!options.length) return
        const matches = selected[key] != null && options.includes(String(selected[key]))
        const axis = positions.get(key)
        if (axis === undefined) {
          if (!matches) return
          continue
        }
        // A negative reference selects a leaf. -1 is empty, -2 is the compound.
        const next = nodes.length ? nodes.length - 1 : -2
        nodes.push([axis, -1, matches ? next : -1, options.flatMap((option) => [option, next])])
      }
      const name = nameOf(1 + variants.length + index, compound.css)
      if (!name) return
      if (nodes.length === 0) add(name)
      else parts.push([nodes.length - 1, nodes, ['', name]])
    })
    if (!parts.length) return ''
    return parts.length === 1 ? parts[0]! : parts
  }
  const slots = (emitted: Set<string>): SlotsLookup =>
    Object.fromEntries((config.slots ?? []).map((slot) => [slot, classes(slot, emitted)]))
  return { classes, slots }
}
