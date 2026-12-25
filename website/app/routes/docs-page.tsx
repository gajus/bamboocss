import { Header } from '@/components/docs/header'
import { MDXContent } from '@/components/docs/mdx-content'
import { Pagination } from '@/components/docs/pagination'
import { Sidebar } from '@/components/docs/sidebar'
import { Toc } from '@/components/ui/toc'
import { docsSource } from '@/lib/source'
import { css, cx } from '@/styled-system/css'
import type { LoaderFunctionArgs, MetaFunction } from 'react-router'
import { useLoaderData } from 'react-router'

export function loader({ params }: LoaderFunctionArgs) {
  const slug = (params['*'] ?? '').replace(/\/$/, '')
  const page = docsSource.getPage(slug.split('/'))

  if (!page) {
    throw new Response('Not Found', { status: 404 })
  }

  return { page, slug }
}

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => {
  if (!loaderData) {
    return [{ title: 'Bamboo CSS' }]
  }

  const { page } = loaderData
  const image = `/og/${page.slugs.join('/')}.png`
  const description = page.data.description ?? ''
  return [
    { title: `${page.data.title} | Bamboo CSS` },
    { name: 'description', content: description },
    { property: 'og:title', content: page.data.title },
    { property: 'og:description', content: description },
    { property: 'og:type', content: 'article' },
    { property: 'og:image', content: image },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: page.data.title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
  ]
}

export default function DocsPage() {
  const { page, slug } = useLoaderData<typeof loader>()

  return (
    <div
      className={css({
        maxW: '90rem',
        mx: 'auto',
        ps: 'max(env(safe-area-inset-left), var(--gutter))',
        pe: 'max(env(safe-area-inset-right), var(--gutter))',
        display: 'flex',
        position: 'relative',
      })}
    >
      <aside
        className={cx(
          css({
            display: { base: 'none', lg: 'block' },
            flexShrink: '0',
            w: '64',
            position: 'sticky',
            // The first section's button has 0.375rem of padding above its label. Starting that
            // much higher puts the label on the line of the breadcrumb and of "On this page".
            '--sidebar-top': 'calc(var(--content-top) - 0.375rem)',
            top: 'var(--sidebar-top)',
            height: 'calc(100vh - var(--sidebar-top))',
            overflowY: 'auto',
            pe: '4',
            pb: '10',
          }),
          'scroll-area',
        )}
      >
        <Sidebar slug={slug} />
      </aside>

      <article
        className={css({
          flex: '1',
          minW: '0',
          px: { lg: '10' },
          pt: 'calc(var(--content-top) - var(--navbar-height))',
          // On the article rather than on `main`: the columns beside it are sticky inside this
          // row, so space below the row let them slide under the navbar at the end of a page.
          pb: '24',
        })}
      >
        {/* 736px holds about 95 characters of running text. At 832px, as wide as the column used
            to grow, a line ran to about 105 and was easy to lose on the way back. */}
        <div
          className={css({
            maxW: '46rem',
            mx: 'auto',
            color: 'fg.prose',
            '& strong': { color: 'fg', fontWeight: 'semibold' },
          })}
        >
          <Header doc={page} />
          <MDXContent code={page.data.code} />
          <Pagination slug={slug} />
        </div>
      </article>

      <div
        className={cx(
          css({
            visibility: 'visible',
            display: { base: 'none', xl: 'block' },
            flexShrink: '0',
            w: '56',
            position: 'sticky',
            top: 'var(--content-top)',
            maxH: 'calc(100vh - var(--content-top))',
            overflowY: 'auto',
            pb: '10',
          }),
          page.data.hideToc && css({ visibility: 'hidden' }),
          'scroll-area',
        )}
      >
        <Toc data={page.data.toc} />
      </div>
    </div>
  )
}
