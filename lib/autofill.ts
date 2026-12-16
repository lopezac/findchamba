import { z } from 'zod'
import { profileSchema } from './model'

export const cvTypes = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
}
export const maxCvSize = 5 * 1024 * 1024
export const keySchema = z
  .string()
  .trim()
  .max(512)
  .regex(/^sk-[A-Za-z0-9_-]{12,}$/)

export const providers = {
  openai: { name: 'OpenAI', keys: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Claude', keys: 'https://platform.claude.com/keys/api-keys' },
}
export type Provider = keyof typeof providers
// Claude API keys start with sk-ant-. Every other accepted key is an OpenAI key.
export const keyProvider = (key: string): Provider =>
  key.startsWith('sk-ant-') ? 'anthropic' : 'openai'

export const suggestions = profileSchema
  .extend({
    country: profileSchema.shape.country.nullable(),
    skills: profileSchema.shape.skills.nullable(),
    languages: profileSchema.shape.languages.nullable(),
  })
  .strict()

export type Suggestions = z.infer<typeof suggestions>
