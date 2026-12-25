import type { DocsPage } from '@/lib/source'
import { css } from '@/styled-system/css'
import { flex } from '@/styled-system/patterns'
import { Breadcrumb } from './breadcrumb'
import { CopyMdxWidget } from './copy-mdx-widget'

interface Props {
  doc: DocsPage
}

export const Header = ({ doc }: Props) => {
  return (
    <header className={css({ mb: '10' })}>
      {/* The page's controls share the breadcrumb's row, which leaves the title the whole measure.
          The row is as tall as a line of text so the button does not push the breadcrumb off the
          baseline it shares with the sidebar and the table of contents. */}
      <div className={flex({ align: 'center', justify: 'space-between', gap: '4', h: '5', mb: '8' })}>
        <Breadcrumb slug={doc.slugs.join('/')} />
        <CopyMdxWidget doc={doc} />
      </div>

      <h1
        className={css({
          color: 'fg',
          fontSize: { base: '2rem', md: '2.5rem' },
          fontWeight: 'semibold',
          lineHeight: '1.15',
          // Display sizes need negative tracking; at 40px the default spacing reads loose.
          letterSpacing: '-0.025em',
          textWrap: 'balance',
        })}
      >
        {doc.data.title}
      </h1>
      {doc.data.description && (
        <p
          className={css({
            mt: '3',
            fontSize: 'lg',
            lineHeight: '1.75rem',
            color: 'fg.muted',
            textWrap: 'pretty',
          })}
        >
          {doc.data.description}
        </p>
      )}
    </header>
  )
}
