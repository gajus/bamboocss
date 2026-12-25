import { css, cx } from '@/styled-system/css'
import { grid } from '@/styled-system/patterns'
import { LuArrowRight } from 'react-icons/lu'
import { Anchor } from '../components/ui/anchor'

type Props = {
  children?: React.ReactNode
  title: string
  description?: string
  icon?: React.ReactNode
  image?: boolean
  arrow?: boolean
  href: string
}

// The link is the card, padding included, so the whole of what lights up can be clicked.
const cardStyles = css({
  display: 'block',
  borderWidth: '1px',
  borderColor: 'border.muted',
  rounded: 'lg',
  px: '5',
  py: '4',
  transitionProperty: 'border-color, background-color',
  transitionDuration: '150ms',
  _hover: { borderColor: 'border.strong', bg: 'bg.subtle' },
})

export const Card = (props: Props) => {
  const { children, title, description, icon, image, arrow, href } = props

  return (
    <Anchor className={cx('group', cardStyles)} href={href}>
      {image || children}
      {icon}
      <span
        className={css({
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: 'fg',
          fontWeight: 'medium',
        })}
      >
        {title}
        {arrow && (
          <LuArrowRight
            aria-hidden
            className={css({
              boxSize: '4',
              color: { base: 'fg.subtle', _groupHover: 'accent' },
              translate: { base: '-2px 0', _groupHover: '0 0' },
              transitionProperty: 'color, translate',
              transitionDuration: '150ms',
            })}
          />
        )}
      </span>
      {description && (
        <span
          className={css({
            display: 'block',
            mt: '1',
            fontSize: '0.9375rem',
            lineHeight: '1.5rem',
            color: 'fg.muted',
            textWrap: 'pretty',
          })}
        >
          {description}
        </span>
      )}
    </Anchor>
  )
}

export const Cards = (props: React.ComponentProps<'div'>) => {
  const { className, ...rest } = props
  return <div className={cx(grid({ columns: { base: 1, sm: 2 }, mt: '6', gap: '4' }), className)} {...rest} />
}
