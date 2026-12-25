'use client'
import { dialogSlotRecipe } from '@/components/ui/dialog'
import { SearchIcon } from '@/icons'
import { docsNavigationEntries } from '@/lib/docs-navigation'
import { useMatchMedia } from '@/lib/use-match-media'
import { Code } from '@/mdx/code'
import { css, cx } from '@/styled-system/css'
import { createListCollection } from '@ark-ui/react/collection'
import { Combobox } from '@ark-ui/react/combobox'
import { Dialog } from '@ark-ui/react/dialog'
import { useEnvironmentContext } from '@ark-ui/react/environment'
import { Portal } from '@ark-ui/react/portal'
import { createMarkdownRenderer } from 'fumadocs-core/content/md'
import type { SortedResult } from 'fumadocs-core/search'
import { useDocsSearch } from 'fumadocs-core/search/client'
import { staticClient } from 'fumadocs-core/search/client/orama-static'
import { useEffect, useMemo, useState } from 'react'
import { LuHash } from 'react-icons/lu'
import rehypeRaw from 'rehype-raw'
import { useNavigate } from 'react-router'

// Result `content` is Markdown with a literal `<mark>` around each matched term
// (fumadocs-core's own highlighting) — rehype-raw + allowDangerousHtml let that survive the
// remark→rehype conversion as a real node instead of being escaped or dropped. Reused as-is: it
// comes from our own indexed docs, never user input.
const mdRenderer = createMarkdownRenderer({
  rehypePlugins: [rehypeRaw],
  remarkRehypeOptions: { allowDangerousHtml: true },
})

const mdComponents = {
  code: Code,
  strong: (props: React.ComponentProps<'strong'>) => <strong className={css({ color: 'fg' })} {...props} />,
  // A row-level snippet, not page prose — render the paragraph's children inline rather than
  // as a block element with its own margin.
  p: (props: React.ComponentProps<'p'>) => <>{props.children}</>,
}

interface Props {
  mediaQuery: string
  trigger: React.ReactNode
  limit?: number
}

interface Item {
  label: string
  // Unique per result — used as the React key and Ark UI's collection identity. Several
  // `text`-type matches (paragraphs) can share one enclosing heading's anchor as their `url`,
  // so `url` alone collides; `result.id` (page_id + index) never does.
  value: string
  url: string
  section?: string
  type: SortedResult['type']
}

// The sidebar's name for the section a page is in. Results arrive grouped, each page followed by
// the headings and text that matched inside it, so the page's own row is the one that says it.
const getSection = (result: SortedResult): string | undefined => {
  if (result.type !== 'page') return undefined
  const slug = result.url.replace(/^\/docs\//, '').replace(/#.*$/, '')
  return docsNavigationEntries.find((page) => page.url === slug)?.category
}

const toItem = (result: SortedResult): Item => ({
  label: result.content,
  value: result.id,
  url: result.url,
  section: getSection(result),
  type: result.type,
})

// Per-type visual weight, mirroring how the TOC and sidebar already use a rail + indent for
// hierarchy. Each branch is a separate, fully static css() call — Bamboo's compiler rejects a
// single call with a runtime-picked field, since that's an open style value it can't resolve
// to a finite class set (see "Dynamic styling" in the docs).
const resultContentStyles = {
  page: css({
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '4',
    py: '2',
    fontWeight: 'medium',
    color: 'fg',
  }),
  heading: css({ mixin: 'segment', display: 'flex', gap: '2', ps: '4', py: '1.5', color: 'fg' }),
  text: css({ mixin: 'segment', ps: '4', py: '1.5', color: 'fg.muted' }),
}

// On the text alone, not the row: a clamp hides what overflows its padding box, so the third line
// would show through the padding of a row that clamped itself.
const labelStyles = css({ lineClamp: '2' })

// The default `<mark>` is a solid yellow block; underline the match instead so it reads as an
// emphasis on the text rather than a highlighter stroke over it.
const markStyles = css({
  '& mark': {
    bg: 'transparent',
    color: 'accent',
    textDecoration: 'underline',
  },
})

const hashIconStyles = css({
  flexShrink: '0',
  boxSize: '3.5',
  mt: '3px',
  color: 'fg.subtle',
})

const keyStyles = css({
  px: '1.5',
  me: '1.5',
  fontFamily: 'body',
  lineHeight: '1.25rem',
  rounded: 'sm',
  bg: 'bg.muted',
  color: 'fg.muted',
})

export const CommandMenu = (props: Props) => {
  const { mediaQuery, trigger, limit = 8 } = props

  const [open, setOpen] = useState(false)

  const { search, setSearch, query } = useDocsSearch({
    client: staticClient({ from: '/static.json' }),
  })

  const results = query.data && query.data !== 'empty' ? query.data : []
  // An empty query and one still running are not a search that found nothing.
  const hasNoResults = !query.isLoading && Array.isArray(query.data) && query.data.length === 0
  const filteredItems = useMemo(() => results.slice(0, limit).map(toItem), [results, limit])

  const navigate = useNavigate()

  const collection = useMemo(() => createListCollection({ items: filteredItems }), [filteredItems])

  const isMobile = useMatchMedia(mediaQuery)
  useHotkey({ enabled: !isMobile, setOpen })

  const dialogStyles = dialogSlotRecipe({
    size: 'lg',
    placement: isMobile ? 'bottom' : 'top',
  })

  return (
    <Dialog.Root lazyMount unmountOnExit open={open} onOpenChange={(event) => setOpen(event.open)}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Portal>
        <Dialog.Backdrop className={dialogStyles.backdrop} />
        <Dialog.Positioner className={dialogStyles.positioner}>
          <Dialog.Content aria-label="Search the docs" className={dialogStyles.content}>
            <Combobox.Root
              open
              disableLayer
              inputBehavior="autohighlight"
              placeholder="Search the docs"
              selectionBehavior="clear"
              loopFocus={false}
              collection={collection}
              composite={false}
              onValueChange={(e) => {
                const target = filteredItems.find((item) => item.value === e.value[0])
                if (target) void navigate(target.url)
                requestAnimationFrame(() => {
                  setOpen(false)
                })
              }}
              onInputValueChange={({ inputValue }) => {
                setSearch(inputValue)
              }}
            >
              <Combobox.Control
                className={css({
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3',
                  px: '4',
                  _icon: { boxSize: '4', flexShrink: '0', color: 'fg.subtle' },
                })}
              >
                <SearchIcon aria-hidden />
                <Combobox.Input
                  className={css({
                    appearance: 'none',
                    flex: '1',
                    minWidth: '0',
                    height: '3.25rem',
                    background: 'transparent',
                    color: 'fg',
                    fontSize: '1rem',
                    outline: '0',
                    _placeholder: { color: 'fg.subtle' },
                  })}
                />
              </Combobox.Control>
              <Combobox.Content
                className={cx(
                  'scroll-area',
                  css({
                    overflow: 'auto',
                    maxH: '60vh',
                    overscrollBehavior: 'contain',
                    scrollPaddingBlock: '2',
                    outline: '0',
                  }),
                )}
              >
                {hasNoResults && (
                  <p
                    role="status"
                    className={css({
                      px: '4',
                      py: '10',
                      borderTopWidth: '1px',
                      borderColor: 'border.muted',
                      textAlign: 'center',
                      overflowWrap: 'anywhere',
                      color: 'fg.muted',
                    })}
                  >
                    No results for <strong className={css({ color: 'fg', fontWeight: 'medium' })}>{search}</strong>
                  </p>
                )}
                <Combobox.List
                  className={css({
                    p: '2',
                    borderTopWidth: '1px',
                    borderColor: 'border.muted',
                    _empty: { display: 'none' },
                  })}
                >
                  {collection.items.map((item) => (
                    <Combobox.Item
                      key={item.value}
                      item={item}
                      persistFocus
                      className={css({
                        px: '2',
                        rounded: 'md',
                        cursor: 'pointer',
                        _highlighted: {
                          bg: 'bg.muted',
                        },
                      })}
                    >
                      <div className={cx(markStyles, resultContentStyles[item.type])}>
                        {item.type === 'heading' && <LuHash aria-hidden className={hashIconStyles} />}
                        <span className={labelStyles}>
                          <mdRenderer.Markdown components={mdComponents}>{item.label}</mdRenderer.Markdown>
                        </span>
                        {item.section && (
                          <span
                            className={css({
                              flexShrink: '0',
                              fontSize: 'xs',
                              fontWeight: 'normal',
                              color: 'fg.subtle',
                            })}
                          >
                            {item.section}
                          </span>
                        )}
                      </div>
                    </Combobox.Item>
                  ))}
                </Combobox.List>
              </Combobox.Content>
              <div
                aria-hidden
                className={css({
                  display: { base: 'none', sm: 'flex' },
                  gap: '5',
                  px: '4',
                  py: '2.5',
                  borderTopWidth: '1px',
                  borderColor: 'border.muted',
                  fontSize: 'xs',
                  color: 'fg.subtle',
                })}
              >
                <span>
                  <kbd className={keyStyles}>↑↓</kbd>Move
                </span>
                <span>
                  <kbd className={keyStyles}>↵</kbd>Open
                </span>
                <span>
                  <kbd className={keyStyles}>Esc</kbd>Close
                </span>
              </div>
            </Combobox.Root>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

interface UseHotkeyProps {
  enabled: boolean
  setOpen: (open: boolean) => void
}

const useHotkey = (props: UseHotkeyProps) => {
  const { enabled, setOpen } = props

  const env = useEnvironmentContext()

  useEffect(() => {
    const document = env.getDocument()
    const isMac = /(Mac|iPhone|iPod|iPad)/i.test(navigator?.platform)
    const hotkey = isMac ? 'metaKey' : 'ctrlKey'

    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key?.toLowerCase() === 'k' && event[hotkey] && enabled) {
        event.preventDefault()
        setOpen(true)
      }
    }

    document.addEventListener('keydown', handleKeydown, true)
    return () => {
      document.removeEventListener('keydown', handleKeydown, true)
    }
  }, [env, setOpen, enabled])
}
