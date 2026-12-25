import { defineSemanticTokens } from '@bamboocss/dev'

export const semanticTokens = defineSemanticTokens({
  colors: {
    // Background tokens
    bg: {
      DEFAULT: {
        value: { base: 'token(colors.white)', _dark: 'token(colors.ink.950)' },
      },
      subtle: {
        value: { base: 'token(colors.ink.50)', _dark: 'token(colors.ink.900)' },
      },
      muted: {
        value: { base: 'token(colors.ink.100)', _dark: 'token(colors.ink.850)' },
      },
      surface: {
        value: { base: 'token(colors.white)', _dark: 'token(colors.ink.900)' },
      },
      inverted: {
        value: { base: 'token(colors.black)', _dark: 'token(colors.neutral.700)' },
      },
      main: {
        value: { base: 'token(colors.yellow.300)', _dark: 'token(colors.neutral.700)' },
      },
      emphasized: {
        value: { base: 'token(colors.white)', _dark: 'token(colors.yellow.300)' },
      },
      'emphasized.hover': {
        value: { base: 'token(colors.neutral.100)', _dark: 'token(colors.neutral.800)' },
      },
    },

    // Foreground tokens
    fg: {
      DEFAULT: {
        value: { base: 'token(colors.ink.950)', _dark: 'token(colors.ink.100)' },
      },
      // Running text. One step under DEFAULT, which is what lets a heading stand out from the
      // paragraph below it without being much larger than it.
      prose: {
        value: { base: 'token(colors.ink.700)', _dark: 'token(colors.ink.200)' },
      },
      muted: {
        value: { base: 'token(colors.ink.600)', _dark: 'token(colors.ink.400)' },
      },
      // The quietest text there is: 4.9:1 on `bg` and 4.6:1 on `bg.subtle`. Anything darker
      // falls under the 4.5:1 that small text needs.
      subtle: {
        value: { base: '#6b6b63', _dark: 'token(colors.ink.500)' },
      },
      inverted: {
        value: { base: 'token(colors.white)', _dark: 'token(colors.black)' },
      },
      headline: {
        value: { base: 'token(colors.black)', _dark: 'token(colors.yellow.300)' },
      },
    },

    // Accent tokens
    accent: {
      // Yellow on white is unreadable, so the light value is the same hue taken down to 5.3:1.
      DEFAULT: {
        value: { base: '#7B6C00', _dark: 'token(colors.brand)' },
      },
      // Ground already covered: the sections of a page behind the reader, a link at rest.
      muted: {
        value: { base: 'token(#7B6C00/40)', _dark: 'token(colors.brand/40)' },
      },
      subtle: {
        value: { base: 'token(#7B6C00/10)', _dark: 'token(colors.brand/10)' },
      },
    },

    // What a callout is about. Only the last two are allowed to colour a surface.
    status: {
      info: {
        value: { base: '#1F6E99', _dark: '#8bc3e4' },
      },
      warning: {
        value: { base: '#9A5B00', _dark: '#edb161' },
      },
      error: {
        value: { base: '#B3362F', _dark: '#f07f77' },
      },
      success: {
        value: { base: '#3F7A1E', _dark: '#98c96f' },
      },
    },

    // Border tokens
    border: {
      DEFAULT: {
        value: { base: 'token(colors.ink.200)', _dark: 'token(colors.ink.700)' },
      },
      muted: {
        value: { base: 'token(colors.ink.100)', _dark: 'token(colors.ink.800)' },
      },
      // The edge of something under the pointer.
      strong: {
        value: { base: 'token(colors.ink.300)', _dark: 'token(colors.ink.600)' },
      },
    },
  },
})
