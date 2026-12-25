import { docsNavigationEntries, type DocsNavigationEntry } from '@/lib/docs-navigation'
import { css, cx } from '@/styled-system/css'
import { grid } from '@/styled-system/patterns'
import { LuArrowLeft, LuArrowRight } from 'react-icons/lu'
import { Link } from 'react-router'

interface Props {
  slug: string
}

function getPagination(currentSlug: string): {
  prev?: DocsNavigationEntry
  next?: DocsNavigationEntry
} {
  // Find exact match - the slug should match the page URL exactly
  const currentIndex = docsNavigationEntries.findIndex((page) => page.url === currentSlug)

  if (currentIndex === -1) {
    return {}
  }

  return {
    prev: docsNavigationEntries[currentIndex - 1],
    next: docsNavigationEntries[currentIndex + 1],
  }
}

export const Pagination = ({ slug }: Props) => {
  const { prev, next } = getPagination(slug)

  if (!prev && !next) {
    return null
  }

  // Ruled off rather than boxed. It is the last thing on the page, and a box here reads as one
  // more card wherever a page ends in cards.
  return (
    <nav
      aria-label="Previous and next page"
      className={grid({ columns: 2, gap: '6', mt: '20', pt: '6', borderTopWidth: '1px', borderColor: 'border.muted' })}
    >
      {prev && <PaginationLink item={prev} type="prev" />}
      {next && <PaginationLink item={next} type="next" />}
    </nav>
  )
}

interface PaginationLinkProps {
  item: DocsNavigationEntry
  type: 'prev' | 'next'
}

const linkStyles = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '1',
  minW: '0',
  rounded: 'sm',
})

const placement = {
  prev: css({ gridColumn: '1', alignItems: 'flex-start' }),
  next: css({ gridColumn: '2', alignItems: 'flex-end', textAlign: 'end' }),
}

const PaginationLink = (props: PaginationLinkProps) => {
  const { item, type } = props
  return (
    <Link to={`/docs/${item.url}`} rel={type} className={cx('group', linkStyles, placement[type])}>
      <span className={css({ fontSize: '0.8125rem', lineHeight: '1.25rem', color: 'fg.subtle' })}>{item.category}</span>
      <span
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: '2',
          maxW: 'full',
          fontWeight: 'medium',
          color: 'fg',
          _icon: {
            boxSize: '4',
            flexShrink: '0',
            color: { base: 'fg.subtle', _groupHover: 'accent' },
            transitionProperty: 'color',
            transitionDuration: '150ms',
          },
        })}
      >
        {type === 'prev' && <LuArrowLeft aria-hidden />}
        <span className={css({ truncate: true })}>{item.title}</span>
        {type === 'next' && <LuArrowRight aria-hidden />}
      </span>
    </Link>
  )
}
