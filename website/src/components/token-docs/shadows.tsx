import { css } from '@/styled-system/css'
import { defaultShadows } from './query'
import { center, flex } from '@/styled-system/patterns'

export const Shadows = () => {
  return (
    <div className={flex({ direction: 'column', gap: '4' })}>
      {defaultShadows.map((token, index) => {
        return (
          <div className={flex({ align: 'center', gap: '4' })} key={index}>
            <div className={css({ width: '20' })}>{token.extensions.prop}</div>
            {/* A light tile, because a black shadow cannot be seen on this page. */}
            <div className={center({ width: '32', height: '20', flexShrink: '0', rounded: 'md', bg: 'ink.200' })}>
              <div
                className={css({ width: '16', height: '8', rounded: 'sm', bg: 'white' })}
                style={{ boxShadow: token.value }}
              />
            </div>
            <div className={css({ opacity: '0.6', fontSize: 'sm' })}>
              {(token.value as string).split(',').map((v, i) => (
                <p key={i}>{v}</p>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
