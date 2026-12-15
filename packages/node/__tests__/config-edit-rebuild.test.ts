import { diffConfigs } from '@bamboocss/config'
import { createGeneratorContext } from '@bamboocss/fixture'
import { parseJson, stringifyJson } from '@bamboocss/shared'
import type { ArtifactId, Config, PatternConfig, PropertyConfig } from '@bamboocss/types'
import { expect, test } from 'vitest'
import { artifactsToRebuild } from '../src/codegen'

/**
 * A config edit under a watch rewrites only the artifacts `config-deps.ts` says it affects. Each
 * edit here is generated in full before and after, and every file that changed has to be among
 * those the selective rebuild writes, with the same content.
 *
 * Nothing else checks that list against what the generators read. The type artifacts were one
 * `types` artifact once, and its paths stayed under that id after the split: a token, keyframe,
 * utility or breakpoint edit left `types/prop-type.d.ts` or `types/conditions.d.ts` stale until
 * the next full codegen, so a property, value or condition the config had just gained did not
 * typecheck.
 */

/** Every file the generator writes for `config`, or for the artifacts `ids` names. */
const generate = (config: Config, ids?: ArtifactId[]) => {
  const files = new Map<string, string>()
  for (const artifact of createGeneratorContext(config).getArtifacts(ids)) {
    for (const { file, code } of artifact.files) {
      if (code !== undefined) files.set([...(artifact.dir ?? []), file].join('/'), code)
    }
  }
  return files
}

/** The config as a reload diffs it: resolved, then through its serialized form. */
const serialized = (config: Config) => parseJson(stringifyJson(createGeneratorContext(config).config))

/** No preset, and so no `theme`, `patterns` or recipes of the fixture's. */
const bare = { presets: [], outdir: 'styled-system', cwd: '', include: [] } satisfies Config

const recipe = (sizes: string[]) => ({
  className: 'probe',
  base: { color: 'red' },
  variants: { size: Object.fromEntries(sizes.map((size) => [size, { color: 'blue' }])) },
})
const slotRecipe = { className: 'probe-slot', slots: ['root'], base: { root: { color: 'red' } } }
const pattern = (prop: string): PatternConfig => ({
  properties: { [prop]: { type: 'property', value: 'color' } },
  transform: (props) => ({ color: props[prop] }),
})
const utility = (className: string, values: PropertyConfig['values']): PropertyConfig => ({
  className,
  values,
  transform: (value) => ({ color: value }),
})
const variants = { va: { tokens: { colors: { brand: { value: 'red' } } } } }

const edits: Array<[string, Config, Config]> = [
  [
    'a token added',
    { theme: { extend: { tokens: { colors: { a: { value: 'red' } } } } } },
    { theme: { extend: { tokens: { colors: { a: { value: 'red' }, b: { value: 'blue' } } } } } },
  ],
  [
    "a token's value",
    { theme: { extend: { tokens: { colors: { a: { value: 'red' } } } } } },
    { theme: { extend: { tokens: { colors: { a: { value: 'blue' } } } } } },
  ],
  [
    'a semantic token added',
    { theme: { extend: { semanticTokens: { colors: { a: { value: 'red' } } } } } },
    { theme: { extend: { semanticTokens: { colors: { a: { value: 'red' }, b: { value: 'blue' } } } } } },
  ],
  [
    'a breakpoint added',
    { theme: { extend: { breakpoints: { xs: '20rem' } } } },
    { theme: { extend: { breakpoints: { xs: '20rem', xxl: '100rem' } } } },
  ],
  [
    'a container name added',
    { theme: { extend: { containerNames: ['sidebar'] } } },
    { theme: { extend: { containerNames: ['sidebar', 'main'] } } },
  ],
  [
    'a container size added',
    { theme: { extend: { containerSizes: { xs: '10rem' } } } },
    { theme: { extend: { containerSizes: { xs: '10rem', xl: '90rem' } } } },
  ],
  [
    'a keyframe added',
    { theme: { extend: { keyframes: { a: { to: { opacity: 0 } } } } } },
    { theme: { extend: { keyframes: { a: { to: { opacity: 0 } }, b: { to: { opacity: 1 } } } } } },
  ],
  [
    'a mixin added',
    { theme: { extend: { mixins: { a: { value: { color: 'red' } } } } } },
    { theme: { extend: { mixins: { a: { value: { color: 'red' } }, b: { value: { color: 'blue' } } } } } },
  ],
  [
    'the color palette',
    { theme: { colorPalette: { enabled: true } } },
    { theme: { colorPalette: { enabled: false } } },
  ],
  [
    'a theme variant added',
    { theme: { variants } },
    { theme: { variants: { ...variants, vb: { tokens: { colors: { brand: { value: 'blue' } } } } } } },
  ],
  [
    "a theme variant's token",
    { theme: { variants } },
    { theme: { variants: { va: { tokens: { colors: { brand: { value: 'blue' } } } } } } },
  ],
  [
    'a recipe added',
    { theme: { extend: { recipes: { a: recipe(['sm']) } } } },
    { theme: { extend: { recipes: { a: recipe(['sm']), b: recipe(['sm']) } } } },
  ],
  [
    "a recipe's variants",
    { theme: { extend: { recipes: { a: recipe(['sm']) } } } },
    { theme: { extend: { recipes: { a: recipe(['sm', 'lg']) } } } },
  ],
  [
    'a slot recipe added',
    { theme: { extend: { slotRecipes: { a: slotRecipe } } } },
    { theme: { extend: { slotRecipes: { a: slotRecipe, b: slotRecipe } } } },
  ],
  [
    'a pattern added',
    { patterns: { extend: { a: pattern('tone') } } },
    { patterns: { extend: { a: pattern('tone'), b: pattern('hue') } } },
  ],
  [
    "a pattern's properties",
    { patterns: { extend: { a: pattern('tone') } } },
    { patterns: { extend: { a: pattern('hue') } } },
  ],
  [
    'a utility added',
    { utilities: { extend: { a: utility('ua', 'colors') } } },
    { utilities: { extend: { a: utility('ua', 'colors'), b: utility('ub', 'sizes') } } },
  ],
  [
    "a utility's values",
    { utilities: { extend: { a: utility('ua', 'colors') } } },
    { utilities: { extend: { a: utility('ua', 'sizes') } } },
  ],
  [
    "a utility's shorthand",
    { utilities: { extend: { a: utility('ua', 'colors') } } },
    { utilities: { extend: { a: { ...utility('ua', 'colors'), shorthand: 'uax' } } } },
  ],
  ['a utility removed', { utilities: { extend: { a: utility('ua', 'colors') } } }, {}],
  [
    'a condition added',
    { conditions: { extend: { a: '&[data-a]' } } },
    { conditions: { extend: { a: '&[data-a]', b: '&[data-b]' } } },
  ],
  [
    "a condition's selector",
    { conditions: { extend: { a: '&[data-a]' } } },
    { conditions: { extend: { a: '&[data-b]' } } },
  ],
  [
    'a global variable added',
    { global: { vars: { '--a': 'red' } } },
    { global: { vars: { '--a': 'red', '--b': 'blue' } } },
  ],
  [
    'a font face added',
    { global: { fontface: { A: { src: 'url(a.woff2)' } } } },
    { global: { fontface: { A: { src: 'url(a.woff2)' }, B: { src: 'url(b.woff2)' } } } },
  ],
  [
    'a position-try rule added',
    { global: { positionTry: { a: { top: 'anchor(bottom)' } } } },
    { global: { positionTry: { a: { top: 'anchor(bottom)' }, b: { left: 'anchor(right)' } } } },
  ],
  ['the prefix', { theme: { variants }, prefix: 'a' }, { theme: { variants }, prefix: 'b' }],
  ['hashing', { theme: { variants }, hash: false }, { theme: { variants }, hash: true }],
  ['shorthands', { shorthands: true }, { shorthands: false }],
  ['strict property values', { strictPropertyValues: false }, { strictPropertyValues: true }],
  ['the module extension', { outExtension: 'mjs' }, { outExtension: 'js' }],
  // A config with no `theme` gains one: the diff names `theme`, and no path below it.
  ['the first recipe', bare, { ...bare, theme: { recipes: { a: recipe(['sm']) } } }],
  ['the first slot recipe', bare, { ...bare, theme: { slotRecipes: { a: slotRecipe } } }],
  ['the first pattern', bare, { ...bare, patterns: { a: pattern('tone') } }],
  ['the first theme variant', bare, { ...bare, theme: { variants } }],
  ['the last recipe removed', { ...bare, theme: { recipes: { a: recipe(['sm']) } } }, bare],
  // A recipe edit names the recipe, narrowing the rewrite to its files, beside an edit that adds
  // files of the same kind or of the other.
  [
    'the first slot recipe, beside a recipe edit',
    { ...bare, theme: { recipes: { a: recipe(['sm']) } } },
    { ...bare, theme: { recipes: { a: recipe(['sm', 'lg']) }, slotRecipes: { b: slotRecipe } } },
  ],
  [
    'the first recipe, beside a pattern edit',
    { ...bare, patterns: { a: pattern('tone') } },
    { ...bare, patterns: { a: pattern('hue') }, theme: { recipes: { b: recipe(['sm']) } } },
  ],
]

test.each(edits)('%s', (_name, before, after) => {
  const previous = generate(before)
  const full = generate(after)
  const ids = artifactsToRebuild(diffConfigs(() => serialized(after), serialized(before)))
  const selective = ids ? generate(after, ids) : full

  const changed = [...full.keys()].filter((path) => previous.get(path) !== full.get(path))
  const stale = changed.filter((path) => selective.get(path) !== full.get(path))

  // An edit that changes no artifact tests nothing here.
  expect(changed).not.toEqual([])
  expect(stale).toEqual([])
})
