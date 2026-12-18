'use client'
import Link from 'next/link'
import { Flag, Layers, Moon, Sun } from 'lucide-react'
import { usePathname } from 'next/navigation'
export function Header() {
  const path = usePathname()
  function toggle() {
    const root = document.documentElement
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem('findchamba.theme', root.dataset.theme)
    } catch {}
  }
  return (
    <header>
      <nav>
        <Link className="brand" href="/">
          <span className="logo" />
          FindChamba
        </Link>
        <Link
          className="nav-link"
          aria-current={path === '/blacklist' ? 'page' : undefined}
          href="/blacklist"
        >
          <Flag size={17} />
          Blacklist
        </Link>
        <Link
          className="nav-link"
          aria-current={path === '/sources' ? 'page' : undefined}
          href="/sources"
        >
          <Layers size={17} />
          Sources
        </Link>
        <i className="separator" />
        <button
          className="icon theme"
          aria-label="Switch theme"
          data-tooltip="Switch theme"
          onClick={toggle}
        >
          <Sun />
          <Moon />
        </button>
      </nav>
    </header>
  )
}
