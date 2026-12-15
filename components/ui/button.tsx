import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import type { ComponentProps } from 'react'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0 [&_svg]:size-[17px]',
  {
    variants: {
      variant: {
        default: 'bg-primary text-white hover:bg-[#076054]',
        outline: 'border border-line bg-white hover:bg-muted',
        ghost: 'hover:bg-muted text-secondary',
        soft: 'bg-accent text-primary hover:bg-[#d5f1e9]',
        danger: 'text-red-700 hover:bg-red-50',
      },
      size: { default: 'h-10 px-4', sm: 'h-8 px-2.5 text-[13px]', icon: 'size-9', lg: 'h-11 px-5' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)
export function Button({
  className,
  variant,
  size,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      data-slot="button"
      type={type}
      className={cn(buttonVariants({ className, variant, size }))}
      {...props}
    />
  )
}
