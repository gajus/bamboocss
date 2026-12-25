'use client'

import { Badge } from '@/components/ui/badge'
import { docsNavigation, type NavItem } from '@/docs.config'
import { ChevronRightIcon } from '@/icons'
import { css } from '@/styled-system/css'
import { flex } from '@/styled-system/patterns'
import { useEffect, useState } from 'react'
import { LuArrowUpRight } from 'react-icons/lu'
import { Link, useLocation } from 'react-router'

interface SidebarItem {
  title: string
  slug: string
  external?: boolean
  href?: string
  tag?: string
  children?: SidebarItem[]
}

interface Props {
  slug?: string
}

const linkStyles = css({
  mixin: 'segment',
  display: 'flex',
  alignItems: 'center',
  gap: '2',
  ps: '4',
  pe: '3',
  py: '1.5',
  fontSize: 'sm',
  lineHeight: '1.25rem',
  color: 'fg.muted',
  transitionProperty: 'color',
  transitionDuration: '150ms',
  // The default focus ring draws outside the box, and the sidebar is its own scroll container,
  // which would clip the outer half of it.
  outlineOffset: '-2px',
  _icon: { boxSize: '3', color: 'fg.subtle' },
  _hover: {
    color: 'fg',
    _before: { bg: 'border.strong' },
  },
  // A filled block here made navigation the loudest thing on the page.
  // The marker and a weight change carry it instead.
  _current: {
    color: 'fg',
    fontWeight: 'medium',
    _before: { bg: 'accent' },
  },
})

export function Sidebar({ slug: currentSlug }: Props) {
  const { pathname } = useLocation()
  // What the reader opened or closed by hand. A section they have not touched follows the page.
  const [toggledSections, setToggledSections] = useState<Record<string, boolean>>({})

  // Use the sidebar structure from config
  const sidebarStructure: SidebarItem[] =
    docsNavigation.items?.map((section: NavItem) => ({
      title: section.title,
      slug: section.url || '',
      tag: section.tag,
      children: section.items?.map((item: NavItem) => ({
        title: item.title,
        slug: item.external ? item.href || '' : `${section.url}/${item.url}`,
        external: item.external,
        href: item.href,
        tag: item.tag,
      })),
    })) || []

  const isActive = (slug: string) => {
    return pathname.replace(/\/$/, '') === `/docs/${slug}` || currentSlug === slug
  }

  const activeSection = sidebarStructure.find((section) =>
    section.children?.some((child) => isActive(child.slug)),
  )?.slug

  // Arriving at a page always shows where it is, even in a section closed earlier.
  useEffect(() => {
    if (!activeSection) return
    setToggledSections((previous) => {
      const { [activeSection]: _, ...rest } = previous
      return rest
    })
  }, [pathname, activeSection])

  return (
    <nav aria-label="Documentation" className={flex({ direction: 'column', gap: '1' })}>
      {sidebarStructure.map((section) => {
        const isExpanded = toggledSections[section.slug] ?? section.slug === activeSection

        return (
          <div key={section.slug}>
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setToggledSections((previous) => ({ ...previous, [section.slug]: !isExpanded }))}
              className={css({
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                w: 'full',
                py: '1.5',
                fontWeight: 'medium',
                fontSize: 'sm',
                lineHeight: '1.25rem',
                color: 'fg',
                outlineOffset: '-2px',
                cursor: 'pointer',
                _icon: {
                  boxSize: '3.5',
                  color: 'fg.subtle',
                  transitionProperty: 'rotate, color',
                  transitionDuration: '200ms',
                },
                _hover: { _icon: { color: 'fg' } },
                _expanded: { _icon: { rotate: '90deg' } },
              })}
            >
              <span className={flex({ align: 'center', gap: '2' })}>
                <span>{section.title}</span>
                {section.tag && <Badge>{section.tag}</Badge>}
              </span>
              {section.children && <ChevronRightIcon />}
            </button>

            {isExpanded && section.children && (
              <div className={flex({ direction: 'column', mt: '0.5', mb: '3' })}>
                {section.children.map((item) => {
                  if (item.external) {
                    return (
                      <a
                        key={item.slug}
                        href={item.href || item.slug}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkStyles}
                      >
                        {item.title}
                        <LuArrowUpRight />
                      </a>
                    )
                  }

                  return (
                    <Link
                      key={item.slug}
                      to={`/docs/${item.slug}`}
                      data-current={isActive(item.slug) || undefined}
                      className={linkStyles}
                    >
                      <span>{item.title}</span>
                      {item.tag && <Badge>{item.tag}</Badge>}
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}
