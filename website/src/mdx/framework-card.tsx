import { AstroLogo } from '@/icons/astro'
import { NuxtLogo } from '@/icons/nuxt'
import { PreactLogo } from '@/icons/preact'
import { ReactRouterLogo } from '@/icons/react-router'
import { QwikLogo } from '@/icons/qwik'
import { SolidjsLogo } from '@/icons/solid'
import { StorybookLogo } from '@/icons/storybook'
import { SvelteLogo } from '@/icons/svelte'
import { ViteLogo } from '@/icons/vite'
import { VueLogo } from '@/icons/vue'
import { css } from '@/styled-system/css'
import { center, grid } from '@/styled-system/patterns'
import { Link } from 'react-router'

const logoMap = {
  solid: {
    name: 'Solid',
    logo: SolidjsLogo,
    href: '/docs/installation/solidjs',
  },
  vite: {
    name: 'Vite',
    logo: ViteLogo,
    href: '/docs/installation/vite',
  },
  preact: {
    name: 'Preact',
    logo: PreactLogo,
    href: '/docs/installation/preact',
  },
  svelte: {
    name: 'Svelte',
    logo: SvelteLogo,
    href: '/docs/installation/svelte',
  },
  astro: {
    name: 'Astro',
    logo: AstroLogo,
    href: '/docs/installation/astro',
  },
  reactrouter: {
    name: 'React Router',
    logo: ReactRouterLogo,
    href: '/docs/installation/react-router',
  },
  qwik: {
    name: 'Qwik',
    logo: QwikLogo,
    href: '/docs/installation/qwik',
  },
  vue: {
    name: 'Vue',
    logo: VueLogo,
    href: '/docs/installation/vue',
  },
  nuxt: {
    name: 'Nuxt',
    logo: NuxtLogo,
    href: '/docs/installation/nuxt',
  },
  storybook: {
    name: 'Storybook',
    logo: StorybookLogo,
    href: '/docs/installation/storybook',
  },
}

type Props = {
  framework: keyof typeof logoMap
}

export const FrameworkCard = (props: Props) => {
  const { framework } = props
  const { logo: Logo, name, href } = logoMap[framework] ?? {}
  return (
    <Link
      to={href}
      className={css({
        display: 'flex',
        flexDirection: { base: 'row', md: 'column' },
        alignItems: 'center',
        gap: '2',
        px: { base: '3', md: '2' },
        py: { base: '2', md: '4' },
        // Each cell draws its hairline into the 1px gap around it, so neighbours share one line
        // and a last row that comes up short leaves no hole where the missing cells would be.
        boxShadow: '0 0 0 1px token(colors.border.muted)',
        fontSize: 'sm',
        color: 'fg.muted',
        transitionProperty: 'color, background-color',
        transitionDuration: '150ms',
        outlineOffset: '-2px',
        _hover: { bg: 'bg.subtle', color: 'fg' },
      })}
    >
      {/* The logos are balanced against each other at the size each is drawn: the slot gives them
          one height to centre in and leaves that alone. */}
      <span className={center({ boxSize: '10' })}>
        <Logo />
      </span>
      {name}
    </Link>
  )
}

export const FrameworkCards = () => {
  return (
    <div
      className={grid({
        columns: { base: 2, md: 5 },
        gap: '1px',
        mt: '6',
        borderWidth: '1px',
        borderColor: 'border.muted',
        rounded: 'lg',
        overflow: 'hidden',
      })}
    >
      {Object.keys(logoMap).map((framework) => (
        <FrameworkCard key={framework} framework={framework as keyof typeof logoMap} />
      ))}
    </div>
  )
}
