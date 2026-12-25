import { css, cx } from '@/styled-system/css'

const styles = css({
  px: '1.5',
  py: '1px',
  fontSize: '11px',
  fontWeight: 'medium',
  lineHeight: '1rem',
  rounded: 'sm',
  bg: 'accent.subtle',
  color: 'accent',
})

export const Badge = ({ className, ...props }: React.ComponentProps<'span'>) => (
  <span {...props} className={cx(styles, className)} />
)
