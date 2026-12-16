import { existsSync, statSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { expect, test, vi } from 'vitest'
import { cvTypes, maxCvSize } from '../lib/autofill'
import { apiKey } from '../lib/api-key'
import { docxText, KeyError } from '../lib/cv'
import * as claude from '../lib/providers/anthropic'
import { extractProfile } from '../lib/providers/openai'
import { temporary } from './helpers'

const key = 'sk-synthetic-openai-key'
const claudeKey = 'sk-ant-synthetic-claude-key'
const signal = new AbortController().signal
const draft = { country: 'Argentina', skills: 'Python, SQL', years: 0, languages: null }
const output = (value: unknown) =>
  Response.json({
    status: 'completed',
    output: [
      { type: 'reasoning' },
      { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] },
    ],
  })

// Minimal DOCX package holding only the main document part.
function docx(xml: string, method = 8) {
  const name = Buffer.from('word/document.xml')
  const data = method ? deflateRawSync(xml) : Buffer.from(xml)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(method, 8)
  local.writeUInt32LE(data.length, 18)
  local.writeUInt16LE(name.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(method, 10)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt16LE(name.length, 28)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length + name.length, 12)
  end.writeUInt32LE(local.length + name.length + data.length, 16)
  return Buffer.concat([local, name, data, central, name, end])
}
const paragraphs = (...texts: string[]) =>
  '<w:document><w:body>' +
  texts
    .map((text) => '<w:p><w:pPr><w:tabs><w:tab w:pos="720"/></w:tabs></w:pPr>' + text + '</w:p>')
    .join('') +
  '</w:body></w:document>'

test('keys persist privately per installation, independently of the database', () => {
  const { file } = temporary()
  const keys = apiKey(file)
  expect(keys.read()).toBeNull()
  expect(keys.save(key)).toBe('openai')
  expect(statSync(file + '.openai-key').mode & 0o777).toBe(0o600)
  expect(apiKey(file).read()).toEqual({ provider: 'openai', key })
  expect(apiKey(temporary().file).provider()).toBeNull()
  expect(() => keys.save('invalid')).toThrow()
  expect(keys.read()).toEqual({ provider: 'openai', key })
  keys.save(key + '-new')
  expect(keys.read()).toEqual({ provider: 'openai', key: key + '-new' })
  expect(keys.save(claudeKey)).toBe('anthropic')
  expect(statSync(file + '.anthropic-key').mode & 0o777).toBe(0o600)
  expect(existsSync(file + '.openai-key')).toBe(false)
  expect(apiKey(file).read()).toEqual({ provider: 'anthropic', key: claudeKey })
  keys.save(key)
  expect(existsSync(file + '.anthropic-key')).toBe(false)
  expect(keys.provider()).toBe('openai')
  keys.save(claudeKey)
  keys.remove()
  expect(keys.provider()).toBeNull()
  expect(existsSync(file + '.anthropic-key')).toBe(false)
})

test('reads DOCX body text with paragraphs, tabs and entities, rejecting other packages', () => {
  const xml = paragraphs(
    '<w:r><w:t xml:space="preserve">Python &amp; SQL </w:t></w:r><w:r><w:tab/><w:t>Go</w:t></w:r>',
    '<w:r><w:t>Buenos Aires &#xE9;&#233; &lt;remote&gt;</w:t><w:br/><w:t>2019–2024</w:t></w:r>',
  )
  const text = 'Python & SQL \tGo\nBuenos Aires éé <remote>\n2019–2024'
  expect(docxText(docx(xml))).toBe(text)
  expect(docxText(docx(xml, 0))).toBe(text)
  for (const bytes of [
    docx(xml, 12),
    docx(paragraphs('')),
    docx(xml).subarray(0, 60),
    Buffer.from('PK word/document.xml'),
  ]) {
    expect(() => docxText(bytes)).toThrow(/DOCX/)
  }
})

test.each([
  ['pdf', '%PDF-1.7 synthetic'],
  ['docx', 'PK synthetic word/document.xml'],
  ['txt', 'Python, SQL'],
] as const)(
  'sends one inline %s with no stored response and returns only the draft',
  async (ext, contents) => {
    const request = vi.fn<typeof fetch>(async () => output(draft))
    const bytes = Buffer.from(contents)
    const result = await extractProfile(key, cvTypes[ext], bytes, signal, request)
    expect(result).toEqual(draft)
    expect(request).toHaveBeenCalledTimes(1)
    const [url, options] = request.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer ' + key)
    expect(options?.body).not.toContain(key)
    const body = JSON.parse(String(options?.body))
    expect(body.store).toBe(false)
    expect(body.text.format.strict).toBe(true)
    expect(body.input[0].content).toEqual([
      ext === 'txt'
        ? { type: 'input_text', text: contents }
        : {
            type: 'input_file',
            filename: 'cv.' + ext,
            file_data: 'data:' + cvTypes[ext] + ';base64,' + bytes.toString('base64'),
          },
    ])
  },
)

test('rejects invalid, oversized or empty files before calling OpenAI', async () => {
  const request = vi.fn<typeof fetch>()
  for (const type of [cvTypes.pdf, cvTypes.docx, cvTypes.txt, 'image/png']) {
    await expect(extractProfile(key, type, Buffer.from('\0'), signal, request)).rejects.toThrow()
  }
  await expect(extractProfile(key, cvTypes.txt, Buffer.alloc(0), signal, request)).rejects.toThrow()
  await expect(
    extractProfile(key, cvTypes.pdf, Buffer.alloc(maxCvSize + 1), signal, request),
  ).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})

test('errors, refusals and invalid suggestions never expose raw model or request data', async () => {
  const run = (request: typeof fetch) =>
    extractProfile(key, cvTypes.txt, Buffer.from('Example'), signal, request)
  for (const response of [
    output({ ...draft, years: -1 }),
    output({ ...draft, name: 'Example' }),
    Response.json({ status: 'incomplete', output: [] }),
    Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'refusal', refusal: key }] }],
    }),
    new Response(key, { status: 500 }),
  ]) {
    await expect(run(async () => response)).rejects.toThrow(/^Could not read this CV/)
  }
  await expect(
    run(async () => {
      throw new Error(key)
    }),
  ).rejects.toThrow(/^Could not read this CV/)
  await expect(run(async () => new Response(key, { status: 401 }))).rejects.toBeInstanceOf(KeyError)
  await expect(
    run(async () => output({ country: null, skills: null, years: null, languages: null })),
  ).rejects.toThrow('No profile details')
})

test('honors Retry-After without automatic retries or overlapping requests', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(0)
  const request = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 429, headers: { 'Retry-After': '120' } }),
  )
  const run = () => extractProfile(key, cvTypes.txt, Buffer.from('Example'), signal, request)
  try {
    const pending = run()
    const overlap = run()
    await expect(pending).rejects.toThrow('quota')
    await expect(overlap).rejects.toThrow('Another CV')
    vi.advanceTimersByTime(119000)
    await expect(run()).rejects.toThrow('rate limit')
    expect(request).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2000)
    request.mockResolvedValueOnce(output(draft))
    await expect(run()).resolves.toEqual(draft)
  } finally {
    vi.useRealTimers()
  }
})

const message = (value: unknown, stop_reason = 'end_turn') =>
  Response.json({
    id: 'msg_synthetic',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [
      { type: 'thinking', thinking: '', signature: 'synthetic' },
      { type: 'text', text: JSON.stringify(value) },
    ],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  })

test.each([
  ['pdf', Buffer.from('%PDF-1.7 synthetic')],
  ['docx', docx(paragraphs('<w:r><w:t>Python, SQL</w:t></w:r>'))],
  ['txt', Buffer.from('Python, SQL')],
] as const)(
  'sends one %s to Claude with only the saved key and returns only the draft',
  async (ext, bytes) => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://example.org')
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'synthetic-environment-token')
    try {
      const request = vi.fn<typeof fetch>(async () => message(draft))
      const result = await claude.extractProfile(claudeKey, cvTypes[ext], bytes, signal, request)
      expect(result).toEqual(draft)
      expect(request).toHaveBeenCalledTimes(1)
      const [url, options] = request.mock.calls[0]
      expect(String(url)).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages\b/)
      const headers = new Headers(options?.headers)
      expect(headers.get('Authorization')).toBe('Bearer ' + claudeKey)
      expect(headers.has('x-api-key')).toBe(false)
      expect(options?.body).not.toContain(claudeKey)
      const body = JSON.parse(String(options?.body))
      expect(body.model).toBe('claude-opus-5-5')
      expect(body.output_config.format.type).toBe('json_schema')
      expect(body.output_config.format.schema.additionalProperties).toBe(false)
      expect(body.messages).toEqual([
        {
          role: 'user',
          content: [
            {
              type: 'document',
              source:
                ext === 'pdf'
                  ? {
                      type: 'base64',
                      media_type: 'application/pdf',
                      data: bytes.toString('base64'),
                    }
                  : { type: 'text', media_type: 'text/plain', data: 'Python, SQL' },
            },
          ],
        },
      ])
    } finally {
      vi.unstubAllEnvs()
    }
  },
)

test('Claude errors, refusals and invalid suggestions never expose raw model or request data', async () => {
  const run = (request: typeof fetch) =>
    claude.extractProfile(claudeKey, cvTypes.txt, Buffer.from('Example'), signal, request)
  for (const response of [
    message({ ...draft, years: -1 }),
    message({ ...draft, name: 'Example' }),
    message(draft, 'refusal'),
    message(draft, 'max_tokens'),
    Response.json(
      { type: 'error', error: { type: 'api_error', message: claudeKey } },
      { status: 500 },
    ),
  ]) {
    await expect(run(async () => response)).rejects.toThrow(/^Could not read this CV/)
  }
  const request = vi.fn<typeof fetch>(async () => {
    throw new Error(claudeKey)
  })
  await expect(run(request)).rejects.toThrow(/^Could not read this CV/)
  expect(request).toHaveBeenCalledTimes(1)
  for (const status of [401, 403]) {
    await expect(
      run(async () => Response.json({ type: 'error', error: { message: claudeKey } }, { status })),
    ).rejects.toBeInstanceOf(KeyError)
  }
  await expect(
    run(async () => message({ country: null, skills: null, years: null, languages: null })),
  ).rejects.toThrow('No profile details')
  await expect(
    claude.extractProfile(claudeKey, cvTypes.docx, docx('<w:p/>'), signal, request),
  ).rejects.toThrow('no text')
  expect(request).toHaveBeenCalledTimes(1)
})

test('Claude honors Retry-After without automatic retries or pausing OpenAI', async () => {
  vi.useFakeTimers()
  const request = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 429, headers: { 'Retry-After': '120' } }),
  )
  const run = () =>
    claude.extractProfile(claudeKey, cvTypes.txt, Buffer.from('Example'), signal, request)
  try {
    await expect(run()).rejects.toThrow('quota')
    await expect(run()).rejects.toThrow('Claude rate limit')
    expect(request).toHaveBeenCalledTimes(1)
    await expect(
      extractProfile(key, cvTypes.txt, Buffer.from('Example'), signal, async () => output(draft)),
    ).resolves.toEqual(draft)
    vi.advanceTimersByTime(122000)
    request.mockResolvedValueOnce(message(draft))
    await expect(run()).resolves.toEqual(draft)
  } finally {
    vi.useRealTimers()
  }
})
