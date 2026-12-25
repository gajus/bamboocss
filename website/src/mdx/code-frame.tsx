'use client'

import { css, cva, cx } from '@/styled-system/css'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { LuCheck, LuCopy } from 'react-icons/lu'

/**
 * The one surface every code sample sits on, whether it is a bare fence, a named file or a set of
 * tabs. A frame with a header of its own tells the `pre` inside it through this context, so the
 * `pre` neither draws a second frame nor puts its copy button over the first line of code.
 */
const HeaderContext = createContext(false)

export const useHasFrameHeader = () => useContext(HeaderContext)

const frameStyles = css({
  position: 'relative',
  mt: { base: '6', _first: '0' },
  borderWidth: '1px',
  borderColor: 'border.muted',
  rounded: 'lg',
  bg: 'bg.subtle',
  overflow: 'hidden',
})

interface CodeFrameProps extends React.ComponentProps<'div'> {
  hasHeader?: boolean
}

export const CodeFrame = ({ hasHeader = false, children, ...rest }: CodeFrameProps) => (
  <div {...rest} className={cx('group', frameStyles)}>
    <HeaderContext.Provider value={hasHeader}>{children}</HeaderContext.Provider>
  </div>
)

const copyButtonStyles = cva({
  base: {
    position: 'absolute',
    insetInlineEnd: '2',
    display: 'grid',
    placeItems: 'center',
    boxSize: '7',
    rounded: 'md',
    bg: 'bg.subtle',
    color: 'fg.subtle',
    cursor: 'pointer',
    transitionProperty: 'opacity, color, background-color',
    transitionDuration: '150ms',
    _icon: { boxSize: '3.5' },
    _hover: { color: 'fg', bg: 'bg.muted' },
  },
  variants: {
    placement: {
      // In a header it has a place of its own and is always there.
      header: { top: '1.5' },
      // Over code it waits to be wanted. A touch screen has no hover to want it with.
      code: {
        top: '2.5',
        opacity: { base: '0', _groupHover: '1', _focusVisible: '1' },
        '@media (hover: none)': { opacity: '1' },
      },
    },
    copied: {
      true: { color: { base: 'status.success', _hover: 'status.success' }, opacity: '1' },
    },
  },
})

interface CopyButtonProps {
  getText: () => string
}

export const CopyButton = ({ getText }: CopyButtonProps) => {
  const hasHeader = useHasFrameHeader()
  const [copied, setCopied] = useState(false)
  const timeout = useRef<number>(undefined)

  useEffect(() => () => window.clearTimeout(timeout.current), [])

  const copy = async () => {
    await navigator.clipboard.writeText(getText())
    setCopied(true)
    window.clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      aria-label={copied ? 'Copied' : 'Copy code'}
      onClick={() => void copy()}
      className={copyButtonStyles({ placement: hasHeader ? 'header' : 'code', copied })}
    >
      {copied ? <LuCheck /> : <LuCopy />}
    </button>
  )
}
