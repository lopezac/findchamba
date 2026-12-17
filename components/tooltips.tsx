'use client'

import { useEffect } from 'react'

export function Tooltips() {
  useEffect(() => {
    const tip = document.createElement('div')
    tip.id = 'tooltip'
    tip.setAttribute('role', 'tooltip')
    let target: HTMLElement | null = null
    let described: HTMLElement | null = null
    let timer: number | undefined

    function hide() {
      window.clearTimeout(timer)
      described?.removeAttribute('aria-describedby')
      described = null
      target = null
      tip.remove()
    }

    function display() {
      if (!target?.isConnected) return
      tip.textContent = target.dataset.tooltip ?? ''
      // Escape clipped panels while keeping dialog tooltips in the modal layer.
      const container = target.closest('dialog') ?? document.body
      container.append(tip)
      const rect = target.getBoundingClientRect()
      const center = rect.left + rect.width / 2
      const maxLeft = document.documentElement.clientWidth - tip.offsetWidth - 8
      const left = Math.max(8, Math.min(center - tip.offsetWidth / 2, maxLeft))
      const above = rect.top >= tip.offsetHeight + 16
      tip.style.left = left + 'px'
      tip.style.top = (above ? rect.top - tip.offsetHeight - 8 : rect.bottom + 8) + 'px'
      tip.style.setProperty('--arrow', center - left + 'px')
      tip.dataset.side = above ? 'top' : 'bottom'

      // Describe the job link with its full date without adding a tab stop per row.
      const owner = target.closest('a') ?? target
      if (!owner.hasAttribute('aria-label') && !owner.hasAttribute('aria-describedby')) {
        described = owner
        owner.setAttribute('aria-describedby', tip.id)
      }
    }

    function hover(e: PointerEvent) {
      if (e.pointerType === 'touch' || !(e.target instanceof Element)) return
      const anchor = e.target.closest<HTMLElement>('[data-tooltip]')
      if (!anchor || anchor === target) return
      hide()
      target = anchor
      timer = window.setTimeout(display, 350)
    }
    function leave(e: PointerEvent) {
      if (!target || !(e.target instanceof Node)) return
      if (!target.contains(e.target) && e.target !== tip) return
      const next = e.relatedTarget
      if (next instanceof Node && (target.contains(next) || next === tip)) return
      hide()
    }
    function focus(e: FocusEvent) {
      if (!(e.target instanceof HTMLElement) || !e.target.matches(':focus-visible')) return
      hide()
      target = e.target.matches('[data-tooltip]')
        ? e.target
        : e.target.querySelector<HTMLElement>('[data-tooltip]')
      display()
    }
    function keydown(e: KeyboardEvent) {
      if (e.key === 'Escape' && tip.isConnected) e.preventDefault()
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') hide()
    }

    const controller = new AbortController()
    const { signal } = controller
    document.addEventListener('pointerover', hover, { signal })
    document.addEventListener('pointerout', leave, { signal })
    document.addEventListener('pointerdown', hide, { signal })
    document.addEventListener('focusin', focus, { signal })
    document.addEventListener('focusout', hide, { signal })
    document.addEventListener('keydown', keydown, { signal })
    document.addEventListener('scroll', hide, { signal, capture: true })
    window.addEventListener('resize', hide, { signal })
    window.addEventListener('blur', hide, { signal })
    return () => {
      controller.abort()
      hide()
    }
  }, [])
  return null
}
