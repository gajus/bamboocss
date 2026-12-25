import { cva } from '@/styled-system/css'

const preStyles = cva({
  base: {
    position: 'relative',
    mt: { base: '6', _first: '0' },
    bg: 'bg.muted!',
    overflowX: 'auto',
    rounded: 'xl',
    contain: 'paint',
    maxH: '640px',
    '& code[data-language] .line': {
      px: '4',
    },
  },
  variants: {
    hasFilename: {
      true: {
        pt: '12',
        pb: '4',
      },
      false: {
        py: '4',
      },
    },
  },
})

export const Pre = (props: React.ComponentProps<'pre'>) => {
  const { className = '', ...rest } = props
  return (
    <pre
      className={[preStyles({ hasFilename: false }), 'scroll-area', className].filter(Boolean).join(' ')}
      {...rest}
    />
  )
}
