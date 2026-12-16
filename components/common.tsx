import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { X, Mountain, Globe2 } from 'lucide-react'
import type { Code, Command } from '@/lib/model'
import type { Reply } from '@/lib/actions'
import { Button } from './ui/button'
export const AlertContext = createContext<ReactNode>(null)
export type Send = (c: Command) => Promise<Reply | undefined>
// Neutral initials instead of provider logos.
const initials: Record<Exclude<Code, 'himalayas' | 'getonboard'>, string> = {
  jobicy: 'J',
  remotive: 'R',
  remoteok: 'OK',
  greenhouse: 'G',
  lever: 'L',
  ashby: 'A',
  workable: 'W',
  hiringroom: 'HR',
}
export function Brand({ code }: { code: Code }) {
  if (code === 'himalayas')
    return (
      <span className="board bg-[#ecf0ff] text-[#4057c5]">
        <Mountain size={17} strokeWidth={2.7} />
      </span>
    )
  if (code === 'getonboard')
    return (
      <span className="board bg-[#222c42] text-white">
        <Globe2 size={16} />
      </span>
    )
  return (
    <span className="board bg-muted text-ink font-black">
      <span className={initials[code].length > 1 ? 'text-[11px]' : 'text-[17px]'}>
        {initials[code]}
      </span>
    </span>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl">{title}</h2>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={close}>
            <X />
          </Button>
        </div>
        {useContext(AlertContext)}
        {children}
      </div>
    </dialog>
  )
}
export function today() {
  const date = new Date()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
