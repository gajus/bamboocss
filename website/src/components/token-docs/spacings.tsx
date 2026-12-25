import { css } from '@/styled-system/css'
import { flex } from '@/styled-system/patterns'
import { defaultSpacings } from './query'

export const Spacings = () => {
  return (
    <div>
      <div
        className={flex({
          align: 'center',
          gap: '8px',
          pb: '2',
          borderBottomWidth: '1px',
          borderColor: 'border.muted',
          fontSize: '0.8125rem',
          fontWeight: 'medium',
          color: 'fg.subtle',
        })}
      >
        <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>Name</p>
        <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>Value</p>
        <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>Pixel</p>
      </div>

      <div className={flex({ direction: 'column', gap: '8px', pt: '2' })}>
        {defaultSpacings.map((token) => (
          <div key={token.name} className={flex({ align: 'center', gap: '8px', py: '1', fontSize: 'sm' })}>
            <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0', fontWeight: 'medium' })}>
              {token.extensions.prop}
            </p>
            <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>{token.value}</p>
            <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>
              {token.extensions.pixelValue}
            </p>
            {/* On a phone the longest of these are wider than the screen. */}
            <div className={css({ flex: '1', minW: '0', overflow: 'hidden' })}>
              {/* The value, not its variable: a build drops the variables no style reads. */}
              <div className={css({ bg: 'accent', height: '3', rounded: '2px' })} style={{ width: token.value }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
