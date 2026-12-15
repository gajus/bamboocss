import type { ArtifactId, ConfigPath } from '@bamboocss/types'
import { createMatcher } from './create-matcher'

// Below is the list of all the config paths that can affect an artifact generation
// For some, such as recipes/patterns we'll specify which item was specifically affected (e.g. recipes.xxx-yyy)
// so we can avoid generating/re-writing all the other artifacts of the same kind (e.g. recipes.aaa, recipes.bbb, etc.) that didn't change

// `ConfigPath` ends in `(string & {})`, so a path here that no longer exists still typechecks
// and simply stops matching. Anything removed from the config has to be removed from these
// lists by hand — nothing else notices, and the symptom is an artifact that quietly stops
// being regenerated on the edit that should have rebuilt it.
const all: ConfigPath[] = [
  'clean',
  'cwd',
  'outdir',
  'forceConsistentTypeExtension',
  'outExtension',
  'emitTokensOnly',
  'presets',
  'plugins',
]

const format: ConfigPath[] = ['hash', 'prefix', 'separator', 'strictValues', 'strictPropertyValues', 'shorthands']

const tokens: ConfigPath[] = [
  'utilities',
  'conditions',
  'theme.tokens',
  'theme.semanticTokens',
  'theme.breakpoints',
  'theme.containerNames',
  'theme.containerSizes',
]

const common = tokens.concat(format)

/**
 * What each artifact is written from. `config-edit-rebuild.test.ts` (in `@bamboocss/node`) edits
 * each path an artifact reads and fails on any file the selective rebuild leaves stale.
 *
 * The type artifacts were one `types` artifact once, and its paths stayed under that id when it
 * was split: nothing produced `types`, so a token, keyframe or utility edit left
 * `types/prop-type.d.ts` stale until the next full codegen, as `keyframes` and `static-css`, two
 * stylesheets codegen no longer writes, left the paths they watched rebuilding nothing.
 */
const artifactConfigDeps: Record<ArtifactId, ConfigPath[]> = {
  helpers: [],
  // `hash` and `prefix` name each token's variable; `theme.colorPalette` adds the palette's.
  'design-tokens': ['layers', 'hash', 'prefix', 'theme.colorPalette', '!utilities.*.className'].concat(tokens),
  'css-fn': common,
  cva: [],
  sva: [],
  // `cx` reads `prefix` to find where an atom's name starts.
  cx: ['prefix'],
  'recipes-index': ['theme.recipes', 'theme.slotRecipes'],
  recipes: ['theme.recipes', 'theme.slotRecipes'],
  'patterns-index': ['patterns'],
  patterns: ['patterns'],
  'css-index': [],
  // It exports `recipes`, `patterns` and `themes` once the config has one.
  'package.json': [
    'forceConsistentTypeExtension',
    'outExtension',
    'patterns',
    'theme.recipes',
    'theme.slotRecipes',
    'theme.variants',
  ],
  // Each property's values: tokens, keyframes, mixins, font faces, `@position-try` rules and the
  // variables `global.vars` declares.
  'types-styles': [
    'theme.keyframes',
    'theme.mixins',
    'theme.colorPalette',
    'global.vars',
    'global.fontface',
    'global.positionTry',
    '!utilities.*.className',
  ].concat(common),
  // A condition for each breakpoint, container and theme variant, beside those `conditions` names.
  'types-conditions': [
    'conditions',
    'theme.breakpoints',
    'theme.containerNames',
    'theme.containerSizes',
    'theme.variants',
  ],
  'types-entry': [],
  'types-gen': [],
  'types-gen-system': [],
  // `theme.variants`, which this called `themes` until the option was renamed. The old spelling
  // matched nothing, so editing a variant's tokens rebuilt no artifact at all — and an empty
  // affected set is not "rebuild everything", it is `ids.includes()` filtering every artifact
  // out. A watch rebuild kept serving the previous `theme-*.json`.
  themes: ['theme.variants', 'hash', 'prefix'].concat(tokens),
}

/**
 * Whether an edit changed what every artifact is written from: where they go, what they are
 * named, the plugins they pass through. Rebuilt from the artifacts it matched, the ones no option
 * names — `helpers`, `cva`, `css/index` — kept their old extension or stayed in the old
 * directory, and the rest imported them under names nothing answered to.
 *
 * `presets` is among `all` and never a path here: the config is diffed as it was serialized, with
 * its presets merged in and the list emptied. A preset's edit arrives as the paths it changed.
 */
export const changesEveryArtifact = (diffs: ReadonlyArray<{ path: ReadonlyArray<string | number> }>) =>
  diffs.some((change) => all.includes(String(change.path[0])))

// Prepare a list of regex that resolves to an artifact id from a list of config paths
export const artifactMatchers = Object.entries(artifactConfigDeps).map(([key, paths]) => {
  if (!paths.length) return () => undefined
  return createMatcher(key, paths.concat(all))
})

/**
 * Every config path any artifact watches, deduped.
 *
 * Exported for `config-deps.test.ts`, which checks each one against the removed-option table —
 * the only thing standing between a renamed option and an artifact that quietly stops
 * rebuilding. `eject` and `themes` both outlived their options here.
 */
export const configDepPaths = Array.from(new Set([...all, ...Object.values(artifactConfigDeps).flat()]))
