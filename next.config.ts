import type { NextConfig } from 'next'
const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: process.cwd() },
  devIndicators: false,
  serverExternalPackages: ['better-sqlite3'],
}
export default config
