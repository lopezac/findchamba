import '@fontsource-variable/dm-sans'
import './globals.css'

export const metadata = {
  title: 'FindChamba',
  description: 'A local workspace for your job search.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="page">{children}</div>
        <footer className="shell flex flex-wrap items-center justify-center gap-3 border-t border-line py-2 text-[13px]">
          <span className="text-secondary">
            Built by{' '}
            <a
              href="https://axellopez.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-ink hover:text-primary"
            >
              Axel Lopez
            </a>
          </span>
          <a
            href="https://github.com/lopezac/findchamba"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="FindChamba on GitHub"
            className="flex h-8 w-6 items-center justify-center text-ink hover:text-primary"
          >
            <svg className="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.61-4.042-1.61-.546-1.387-1.335-1.756-1.335-1.756-1.09-.745.084-.73.084-.73 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.42-1.305.762-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.3 1.23a11.51 11.51 0 0 1 6 0c2.29-1.552 3.297-1.23 3.297-1.23.653 1.652.242 2.873.118 3.176.77.84 1.234 1.91 1.234 3.22 0 4.61-2.805 5.625-5.478 5.922.43.37.814 1.102.814 2.222 0 1.604-.015 2.898-.015 3.293 0 .32.216.694.825.576C20.565 21.795 24 17.3 24 12 24 5.37 18.63 0 12 0Z" />
            </svg>
          </a>
        </footer>
      </body>
    </html>
  )
}
