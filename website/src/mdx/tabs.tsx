'use client'

import { SessionStore } from '@/lib/session-store'
import { css } from '@/styled-system/css'
import { Tabs as ArkTabs } from '@ark-ui/react/tabs'
import * as React from 'react'
import { CodeFrame } from './code-frame'

const tabsStore = new SessionStore('docs-tabs')

const styles = {
  // The header row of the frame, as a file name is: the tabs choose between versions of one
  // sample, so they belong to its frame rather than floating over it.
  list: css({
    position: 'relative',
    display: 'flex',
    gap: '1',
    h: '10',
    ps: '2',
    pe: '12',
    borderBottomWidth: '1px',
    borderColor: 'border.muted',
    overflowX: 'auto',
    scrollbarWidth: 'none',
  }),

  trigger: css({
    px: '2',
    fontSize: '0.8125rem',
    whiteSpace: 'nowrap',
    userSelect: 'none',
    color: 'fg.subtle',
    cursor: 'pointer',
    transitionProperty: 'color',
    transitionDuration: '150ms',
    outlineOffset: '-4px',
    _hover: { color: 'fg' },
    _selected: { color: 'fg' },
  }),

  indicator: css({
    bottom: '0',
    left: 'var(--left)',
    h: '2px',
    // Under the label rather than under the padding that makes it easy to hit.
    w: 'calc(var(--width) - 1rem)',
    mx: '2',
    roundedTop: 'full',
    bg: 'accent',
  }),
}

export const Tabs = (props: React.PropsWithChildren<{ items: string[] }>) => {
  const { items, children } = props
  const storageKey = items.map((item) => item).join('|')

  const store = React.useSyncExternalStore(tabsStore.subscribe, tabsStore.getSnapshot, tabsStore.getServerSnapshot)

  // From the snapshot, not from storage. While React takes over a prerendered page the snapshot is
  // still the server's; reading the saved choice that early leaves the first tab selected for good,
  // beside whichever is picked next.
  const persistentStore = React.useMemo(() => tabsStore.parse(store), [store])
  const value = persistentStore?.[storageKey] || items[0]

  return (
    <CodeFrame hasHeader>
      <ArkTabs.Root value={value} onValueChange={(e) => tabsStore.setValue(storageKey, e.value)}>
        <ArkTabs.List className={styles.list}>
          {items.map((item, index) => {
            return (
              <ArkTabs.Trigger value={item} key={index} className={styles.trigger}>
                {item}
              </ArkTabs.Trigger>
            )
          })}
          <ArkTabs.Indicator className={styles.indicator} />
        </ArkTabs.List>
        {React.Children.map(children, (child, index) => {
          if (!React.isValidElement<ArkTabs.TriggerProps>(child)) return child
          return React.cloneElement(child, {
            ...child.props,
            value: items[index],
          })
        })}
      </ArkTabs.Root>
    </CodeFrame>
  )
}

export const Tab = ArkTabs.Content
