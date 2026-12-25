import { docsNavigationEntries } from '@/lib/docs-navigation'
import { css } from '@/styled-system/css'
import { flex } from '@/styled-system/patterns'

interface Props {
  slug: string
}

export const Breadcrumb = ({ slug }: Props) => {
  const entry = docsNavigationEntries.find((page) => page.url === slug)
  // Named as the sidebar names them. The slug is only a fallback: it says `ai` and `faq`.
  const labels = entry ? [entry.category, entry.title] : slug.split('/').map((part) => part.replace(/-/g, ' '))

  return (
    <nav aria-label="Breadcrumb" className={css({ minW: '0' })}>
      <ol className={flex({ align: 'center', fontSize: 'sm', lineHeight: '1.25rem', color: 'fg.subtle' })}>
        {labels.map((label, index) => (
          <li
            key={label}
            aria-current={index === labels.length - 1 ? 'page' : undefined}
            className={css({
              whiteSpace: 'nowrap',
              _last: { color: 'fg.muted', truncate: true },
              '& + &': {
                _before: { content: '"/"', mx: '2', color: 'border.strong' },
              },
            })}
          >
            {label}
          </li>
        ))}
      </ol>
    </nav>
  )
}
