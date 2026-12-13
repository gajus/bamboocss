import { readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

type Rule = (file: string) => boolean

const keeps: Rule = () => true
const drops: Rule = () => false

/** A character a glob gives a meaning, which only a glob matcher can read. */
const GLOB = /[*?[\]{}!()]/

const spelled = (path: string) => path.replaceAll('\\', '/')

/**
 * What a `sideEffects` field says of the files of the package at `directory`, where it says more
 * than `false` would: `true` or nothing keeps every file's, and a list those it names. Vite matches
 * a list as globs, a pattern without a `/` against a file's name anywhere. Read without a matcher,
 * a pattern naming no glob is compared as Vite would, and a glob is taken to name nothing: a module
 * it names is read as having no side effects, which costs it only the rewrite this decides.
 */
const ruleOf = (sideEffects: unknown, directory: string): Rule => {
  if (typeof sideEffects === 'boolean') return sideEffects ? keeps : drops
  if (!Array.isArray(sideEffects)) return keeps
  const names = new Set<string>()
  const paths = new Set<string>()
  for (const pattern of sideEffects) {
    if (typeof pattern !== 'string' || GLOB.test(pattern)) continue
    if (pattern.includes('/')) paths.add(spelled(resolve(directory, pattern)))
    else names.add(pattern)
  }
  if (!names.size && !paths.size) return drops
  return (file) => names.has(basename(file)) || paths.has(spelled(resolve(file)))
}

/**
 * Whether the bundler keeps a module's side effects once nothing reads what it exports, as Vite's
 * resolver tells it from the module's nearest `package.json`: `sideEffects: false`, or a list naming
 * nothing of the module, says it has none, and the bundler drops an import of it that reads nothing,
 * with what that module imports — a stylesheet among them. A package that says nothing keeps them.
 *
 * `treeshake` is the build's own setting. Off, nothing is dropped. A `moduleSideEffects` of its own
 * is a rule this cannot read, so no module is taken to keep its side effects then.
 */
export const createSideEffectsCheck = (treeshake: unknown): Rule => {
  if (treeshake === false) return keeps
  const own =
    typeof treeshake === 'object' && treeshake !== null
      ? (treeshake as { moduleSideEffects?: unknown }).moduleSideEffects
      : undefined
  if (own !== undefined && own !== true) return drops

  const byDirectory = new Map<string, Rule>()
  const ruleFor = (directory: string): Rule => {
    const known = byDirectory.get(directory)
    if (known) return known
    let text: string | undefined
    try {
      text = readFileSync(join(directory, 'package.json'), 'utf8')
    } catch {
      text = undefined
    }
    let rule: Rule
    if (text === undefined) {
      const parent = dirname(directory)
      rule = parent === directory ? keeps : ruleFor(parent)
    } else {
      let manifest: unknown
      try {
        manifest = JSON.parse(text)
      } catch {
        manifest = undefined
      }
      rule =
        typeof manifest === 'object' && manifest !== null
          ? ruleOf((manifest as { sideEffects?: unknown }).sideEffects, directory)
          : keeps
    }
    byDirectory.set(directory, rule)
    return rule
  }
  return (file) => ruleFor(dirname(file))(file)
}
