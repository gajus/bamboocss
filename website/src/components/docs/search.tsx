import { SearchIcon } from '@/icons'
import { css, cx } from '@/styled-system/css'
import { useEffect, useState } from 'react'

const styles = {
  // One control at both sizes: a labelled field where there is room, its icon alone where there
  // is not. The shortcut hint is inside the button, so a click on it opens the search as well.
  button: css({
    display: 'flex',
    alignItems: 'center',
    justifyContent: { base: 'center', sm: 'flex-start' },
    gap: '2',
    h: '9',
    w: { base: '9', sm: '60' },
    ps: { sm: '3' },
    pe: { sm: '2' },
    rounded: 'md',
    borderWidth: { sm: '1px' },
    borderColor: 'border.muted',
    bg: { sm: 'bg.subtle' },
    color: 'fg.muted',
    fontSize: 'sm',
    lineHeight: '1.25rem',
    cursor: 'pointer',
    transitionProperty: 'color, border-color',
    transitionDuration: '150ms',
    _hover: { color: 'fg', borderColor: 'border.strong' },
    _icon: { boxSize: { base: '4.5', sm: '4' }, flexShrink: '0' },
  }),

  label: css({ srOnly: { base: true, sm: false }, flex: '1', textAlign: 'start' }),

  kbd: css({
    display: { base: 'none', sm: 'block' },
    px: '1.5',
    fontFamily: 'body',
    fontSize: '0.6875rem',
    fontWeight: 'medium',
    lineHeight: '1.25rem',
    rounded: 'sm',
    bg: 'bg.muted',
    color: 'fg.muted',
    opacity: 0,
    transitionProperty: 'opacity',
    transitionDuration: '150ms',
    '&[data-mounted]': {
      opacity: 1,
    },
  }),
}

export const SearchButton = (props: React.ComponentProps<'button'>) => {
  const { className, ...rest } = props
  const key = useCommandOrControl()
  return (
    <button type="button" {...rest} className={cx(styles.button, className)}>
      <SearchIcon aria-hidden />
      <span className={styles.label}>Search docs</span>
      <kbd aria-hidden data-mounted={!!key || undefined} className={styles.kbd}>
        {key}
      </kbd>
    </button>
  )
}

const useCommandOrControl = () => {
  const [key, setKey] = useState<string | null>(null)
  useEffect(() => {
    setKey(navigator.userAgent.includes('Macintosh') ? '⌘K' : '⌃K')
  }, [])
  return key
}
