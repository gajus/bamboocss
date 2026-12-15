import { dashCase } from '@bamboocss/shared'
import type { ArtifactId, Config, DiffConfigResult } from '@bamboocss/types'
import microdiff from 'microdiff'
import { artifactMatchers } from './config-deps'

type ConfigOrFn = Config | (() => Config)

const runIfFn = (fn: ConfigOrFn): Config => (typeof fn === 'function' ? fn() : fn)

/**
 * Diff the two config objects and return the list of affected properties
 */
export function diffConfigs(config: ConfigOrFn, prevConfig: Config | undefined): DiffConfigResult {
  //
  const affected: DiffConfigResult = {
    artifacts: new Set(),
    hasConfigChanged: false,
    diffs: [],
  }

  if (!prevConfig) {
    affected.hasConfigChanged = true
    return affected
  }

  const configDiff = microdiff(prevConfig, runIfFn(config))

  if (!configDiff.length) {
    return affected
  }

  affected.hasConfigChanged = true
  affected.diffs = configDiff

  // Kinds an edit created or removed whole: `patterns`, a recipe map, or `theme` above one.
  const whole = new Set<'recipes' | 'patterns'>()

  configDiff.forEach((change) => {
    const changePath = change.path.join('.')

    artifactMatchers.forEach((matcher) => {
      const id = matcher(changePath) as ArtifactId | undefined
      if (!id) return

      // add `recipes.xxx-yyy` to specify which recipes were affected, and later avoid rewriting all recipes
      // same for recipes, use dashCase since those will be used as filenames
      if (id === 'recipes') {
        // ['theme', 'recipes', 'xxx'] => recipes.xxx
        if (change.path.length > 2) affected.artifacts.add(dashCase(change.path.slice(1, 3).join('.')) as ArtifactId)
        else whole.add('recipes')
      }

      if (id === 'patterns') {
        // ['patterns', 'xxx'] => patterns.xxx
        if (change.path.length > 1) affected.artifacts.add(dashCase(change.path.slice(0, 2).join('.')) as ArtifactId)
        else whole.add('patterns')
      }

      affected.artifacts.add(id)
    })
  })

  // A name narrows its kind to the files it names, which would leave out what a whole-kind edit
  // added beside it: the first slot recipe, written in the same save as a change to a recipe.
  for (const id of affected.artifacts) {
    const kind = id.startsWith('patterns.')
      ? 'patterns'
      : id.startsWith('recipes.') || id.startsWith('slot-recipes.')
        ? 'recipes'
        : undefined
    if (kind && whole.has(kind)) affected.artifacts.delete(id)
  }

  return affected
}
