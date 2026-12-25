'use client'

import { css, cx } from '@/styled-system/css'
import { useRef } from 'react'
import { CodeFrame, CopyButton, useHasFrameHeader } from './code-frame'

const styles = css({
  position: 'relative',
  py: '4',
  bg: 'transparent!',
  overflowX: 'auto',
  contain: 'paint',
  maxH: '640px',
  // Drawn inside, because the frame around it clips whatever is drawn outside.
  outlineOffset: '-2px',
  // `Code` styles every `code` for running text. That is a recipe, which outranks global styles
  // but not these, so this is the place to undo it.
  '& code': {
    display: 'grid',
    minW: 'full',
    p: '0',
    rounded: '0',
    bg: 'transparent',
    color: 'fg.prose',
    fontSize: '0.875rem',
    // At 20px a config object reads as one block; 24px lets each line stand.
    lineHeight: '1.5rem',
  },
})

export const Pre = (props: React.ComponentProps<'pre'>) => {
  const { className, ...rest } = props
  const ref = useRef<HTMLPreElement>(null)
  const hasHeader = useHasFrameHeader()

  const code = (
    <>
      <pre {...rest} ref={ref} className={cx(styles, 'scroll-area', className)} />
      {/* Blank lines are written out as one space so they keep their height; drop it again. */}
      <CopyButton getText={() => (ref.current?.textContent ?? '').replace(/^ $/gm, '').trimEnd()} />
    </>
  )

  return hasHeader ? code : <CodeFrame>{code}</CodeFrame>
}
