'use client'

import { CommandMenu } from '@/components/docs/command-menu'
import { SearchButton } from '@/components/docs/search'
import { Sidebar } from '@/components/docs/sidebar'
import { Anchor } from '@/components/ui/anchor'
import { drawerSlotRecipe } from '@/components/ui/drawer'
import { docsConfig } from '@/docs.config'
import { GithubIcon, MenuIcon } from '@/icons'
import { useMatchMedia } from '@/lib/use-match-media'
import { css, cx } from '@/styled-system/css'
import { center, flex } from '@/styled-system/patterns'
import { navbar } from '@/styled-system/recipes'
import { Icon } from '@/theme/icons'
import { Dialog, useDialog } from '@ark-ui/react/dialog'
import { useEffect } from 'react'
import { LuX } from 'react-icons/lu'
import { useLocation } from 'react-router'

const classes = {
  active: css({
    color: 'fg',
    fontWeight: 'medium',
  }),
  inactive: css({
    color: 'fg.muted',
    _hover: { color: 'fg' },
  }),
}

const logoSize = { width: 112, height: 28 }

export const Navbar = () => {
  const { pathname } = useLocation()
  const items = docsConfig.navigation

  return (
    <div data-scope="navbar" data-part="root" className={navbar()}>
      <div data-scope="navbar" data-part="blur" />

      <nav data-scope="navbar" data-part="nav">
        {docsConfig.logoUrl ? (
          <Anchor
            data-scope="navbar"
            data-part="logo-link"
            href={typeof docsConfig.logoUrl === 'string' ? docsConfig.logoUrl : '/'}
            aria-label={docsConfig.title}
            className={css({ color: 'fg' })}
          >
            <Icon icon="LogoWithText" {...logoSize} />
          </Anchor>
        ) : (
          <div data-scope="navbar" data-part="logo-link">
            <Icon icon="LogoWithText" {...logoSize} />
          </div>
        )}

        {items.map((item) => {
          const active = item.href === pathname || pathname?.startsWith(item.href + '/')
          return (
            <Anchor
              data-scope="navbar"
              data-part="nav-link"
              href={item.href}
              key={item.href}
              className={cx(!active || item.newWindow ? classes.inactive : classes.active)}
              newWindow={item.newWindow}
              aria-current={!item.newWindow && active}
            >
              <span data-scope="navbar" data-part="nav-link-text">
                {item.title}
              </span>
              <span className={css({ visibility: 'hidden', fontWeight: '500' })}>{item.title}</span>
            </Anchor>
          )
        })}

        <CommandMenu trigger={<SearchButton />} mediaQuery="max-width: 640px" />

        {docsConfig.docsRepositoryBase ? (
          <Anchor
            data-scope="navbar"
            data-part="project-link"
            aria-label="GitHub"
            className={css({
              p: '2',
              // Optical: brings the mark itself, not its hit area, to the edge of the page.
              me: { lg: '-2' },
              color: 'fg.muted',
              transitionProperty: 'color',
              transitionDuration: '150ms',
              _hover: { color: 'fg' },
              _icon: { boxSize: '4.5' },
            })}
            href={docsConfig.docsRepositoryBase}
            newWindow
          >
            <GithubIcon />
          </Anchor>
        ) : null}

        <MobileNavDrawer
          trigger={
            <button type="button" aria-label="Menu" data-scope="navbar" data-part="mobile-menu">
              <MenuIcon />
            </button>
          }
        >
          <Sidebar slug={pathname} />
        </MobileNavDrawer>
      </nav>
    </div>
  )
}

interface MobileNavDrawerProps {
  trigger: React.ReactNode
  children: React.ReactNode
}

const MobileNavDrawer = (props: MobileNavDrawerProps) => {
  const { trigger, children } = props
  const dialog = useDialog()
  const classes = drawerSlotRecipe({ size: 'md', placement: 'start' })
  const { pathname } = useLocation()

  const isLgUp = useMatchMedia('(min-width: 1024px)')

  useEffect(() => {
    if (isLgUp && dialog.open) {
      dialog.setOpen(false)
    }
  }, [isLgUp, dialog.open])

  useEffect(() => {
    dialog.setOpen(false)
  }, [pathname])

  return (
    <Dialog.RootProvider value={dialog} lazyMount>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Backdrop className={classes.backdrop} />
      <Dialog.Positioner className={classes.positioner}>
        <Dialog.Content aria-label="Navigation" className={classes.content}>
          {/* The same row as the navbar underneath, so the logo and the button that opened this
              stay where they were. */}
          <div
            className={flex({
              align: 'center',
              justify: 'space-between',
              flexShrink: '0',
              h: 'var(--navbar-height)',
              px: 'var(--gutter)',
              borderBottomWidth: '1px',
              borderColor: 'border.muted',
            })}
          >
            <Icon icon="LogoWithText" {...logoSize} />
            <Dialog.CloseTrigger
              aria-label="Close menu"
              className={center({ boxSize: '9', me: '-2', color: 'fg', cursor: 'pointer', _icon: { boxSize: '5' } })}
            >
              <LuX />
            </Dialog.CloseTrigger>
          </div>
          <div className={[classes.body, 'scroll-area'].join(' ')}>{children}</div>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.RootProvider>
  )
}
