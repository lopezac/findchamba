import { z } from 'zod'
import { profileSchema } from './model'

export const cvTypes = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
}
export const maxCvSize = 5 * 1024 * 1024
// ChatGPT settings where users review usage and this app's limit.
export const chatgptUsage = 'https://chatgpt.com/settings/usage'

export const suggestions = profileSchema
  .extend({
    country: profileSchema.shape.country.nullable(),
    skills: profileSchema.shape.skills.nullable(),
    languages: profileSchema.shape.languages.nullable(),
  })
  .strict()

export type Suggestions = z.infer<typeof suggestions>
