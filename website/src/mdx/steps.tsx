import { css, cx } from '@/styled-system/css'

const styles = css({
  // From the start of the stalk to the start of the text. The markers hang back into it.
  '--step-indent': { base: '2.25rem', sm: '2.75rem' },
  position: 'relative',
  mt: '10',
  mb: '14',
  ps: 'var(--step-indent)',
  counterReset: 'step',
  // The stalk, centred on the 24px markers: 11px + half of 2px.
  _before: {
    content: '""',
    position: 'absolute',
    insetInlineStart: '11px',
    insetBlock: '0',
    w: '2px',
    rounded: 'full',
    bg: 'border.muted',
  },
  '& > h3': {
    position: 'relative',
    counterIncrement: 'step',
    _firstOfType: { mt: '0' },
    _before: {
      content: 'counter(step)',
      position: 'absolute',
      insetInlineStart: 'calc(var(--step-indent) * -1)',
      top: '2px',
      display: 'grid',
      placeItems: 'center',
      boxSize: '6',
      rounded: 'sm',
      bg: 'brand',
      color: 'black',
      fontSize: '0.8125rem',
      fontWeight: 'semibold',
      letterSpacing: '0',
      lineHeight: '1',
      // The joint: a ring of page colour that parts the stalk above and below the marker.
      boxShadow: '0 0 0 5px token(colors.bg)',
    },
  },
})

export const Steps = (props: React.ComponentProps<'div'>) => {
  const { children, className, ...rest } = props
  return (
    <div className={cx(styles, className)} {...rest}>
      {children}
    </div>
  )
}
