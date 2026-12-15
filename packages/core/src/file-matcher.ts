import { memo } from '@bamboocss/shared'
import type { ImportMapOutput } from '@bamboocss/types'
import type { Context } from './context'

export interface ImportResult {
  /** @example 'hstack' */
  name: string
  /** @example 'bambooHStack' */
  alias: string
  /**
   * @example '../../styled-system/patterns'
   * @example '@styles/patterns'
   */
  mod: string
  importMapValue?: string
  kind?: 'named' | 'namespace'
}

interface FileMatcherOptions {
  importMap: ImportMapOutput<string>
  value: ImportResult[]
}

/** A call to a name imported from an entrypoint that no longer exports it. */
export interface DeadImport {
  /** The name as the entrypoint would have to export it, before any `as` rename. */
  name: string
  /** The name the call site used. Equal to `name` unless the import was renamed. */
  alias: string
  /** @example '../../styled-system/patterns' */
  mod: string
  entrypoint: 'pattern' | 'recipe'
}

/**
 * One file's imports, read against the import map: which of the names it imported are a recipe
 * or a pattern. The ESLint plugin's worker asks it about a name a rule meets in a file.
 */
export class FileMatcher {
  imports: ImportResult[]
  private importMap: ImportMapOutput<string>

  constructor(
    private context: Pick<Context, 'patterns' | 'recipes'>,
    opts: FileMatcherOptions,
  ) {
    this.importMap = opts.importMap
    this.imports = opts.value
  }

  find = (id: string) => {
    return this.imports.find((o) => o.alias === id)
  }

  private createMatch = (mods: string[], keys: string[]) => {
    const matchingImports = this.imports.filter((o) => {
      const isFromMod = mods.some((m) => o.mod.includes(m) || o.importMapValue?.includes(m))
      const isOneOfKeys = o.kind === 'namespace' ? true : keys.includes(o.name)
      return isFromMod && isOneOfKeys
    })

    return memo((id: string) => {
      return !!matchingImports.find((mod) => {
        // Match patterns/recipes when using a namespace import
        if (mod.kind === 'namespace') {
          return keys.includes(id.replace(`${mod.alias}.`, ''))
        }

        return mod.alias === id || mod.name === id
      })
    })
  }

  match = (id: string) => {
    return !!this.find(id)
  }

  getName = (id: string) => {
    return this.find(id)?.name || id
  }

  private _patternsMatcher: ReturnType<typeof this.createMatch> | undefined

  isValidPattern = (id: string) => {
    this._patternsMatcher ||= this.createMatch(this.importMap.pattern, this.context.patterns.keys)
    return this._patternsMatcher(id)
  }

  private _recipesMatcher: ReturnType<typeof this.createMatch> | undefined

  isValidRecipe = (id: string) => {
    this._recipesMatcher ||= this.createMatch(this.importMap.recipe, this.context.recipes.keys)
    return this._recipesMatcher(id)
  }
}
