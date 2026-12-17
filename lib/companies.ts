import { z } from 'zod'
import directory from '../sources/companies.json'
import { boardKey, careerCodes, careerLink, isBlocked, link, providers } from './model'

for (const provider of Object.values(providers)) {
  z.object({
    name: z.string().min(1),
    method: z.string().min(1),
    boardUrl: z.string().includes('{board}'),
    documentation: link,
  }).parse(provider)
}

const company = z
  .strictObject({
    name: z.string().trim().min(1),
    provider: z.enum(careerCodes),
    board: z.string().regex(/^[a-z\d][\w.-]{0,99}$/i),
  })
  .refine(
    (c) =>
      !isBlocked(c.name) &&
      !isBlocked(c.board) &&
      link.safeParse(careerLink(c)).success &&
      (c.provider !== 'hiringroom' ||
        /^(?!(?:www|api)$)[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(c.board)),
    'Invalid or blocked company board',
  )

export const companyList = z
  .array(company)
  .min(1)
  .refine((rows) => new Set(rows.map(boardKey)).size === rows.length, 'Duplicate company board')
export const companies = companyList.parse(directory)
