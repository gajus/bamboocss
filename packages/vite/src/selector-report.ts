import { relative, sep } from 'node:path'
import type { AtomOrigin } from '@bamboocss/core'
import { logger } from '@bamboocss/logger'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { bare } from './class-name'
import type { StaticCompilationSession } from './static-session'

/**
 * Locate selectors like "& > *" and "& > :first-child" in the entry sheet. A selector with
 * a tag, class, ID or attribute on the target already gives the browser a key. Attribute the
 * others to the first recorded call for the ancestor or sibling atom, as dev source maps do.
 * Only requested builds collect positions or parse the entry sheet here.
 */
export const reportEntrySelectors = (css: string, session: StaticCompilationSession, sheet: string) => {
  const report = session.selectorReport
  if (!report?.origins?.size) return
  const origins = new Map<string, AtomOrigin>()
  for (const [name, origin] of report.origins) origins.set(bare(name), origin)
  const files = new Map<string, { count: number; example: string }>()
  let count = 0
  const root = postcss.parse(css)
  root.walkAtRules('layer', (layer) => {
    if (!layer.nodes) return
    if (layer.params !== session.utilityLayer && !layer.params.startsWith(session.utilityLayer + '.')) return
    layer.walkRules((rule) => {
      if (!/[\s>+~][*:]/.test(rule.selector)) return
      let list: selectorParser.Root
      try {
        list = selectorParser().astSync(rule.selector)
      } catch {
        return
      }
      for (const selector of list.nodes) {
        const at = selector.nodes.findLastIndex(selectorParser.isCombinator)
        if (at < 1) continue
        const target = selector.nodes.slice(at + 1)
        if (
          target.some(
            (node) =>
              selectorParser.isTag(node) ||
              selectorParser.isClassName(node) ||
              selectorParser.isIdentifier(node) ||
              selectorParser.isAttribute(node),
          )
        )
          continue
        if (
          !target.some(
            (node) =>
              selectorParser.isUniversal(node) ||
              (selectorParser.isPseudo(node) &&
                /^:(?:first|last|only|nth(?:-last)?)-(?:child|of-type)$/i.test(node.value)),
          )
        )
          continue

        for (const node of selector.nodes.slice(0, at).reverse()) {
          if (!selectorParser.isClassName(node)) continue
          const origin = origins.get(node.value)
          if (!origin) continue
          const file = relative(report.root, origin.filePath).split(sep).join('/')
          const row = files.get(file) ?? {
            count: 0,
            example: file + ':' + origin.line + ':' + origin.column + '  ' + selector.toString().trim(),
          }
          row.count++
          files.set(file, row)
          count++
          break
        }
      }
    })
  })
  if (!count) return
  const rows = [...files.values()].sort((a, b) => b.count - a.count || a.example.localeCompare(b.example))
  logger.info(
    'vite:selectors',
    [
      `${sheet} has ${count} universal or positional selector${count === 1 ? '' : 's'} with a source location. Top files by count with one example each`,
      ...rows.slice(0, 10).map(({ count, example }) => '  ' + count + '  ' + example),
    ].join('\n'),
  )
}
