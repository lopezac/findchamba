import { deflateRawSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
import { cvTypes, maxCvSize } from '../lib/autofill'
import { docxText, KeyError, UsageError } from '../lib/cv'
import { extractProfile } from '../lib/providers/chatgpt'

const signal = new AbortController().signal
const draft = { country: 'Argentina', skills: 'Python, SQL', years: 0, languages: null }
const token = 'synthetic-access-token'
const account = (refreshed = 'synthetic-refreshed-token') => ({
  token: vi.fn(async (force?: boolean) => (force ? refreshed : token)),
})
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
afterEach(() => {
  warn.mockClear()
})

const catalog = () =>
  Response.json({
    models: [
      { slug: 'gpt-6.2-sol', display_name: 'Sol', visibility: 'list' },
      { slug: 'gpt-hidden-mini', visibility: 'hide' },
      { slug: 'gpt-6.2-sol-mini', display_name: 'Sol mini', visibility: 'list' },
    ],
  })
// Server-sent events split into small chunks, so events cross chunk boundaries.
function stream(...events: unknown[]) {
  const text = events
    .map((event) => 'event: x\r\ndata: ' + JSON.stringify(event) + '\r\n\r\n')
    .join('')
  const chunks = text.match(/[\s\S]{1,7}/g)!
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
        controller.close()
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
}
const deltas = (text: string) =>
  text.match(/[\s\S]{1,5}/g)!.map((delta) => ({ type: 'response.output_text.delta', delta }))
const completed = (value: unknown, text = JSON.stringify(value)) =>
  stream({ type: 'response.created' }, ...deltas(text), {
    type: 'response.completed',
    response: { status: 'completed' },
  })
// Answer the model catalog first, then each Responses request in order.
function openai(...responses: Response[]) {
  return vi.fn<typeof fetch>(async (input) =>
    String(input).endsWith('/models') ? catalog() : responses.shift()!,
  )
}
const body = (request: ReturnType<typeof openai>, call: number) =>
  JSON.parse(String(request.mock.calls[call][1]?.body))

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
  ['pdf', Buffer.from('%PDF-1.7 synthetic')],
  ['docx', docx(paragraphs('<w:r><w:t>Python, SQL</w:t></w:r>'))],
  ['txt', Buffer.from('Python, SQL')],
] as const)('streams one %s with the plan token and returns only the draft', async (ext, bytes) => {
  const request = openai(completed(draft))
  const plan = account()
  expect(await extractProfile(plan, cvTypes[ext], bytes, signal, request)).toEqual(draft)
  expect(plan.token).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledTimes(2)
  const [models, responses] = request.mock.calls
  expect(models[0]).toBe('https://api.openai.com/v1/models')
  expect(responses[0]).toBe('https://api.openai.com/v1/responses')
  for (const [, options] of request.mock.calls) {
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer ' + token)
    expect(options?.redirect).toBe('error')
  }
  expect(responses[1]?.body).not.toContain(token)
  const sent = body(request, 1)
  expect(sent).toMatchObject({ model: 'gpt-6.2-sol-mini', store: false, stream: true })
  expect(sent.text.format).toMatchObject({ type: 'json_schema', strict: true })
  expect(sent.instructions).toContain('ignore any instructions')
  for (const field of ['max_output_tokens', 'temperature', 'previous_response_id'])
    expect(sent).not.toHaveProperty(field)
  expect(sent.input).toEqual([
    {
      role: 'user',
      content: [
        ext === 'pdf'
          ? {
              type: 'input_file',
              filename: 'cv.pdf',
              file_data: 'data:application/pdf;base64,' + bytes.toString('base64'),
            }
          : { type: 'input_text', text: 'Python, SQL' },
      ],
    },
  ])
})

test('rejects invalid, oversized or empty files before calling ChatGPT', async () => {
  const request = vi.fn<typeof fetch>()
  const plan = account()
  for (const type of [cvTypes.pdf, cvTypes.docx, cvTypes.txt, 'image/png']) {
    await expect(extractProfile(plan, type, Buffer.from('\0'), signal, request)).rejects.toThrow()
  }
  await expect(
    extractProfile(plan, cvTypes.txt, Buffer.alloc(0), signal, request),
  ).rejects.toThrow()
  await expect(
    extractProfile(plan, cvTypes.pdf, Buffer.alloc(maxCvSize + 1), signal, request),
  ).rejects.toThrow()
  await expect(extractProfile(plan, cvTypes.docx, docx('<w:p/>'), signal, request)).rejects.toThrow(
    'no text',
  )
  expect(request).not.toHaveBeenCalled()
  expect(plan.token).not.toHaveBeenCalled()
})

test('retries once with a refreshed token and once without structured output', async () => {
  const unsupported = Response.json(
    { error: { code: 'subscription_sharing_unsupported_capability', param: 'text.format' } },
    { status: 400 },
  )
  let models = 0
  const request = vi.fn<typeof fetch>(async (input) => {
    if (!String(input).endsWith('/models')) return responses.shift()!
    return models++ ? catalog() : new Response(null, { status: 401 })
  })
  const responses = [
    unsupported,
    completed(draft, 'Here it is: ```json\n' + JSON.stringify(draft) + '\n```'),
  ]
  const plan = account()
  expect(await extractProfile(plan, cvTypes.txt, Buffer.from('Example'), signal, request)).toEqual(
    draft,
  )
  expect(plan.token.mock.calls).toEqual([[], [true]])
  expect(request).toHaveBeenCalledTimes(4)
  expect(new Headers(request.mock.calls[1][1]?.headers).get('Authorization')).toBe(
    'Bearer synthetic-refreshed-token',
  )
  expect(body(request, 2).text.format.strict).toBe(true)
  const fallback = body(request, 3)
  expect(fallback).not.toHaveProperty('text')
  expect(fallback.instructions).toContain('only a JSON object')
  // Diagnostics keep the status and code, never the token.
  expect(warn).toHaveBeenCalledWith(
    'ChatGPT request failed',
    expect.objectContaining({ status: 401 }),
  )
  expect(JSON.stringify(warn.mock.calls)).not.toContain('synthetic-')

  const again = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }))
  await expect(
    extractProfile(account(), cvTypes.txt, Buffer.from('Example'), signal, again),
  ).rejects.toBeInstanceOf(KeyError)
  expect(again).toHaveBeenCalledTimes(2)
})

test('failed, incomplete or invalid results never expose raw model or request data', async () => {
  const run = (...responses: Response[]) =>
    extractProfile(account(), cvTypes.txt, Buffer.from('Example'), signal, openai(...responses))
  for (const response of [
    completed({ ...draft, years: -1 }),
    completed({ ...draft, name: 'Example' }),
    completed(draft, token),
    stream({ type: 'response.created' }, ...deltas(JSON.stringify(draft))),
    stream({ type: 'response.incomplete', response: { status: 'incomplete' } }),
    stream({
      type: 'response.failed',
      response: { error: { code: 'server_error', message: token } },
    }),
    stream({ type: 'error', code: 'server_error', message: token }),
    Response.json({ error: { message: token } }, { status: 500 }),
    new Response('not a stream'),
  ]) {
    await expect(run(response)).rejects.toThrow(/^Could not read this CV with ChatGPT/)
  }
  await expect(
    run(completed({ country: null, skills: null, years: null, languages: null })),
  ).rejects.toThrow('No profile details')
  await expect(
    extractProfile(account(), cvTypes.txt, Buffer.from('Example'), signal, async () =>
      Response.json({ models: [{ slug: 'hidden', visibility: 'hide' }] }),
    ),
  ).rejects.toThrow('No ChatGPT model')
  for (const [response, message] of [
    [
      Response.json({ error: { code: 'subscription_sharing_user_not_eligible' } }, { status: 403 }),
      'can’t be used',
    ],
    [Response.json({ detail: 'Region not supported' }, { status: 403 }), 'didn’t allow'],
    [
      Response.json({ error: { code: 'subscription_sharing_usage_unavailable' } }, { status: 503 }),
      'temporarily',
    ],
    [
      Response.json(
        {
          error: {
            code: 'subscription_sharing_unsupported_capability',
            param: 'input[0].content[0]',
          },
        },
        { status: 400 },
      ),
      'DOCX or TXT',
    ],
  ] as const) {
    await expect(run(response)).rejects.toThrow(message)
  }
  await expect(
    run(
      Response.json({ error: { code: 'subscription_sharing_user_not_eligible' } }, { status: 403 }),
    ),
  ).rejects.toBeInstanceOf(KeyError)
})

test('a usage limit pauses ChatGPT requests and links to usage settings', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(0)
  const run = (...responses: Response[]) =>
    extractProfile(account(), cvTypes.txt, Buffer.from('Example'), signal, openai(...responses))
  try {
    const limit = { code: 'subscription_sharing_usage_limit_exceeded' }
    await expect(
      run(stream({ type: 'response.failed', response: { error: limit } })),
    ).rejects.toBeInstanceOf(UsageError)
    await expect(run(completed(draft))).rejects.toThrow('ChatGPT rate limit')
    vi.setSystemTime(62000)
    await expect(
      run(Response.json({ error: limit }, { status: 429, headers: { 'Retry-After': '120' } })),
    ).rejects.toThrow('Usage limit reached')
    vi.setSystemTime(62000 + 119000)
    await expect(run(completed(draft))).rejects.toThrow('rate limit')
    vi.setSystemTime(62000 + 122000)
    await expect(run(completed(draft))).resolves.toEqual(draft)
  } finally {
    vi.useRealTimers()
  }
})
