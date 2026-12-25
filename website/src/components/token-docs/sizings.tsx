import { css } from '@/styled-system/css'
import { flex } from '@/styled-system/patterns'
import { defaultSizings } from './query'

export const Sizings = () => {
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
        {defaultSizings.map((token) => (
          <div key={token.name} className={flex({ align: 'center', gap: '8px', py: '1', fontSize: 'sm' })}>
            <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0', fontWeight: 'medium' })}>
              {token.extensions.prop}
            </p>
            <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>{token.value}</p>
            <p className={css({ width: { base: '4rem', md: '100px' }, flexShrink: '0' })}>
              {token.extensions.pixelValue}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
