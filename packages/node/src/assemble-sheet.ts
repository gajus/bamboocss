import { prunesPreflight } from '@bamboocss/core'
import type { Stylesheet } from '@bamboocss/core'
import type { ParserResult } from './parser-result'
import type { BambooContext } from './create-context'
import { collectSourceScans, keyframeNames, pruneTokensForBuild, type SourceScanCache } from './token-references'

export interface AssembleExtractedSheetOptions {
  layerParams?: boolean
  sourceScanCache?: SourceScanCache
  mtimeOf?: (filePath: string) => number | undefined
  sourceInventory?: readonly string[]
  /** Complete parser results for a one-shot build; watch builds retain lightweight facts instead. */
  parserResults?: ParserResult[]
  /**
   * Whether to prune the reset, which `preflight: { prune: true }` asks for. Off for a sheet built
   * to be read rather than shipped: the pass says what it removed once per context, and a report
   * saying it first would leave the build that follows silent.
   */
  prunePreflight?: boolean
}

/**
 * One stylesheet from an already-extracted encoder.
 *
 * Vite's builder finishes here, and so does `bamboo analyze`, which reads what a build prunes off
 * the same sheet.
 */
export const assembleExtractedSheet = (
  ctx: BambooContext,
  {
    layerParams = false,
    sourceScanCache,
    mtimeOf,
    sourceInventory,
    parserResults = [],
    prunePreflight = true,
  }: AssembleExtractedSheetOptions = {},
): Stylesheet => {
  ctx.encoder.atomizeObservedRecipes()

  const sheet = ctx.createSheet()
  if (layerParams) {
    const recipeLayer = ctx.config.layers?.recipes ?? 'recipes'
    sheet.layers.root.prepend(`@layer ${sheet.layers.layerNames.filter((name) => name !== recipeLayer).join(', ')};`)
  }

  ctx.appendBaselineCss(sheet, { atomizeRecipes: true })

  const collectElements = prunePreflight && prunesPreflight(ctx.config.preflight)
  const pruneKeyframes = Boolean(ctx.config.prune?.keyframes)
  const declaredKeyframes = pruneKeyframes ? keyframeNames(ctx) : []
  const needsScans = ctx.config.prune?.tokens !== false || collectElements || pruneKeyframes
  const scans = needsScans
    ? collectSourceScans(
        ctx,
        { keyframeNames: declaredKeyframes, elements: collectElements },
        sourceScanCache,
        mtimeOf,
        sourceInventory,
      )
    : undefined
  const reachableVars = pruneTokensForBuild(ctx, sheet, parserResults, scans)

  if (collectElements && scans) {
    ctx.prunePreflight(sheet, scans.elements)
  }

  if (pruneKeyframes && scans) {
    ctx.pruneKeyframes(sheet, scans.keyframeHits, reachableVars)
  }

  return sheet
}
