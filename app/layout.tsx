import '@fontsource-variable/dm-sans'
import './globals.css'

export const metadata = {
  title: 'FindChamba',
  description: 'A local workspace for your job search.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
