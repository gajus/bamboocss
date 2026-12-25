import { css, cx } from '@/styled-system/css'

/* -----------------------------------------------------------------------------
 * Table
 * -----------------------------------------------------------------------------*/

// The scroll container is a wrapper rather than the table itself. A table made `display: block`
// to scroll shrinks its rows to their content, and the lines under them stop short of the column.
const scrollStyles = css({
  overflowX: 'auto',
  mt: { base: '6', _first: '0' },
})

const tableStyles = css({
  w: 'full',
  fontSize: '0.9375rem',
  lineHeight: '1.625rem',
})

export const Table = ({ className = '', ...props }: React.ComponentProps<'table'>) => (
  <div className={cx('scroll-area', scrollStyles)}>
    <table className={cx(tableStyles, className)} {...props} />
  </div>
)

/* -----------------------------------------------------------------------------
 * Table Head
 * -----------------------------------------------------------------------------*/

// The last cell keeps a sliver of padding: an emoji is drawn wider than the room it is given, and
// the scroll container would cut its edge off.
const thStyles = css({
  pe: { base: '6', _last: '1' },
  pb: '2',
  textAlign: 'start',
  verticalAlign: 'bottom',
  fontSize: '0.8125rem',
  fontWeight: 'medium',
  color: 'fg.subtle',
})

export const Th = ({ className = '', ...props }: React.ComponentProps<'th'>) => (
  <th className={cx(thStyles, className)} {...props} />
)

/* -----------------------------------------------------------------------------
 * Table Row
 * -----------------------------------------------------------------------------*/

const trStyles = css({
  borderBottomWidth: '1px',
  borderColor: 'border.muted',
})

export const Tr = ({ className = '', ...props }: React.ComponentProps<'tr'>) => (
  <tr className={cx(trStyles, className)} {...props} />
)

/* -----------------------------------------------------------------------------
 * Table Cell
 * -----------------------------------------------------------------------------*/

const tdStyles = css({
  pe: { base: '6', _last: '1' },
  py: '2.5',
  verticalAlign: 'baseline',
  // The first cell names what its row is about, and a name reads best on one line. A table of two
  // columns has the room to spare; in a wider one that holds for code, which breaks at its hyphens.
  '&:first-child:nth-last-child(2)': { minW: { md: '13.5rem' } },
  '&:first-child code': { whiteSpace: { md: 'nowrap' } },
})

export const Td = ({ className = '', ...props }: React.ComponentProps<'td'>) => (
  <td className={cx(tdStyles, className)} {...props} />
)
