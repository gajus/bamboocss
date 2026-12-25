import { css } from '@/styled-system/css'

const styles = css({
  my: '10',
  h: '1px',
  bg: 'border.muted',
})

export const Divider = (props: React.ComponentProps<'hr'>) => <hr className={styles} {...props} />
