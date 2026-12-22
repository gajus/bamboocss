import { css } from '../../styled-system/css'

/** Rendered with `client:only`, so no server build compiles it. */
export default function Clock() {
  return <time class={css({ letterSpacing: '0.2em', opacity: 0.7 })}>{new Date().toLocaleTimeString()}</time>
}
