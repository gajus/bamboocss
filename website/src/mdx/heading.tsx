import { cva } from '@/styled-system/css'
import { useEffect, useRef } from 'react'
import { useSetActiveAnchor } from '../mdx/contexts'
import { useIntersectionObserver, useSlugs } from '../mdx/contexts/active-anchor'

type HeadingTag = `h${1 | 2 | 3 | 4 | 5 | 6}`

type HeadingContext = { index: number }

type Props = React.ComponentProps<'h2'> & {
  tag: HeadingTag
  context: HeadingContext
}

const styles = cva({
  base: {
    fontWeight: 'semibold',
    fontFamily: 'heading',
    letterSpacing: 'tight',
    // `fg`, not the gray ramp. gray.100 is #f3f4f6 against neutral.50's #fafafa --
    // cool enough that headings read faintly blue over neutral body copy.
    color: 'fg',
    textWrap: 'balance',
  },
  variants: {
    tag: {
      // Well under the 40px title, which an h2 at 30px used to compete with, and far enough from
      // each other that a heading's level can be read without counting.
      h1: { mt: '2', fontSize: '4xl', lineHeight: '1.2' },
      h2: { mt: '14', fontSize: '1.625rem', lineHeight: '2rem', letterSpacing: '-0.02em' },
      h3: { mt: '10', fontSize: 'xl', lineHeight: '1.75rem', letterSpacing: '-0.015em' },
      h4: { mt: '8', fontSize: 'lg', lineHeight: '1.5rem' },
      h5: { mt: '8', fontSize: 'base' },
      h6: { mt: '8', fontSize: 'sm' },
    },
  },
})

export const Heading = (props: Props) => {
  const { tag: Tag, context, children, id, ...rest } = props

  const setActiveAnchor = useSetActiveAnchor()
  const slugs = useSlugs()
  const observer = useIntersectionObserver()
  const obRef = useRef<HTMLAnchorElement | null>(null)
  const indexRef = useRef(context.index)

  useEffect(() => {
    if (!id) return
    const heading = obRef.current
    if (!heading) return
    const currentIndex = indexRef.current
    indexRef.current += 1
    slugs.set(heading, [id, currentIndex])
    observer?.observe(heading)

    return () => {
      observer?.disconnect()
      slugs.delete(heading)
      setActiveAnchor((f) => {
        const ret = { ...f }
        delete ret[id]
        return ret
      })
    }
  }, [id, slugs, observer, setActiveAnchor])

  return (
    <Tag className={styles({ tag: Tag })} id={id} {...rest}>
      {children}
    </Tag>
  )
}

export function createHeadings(context: HeadingContext): Record<HeadingTag, React.FC<any>> {
  return {
    h1: (props) => <h1 className={styles({ tag: 'h1' })} {...props} />,
    h2: (props) => <Heading tag="h2" context={context} {...props} />,
    h3: (props) => <Heading tag="h3" context={context} {...props} />,
    h4: (props) => <Heading tag="h4" context={context} {...props} />,
    h5: (props) => <Heading tag="h5" context={context} {...props} />,
    h6: (props) => <Heading tag="h6" context={context} {...props} />,
  }
}
