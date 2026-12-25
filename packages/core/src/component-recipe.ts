import { hash32, hash32b } from '@bamboocss/shared'
import type { Dict } from '@bamboocss/types'

/**
 * A recipe contributes one rule per nonempty fragment, independently for each slot.
 * The position is part of the key. Sharing a declaration block across positions would
 * let a later axis lose to an earlier one in another recipe.
 */
export function componentClass(prefix: string, position: number, styles: Dict): string {
  if (!hasDeclaration(styles)) return ''
  const key = JSON.stringify(styles)
  const digest =
    hash32(key).toString(36).padStart(7, '0') + (hash32b(key, 0x811c9dc5) & 0xffff).toString(36).padStart(4, '0')
  return (prefix ? prefix + '-' : '') + '_r-' + position.toString(36) + '-' + digest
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
    if (name) rules.set(name, { position, styles })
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
