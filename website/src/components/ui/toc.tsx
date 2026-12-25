'use client'

import type { BambooPageData } from '@/lib/source'
import { sva } from '@/styled-system/css'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import scrollIntoView from 'scroll-into-view-if-needed'

/**
 * The sections on screen, as a range of `data`. Everything before `start` is behind the reader.
 *
 * Read off where the headings are rather than observed as they cross the screen: a jump, by the
 * End key or a link, goes past headings that never cross it.
 */
function useReadingRange(data: BambooPageData['toc']) {
  const [range, setRange] = useState({ start: 0, end: 0 })

  useEffect(() => {
    let frame = 0

    const update = () => {
      frame = 0
      // Where a heading lands when it is linked to. Once all of it is above that, it is passed.
      const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
      const bottom = window.innerHeight * 0.8
      const headings = data.map(({ id }) => document.getElementById(id)?.getBoundingClientRect())
      const passed = headings.findLastIndex((rect) => rect && rect.bottom <= top) + 1
      const end = headings.findLastIndex((rect) => rect && rect.top < bottom) + 1
      // With no heading on screen the reader is inside the last one passed.
      const start = end > passed ? passed : Math.max(passed - 1, 0)
      setRange((range) => (range.start === start && range.end === end ? range : { start, end }))
    }

    const schedule = () => {
      frame ||= requestAnimationFrame(update)
    }

    // Reports once when it starts, then whenever content arriving late moves the headings.
    const observer = new ResizeObserver(schedule)
    observer.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
    }
  }, [data])

  return range
}

const onLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
  e.preventDefault()
  const element = document.getElementById(id)
  if (element) {
    element.scrollIntoView({ behavior: 'smooth' })
    window.history.pushState(null, '', `#${id}`)
  }
}

export interface TocProps {
  data: BambooPageData['toc']
}

export const Toc = (props: TocProps) => {
  const { data } = props
  const { start, end } = useReadingRange(data)
  const listRef = useRef<HTMLUListElement>(null)

  // Keeps the current section in view in a list long enough to scroll.
  useEffect(() => {
    const item = listRef.current?.children[start]
    const boundary = item?.closest('.scroll-area')
    if (!item || !boundary) return
    scrollIntoView(item, {
      behavior: 'smooth',
      block: 'center',
      inline: 'center',
      scrollMode: 'if-needed',
      boundary,
    })
  }, [start])

  if (data.length === 0) {
    return null
  }

  const classes = tocRecipe()

  return (
    <nav aria-label="Table of contents">
      <h3 className={classes.title}>On this page</h3>
      <ul ref={listRef}>
        {data.map((item, index) => (
          <li key={item.id} className={classes.item}>
            <Link
              to={`#${item.id}`}
              // 16px clears the stalk; depth indents from there.
              style={{ paddingInlineStart: 16 + item.depth * 12 }}
              data-current={(index >= start && index < end) || undefined}
              data-passed={index < start || undefined}
              className={classes.link}
              onClick={(e) => onLinkClick(e, item.id)}
            >
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const tocRecipe = sva({
  slots: ['title', 'link', 'item'],
  base: {
    title: {
      fontSize: 'sm',
      lineHeight: '1.25rem',
      fontWeight: 'medium',
      color: 'fg',
      mb: '2.5',
    },
    item: {
      scrollMarginY: '6',
      scrollPaddingY: '6',
    },
    link: {
      mixin: 'segment',
      display: 'block',
      py: '1',
      fontSize: '0.8125rem',
      lineHeight: '1.25rem',
      color: 'fg.subtle',
      transitionProperty: 'color',
      transitionDuration: '150ms',
      outlineOffset: '-2px',
      _hover: {
        color: 'fg',
      },
      // The stalk grows with the reader: sections already passed keep a dimmed segment, so the
      // list answers how far along the page is as well as where.
      '&[data-passed]': {
        _before: { bg: 'accent.muted' },
      },
      _current: {
        color: 'fg',
        _before: { bg: 'accent' },
      },
    },
  },
})
