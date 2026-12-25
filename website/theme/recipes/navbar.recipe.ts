import { createAnatomy } from '@ark-ui/react/anatomy'
import { defineRecipe } from '@bamboocss/dev'
import { toParts } from '../parts'

const anatomy = createAnatomy('navbar', [
  'root',
  'blur',
  'nav',
  'logoLink',
  'menuLink',
  'menuLinkIcon',
  'navLink',
  'navLinkText',
  'projectLink',
  'chatLink',
  'mobileMenu',
])

const parts = toParts(anatomy.build())

export const navbarRecipe = defineRecipe({
  className: 'navbar',
  description: 'A navbar style',
  jsx: ['Navbar'],
  base: parts({
    root: {
      position: 'fixed',
      top: 0,
      zIndex: 20,
      w: 'calc(100% - var(--scrollbar-width, 0px))',
      bg: 'transparent',
      _print: { display: 'none' },
    },
    blur: {
      pointerEvents: 'none',
      position: 'absolute',
      zIndex: -1,
      h: 'full',
      w: 'full',
      bg: 'bg',
      // A hairline rather than a drop shadow. The shadow was tuned for a light page
      // and is invisible on a dark one, so the bar had no edge at all where it met
      // the content scrolling under it.
      borderBottomWidth: '1px',
      borderColor: 'border.muted',
      _supportsBackdrop: {
        backdropFilter: 'blur(12px)',
        bg: 'bg/80',
      },
    },
    nav: {
      mx: 'auto',
      display: 'flex',
      h: 'var(--navbar-height)',
      maxW: '90rem',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: '2',
      pl: 'max(env(safe-area-inset-left),var(--gutter))',
      pr: 'max(env(safe-area-inset-right),var(--gutter))',
    },
    logoLink: {
      display: 'flex',
      alignItems: 'center',
      marginEnd: 'auto',
    },
    menuLink: {
      mixin: 'sm',
      display: 'flex',
      gap: '1',
    },
    menuLinkIcon: {
      h: '18px',
      minW: '18px',
      rounded: 'sm',
      p: '0.5',
    },
    navLink: {
      mixin: 'sm',
      position: 'relative',
      ml: '-2',
      display: 'none',
      whiteSpace: 'nowrap',
      p: '2',
      md: { display: 'inline-block' },
    },
    navLinkText: {
      position: 'absolute',
      insetX: '0',
      textAlign: 'center',
    },
    mobileMenu: {
      mr: '-2',
      rounded: 'sm',
      p: '2',
      lg: { display: 'none' },
      _icon: { boxSize: '5' },
    },
  }),
})
