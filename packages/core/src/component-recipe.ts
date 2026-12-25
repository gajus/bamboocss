import { atomKeyCode, BambooError } from '@bamboocss/shared'
import type { Dict } from '@bamboocss/types'

/**
 * A recipe contributes one rule per nonempty fragment, independently for each slot.
 * The position is part of the key. Sharing a declaration block across positions would
 * let a later axis lose to an earlier one in another recipe.
 *
 * Six characters code the fragment, 36 bits: two of 4,000 fragments at one position share a name
 * about once in 8,000 projects, and a build that has two fails (`componentRules`).
 */
export function componentClass(prefix: string, position: number, styles: Dict): string {
  if (!hasDeclaration(styles)) return ''
  return (prefix ? prefix + '-' : '') + '_r-' + position.toString(36) + '-' + atomKeyCode(JSON.stringify(styles))
}

function hasDeclaration(styles: Dict): boolean {
  return Object.values(styles).some(
    (value) => value != null && (typeof value !== 'object' || hasDeclaration(value as Dict)),
  )
}

export interface ComponentRule {
  position: number
  styles: Dict
}

export function componentRules(
  config: {
    base?: unknown
    variants?: Record<string, Record<string, unknown>>
    compoundVariants?: readonly unknown[]
    slots?: readonly string[]
  },
  prefix: string,
  rules: Map<string, ComponentRule>,
) {
  const take = (position: number, value: unknown) => {
    if (!value || typeof value !== 'object') return
    const styles = value as Dict
    const name = componentClass(prefix, position, styles)
    if (!name) return
    const known = rules.get(name)
    if (known && known.styles !== styles && JSON.stringify(known.styles) !== JSON.stringify(styles)) {
      throw new BambooError(
        'CONFIG_ERROR',
        `Two recipe styles hash to one class name, \`${name}\`, so each would apply both. Change either, ` +
          `such as by reordering its declarations:\n\n${JSON.stringify(known.styles)}\n${JSON.stringify(styles)}`,
      )
    }
    rules.set(name, { position, styles })
  }
  const add = (position: number, fragment: unknown) => {
    if (!config.slots) return take(position, fragment)
    for (const slot of config.slots) take(position, (fragment as Dict | undefined)?.[slot])
  }
  add(0, config.base)
  let position = 0
  for (const variants of Object.values(config.variants ?? {})) {
    position++
    for (const styles of Object.values(variants)) add(position, styles)
  }
  for (const compound of config.compoundVariants ?? []) add(++position, (compound as Dict)?.css)
}
