import { docsNavigation, type NavItem } from '@/docs.config'

export interface DocsNavigationEntry {
  title: string
  url: string
  category: string
}

// Flatten navigation to get all pages in order
function flattenNavigation(items: NavItem[], prefix = '', category = ''): DocsNavigationEntry[] {
  const result: DocsNavigationEntry[] = []

  for (const item of items) {
    // Skip external links
    if (item.external) continue

    // Determine the current category
    const currentCategory = category || item.title

    // If item has a URL and no children, add it as a page
    if (item.url && !item.items) {
      const url = prefix ? `${prefix}/${item.url}` : item.url
      result.push({ title: item.title, url, category: currentCategory })
    }

    // Recursively process child items
    if (item.items) {
      const currentPrefix = item.url ? (prefix ? `${prefix}/${item.url}` : item.url) : prefix
      // Pass the category down - if this is a top-level section, use its title as category
      const categoryToPass = !prefix && item.url ? item.title : currentCategory
      result.push(...flattenNavigation(item.items, currentPrefix, categoryToPass))
    }
  }

  return result
}

/** Every page the sidebar links to, in the order it lists them. */
export const docsNavigationEntries = flattenNavigation(docsNavigation.items || [])
