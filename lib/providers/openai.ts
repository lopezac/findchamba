import { z } from 'zod'
import { cvTypes, suggestions } from '../autofill'
import { exclusive, KeyError, parseDraft, pause, profileInstructions, readCv, type Cv } from '../cv'
import { InputError } from '../model'

function input(cv: Cv) {
  if (cv.type === 'txt') return { type: 'input_text', text: cv.text }
  return {
    type: 'input_file',
    filename: 'cv.' + cv.type,
    file_data: 'data:' + cvTypes[cv.type] + ';base64,' + cv.bytes.toString('base64'),
  }
}

const envelope = z.object({
  status: z.literal('completed'),
  output: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
})

function parseResponse(data: unknown) {
  const response = envelope.parse(data)
  const message = response.output.find((item) => item.type === 'message')
  const part = message?.content?.[0]
  if (part?.type !== 'output_text' || !part.text) throw new Error('Missing output')
  return parseDraft(part.text)
}

export async function extractProfile(
  key: string,
  type: string,
  bytes: Buffer,
  signal: AbortSignal,
  request = fetch,
) {
  const file = input(readCv(type, bytes))
  return exclusive('OpenAI', async () => {
    const timeout = AbortSignal.timeout(45000)
    try {
      const response = await request('https://api.openai.com/v1/responses', {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, timeout]),
        body: JSON.stringify({
          model: 'gpt-5.4-mini',
          store: false,
          max_output_tokens: 1200,
          instructions: profileInstructions(),
          input: [{ role: 'user', content: [file] }],
          text: {
            format: {
              type: 'json_schema',
              name: 'profile',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  country: { type: ['string', 'null'] },
                  skills: { type: ['string', 'null'] },
                  languages: { type: ['string', 'null'] },
                  years: { type: ['number', 'null'] },
                },
                required: Object.keys(suggestions.shape),
                additionalProperties: false,
              },
            },
          },
        }),
      })
      if (response.status === 401 || response.status === 403)
        throw new KeyError('OpenAI denied access. Check your key and model permissions.')
      if (response.status === 429 || (!response.ok && response.headers.has('Retry-After')))
        throw pause('OpenAI', response.headers.get('Retry-After'))
      if (!response.ok) throw new Error('Provider error')
      return parseResponse(await response.json())
    } catch (error) {
      if (error instanceof InputError) throw error
      throw new InputError(
        timeout.aborted
          ? 'OpenAI timed out. Try again later.'
          : 'Could not read this CV with OpenAI. Try another file or enter your details manually.',
      )
    }
  })
}
