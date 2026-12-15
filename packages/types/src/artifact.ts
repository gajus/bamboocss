export interface ArtifactContent {
  file: string
  code: string | undefined
}

export type ArtifactId =
  | 'helpers'
  | 'design-tokens'
  | 'css-fn'
  | 'cva'
  | 'sva'
  | 'cx'
  | 'recipes'
  | 'recipes-index'
  | 'patterns'
  | 'patterns-index'
  | 'css-index'
  | 'themes'
  | 'package.json'
  | 'types-entry'
  | 'types-styles'
  | 'types-conditions'
  | 'types-gen'
  | 'types-gen-system'
  | `recipes.${string}`
  | `patterns.${string}`

export type CssArtifactType = 'preflight' | 'tokens' | 'static' | 'global' | 'keyframes'

export type Artifact = {
  id: ArtifactId
  dir?: string[]
  files: ArtifactContent[]
}

/** The recipes and patterns a config edit changed, by name. A kind it names none of is written whole. */
export interface AffectedArtifacts {
  recipes?: string[]
  patterns?: string[]
}

export interface ArtifactFilters {
  ids?: ArtifactId[]
  affecteds?: AffectedArtifacts
}

export interface DiffConfigResult {
  hasConfigChanged: boolean
  artifacts: Set<ArtifactId>
  /**
   * Each change from the previous config, as `microdiff` reports one. Its `Difference`, written
   * out: a project installing this package does not get `microdiff` to import it from.
   */
  diffs: Array<
    | { type: 'CREATE'; path: (string | number)[]; value: any }
    | { type: 'REMOVE'; path: (string | number)[]; oldValue: any }
    | { type: 'CHANGE'; path: (string | number)[]; value: any; oldValue: any }
  >
}
