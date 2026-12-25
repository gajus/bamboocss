import { css, cx } from '@/styled-system/css'
import { createContext, memo, useCallback, useContext, useState } from 'react'

const ctx = createContext(0)

function useIndent() {
  return useContext(ctx)
}

interface FolderProps {
  name: string
  label?: any
  open?: boolean
  defaultOpen?: boolean
  onToggle?: (open: boolean) => void
  children: React.ReactNode
}

interface FileProps {
  name: string
  label?
  active?: boolean
}

const Tree = ({ children }: { children: React.ReactNode }) => (
  <div
    className={css({
      display: 'flex',
      flexDirection: 'column',
      mt: '6',
      px: '4',
      py: '3',
      borderWidth: '1px',
      borderColor: 'border.muted',
      borderRadius: 'lg',
      bg: 'bg.subtle',
      userSelect: 'none',
      fontFamily: 'mono',
      fontSize: '0.8125rem',
      lineHeight: '1.25rem',
      color: 'fg.muted',
      _icon: { color: 'fg.subtle', flexShrink: '0' },
    })}
  >
    {children}
  </div>
)

function Ident() {
  const indent = useIndent()

  return (
    <>
      {[...Array(indent)].map((_, i) => (
        <span className={css({ display: 'inline-block', width: '5' })} key={i} />
      ))}
    </>
  )
}

const Folder = memo<FolderProps>(({ label, name, open, children, defaultOpen = false, onToggle }) => {
  const indent = useIndent()
  const [isOpen, setIsOpen] = useState(defaultOpen)

  const toggle = useCallback(() => {
    onToggle?.(!isOpen)
    setIsOpen(!isOpen)
  }, [isOpen, onToggle])

  const isFolderOpen = open === undefined ? isOpen : open

  return (
    <li
      className={css({
        display: 'flex',
        listStyle: 'none',
        flexDirection: 'column',
      })}
    >
      <a
        onClick={toggle}
        title={name}
        className={css({
          display: 'inline-flex',
          cursor: 'pointer',
          alignItems: 'center',
          py: 1,
          color: 'fg',
          _hover: { color: 'accent' },
        })}
      >
        <Ident />
        <svg width="1em" height="1em" viewBox="0 0 24 24">
          <path
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d={
              isFolderOpen
                ? 'M5 19a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4l2 2h4a2 2 0 0 1 2 2v1M5 19h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2Z'
                : 'M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2Z'
            }
          />
        </svg>
        <span className={css({ ml: 2 })}>{label ?? name}</span>
      </a>
      {isFolderOpen && (
        <ul>
          <ctx.Provider value={indent + 1}>{children}</ctx.Provider>
        </ul>
      )}
    </li>
  )
})
Folder.displayName = 'Folder'

const File = memo<FileProps>(({ label, name, active }) => (
  <li className={cx(css({ display: 'flex', listStyle: 'none' }), active && css({ color: 'accent' }))}>
    <a
      className={css({
        display: 'inline-flex',
        cursor: 'default',
        alignItems: 'center',
        py: 1,
      })}
    >
      <Ident />
      <svg width="1em" height="1em" viewBox="0 0 24 24">
        <path
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2Z"
        />
      </svg>
      <span className={css({ ml: 2 })}>{label ?? name}</span>
    </a>
  </li>
))
File.displayName = 'File'

export const FileTree = Object.assign(Tree, { Folder, File })
