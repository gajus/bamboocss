import { defineGlobalStyles } from '@bamboocss/dev'

export const globalCss = defineGlobalStyles({
  '*, *::before, *::after': {
    borderColor: 'border',
  },
  html: {
    fontFamily: 'sans',
    // Was 0.9em, which scaled the whole rem system to 14.4px and made body copy,
    // sidebar and table of contents all read a size small. Everything sized in rem
    // moves with it, which is why the page felt uniformly cramped rather than
    // obviously wrong in any one place.
    fontSize: '1em',
    // Defined here, not on `main`. The navbar sizes itself from this and is
    // `position: fixed`, so `main` has to reserve exactly as much -- and the two are
    // siblings, so a value set on `main` is invisible to the navbar. It silently fell
    // back to 4rem while `main` reserved less, leaving anything directly in `main`
    // tucked under the bar.
    '--navbar-height': '3.75rem',
    // The inset of the page and of the navbar over it, so the logo and the text share an edge.
    '--gutter': { base: '1.25rem', md: '1.5rem' },
    // Where the three columns start. One value so they cannot drift apart.
    '--content-top': 'calc(var(--navbar-height) + 2.5rem)',
    scrollPaddingTop: 'calc(var(--navbar-height) + 1.5rem)',
  },
  // Without this the browser draws its own scrollbars and form controls for a light page.
  'html.dark': {
    colorScheme: 'dark',
  },
  '::selection': {
    bg: 'brand',
    color: 'black',
  },
  body: {
    bg: 'bg',
    color: 'fg',
    minHeight: '100vh',
    scrollMarginTop: '80px',
  },
  "a, summary, button, input, [tabindex]:not([tabindex='-1'])": {
    outline: 'none',
    _focusVisible: {
      outline: '2px',
      outlineColor: 'accent',
      outlineOffset: '2px',
      outlineStyle: 'solid',
    },
  },
  /* Content Typography */
  'article details > summary': {
    '&::-webkit-details-marker': {
      display: 'none',
    },
    _before: {
      backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' class='h-5 w-5' viewBox='0 0 20 20' fill='currentColor'%3E%3Cpath fill-rule='evenodd' d='M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z' clip-rule='evenodd' /%3E%3C/svg%3E")`,
      height: '1.2em',
      width: '1.2em',
      verticalAlign: '-4px',
    },
  },

  "input[type='search']": {
    '&::-webkit-search-decoration, &::-webkit-search-cancel-button, &::-webkit-search-results-button, &::-webkit-search-results-decoration':
      {
        WebkitAppearance: 'none',
      },
  },
  '.contains-task-list': {
    ml: 0,
    listStyle: 'none',
    "& input[type='checkbox']": {
      mr: 1,
    },
  },
  '.scroll-area': {
    scrollbarWidth: 'thin',
    scrollbarColor: 'oklch(55.55% 0 0 / 40%) transparent',
    scrollbarGutter: 'auto',
    '&::-webkit-scrollbar': {
      w: '3',
      h: '3',
    },
    '&::-webkit-scrollbar-track': {
      bg: 'transparent',
    },
    '&::-webkit-scrollbar-thumb': {
      rounded: '10px',
    },
  },
  code: {
    boxDecorationBreak: 'clone',
    fontFeatureSettings: "'rlig' 1, 'calt' 1, 'ss01' 1",
    px: '0.3em',
    '&[data-line-numbers] > .line': {
      display: 'inline-flex',
      ps: 2,
      '&::before': {
        counterIncrement: 'line',
        content: 'counter(line)',
        h: 'full',
        float: 'left',
        pe: 4,
        textAlign: 'right',
        minW: '2.6rem',
        color: 'fg.subtle',
      },
    },
    '& .line': {
      px: 4,
      '&.highlighted': {
        bg: 'accent.subtle',
        shadow: 'inset 2px 0 token(colors.accent)',
      },
      '& .highlighted': {
        rounded: 'sm',
        bg: 'accent.subtle',
        shadow: '0 0 0 2px token(colors.accent.subtle)',
      },
    },
  },
  ':where(.shiki span:not(.highlighted))': {
    color: 'var(--shiki-light)',
    fontStyle: 'var(--shiki-light-font-style)',
    fontWeight: 'var(--shiki-light-font-weight)',
    textDecoration: 'var(--shiki-light-text-decoration)',
  },
  '.dark :where(.shiki span:not(.highlighted))': {
    color: 'var(--shiki-dark)',
    fontStyle: 'var(--shiki-dark-font-style)',
    fontWeight: 'var(--shiki-dark-font-weight)',
    textDecoration: 'var(--shiki-dark-text-decoration)',
  },
  pre: {
    'html[data-word-wrap] &': {
      wordBreak: 'break-word',
      whiteSpace: 'pre-wrap',
      md: {
        whiteSpace: 'pre',
      },
      '& .line': {
        display: 'inline-block',
      },
    },
  },
  '.subheading-anchor': {
    opacity: 0,
    transition: 'opacity',
    ms: '1',
    'span:target + &, :hover > &, &:focus': {
      opacity: 1,
    },
    'span + &,&:hover > &': {
      textDecoration: 'none',
    },
    '&:after': {
      content: "'#'",
      px: 1,
      color: 'fg.subtle',
      'span:target + &': {
        color: 'fg.muted',
      },
    },
  },
})
