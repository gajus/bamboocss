import { cva } from '@/styled-system/css'
import type { JSX } from 'react'

const styles = cva({
  base: {
    bg: 'bg.muted',
    color: 'fg',
    overflowWrap: 'break-word',
    fontFamily: 'mono',
    borderRadius: 'sm',
    py: '0.15em',
    fontSize: '0.875em',
  },
  variants: {
    hasLineNumbers: {
      true: {
        counterReset: 'line',
      },
    },
  },
})

export const Code = (props: React.ComponentProps<'code'>): JSX.Element => {
  const { className = '', ...rest } = props
  const hasLineNumbers = 'data-line-numbers' in props
  return <code className={[styles({ hasLineNumbers }), className].filter(Boolean).join(' ')} dir="ltr" {...rest} />
}
