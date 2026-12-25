import { DOC_CATEGORIES } from './src/lib/docs-categories'
import { docsSource } from './src/lib/source'
import type { Config } from '@react-router/dev/config'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default {
  ssr: false,
  async prerender() {
    const pages = docsSource.getPages()
    const docRoutes = pages.map((page) => page.url)
    const rawDocRoutes = pages.flatMap((page) => {
      const slug = page.slugs.join('/')
      return [`/llms/${slug}`, `/llms/${slug}.mdx`]
    })

    return [
      '/docs',
      ...docRoutes,
      '/llms.txt',
      '/llms-full.txt',
      '/static.json',
      ...DOC_CATEGORIES.map((category) => `/llms/${category}.txt`),
      ...rawDocRoutes,
      // No route has this path, so it renders the not-found page.
      '/404',
    ]
  },
  // Cloudflare serves `404.html` at whatever address was asked for. With scripts, the router would
  // start there, find no data for the page and add "Application error" below the not-found message.
  async buildEnd({ reactRouterConfig }) {
    const client = join(reactRouterConfig.buildDirectory, 'client')
    const html = await readFile(join(client, '404', 'index.html'), 'utf8')
    const withoutScripts = html.replace(/<script\b.*?<\/script>|<link rel="modulepreload"[^>]*>/gs, '')
    await writeFile(join(client, '404.html'), withoutScripts)
    await rm(join(client, '404'), { recursive: true })
  },
} satisfies Config
