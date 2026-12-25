import { LeafIcon } from '@/icons'
import { callout as calloutRecipe } from '@/styled-system/recipes'
import { LuInfo, LuOctagonAlert, LuTriangleAlert } from 'react-icons/lu'

const TypeToIcon = {
  default: LeafIcon,
  error: LuOctagonAlert,
  info: LuInfo,
  warning: LuTriangleAlert,
}

type CalloutType = keyof typeof TypeToIcon

type Props = {
  type?: CalloutType
  children: React.ReactNode
}

export const Callout = (props: Props) => {
  const { children, type = 'default' } = props
  const Icon = TypeToIcon[type]
  return (
    <div data-scope="callout" data-part="root" className={calloutRecipe({ type })}>
      <div data-scope="callout" data-part="icon">
        <Icon aria-hidden />
      </div>
      <div data-scope="callout" data-part="content">
        {children}
      </div>
    </div>
  )
}
