import Anthropic from '@anthropic-ai/sdk'
import { suggestions } from '../autofill'
import {
  docxText,
  exclusive,
  KeyError,
  parseDraft,
  pause,
  profileInstructions,
  readCv,
} from '../cv'
import { InputError } from '../model'

const nullable = (type: string) => ({ anyOf: [{ type }, { type: 'null' }] })
const schema = {
  type: 'object',
  properties: {
    country: nullable('string'),
    skills: nullable('string'),
    languages: nullable('string'),
    years: nullable('number'),
  },
  required: Object.keys(suggestions.shape),
  additionalProperties: false,
}

export async function extractProfile(
  key: string,
  type: string,
  bytes: Buffer,
  signal: AbortSignal,
  request = fetch,
) {
  const cv = readCv(type, bytes)
  const document: Anthropic.Beta.BetaRequestDocumentBlock =
    cv.type === 'pdf'
      ? {
          type: 'document',
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: cv.bytes.toString('base64'),
          },
        }
      : {
          type: 'document',
          source: {
            type: 'text',
            media_type: 'text/plain',
            data: cv.type === 'txt' ? cv.text : docxText(cv.bytes),
          },
        }
  return exclusive('Claude', async () => {
    // Pin the key and host so local Anthropic environment settings never apply.
    const client = new Anthropic({
      apiKey: key,
      baseURL: 'https://api.anthropic.com',
      fetch: request,
      maxRetries: 0,
      timeout: 45000,
      logLevel: 'off',
    })
    try {
      const response = await client.beta.messages.create(
        {
          model: 'claude-opus-5-5',
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
          system: profileInstructions(),
          messages: [{ role: 'user', content: [document] }],
        },
        { signal },
      )
      if (response.stop_reason !== 'end_turn') throw new Error('Incomplete output')
      const text = response.content
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('')
      return parseDraft(text)
    } catch (error) {
      if (error instanceof InputError) throw error
      if (
        error instanceof Anthropic.AuthenticationError ||
        error instanceof Anthropic.PermissionDeniedError
      )
        throw new KeyError('Claude API denied access. Check your key and workspace permissions.')
      if (
        error instanceof Anthropic.RateLimitError ||
        (error instanceof Anthropic.APIError && error.headers?.has('retry-after'))
      )
        throw pause('Claude', error.headers?.get('retry-after'))
      throw new InputError(
        error instanceof Anthropic.APIConnectionTimeoutError
          ? 'Claude timed out. Try again later.'
          : 'Could not read this CV with Claude. Try another file or enter your details manually.',
      )
    }
  })
}
