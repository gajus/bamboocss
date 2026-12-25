import { ButtonVariantProps, button } from '../styled-system/recipes'

// The caller can supply a class explicitly. The cascade determines its precedence.
interface ButtonProps extends ButtonVariantProps {
  children: React.ReactNode
  className?: string
}

export function Button(props: ButtonProps) {
  const { children, className, ...rest } = props
  const [variantProps] = button.splitVariantProps(rest)
  return <button className={[button(variantProps), className].filter(Boolean).join(' ')}>{children}</button>
}

export function ListedButton({ children, variant, size, className }: ButtonProps) {
  return <button className={[button({ variant, size }), className].filter(Boolean).join(' ')}>{children}</button>
}

export function AnotherButtonWithRegex({ children, variant, size, className }: ButtonProps) {
  return <button className={[button({ variant, size }), className].filter(Boolean).join(' ')}>{children}</button>
}
