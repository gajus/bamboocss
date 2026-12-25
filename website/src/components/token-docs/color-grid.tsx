import { useClipboard } from '@ark-ui/react/clipboard'
import { css, cva } from '@/styled-system/css'
import { center, flex, grid } from '@/styled-system/patterns'
import type { Token } from '@bamboocss/token-dictionary'

interface ColorGridProps {
  tokens: Token[]
}

export const ColorGrid = (props: ColorGridProps) => {
  const { tokens } = props
  return (
    <div className={grid({ minChildWidth: '11rem', gap: '2', fontSize: 'sm' })}>
      {tokens.map((token, index) => (
        <ColorGridToken token={token} key={index} />
      ))}
    </div>
  )
}

interface ColorGridTokenProps {
  token: Token
}

export const ColorGridToken = (props: ColorGridTokenProps) => {
  const { token } = props
  const { copied, copy } = useClipboard({ value: token.value })
  return (
    <div className={flex({ align: 'center', gap: '8px', cursor: 'pointer' })} onClick={copy}>
      {/* The value itself, not its variable: a build drops the variables no style reads, and most
          of these exist only to be shown here. */}
      <div
        className={center({ size: '8', rounded: 'sm', boxShadow: 'inset 0 0 0 1px token(colors.white/10)' })}
        style={{ background: token.value }}
      />
      <div>
        <div className={css({ fontWeight: 'medium' })}>{token.extensions.prop}</div>
        <div className={colorTokenValue({ copied })}>{token.value}</div>
      </div>
    </div>
  )
}

const colorTokenValue = cva({
  base: {
    opacity: '0.6',
  },
  variants: {
    copied: {
      true: {
        opacity: '1',
        color: 'status.success',
      },
    },
  },
})
