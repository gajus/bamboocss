/**
 * Acts like a .gitignore matcher
 * e.g a list of string to search for nested path with glob and exclusion allowed
 * ["outdir", "theme.recipes", '*.css', '!aaa.*.bbb']
 */
export function createMatcher(id: string, patterns: string[]) {
  if (!patterns?.length) return () => undefined

  const includePatterns = [] as string[]
  const excludePatterns = [] as string[]
  const deduped = new Set(patterns)

  // Separate inclusion and exclusion patterns
  deduped.forEach((pattern) => {
    // replace '*' with '.*' for regex matching
    const regexString = pattern.replace(/\*/g, '.*')
    if (pattern.startsWith('!')) {
      excludePatterns.push(regexString.slice(1))
    } else {
      includePatterns.push(regexString)
    }
  })

  const include = new RegExp(includePatterns.join('|'))
  const exclude = new RegExp(excludePatterns.join('|'))
  // A diff reports a section a config did not have, or no longer has, at the section: adding the
  // first recipe to a config with no `theme` changes `theme`, which contains no pattern below it.
  const sections = [...deduped].filter((pattern) => !pattern.startsWith('!')).map((pattern) => pattern.split('*')[0])

  return (path: string) => {
    if (excludePatterns.length && exclude.test(path)) return
    if (include.test(path)) return id
    return sections.some((section) => section.startsWith(`${path}.`)) ? id : undefined
  }
}
