import { createAnatomy } from '@ark-ui/react/anatomy'
import { defineRecipe } from '@bamboocss/dev'
import { toParts } from '../parts'

const anatomy = createAnatomy('callout', ['root', 'icon', 'content'])

const parts = toParts(anatomy.build())

export const calloutRecipe = defineRecipe({
  className: 'callout',
  description: 'A callout style',
  jsx: ['Callout'],
  base: parts({
    root: {
      mt: '6',
      display: 'flex',
      gap: '3',
      borderRadius: 'lg',
      borderWidth: '1px',
      borderColor: 'border.muted',
      bg: 'bg.subtle',
      py: '3',
      px: '4',
    },
    icon: {
      // As tall as the first line, so the icon centres on it whatever the text runs to.
      display: 'flex',
      alignItems: 'center',
      height: '1.75rem',
      flexShrink: '0',
      _icon: { boxSize: '4' },
    },
    content: {
      flex: '1',
      minWidth: 0,
      lineHeight: '1.75rem',
      // Prose reads at normal contrast. The icon and the edge are left to carry the
      // callout's type, rather than recolouring a paragraph the reader still has to read.
      color: 'fg.prose',
    },
  }),
  variants: {
    type: {
      // A note is an aside, so it takes the surface of one. Only what can cost the reader
      // something is allowed to tint it: a page of tinted boxes warns about nothing.
      default: parts({
        icon: { color: 'accent', _icon: { boxSize: '3' } },
      }),
      info: parts({
        icon: { color: 'status.info' },
      }),
      warning: parts({
        root: { borderColor: 'status.warning/30', bg: 'status.warning/6' },
        icon: { color: 'status.warning' },
      }),
      error: parts({
        root: { borderColor: 'status.error/30', bg: 'status.error/6' },
        icon: { color: 'status.error' },
      }),
    },
  },
  defaultVariants: {
    type: 'default',
  },
})
