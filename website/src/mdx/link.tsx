import type { AnchorProps } from '@/components/ui/anchor'
import { Anchor } from '@/components/ui/anchor'
import { css, cx } from '@/styled-system/css'

const EXTERNAL_HREF_REGEX = /https?:\/\//

// Set in the colour of text and marked by the underline alone. A page here can hold twenty links,
// and twenty words in a second colour is a page that is hard to read.
const styles = css({
  color: 'fg',
  textDecorationLine: 'underline',
  textDecorationThickness: '1px',
  textDecorationColor: 'accent/50',
  textUnderlineOffset: '4px',
  transitionProperty: 'text-decoration-color',
  transitionDuration: '150ms',
  _hover: { textDecorationColor: 'accent' },
})

export const Link = ({ href = '', className, ...props }: AnchorProps) => (
  <Anchor href={href} newWindow={EXTERNAL_HREF_REGEX.test(href)} className={cx(styles, className)} {...props} />
)
