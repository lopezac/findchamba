import { cn } from '@/lib/utils'
import type { ComponentProps } from 'react'
export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        'h-10 w-full min-w-0 rounded-lg border border-line bg-white px-3 text-sm font-normal placeholder:text-[#757b89] focus:border-primary',
        className,
      )}
      {...props}
    />
  )
}
