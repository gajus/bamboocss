import { defineMixins } from '@bamboocss/dev'

export const mixins = defineMixins({
  bamboo: {
    h1: {
      value: {
        // Three digits at 14.5rem are wider than a phone.
        fontSize: 'min(14.5rem, 45vw)',
        lineHeight: '1',
        letterSpacing: 'tighter',
      },
    },
    h2: {
      value: {
        fontSize: { base: '2.5rem', lg: '3rem' },
        lineHeight: '1.2',
        letterSpacing: 'tight',
      },
    },
    h3: {
      value: {
        fontSize: { base: '1.875rem', lg: '2.25rem' },
        lineHeight: '1.2',
        letterSpacing: 'tight',
      },
    },
    h4: {
      value: {
        fontSize: '1.625rem',
        lineHeight: '1.2',
        letterSpacing: 'tight',
      },
    },
  },

  /**
   * One segment of a stalk. The logo draws bamboo as stacked segments with a joint between them,
   * and the sidebar and the table of contents hang off the same stalk: each entry carries its own
   * length of it, and the 2px left free at either end is the joint.
   */
  segment: {
    value: {
      position: 'relative',
      _before: {
        content: '""',
        position: 'absolute',
        insetInlineStart: '0',
        insetBlock: '2px',
        w: '2px',
        rounded: 'full',
        bg: 'border.muted',
        transitionProperty: 'background-color',
        transitionDuration: '200ms',
      },
      // The segment is drawn over the start edge of a focus ring, so it becomes that edge.
      _focusVisible: { _before: { bg: 'accent' } },
    },
  },
})
