import { css } from '../../styled-system/css'

for (const note of document.querySelectorAll('[data-note]')) {
  note.className = css({ textDecoration: 'underline', textUnderlineOffset: '4px' })
}
