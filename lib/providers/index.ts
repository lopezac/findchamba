import type { Code } from '../model'
import { boards } from './boards'
import { careers } from './careers'
import type { Adapter } from './shared'

export { hour, day, plain, type Adapter, type Page, type Terms } from './shared'
// Each provider's access terms and limits are documented in README.md.
export const adapters: Record<Code, Adapter> = { ...boards, ...careers }
