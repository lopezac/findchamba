// CV autofill billed to the user's ChatGPT plan through Sign in with ChatGPT.
import { z } from 'zod'
import {
  docxText,
  exclusive,
  KeyError,
  parseDraft,
  pause,
  profileInstructions,
  readCv,
  UsageError,
  type Cv,
} from '../cv'
import { suggestions } from '../autofill'
import { InputError } from '../model'

export type Account = { token: (force?: boolean) => Promise<string> }

const api = 'https://api.openai.com/v1'
const maxStream = 2 * 1024 * 1024
// Structured output for the four profile fields.
const format = {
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
}

// Send PDF files inline. Send DOCX body text, which every text model accepts.
function input(cv: Cv) {
  if (cv.type === 'pdf')
    return {
      type: 'input_file',
      filename: 'cv.pdf',
      file_data: 'data:application/pdf;base64,' + cv.bytes.toString('base64'),
    }
  return { type: 'input_text', text: cv.type === 'txt' ? cv.text : docxText(cv.bytes) }
}

const catalog = z.object({
  models: z.array(z.looseObject({ slug: z.string().min(1), visibility: z.string().optional() })),
})
// Keep the server's order of listed models. A mini model suffices and uses less of the plan.
function pick(data: unknown) {
  const listed = catalog
    .parse(data)
    .models.filter((model) => (model.visibility ?? 'list') === 'list')
    .map((model) => model.slug)
  const slug = listed.find((name) => name.includes('mini')) ?? listed[0]
  if (!slug) throw new InputError('No ChatGPT model is available for this account.')
  return slug
}

type Problem = { status?: number; code?: string; param?: string; retryAfter?: string | null }
class ProviderError extends Error {
  constructor(readonly problem: Problem) {
    super('Provider error')
  }
}

// Preserve the status, error code and request ID for diagnosis, never tokens or CV content.
async function problem(response: Response): Promise<Problem> {
  const data = await response.json().catch(() => null)
  const error = data?.error && typeof data.error === 'object' ? data.error : {}
  const result = {
    status: response.status,
    code: typeof error.code === 'string' ? error.code : undefined,
    param: typeof error.param === 'string' ? error.param : undefined,
    retryAfter: response.headers.get('retry-after'),
  }
  console.warn('ChatGPT request failed', {
    status: result.status,
    code: result.code,
    param: result.param,
    request: response.headers.get('x-request-id'),
    detail: typeof data?.detail === 'string' ? data.detail.slice(0, 200) : undefined,
  })
  return result
}

function failure({ status, code, param, retryAfter }: Problem) {
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) {
    pause('ChatGPT', retryAfter)
    return new UsageError(
      'Usage limit reached. Review your plan or this app’s limit in ChatGPT settings.',
    )
  }
  if (code === 'subscription_sharing_user_not_eligible')
    return new KeyError(
      'Your ChatGPT plan can’t be used in this app. Enter your details manually instead.',
    )
  if (status === 401 || code === 'subscription_sharing_invalid_user')
    return new KeyError('ChatGPT didn’t accept your sign-in. Sign out, then continue with ChatGPT.')
  if (status === 403)
    return new KeyError(
      'OpenAI didn’t allow ChatGPT plan use for this request. Enter your details manually instead.',
    )
  if (status === 503 || code?.endsWith('_unavailable'))
    return new InputError('ChatGPT plan usage is temporarily unavailable. Try again later.')
  if (code === 'subscription_sharing_unsupported_capability' && param?.startsWith('input'))
    return new InputError('The ChatGPT model can’t read this file. Try a DOCX or TXT file.')
  return new Error('Provider error')
}

// Read Responses stream events until response.completed, the only success signal.
async function read(response: Response) {
  if (!response.body) throw new Error('Missing stream')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let text = ''
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) throw new Error('Stream ended without response.completed')
    size += value.length
    if (size > maxStream) throw new Error('Stream too large')
    const blocks = (buffer + value).replace(/\r\n/g, '\n').split('\n\n')
    buffer = blocks.pop()!
    for (const block of blocks) {
      const data = block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n')
      if (!data || data === '[DONE]') continue
      const event = JSON.parse(data)
      if (event.type === 'response.output_text.delta' && typeof event.delta === 'string')
        text += event.delta
      else if (event.type === 'response.completed') {
        await reader.cancel()
        return text
      } else if (event.type === 'response.failed')
        throw new ProviderError({ code: event.response?.error?.code })
      else if (event.type === 'error')
        throw new ProviderError({ code: event.code ?? event.error?.code })
      else if (event.type === 'response.incomplete') throw new Error('Incomplete output')
    }
  }
}

export async function extractProfile(
  account: Account,
  type: string,
  bytes: Buffer,
  signal: AbortSignal,
  request = fetch,
) {
  const content = input(readCv(type, bytes))
  return exclusive('ChatGPT', async () => {
    const timeout = AbortSignal.timeout(120000)
    try {
      let token = await account.token()
      let refreshed = false
      let structured = true
      let model: string | undefined
      for (;;) {
        // Plan usage requires store: false and stream: true and rejects output limits.
        const body = model && {
          model,
          store: false,
          stream: true,
          instructions:
            profileInstructions() +
            (structured
              ? ''
              : ' Reply with only a JSON object with the keys country, skills, languages and years.'),
          input: [{ role: 'user', content: [content] }],
          ...(structured && { text: { format } }),
        }
        const response = await request(api + (body ? '/responses' : '/models'), {
          method: body ? 'POST' : 'GET',
          cache: 'no-store',
          redirect: 'error',
          headers: {
            Authorization: 'Bearer ' + token,
            ...(body && { 'Content-Type': 'application/json' }),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.any([signal, timeout]),
        })
        if (!response.ok) {
          const details = await problem(response)
          // One forced refresh covers an access token revoked before its expiry.
          if (details.status === 401 && !refreshed) {
            refreshed = true
            token = await account.token(true)
            continue
          }
          // Fall back to plain JSON once if this route rejects structured output.
          if (body && structured && details.status === 400 && details.param?.startsWith('text')) {
            structured = false
            continue
          }
          throw failure(details)
        }
        if (!model) {
          model = pick(await response.json())
          continue
        }
        const text = await read(response)
        return parseDraft(
          structured ? text : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1),
        )
      }
    } catch (error) {
      if (error instanceof ProviderError) error = failure(error.problem)
      if (error instanceof InputError) throw error
      throw new InputError(
        timeout.aborted
          ? 'ChatGPT timed out. Try again later.'
          : 'Could not read this CV with ChatGPT. Try another file or enter your details manually.',
      )
    }
  })
}
